// Popular o banco com contas iniciais (amigas entre si). Idempotente.
// Uso: npm run seed --workspace @gomen/server
import { addFriendship, createUser, findUserByUsername, getDb, initDb } from './db.js';
import { hashPassword } from './auth.js';

const ACCOUNTS = ['Hellen', 'Cloe', 'ewerton'];
const PASSWORD = 'password';

async function main(): Promise<void> {
  initDb();
  const ids: string[] = [];
  for (const name of ACCOUNTS) {
    let user = findUserByUsername(name);
    if (!user) {
      user = createUser(name, await hashPassword(PASSWORD));
      console.log(`+ conta criada: ${name}`);
    } else {
      console.log(`= conta já existe: ${name}`);
    }
    ids.push(user.id);
  }

  // Todos amigos entre si.
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      addFriendship(ids[i]!, ids[j]!);
    }
  }

  // Compacta o WAL para deixar um .sqlite autossuficiente (bom para versionar).
  getDb().exec('PRAGMA wal_checkpoint(TRUNCATE);');
  console.log(`Seed pronto. Senha de todas: "${PASSWORD}". Elas já são amigas.`);
}

main().catch((err) => {
  console.error('Falha no seed:', err);
  process.exit(1);
});
