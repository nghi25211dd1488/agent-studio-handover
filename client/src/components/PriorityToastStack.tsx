import {
  AlertOctagon,
  ArrowRight,
  BellRing,
  CheckCircle2,
  Info,
  X,
} from 'lucide-react';
import type {
  PriorityToast,
  ToastActionLink,
  ToastPriority,
} from '../utils/toastNotifications';

interface PriorityToastStackProps {
  toasts: PriorityToast[];
  onDismiss: (id: string) => void;
  onClearAll: () => void;
  onPauseChange: (paused: boolean) => void;
  onTriggerAction: (action: ToastActionLink, toastId: string) => void;
}

const PRIORITY_STYLES: Record<
  ToastPriority,
  {
    label: string;
    container: string;
    rail: string;
    badge: string;
    iconClass: string;
    actionBtn: string;
    Icon: typeof AlertOctagon;
  }
> = {
  critical: {
    label: 'LỖI NGHIÊM TRỌNG',
    container:
      'border-rose-300 bg-white/95 text-slate-900 shadow-lg dark:border-rose-800/90 dark:bg-slate-900/95 dark:text-slate-100',
    rail: 'bg-rose-600 dark:bg-rose-500',
    badge:
      'text-rose-700 dark:text-rose-300',
    iconClass: 'text-rose-600 dark:text-rose-400',
    actionBtn:
      'border-rose-200 bg-rose-50 text-rose-900 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200 dark:hover:bg-rose-900/60',
    Icon: AlertOctagon,
  },
  urgent: {
    label: 'KHẨN CẤP',
    container:
      'border-amber-300 bg-white/95 text-slate-900 shadow-lg dark:border-amber-800/90 dark:bg-slate-900/95 dark:text-slate-100',
    rail: 'bg-amber-500 dark:bg-amber-400',
    badge: 'text-amber-800 dark:text-amber-300',
    iconClass: 'text-amber-600 dark:text-amber-400',
    actionBtn:
      'border-amber-300 bg-amber-50 text-amber-950 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200 dark:hover:bg-amber-900/60',
    Icon: BellRing,
  },
  success: {
    label: 'HOÀN TẤT',
    container:
      'border-emerald-300 bg-white/95 text-slate-900 shadow-lg dark:border-emerald-800/90 dark:bg-slate-900/95 dark:text-slate-100',
    rail: 'bg-emerald-600 dark:bg-emerald-500',
    badge: 'text-emerald-800 dark:text-emerald-300',
    iconClass: 'text-emerald-600 dark:text-emerald-400',
    actionBtn:
      'border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200 dark:hover:bg-emerald-900/60',
    Icon: CheckCircle2,
  },
  info: {
    label: 'THÔNG TIN',
    container:
      'border-slate-200 bg-white/95 text-slate-900 shadow-md dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-100',
    rail: 'bg-[#1E3A5F] dark:bg-sky-500',
    badge: 'text-[#1E3A5F] dark:text-sky-400',
    iconClass: 'text-[#1E3A5F] dark:text-sky-400',
    actionBtn:
      'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700',
    Icon: Info,
  },
};

export function PriorityToastStack({
  toasts,
  onDismiss,
  onClearAll,
  onPauseChange,
  onTriggerAction,
}: PriorityToastStackProps) {
  if (toasts.length === 0) return null;

  return (
    <section
      aria-label="Thông báo đẩy ưu tiên"
      data-testid="priority-toast-stack"
      onMouseEnter={() => onPauseChange(true)}
      onMouseLeave={() => onPauseChange(false)}
      className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2"
    >
      {toasts.length >= 2 && (
        <div className="pointer-events-auto flex items-center justify-between rounded-lg border border-slate-200 bg-white/95 px-3 py-1.5 text-[11px] shadow-xs backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95">
          <span className="font-semibold text-slate-600 tabular-nums dark:text-slate-300">
            Thông báo ưu tiên ({toasts.length})
          </span>
          <button
            type="button"
            data-testid="btn-clear-all-toasts"
            onClick={onClearAll}
            className="font-semibold text-slate-500 transition-colors hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
          >
            Đóng tất cả
          </button>
        </div>
      )}

      {toasts.map((toast) => {
        const style = PRIORITY_STYLES[toast.priority];
        const Icon = style.Icon;
        const isAssertive =
          toast.priority === 'critical' || toast.priority === 'urgent';

        return (
          <div
            key={toast.id}
            role={isAssertive ? 'alert' : 'status'}
            aria-live={isAssertive ? 'assertive' : 'polite'}
            data-testid={`toast-item-${toast.priority}`}
            data-toast-category={toast.category}
            className={`pointer-events-auto relative overflow-hidden rounded-xl border backdrop-blur-md transition-all ${style.container}`}
          >
            {/* Left Priority Accent Rail */}
            <span
              aria-hidden="true"
              className={`absolute top-0 bottom-0 left-0 w-1 ${style.rail}`}
            />

            <div className="flex items-start gap-2.5 py-2.5 pr-2.5 pl-3.5">
              <Icon
                className={`mt-0.5 h-4 w-4 shrink-0 ${style.iconClass}`}
                aria-hidden="true"
              />

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span
                      className={`font-mono text-[10px] font-bold tracking-wide uppercase ${style.badge}`}
                    >
                      {style.label}
                    </span>
                    {toast.occurrences > 1 && (
                      <span className="font-mono text-[10px] font-semibold text-slate-400 tabular-nums">
                        ×{toast.occurrences}
                      </span>
                    )}
                    {toast.autoDismissMs == null && (
                      <span
                        className={`font-mono text-[10px] ${
                          toast.priority === 'urgent'
                            ? 'text-amber-700/80 dark:text-amber-400/80'
                            : 'text-rose-600/80 dark:text-rose-400/80'
                        }`}
                      >
                        {toast.priority === 'urgent' ? '· Chờ chốt' : '· Ghim'}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onDismiss(toast.id)}
                    data-testid={`btn-dismiss-toast-${toast.id}`}
                    aria-label="Đóng thông báo"
                    className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>

                <p className="mt-0.5 text-xs font-bold leading-snug text-slate-900 dark:text-slate-50">
                  {toast.title}
                </p>

                <p className="mt-0.5 line-clamp-3 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                  {toast.message}
                </p>

                {(toast.meta || toast.action) && (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    {toast.meta ? (
                      <span className="font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                        {toast.meta}
                      </span>
                    ) : (
                      <span />
                    )}

                    {toast.action && (
                      <button
                        type="button"
                        data-testid={`btn-toast-action-${toast.category}`}
                        onClick={() => onTriggerAction(toast.action!, toast.id)}
                        className={`inline-flex h-6 items-center gap-1 rounded-md border px-2 text-[11px] font-semibold whitespace-nowrap transition-colors ${style.actionBtn}`}
                      >
                        <span>{toast.action.label}</span>
                        <ArrowRight className="h-3 w-3" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </section>
  );
}
