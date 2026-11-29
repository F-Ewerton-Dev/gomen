import { describe, it, expect, beforeEach } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import { initDb } from '../src/db.js';
import { registerAuthRoutes } from '../src/auth.js';

async function buildApp(): Promise<FastifyInstance> {
  initDb(':memory:');
  const app = Fastify();
  await app.register(cookie, { secret: 'test-secret' });
  await app.register(rateLimit, { global: false, max: 1000, timeWindow: '1 minute' });
  registerAuthRoutes(app);
  await app.ready();
  return app;
}

const INVITE = 'gomen-dev';

describe('Auth', () => {
  let app: FastifyInstance;
  beforeEach(async () => {
    app = await buildApp();
  });

  it('cadastra com código de convite correto e devolve cookie', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username: 'jogador1', password: 'segredo123', inviteCode: INVITE },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().user.username).toBe('jogador1');
    expect(res.headers['set-cookie']).toBeDefined();
  });

  it('rejeita cadastro com código de convite errado', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username: 'jogador1', password: 'segredo123', inviteCode: 'errado' },
    });
    expect(res.statusCode).toBe(403);
  });

  it('bloqueia o cadastro além do limite de 2 contas', async () => {
    for (const u of ['umm', 'dois']) {
      const r = await app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { username: u, password: 'segredo123', inviteCode: INVITE },
      });
      expect(r.statusCode).toBe(200);
    }
    const third = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username: 'tres', password: 'segredo123', inviteCode: INVITE },
    });
    expect(third.statusCode).toBe(403);
  });

  it('não permite usuário duplicado', async () => {
    const body = { username: 'rep', password: 'segredo123', inviteCode: INVITE };
    await app.inject({ method: 'POST', url: '/api/auth/register', payload: body });
    const dup = await app.inject({ method: 'POST', url: '/api/auth/register', payload: body });
    expect(dup.statusCode).toBe(409);
  });

  it('login válido e /me com o cookie', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username: 'login1', password: 'segredo123', inviteCode: INVITE },
    });
    const login = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'login1', password: 'segredo123' },
    });
    expect(login.statusCode).toBe(200);
    const setCookie = login.headers['set-cookie'];
    const cookieHeader = Array.isArray(setCookie) ? setCookie[0]! : setCookie!;

    const me = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie: cookieHeader },
    });
    expect(me.statusCode).toBe(200);
    expect(me.json().user.username).toBe('login1');
  });

  it('login com senha errada falha', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username: 'login2', password: 'segredo123', inviteCode: INVITE },
    });
    const login = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'login2', password: 'errada999' },
    });
    expect(login.statusCode).toBe(401);
  });

  it('/me sem cookie retorna 401', async () => {
    const me = await app.inject({ method: 'GET', url: '/api/auth/me' });
    expect(me.statusCode).toBe(401);
  });

  it('status informa vagas restantes', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/auth/status' });
    expect(res.json().maxUsers).toBe(2);
  });
});
