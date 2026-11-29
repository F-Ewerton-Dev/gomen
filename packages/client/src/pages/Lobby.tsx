import { useEffect, useState } from 'react';
import type { RoomInfo } from '@gomen/engine';
import { useStore } from '../store/useStore.js';
import { api } from '../lib/api.js';
import { Friends } from '../components/Friends.js';

export function Lobby() {
  const user = useStore((s) => s.user);
  const setUser = useStore((s) => s.setUser);
  const createRoom = useStore((s) => s.createRoom);
  const joinRoom = useStore((s) => s.joinRoom);
  const listRooms = useStore((s) => s.listRooms);
  const deleteRoom = useStore((s) => s.deleteRoom);
  const showToast = useStore((s) => s.showToast);

  const [rooms, setRooms] = useState<RoomInfo[]>([]);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [capacity, setCapacity] = useState(2);
  const [busy, setBusy] = useState(false);

  async function refresh() {
    try {
      setRooms(await listRooms());
    } catch {
      /* socket conectando */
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
      await createRoom(name || undefined, capacity);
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

  async function doDelete(roomId: string) {
    setBusy(true);
    try {
      await deleteRoom(roomId);
      await refresh();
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
      <div className="panel lobby" style={{ width: 'min(620px, 94vw)' }}>
        <div className="row">
          <img className="logo" src="/assets/ui/logo.png" alt="Gomen" style={{ width: 160, margin: 0 }} />
          <div className="spacer" />
          <span className="muted">Olá, {user?.username}</span>
          <button className="btn ghost" onClick={doLogout}>
            Sair
          </button>
        </div>

        <h2 style={{ marginTop: 16 }}>Criar sala</h2>
        <div className="stack">
          <input
            className="lobby-input"
            placeholder="Nome da sala (opcional)"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <div className="row">
            <span className="muted">Jogadores:</span>
            {[2, 3, 4].map((n) => (
              <button
                key={n}
                className={`btn ${capacity === n ? '' : 'secondary'} chip`}
                onClick={() => setCapacity(n)}
              >
                {n}
              </button>
            ))}
            <div className="spacer" />
            <button className="btn" disabled={busy} onClick={doCreate}>
              Criar
            </button>
          </div>
        </div>

        <h3 style={{ marginTop: 18 }}>Entrar por código</h3>
        <div className="row">
          <input
            className="lobby-input"
            placeholder="Código da sala"
            value={code}
            maxLength={4}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
          />
          <button className="btn secondary" disabled={busy || !code} onClick={() => doJoin(code)}>
            Entrar
          </button>
        </div>

        <h3 style={{ marginTop: 18 }}>Salas abertas</h3>
        {rooms.length === 0 && <p className="muted">Nenhuma sala aberta. Crie uma!</p>}
        <div className="stack">
          {rooms.map((r) => {
            const occupied = r.seats.length;
            const iAmSeated = r.seats.some((s) => s.userId === user?.id);
            const canEnter = iAmSeated || occupied < r.capacity;
            const iAmCreator = r.creatorId === user?.id;
            return (
              <div key={r.id} className="room-row">
                <div>
                  <strong>{r.name}</strong>
                  <span className="muted"> · {r.code}</span>
                  <div className="muted">
                    {occupied}/{r.capacity} jogadores ·{' '}
                    {r.status === 'playing' ? 'em jogo' : 'aguardando'}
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
                {iAmCreator && (
                  <button
                    className="btn ghost room-del"
                    title="Apagar sala"
                    disabled={busy}
                    onClick={() => doDelete(r.id)}
                  >
                    🗑️
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <hr className="divider" />
        <Friends />
      </div>
    </div>
  );
}
