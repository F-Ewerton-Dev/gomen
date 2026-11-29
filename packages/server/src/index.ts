import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { existsSync } from 'node:fs';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import { Server } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '@gomen/engine';
import { env } from './env.js';
import { initDb } from './db.js';
import { registerAuthRoutes } from './auth.js';
import { registerFriendRoutes } from './friends.js';
import { registerSocketHandlers } from './gameHandlers.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

async function main(): Promise<void> {
  initDb();

  const app = Fastify({
    logger: { level: env.isProd ? 'info' : 'warn' },
  });

  await app.register(cookie, { secret: env.sessionSecret });
  // CORS: só é necessário quando o frontend está em outro domínio (ex.: Hostinger).
  if (env.clientOrigin) {
    await app.register(cors, { origin: env.clientOrigin, credentials: true });
  }
  await app.register(rateLimit, { global: false, max: 100, timeWindow: '1 minute' });

  registerAuthRoutes(app);
  registerFriendRoutes(app);

  app.get('/api/health', async () => ({ ok: true }));

  // Em produção, servir o cliente compilado.
  const clientDist = join(__dirname, '../../client/dist');
  if (existsSync(clientDist)) {
    await app.register(fastifyStatic, { root: clientDist, prefix: '/' });
    app.setNotFoundHandler((req, reply) => {
      if (req.raw.url?.startsWith('/api')) {
        return reply.code(404).send({ error: 'Rota não encontrada.' });
      }
      return reply.sendFile('index.html');
    });
  }

  await app.listen({ port: env.port, host: env.host });

  const io = new Server<ClientToServerEvents, ServerToClientEvents>(app.server, {
    // CORS do WebSocket só quando o frontend está em outro domínio.
    cors: env.clientOrigin ? { origin: env.clientOrigin, credentials: true } : undefined,
  });
  registerSocketHandlers(io);

  app.log.info(`Gomen no ar em http://${env.host}:${env.port}`);
}

main().catch((err) => {
  console.error('Falha ao iniciar o servidor:', err);
  process.exit(1);
});
