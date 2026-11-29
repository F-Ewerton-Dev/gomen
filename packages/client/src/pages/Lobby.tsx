import { useEffect, useState } from 'react';
import type { RoomInfo } from '@gomen/engine';
import { useStore } from '../store/useStore.js';
import { api } from '../lib/api.js';

export function Lobby() {
  const user = useStore((s) => s.user);
  const setUser = useStore((s) => s.setUser);
  const createRoom = useStore((s) => s.createRoom);
  const joinRoom = useStore((s) => s.joinRoom);
  const listRooms = useStore((s) => s.listRooms);
  const showToast = useStore((s) => s.showToast);

  const [rooms, setRooms] = useState<RoomInfo[]>([]);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  async function refresh() {
    try {
      setRooms(await listRooms());
    } catch {
      /* socket ainda conectando */
    }
  }

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 3000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function doCreate() {
    setBusy(true);
    try {
      await createRoom(name || undefined);
    } catch (e) {
      showToast((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function doJoin(c: string) {
    setBusy(true);
    try {
      await joinRoom(c);
    } catch (e) {
      showToast((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function doLogout() {
    await api.logout().catch(() => undefined);
    setUser(null);
  }

  return (
    <div className="center-screen">
      <div className="panel" style={{ width: 'min(560px, 94vw)' }}>
        <div className="row">
          <img className="logo" src="/assets/ui/logo.png" alt="Gomen" style={{ width: 160, margin: 0 }} />
          <div className="spacer" />
          <span className="muted">Olá, {user?.username}</span>
          <button className="btn ghost" onClick={doLogout}>
            Sair
          </button>
        </div>

        <h2 style={{ marginTop: 16 }}>Salas</h2>

        <div className="stack">
          <div className="row">
            <input
              className="lobby-input"
              placeholder="Nome da sala (opcional)"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <button className="btn" disabled={busy} onClick={doCreate}>
              Criar sala
            </button>
          </div>

          <div className="row">
            <input
              className="lobby-input"
              placeholder="Código da sala"
              value={code}
              maxLength={4}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
            />
            <button className="btn secondary" disabled={busy || !code} onClick={() => doJoin(code)}>
              Entrar pelo código
            </button>
          </div>
        </div>

        <h3 style={{ marginTop: 20 }}>Salas abertas</h3>
        {rooms.length === 0 && <p className="muted">Nenhuma sala aberta. Crie uma!</p>}
        <div className="stack">
          {rooms.map((r) => {
            const occupied = r.seats.filter((s) => s.userId).length;
            const iAmSeated = r.seats.some((s) => s.userId === user?.id);
            const canEnter = iAmSeated || occupied < 2;
            return (
              <div key={r.id} className="room-row">
                <div>
                  <strong>{r.name}</strong>
                  <span className="muted"> · {r.code}</span>
                  <div className="muted">
                    {occupied}/2 jogadores · {r.status === 'playing' ? 'em jogo' : 'aguardando'}
                  </div>
                </div>
                <div className="spacer" />
                <button
                  className="btn"
                  disabled={busy || !canEnter || r.status === 'finished'}
                  onClick={() => doJoin(r.code)}
                >
                  {iAmSeated ? 'Voltar' : 'Entrar'}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
