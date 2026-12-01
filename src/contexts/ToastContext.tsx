import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { cn } from '@/lib/utils';

type ToastType = 'success' | 'error' | 'info' | 'warning';

interface Toast {
  id: number;
  type: ToastType;
  message: string;
}

interface ConfirmOptions {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}

interface ToastContextValue {
  toast: (message: string, type?: ToastType) => void;
  success: (message: string) => void;
  error: (message: string) => void;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

const ToastContext = createContext<ToastContextValue | null>(null);

let toastId = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [confirmOptions, setConfirmOptions] = useState<ConfirmOptions | null>(null);
  const [confirmResolver, setConfirmResolver] = useState<((value: boolean) => void) | null>(null);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback((message: string, type: ToastType = 'info') => {
    const id = ++toastId;
    setToasts((current) => [...current, { id, message, type }]);
    window.setTimeout(() => dismiss(id), 5000);
  }, [dismiss]);

  const confirm = useCallback((options: ConfirmOptions) => {
    setConfirmOptions(options);
    return new Promise<boolean>((resolve) => setConfirmResolver(() => resolve));
  }, []);

  const resolveConfirm = (value: boolean) => {
    confirmResolver?.(value);
    setConfirmResolver(null);
    setConfirmOptions(null);
  };

  const value = useMemo<ToastContextValue>(() => ({
    toast,
    success: (message) => toast(message, 'success'),
    error: (message) => toast(message, 'error'),
    confirm,
  }), [toast, confirm]);

  const icons = { success: CheckCircle2, error: XCircle, info: Info, warning: AlertTriangle };
  const styles: Record<ToastType, string> = {
    success: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    error: 'border-rose-200 bg-rose-50 text-rose-800',
    info: 'border-sky-200 bg-sky-50 text-sky-800',
    warning: 'border-amber-200 bg-amber-50 text-amber-800',
  };

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="fixed bottom-4 right-4 z-[100] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2">
        {toasts.map((item) => {
          const Icon = icons[item.type];
          return (
            <div key={item.id} className={cn('flex items-start gap-3 rounded-xl border p-3.5 shadow-lg animate-fade-in', styles[item.type])}>
              <Icon className="mt-0.5 h-5 w-5 shrink-0" />
              <p className="flex-1 text-sm font-medium leading-5">{item.message}</p>
              <button onClick={() => dismiss(item.id)} aria-label="Cerrar" className="rounded p-0.5 opacity-70 hover:opacity-100">
                <X className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
      {confirmOptions && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-ink-950/60 p-4 backdrop-blur-sm" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl animate-fade-in">
            <div className={cn('mb-4 flex h-11 w-11 items-center justify-center rounded-xl', confirmOptions.destructive ? 'bg-rose-100 text-rose-600' : 'bg-brand-100 text-brand-600')}>
              <AlertTriangle className="h-5 w-5" />
            </div>
            <h3 className="text-lg font-semibold text-ink-900">{confirmOptions.title}</h3>
            {confirmOptions.description && <p className="mt-2 text-sm text-ink-500">{confirmOptions.description}</p>}
            <div className="mt-6 flex justify-end gap-2">
              <button className="btn-secondary" onClick={() => resolveConfirm(false)}>{confirmOptions.cancelLabel ?? 'Cancelar'}</button>
              <button className={cn('btn', confirmOptions.destructive ? 'bg-rose-600 hover:bg-rose-700' : 'btn-primary')} onClick={() => resolveConfirm(true)}>
                {confirmOptions.confirmLabel ?? 'Confirmar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast debe usarse dentro de ToastProvider');
  return context;
}
