import { useEffect, useState } from 'react';
import { api, type FriendsData } from '../lib/api.js';
import { useStore } from '../store/useStore.js';

export function Friends() {
  const showToast = useStore((s) => s.showToast);
  const [data, setData] = useState<FriendsData>({ friends: [], incoming: [], outgoing: [] });
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);

  async function refresh() {
    try {
      setData(await api.friends());
    } catch {
      /* ignore */
    }
  }

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 4000);
    return () => clearInterval(t);
  }, []);

  async function add() {
    if (!username.trim()) return;
    setBusy(true);
    try {
      const res = await api.friendRequest(username.trim());
      const msg =
        res.status === 'accepted'
          ? 'Agora vocês são amigos!'
          : res.status === 'already_friends'
            ? 'Vocês já são amigos.'
            : 'Pedido de amizade enviado.';
      showToast(msg);
      setUsername('');
      refresh();
    } catch (e) {
      showToast((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function accept(id: string) {
    await api.friendAccept(id).catch(() => undefined);
    refresh();
  }
  async function decline(id: string) {
    await api.friendDecline(id).catch(() => undefined);
    refresh();
  }
  async function remove(id: string) {
    await api.friendRemove(id).catch(() => undefined);
    refresh();
  }

  return (
    <div className="friends">
      <h3>Amigos</h3>

      <div className="row">
        <input
          className="lobby-input"
          placeholder="Adicionar por usuário"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && add()}
        />
        <button className="btn secondary" disabled={busy} onClick={add}>
          Adicionar
        </button>
      </div>

      {data.incoming.length > 0 && (
        <div className="friend-section">
          <p className="muted">Pedidos recebidos</p>
          {data.incoming.map((u) => (
            <div key={u.id} className="friend-row">
              <span>{u.username}</span>
              <div className="spacer" />
              <button className="btn small" onClick={() => accept(u.id)}>
                Aceitar
              </button>
              <button className="btn ghost small" onClick={() => decline(u.id)}>
                Recusar
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="friend-section">
        {data.friends.length === 0 ? (
          <p className="muted">Nenhum amigo ainda. Adicione pelo usuário!</p>
        ) : (
          data.friends.map((u) => (
            <div key={u.id} className="friend-row">
              <span>🌸 {u.username}</span>
              <div className="spacer" />
              <button className="btn ghost small" onClick={() => remove(u.id)}>
                Remover
              </button>
            </div>
          ))
        )}
      </div>

      {data.outgoing.length > 0 && (
        <p className="muted">Pendentes: {data.outgoing.map((u) => u.username).join(', ')}</p>
      )}
    </div>
  );
}
