export type ToastType = 'info' | 'success' | 'error';

export interface ToastItem {
  id: string;
  type: ToastType;
  message: string;
}

type Listener = (toast: ToastItem) => void;
const listeners = new Set<Listener>();

export function subscribeToasts(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function emitToast(message: string, type: ToastType = 'info'): void {
  const clean = message.trim();
  if (!clean) return;
  const item: ToastItem = {
    id: `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    type,
    message: clean,
  };
  listeners.forEach((fn) => fn(item));
}
