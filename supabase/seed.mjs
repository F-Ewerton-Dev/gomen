// Cria as contas iniciais (Hellen, Cloe, ewerton) amigas entre si, no Supabase.
// Rode uma vez, DEPOIS de aplicar o schema.sql:
//   SUPABASE_URL=https://xxx.supabase.co \
//   SUPABASE_SERVICE_ROLE_KEY=xxx \
//   node supabase/seed.mjs
import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error('Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no ambiente.');
  process.exit(1);
}

const admin = createClient(url, key, { auth: { persistSession: false } });
const ACCOUNTS = ['Hellen', 'Cloe', 'ewerton'];
const PASSWORD = 'password';

async function findUserId(email) {
  // Procura em páginas (projetos novos têm poucos usuários).
  for (let page = 1; page <= 10; page++) {
    const { data } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    const u = data.users.find((x) => x.email === email);
    if (u) return u.id;
    if (data.users.length < 1000) break;
  }
  return null;
}

const ids = [];
for (const name of ACCOUNTS) {
  const email = `${name.toLowerCase()}@gomen.app`;
  let id;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
  });
  if (error) {
    if (/already|exists|registered/i.test(error.message)) {
      id = await findUserId(email);
      console.log(`= já existe: ${name}`);
    } else {
      throw error;
    }
  } else {
    id = data.user.id;
    console.log(`+ criada: ${name}`);
  }
  if (!id) throw new Error(`Não achei o id de ${name}`);
  const { error: pErr } = await admin.from('profiles').upsert({ id, username: name });
  if (pErr) throw new Error(`profiles (${name}): ${pErr.message} — rodou o fix-grants.sql?`);
  ids.push(id);
}

for (let i = 0; i < ids.length; i++) {
  for (let j = i + 1; j < ids.length; j++) {
    const [a, b] = ids[i] < ids[j] ? [ids[i], ids[j]] : [ids[j], ids[i]];
    const { error: fErr } = await admin.from('friendships').upsert({ a, b });
    if (fErr) throw new Error(`friendships: ${fErr.message}`);
  }
}

console.log(`Seed pronto. Contas: ${ACCOUNTS.join(', ')} — senha "${PASSWORD}", amigas entre si.`);
