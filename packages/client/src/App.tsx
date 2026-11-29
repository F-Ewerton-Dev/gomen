import { useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useStore } from './store/useStore.js';
import { api } from './lib/api.js';
import { getSocket } from './lib/socket.js';
import { Login } from './pages/Login.js';
import { Register } from './pages/Register.js';
import { Lobby } from './pages/Lobby.js';
import { Room } from './pages/Room.js';
import { Toast } from './components/Toast.js';

export function App() {
  const user = useStore((s) => s.user);
  const room = useStore((s) => s.room);
  const setUser = useStore((s) => s.setUser);
  const initSocketListeners = useStore((s) => s.initSocketListeners);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .me()
      .then(({ user }) => setUser(user))
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, [setUser]);

  useEffect(() => {
    if (user) {
      getSocket();
      initSocketListeners();
    }
  }, [user, initSocketListeners]);

  if (loading) {
    return (
      <div className="center-screen">
        <img className="logo" src="/assets/ui/logo.png" alt="Gomen" />
      </div>
    );
  }

  return (
    <>
      <Routes>
        <Route path="/login" element={user ? <Navigate to="/" /> : <Login />} />
        <Route path="/register" element={user ? <Navigate to="/" /> : <Register />} />
        <Route
          path="/"
          element={!user ? <Navigate to="/login" /> : room ? <Room /> : <Lobby />}
        />
        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
      <Toast />
    </>
  );
}
