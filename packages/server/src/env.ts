import { randomBytes } from 'node:crypto';

function required(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback;
  if (v === undefined) {
    throw new Error(`Variável de ambiente ausente: ${name}`);
  }
  return v;
}

const isProd = (process.env.NODE_ENV ?? 'development') === 'production';

export const env = {
  isProd,
  port: Number(process.env.PORT ?? 3000),
  host: process.env.HOST ?? '0.0.0.0',
  // Cadastro aberto: se INVITE_CODE estiver vazio, não exige convite.
  inviteCode: process.env.INVITE_CODE ?? '',
  sessionSecret: required('SESSION_SECRET', isProd ? undefined : randomBytes(32).toString('hex')),
  // 0 = sem limite de contas.
  maxUsers: Number(process.env.MAX_USERS ?? 0),
  databasePath: process.env.DATABASE_PATH ?? './data/gomen.sqlite',
  clientOrigin: process.env.CLIENT_ORIGIN ?? 'http://localhost:5173',
};

export type Env = typeof env;
