import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { env } from './env.js';
import {
  countUsers,
  createSession,
  createUser,
  deleteSession,
  findSession,
  findUserById,
  findUserByUsername,
  type UserRow,
} from './db.js';

export const SESSION_COOKIE = 'gomen_session';

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

/** Lê o usuário logado a partir do cookie de sessão (ou null). */
export function getUserFromToken(token: string | undefined): UserRow | null {
  if (!token) return null;
  const session = findSession(token);
  if (!session) return null;
  return findUserById(session.user_id) ?? null;
}

export function getUserFromRequest(req: FastifyRequest): UserRow | null {
  const token = req.cookies[SESSION_COOKIE];
  return getUserFromToken(token);
}

function setSessionCookie(reply: FastifyReply, token: string): void {
  reply.setCookie(SESSION_COOKIE, token, {
    httpOnly: true,
    // Cross-site (frontend e backend em domínios diferentes) exige None+Secure.
    sameSite: env.crossSite ? 'none' : 'lax',
    secure: env.isProd || env.crossSite,
    path: '/',
    maxAge: 60 * 60 * 24 * 30, // 30 dias
  });
}

const credentialsSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Usuário muito curto')
    .max(24, 'Usuário muito longo')
    .regex(/^[a-zA-Z0-9_.-]+$/, 'Use apenas letras, números, ponto, traço ou underline'),
  password: z.string().min(6, 'Senha muito curta').max(128),
});

const registerSchema = credentialsSchema.extend({
  inviteCode: z.string().optional(),
});

function publicUser(user: UserRow) {
  return { id: user.id, username: user.username };
}

export function registerAuthRoutes(app: FastifyInstance): void {
  // Cadastro — trava de convite + limite de contas.
  app.post('/api/auth/register', async (req, reply) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message ?? 'Dados inválidos' });
    }
    const { username, password, inviteCode } = parsed.data;

    // Convite só é exigido se INVITE_CODE estiver configurado.
    if (env.inviteCode && inviteCode !== env.inviteCode) {
      return reply.code(403).send({ error: 'Código de convite inválido.' });
    }
    // Limite de contas só se MAX_USERS > 0.
    if (env.maxUsers > 0 && countUsers() >= env.maxUsers) {
      return reply.code(403).send({ error: 'Limite de contas atingido.' });
    }
    if (findUserByUsername(username)) {
      return reply.code(409).send({ error: 'Usuário já existe.' });
    }

    const hash = await hashPassword(password);
    const user = createUser(username, hash);
    const token = createSession(user.id);
    setSessionCookie(reply, token);
    return reply.send({ user: publicUser(user) });
  });

  // Login (rate limit mais rígido definido na config da rota).
  app.post(
    '/api/auth/login',
    {
      config: {
        rateLimit: {
          max: 10,
          timeWindow: '1 minute',
        },
      },
    },
    async (req, reply) => {
      const parsed = credentialsSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Usuário ou senha inválidos.' });
      }
      const { username, password } = parsed.data;
      const user = findUserByUsername(username);
      if (!user || !(await verifyPassword(password, user.password_hash))) {
        return reply.code(401).send({ error: 'Usuário ou senha incorretos.' });
      }
      const token = createSession(user.id);
      setSessionCookie(reply, token);
      return reply.send({ user: publicUser(user) });
    },
  );

  app.post('/api/auth/logout', async (req, reply) => {
    const token = req.cookies[SESSION_COOKIE];
    if (token) deleteSession(token);
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return reply.send({ ok: true });
  });

  app.get('/api/auth/me', async (req, reply) => {
    const user = getUserFromRequest(req);
    if (!user) return reply.code(401).send({ error: 'Não autenticado.' });
    return reply.send({ user: publicUser(user) });
  });

  // Info pública para a tela de cadastro (quantas vagas restam).
  app.get('/api/auth/status', async (_req, reply) => {
    return reply.send({
      users: countUsers(),
      maxUsers: env.maxUsers,
      requireInvite: !!env.inviteCode,
      open: !env.inviteCode && env.maxUsers === 0,
    });
  });
}
