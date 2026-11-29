import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useStore } from '../store/useStore.js';

export function Register() {
  const setUser = useStore((s) => s.setUser);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ users: number; maxUsers: number } | null>(null);

  useEffect(() => {
    api.status().then(setStatus).catch(() => undefined);
  }, []);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const { user } = await api.register(username, password, inviteCode);
      setUser(user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const full = status ? status.users >= status.maxUsers : false;

  return (
    <div className="center-screen">
      <div className="panel" style={{ width: 'min(400px, 92vw)' }}>
        <img className="logo" src="/assets/ui/logo.png" alt="Gomen" />
        <h2 style={{ textAlign: 'center' }}>Criar conta</h2>
        {status && (
          <p className="muted" style={{ textAlign: 'center' }}>
            {status.users} de {status.maxUsers} contas usadas
          </p>
        )}
        {full && <div className="error-msg">As 2 vagas já foram preenchidas.</div>}
        {error && <div className="error-msg">{error}</div>}
        <form onSubmit={onSubmit}>
          <div className="field">
            <label htmlFor="u">Usuário</label>
            <input id="u" value={username} onChange={(e) => setUsername(e.target.value)} autoFocus />
          </div>
          <div className="field">
            <label htmlFor="p">Senha</label>
            <input
              id="p"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="c">Código de convite</label>
            <input id="c" value={inviteCode} onChange={(e) => setInviteCode(e.target.value)} />
          </div>
          <button className="btn" style={{ width: '100%' }} disabled={busy || full}>
            {busy ? 'Criando…' : 'Cadastrar'}
          </button>
        </form>
        <p className="muted" style={{ textAlign: 'center', marginTop: 16 }}>
          Já tem conta? <Link to="/login">Entrar</Link>
        </p>
      </div>
    </div>
  );
}
