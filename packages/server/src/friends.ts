import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { getUserFromRequest } from './auth.js';
import {
  addFriendship,
  areFriends,
  createFriendRequest,
  deleteFriendRequest,
  findUserById,
  findUserByUsername,
  hasFriendRequest,
  listFriends,
  listIncomingRequests,
  listOutgoingRequests,
  removeFriendship,
  type UserRow,
} from './db.js';

function publicUser(u: UserRow) {
  return { id: u.id, username: u.username };
}

export function registerFriendRoutes(app: FastifyInstance): void {
  app.get('/api/friends', async (req, reply) => {
    const me = getUserFromRequest(req);
    if (!me) return reply.code(401).send({ error: 'Não autenticado.' });
    return reply.send({
      friends: listFriends(me.id).map(publicUser),
      incoming: listIncomingRequests(me.id).map(publicUser),
      outgoing: listOutgoingRequests(me.id).map(publicUser),
    });
  });

  app.post('/api/friends/request', async (req, reply) => {
    const me = getUserFromRequest(req);
    if (!me) return reply.code(401).send({ error: 'Não autenticado.' });
    const parsed = z.object({ username: z.string().trim().min(1) }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Usuário inválido.' });

    const target = findUserByUsername(parsed.data.username);
    if (!target) return reply.code(404).send({ error: 'Usuário não encontrado.' });
    if (target.id === me.id) return reply.code(400).send({ error: 'Você não pode se adicionar.' });
    if (areFriends(me.id, target.id)) return reply.send({ ok: true, status: 'already_friends' });

    // Se o outro já me convidou, aceita automaticamente.
    if (hasFriendRequest(target.id, me.id)) {
      addFriendship(me.id, target.id);
      deleteFriendRequest(target.id, me.id);
      deleteFriendRequest(me.id, target.id);
      return reply.send({ ok: true, status: 'accepted' });
    }
    createFriendRequest(me.id, target.id);
    return reply.send({ ok: true, status: 'requested' });
  });

  app.post('/api/friends/accept', async (req, reply) => {
    const me = getUserFromRequest(req);
    if (!me) return reply.code(401).send({ error: 'Não autenticado.' });
    const parsed = z.object({ userId: z.string().min(1) }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Pedido inválido.' });
    const other = findUserById(parsed.data.userId);
    if (!other) return reply.code(404).send({ error: 'Usuário não encontrado.' });
    if (!hasFriendRequest(other.id, me.id)) {
      return reply.code(400).send({ error: 'Não há pedido desse usuário.' });
    }
    addFriendship(me.id, other.id);
    deleteFriendRequest(other.id, me.id);
    deleteFriendRequest(me.id, other.id);
    return reply.send({ ok: true });
  });

  app.post('/api/friends/decline', async (req, reply) => {
    const me = getUserFromRequest(req);
    if (!me) return reply.code(401).send({ error: 'Não autenticado.' });
    const parsed = z.object({ userId: z.string().min(1) }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Pedido inválido.' });
    deleteFriendRequest(parsed.data.userId, me.id);
    return reply.send({ ok: true });
  });

  app.post('/api/friends/remove', async (req, reply) => {
    const me = getUserFromRequest(req);
    if (!me) return reply.code(401).send({ error: 'Não autenticado.' });
    const parsed = z.object({ userId: z.string().min(1) }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Pedido inválido.' });
    removeFriendship(me.id, parsed.data.userId);
    return reply.send({ ok: true });
  });
}
