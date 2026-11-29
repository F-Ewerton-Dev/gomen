import { useEffect } from 'react';
import { useStore } from '../store/useStore.js';

export function Toast() {
  const toast = useStore((s) => s.toast);
  const showToast = useStore((s) => s.showToast);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => showToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast, showToast]);

  if (!toast) return null;
  return (
    <div className="toast" role="status" onClick={() => showToast(null)}>
      {toast}
    </div>
  );
}
