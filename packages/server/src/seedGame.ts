// Monta uma mesa de 4 jogadores JÁ INICIADA, para visualizar o tabuleiro.
// Uso: npm run seed:game --workspace @gomen/server
// (Script de desenvolvimento — não afeta a lógica do jogo.)
import { createUser, findUserByUsername, initDb } from './db.js';
import { hashPassword } from './auth.js';
import { createRoom, joinRoom, pickCharacter, startGame } from './rooms.js';

const PLAYERS = ['Hellen', 'Cloe', 'ewerton', 'player4'] as const;
const CHARS = ['samurai', 'kitsune', 'oni', 'daruma'] as const;

async function userId(name: string): Promise<string> {
  let u = findUserByUsername(name);
  if (!u) u = createUser(name, await hashPassword('password'));
  return u.id;
}

async function main(): Promise<void> {
  initDb();
  const ids: string[] = [];
  for (const p of PLAYERS) ids.push(await userId(p));

  const room = createRoom(ids[0]!, 'Mesa de 4', 4);
  for (let i = 1; i < ids.length; i++) joinRoom(ids[i]!, room.code);
  for (let i = 0; i < ids.length; i++) {
    const res = pickCharacter(ids[i]!, room.id, CHARS[i]!);
    if (!res.ok) throw new Error(`pick ${CHARS[i]}: ${res.error}`);
  }
  const started = startGame(ids[0]!, room.id, 123);
  if (!started.ok) throw new Error(started.error);

  console.log(`Mesa de 4 iniciada! Código: ${room.code}`);
  console.log(`Entre como Hellen (senha "password") e clique em "Voltar" na sala.`);
}

main().catch((err) => {
  console.error('Falha ao montar a mesa:', err);
  process.exit(1);
});
