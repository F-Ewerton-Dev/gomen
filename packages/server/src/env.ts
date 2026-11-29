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
  inviteCode: required('INVITE_CODE', isProd ? undefined : 'gomen-dev'),
  sessionSecret: required('SESSION_SECRET', isProd ? undefined : randomBytes(32).toString('hex')),
  maxUsers: Number(process.env.MAX_USERS ?? 2),
  databasePath: process.env.DATABASE_PATH ?? './data/gomen.sqlite',
  clientOrigin: process.env.CLIENT_ORIGIN ?? 'http://localhost:5173',
};

export type Env = typeof env;
