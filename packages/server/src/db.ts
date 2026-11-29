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

export interface RoomSeat {
  userId: string;
  character: string | null;
}

export interface RoomRow {
  id: string;
  code: string;
  name: string;
  status: 'waiting' | 'playing' | 'finished';
  creator_id: string;
  capacity: number;
  seats_json: string; // RoomSeat[] na ordem de entrada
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
    CREATE TABLE IF NOT EXISTS friendships (
      a TEXT NOT NULL,
      b TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (a, b)
    );
    CREATE TABLE IF NOT EXISTS friend_requests (
      from_user TEXT NOT NULL,
      to_user TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (from_user, to_user)
    );
    CREATE TABLE IF NOT EXISTS rooms (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'waiting',
      creator_id TEXT NOT NULL,
      capacity INTEGER NOT NULL DEFAULT 2,
      seats_json TEXT NOT NULL DEFAULT '[]',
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
  return getDb().prepare('SELECT * FROM users WHERE username = ? COLLATE NOCASE').get(username) as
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

// ---- Amizades ----

function pair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}

export function addFriendship(u1: string, u2: string): void {
  const [a, b] = pair(u1, u2);
  getDb()
    .prepare('INSERT OR IGNORE INTO friendships (a, b, created_at) VALUES (?, ?, ?)')
    .run(a, b, Date.now());
}

export function areFriends(u1: string, u2: string): boolean {
  const [a, b] = pair(u1, u2);
  const row = getDb().prepare('SELECT 1 AS x FROM friendships WHERE a = ? AND b = ?').get(a, b);
  return !!row;
}

export function removeFriendship(u1: string, u2: string): void {
  const [a, b] = pair(u1, u2);
  getDb().prepare('DELETE FROM friendships WHERE a = ? AND b = ?').run(a, b);
}

export function listFriends(userId: string): UserRow[] {
  return getDb()
    .prepare(
      `SELECT u.* FROM users u
       JOIN friendships f ON (f.a = u.id OR f.b = u.id)
       WHERE (f.a = ? OR f.b = ?) AND u.id != ?
       ORDER BY u.username COLLATE NOCASE`,
    )
    .all(userId, userId, userId) as unknown as UserRow[];
}

export function createFriendRequest(from: string, to: string): void {
  getDb()
    .prepare('INSERT OR IGNORE INTO friend_requests (from_user, to_user, created_at) VALUES (?, ?, ?)')
    .run(from, to, Date.now());
}

export function hasFriendRequest(from: string, to: string): boolean {
  const row = getDb()
    .prepare('SELECT 1 AS x FROM friend_requests WHERE from_user = ? AND to_user = ?')
    .get(from, to);
  return !!row;
}

export function deleteFriendRequest(from: string, to: string): void {
  getDb().prepare('DELETE FROM friend_requests WHERE from_user = ? AND to_user = ?').run(from, to);
}

export function listIncomingRequests(userId: string): UserRow[] {
  return getDb()
    .prepare(
      `SELECT u.* FROM users u JOIN friend_requests r ON r.from_user = u.id
       WHERE r.to_user = ? ORDER BY r.created_at DESC`,
    )
    .all(userId) as unknown as UserRow[];
}

export function listOutgoingRequests(userId: string): UserRow[] {
  return getDb()
    .prepare(
      `SELECT u.* FROM users u JOIN friend_requests r ON r.to_user = u.id
       WHERE r.from_user = ? ORDER BY r.created_at DESC`,
    )
    .all(userId) as unknown as UserRow[];
}

// ---- Salas ----

export function insertRoom(room: RoomRow): void {
  getDb()
    .prepare(
      `INSERT INTO rooms (id, code, name, status, creator_id, capacity, seats_json, state_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      room.id,
      room.code,
      room.name,
      room.status,
      room.creator_id,
      room.capacity,
      room.seats_json,
      room.state_json,
      room.created_at,
    );
}

export function updateRoom(room: RoomRow): void {
  getDb()
    .prepare(
      `UPDATE rooms SET name = ?, status = ?, capacity = ?, seats_json = ?, state_json = ? WHERE id = ?`,
    )
    .run(room.name, room.status, room.capacity, room.seats_json, room.state_json, room.id);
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
