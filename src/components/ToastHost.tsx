import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { subscribeToasts, type ToastItem } from '../lib/toast.ts';

export function ToastHost() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    return subscribeToasts((incoming) => {
      setToasts((prev) => [...prev.slice(-3), incoming]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== incoming.id));
      }, incoming.type === 'error' ? 7000 : 3800);
    });
  }, []);

  if (toasts.length === 0) return null;

  return (
    <div
      className="no-print fixed bottom-4 right-4 z-[60] flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)]"
      aria-live="polite"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role={toast.type === 'error' ? 'alert' : 'status'}
          className={`rounded-xl border px-4 py-3 shadow-sm flex items-start gap-2.5 text-xs ${
            toast.type === 'error'
              ? 'border-[#FECACA] dark:border-[#7F1D1D] bg-[#FEF2F2] dark:bg-[#2A1515] text-[#B91C1C] dark:text-[#FCA5A5]'
              : toast.type === 'success'
                ? 'border-[#CCFBF1] dark:border-[#134E4A] bg-[#F0FDFA] dark:bg-[#0D2624] text-[#0F766E] dark:text-[#5EEAD4]'
                : 'border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] text-[#111827] dark:text-[#F0F3F6]'
          }`}
        >
          {toast.type === 'error' ? (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          ) : toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <Info className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span className="flex-1 leading-snug">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
            aria-label="Dismiss notification"
            className="opacity-70 hover:opacity-100 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
