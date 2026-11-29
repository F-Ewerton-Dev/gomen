import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

if (!url || !anonKey) {
  // Ajuda no diagnóstico durante o deploy.
  console.error(
    'Faltam as variáveis VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY (veja o README).',
  );
}

export const supabase = createClient(url ?? 'http://localhost', anonKey ?? 'anon', {
  auth: { persistSession: true, autoRefreshToken: true },
});

/** O "e-mail" sintético usado no Supabase Auth (o usuário não precisa de e-mail real). */
export function emailForUsername(username: string): string {
  return `${username.trim().toLowerCase()}@gomen.app`;
}
