import { createRequire } from 'node:module';
import type { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { env } from './env.js';

// node:sqlite é builtin do Node 22+. Carregamos em runtime via createRequire
// para não passar pela resolução estática de bundlers (ex.: Vite no Vitest).
const nodeRequire = createRequire(import.meta.url);
const { DatabaseSync: DatabaseSyncCtor } = nodeRequire('node:sqlite') as typeof import('node:sqlite');

export interface UserRow {
  id: string;
  username: string;
  password_hash: string;
  created_at: number;
}

export interface SessionRow {
  token: string;
  user_id: string;
  created_at: number;
}

export interface RoomRow {
  id: string;
  code: string;
  name: string;
  status: 'waiting' | 'playing' | 'finished';
  creator_id: string;
  seat0_user: string | null;
  seat1_user: string | null;
  state_json: string | null;
  created_at: number;
}

let db: DatabaseSync;

export function initDb(path = env.databasePath): DatabaseSync {
  if (path !== ':memory:') {
    mkdirSync(dirname(path), { recursive: true });
  }
  db = new DatabaseSyncCtor(path);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS rooms (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'waiting',
      creator_id TEXT NOT NULL,
      seat0_user TEXT,
      seat1_user TEXT,
      state_json TEXT,
      created_at INTEGER NOT NULL
    );
  `);
  return db;
}

export function getDb(): DatabaseSync {
  if (!db) throw new Error('Banco não inicializado. Chame initDb() primeiro.');
  return db;
}

// ---- Usuários ----

export function countUsers(): number {
  const row = getDb().prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number };
  return row.n;
}

export function findUserByUsername(username: string): UserRow | undefined {
  return getDb().prepare('SELECT * FROM users WHERE username = ?').get(username) as
    | UserRow
    | undefined;
}

export function findUserById(id: string): UserRow | undefined {
  return getDb().prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
}

export function createUser(username: string, passwordHash: string): UserRow {
  const user: UserRow = {
    id: randomUUID(),
    username,
    password_hash: passwordHash,
    created_at: Date.now(),
  };
  getDb()
    .prepare('INSERT INTO users (id, username, password_hash, created_at) VALUES (?, ?, ?, ?)')
    .run(user.id, user.username, user.password_hash, user.created_at);
  return user;
}

// ---- Sessões ----

export function createSession(userId: string): string {
  const token = randomUUID() + randomUUID();
  getDb()
    .prepare('INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)')
    .run(token, userId, Date.now());
  return token;
}

export function findSession(token: string): SessionRow | undefined {
  return getDb().prepare('SELECT * FROM sessions WHERE token = ?').get(token) as
    | SessionRow
    | undefined;
}

export function deleteSession(token: string): void {
  getDb().prepare('DELETE FROM sessions WHERE token = ?').run(token);
}

// ---- Salas ----

export function insertRoom(room: RoomRow): void {
  getDb()
    .prepare(
      `INSERT INTO rooms (id, code, name, status, creator_id, seat0_user, seat1_user, state_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      room.id,
      room.code,
      room.name,
      room.status,
      room.creator_id,
      room.seat0_user,
      room.seat1_user,
      room.state_json,
      room.created_at,
    );
}

export function updateRoom(room: RoomRow): void {
  getDb()
    .prepare(
      `UPDATE rooms SET name = ?, status = ?, seat0_user = ?, seat1_user = ?, state_json = ? WHERE id = ?`,
    )
    .run(room.name, room.status, room.seat0_user, room.seat1_user, room.state_json, room.id);
}

export function findRoomByCode(code: string): RoomRow | undefined {
  return getDb().prepare('SELECT * FROM rooms WHERE code = ?').get(code) as RoomRow | undefined;
}

export function findRoomById(id: string): RoomRow | undefined {
  return getDb().prepare('SELECT * FROM rooms WHERE id = ?').get(id) as RoomRow | undefined;
}

export function listOpenRooms(): RoomRow[] {
  return getDb()
    .prepare(`SELECT * FROM rooms WHERE status != 'finished' ORDER BY created_at DESC`)
    .all() as unknown as RoomRow[];
}

export function deleteRoom(id: string): void {
  getDb().prepare('DELETE FROM rooms WHERE id = ?').run(id);
}
