import { useCallback, useEffect, useRef, useState } from 'react';
import { Activity, AlertTriangle, CalendarClock, Clock } from 'lucide-react';
import type { ResourceHealthStatus, ResourceProvider } from '../types/studio';
import {
  computeDaysUntilExpiry,
  formatDateOnlyVi,
  formatShortDateVi,
} from '../utils/studioLogic';

type ResourceFilter = 'all' | 'healthy' | 'expiring_soon';

/** 60-minute automated health check interval in milliseconds */
export const AUTO_HEALTH_REFRESH_INTERVAL_MS = 60 * 60 * 1000;

interface ResourceRoomProps {
  resources: ResourceProvider[];
  onCheckResourceHealth: (options?: { silent?: boolean }) => Promise<void>;
  lastSyncAt?: string;
  autoRefreshIntervalMs?: number;
}

const HEALTH_DOT: Record<
  ResourceHealthStatus,
  { dotClass: string; textClass: string; label: string }
> = {
  healthy: {
    dotClass: 'bg-emerald-500',
    textClass: 'text-emerald-700 dark:text-emerald-400',
    label: 'Khỏe mạnh',
  },
  warning: {
    dotClass: 'bg-amber-500',
    textClass: 'text-amber-800 dark:text-amber-300',
    label: 'Cảnh báo',
  },
  expired: {
    dotClass: 'bg-red-500',
    textClass: 'text-red-700 dark:text-red-400',
    label: 'Hết hạn',
  },
};

export function ResourceRoom({
  resources,
  onCheckResourceHealth,
  lastSyncAt,
  autoRefreshIntervalMs = AUTO_HEALTH_REFRESH_INTERVAL_MS,
}: ResourceRoomProps) {
  const [filter, setFilter] = useState<ResourceFilter>('all');
  const [isChecking, setIsChecking] = useState(false);
  const [internalSyncAt, setInternalSyncAt] = useState<string>(() =>
    new Date().toISOString()
  );

  const onCheckRef = useRef(onCheckResourceHealth);
  useEffect(() => {
    onCheckRef.current = onCheckResourceHealth;
  }, [onCheckResourceHealth]);

  const runHealthRefresh = useCallback(async (silent: boolean) => {
    setIsChecking(true);
    try {
      await onCheckRef.current({ silent });
      setInternalSyncAt(new Date().toISOString());
    } finally {
      setIsChecking(false);
    }
  }, []);

  // Keep automated 60-minute timer active when mounted as standalone or inside drawer
  useEffect(() => {
    const intervalId = window.setInterval(() => {
      void runHealthRefresh(true);
    }, autoRefreshIntervalMs);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [autoRefreshIntervalMs, runHealthRefresh]);

  const handleManualCheckHealth = async () => {
    await runHealthRefresh(false);
  };

  const isExpiringWithin14Days = (res: ResourceProvider) => {
    const days = computeDaysUntilExpiry(res.expiresAt);
    return days !== null && days < 14;
  };

  const filteredResources = resources.filter((item) => {
    if (filter === 'all') return true;
    if (filter === 'healthy') return item.healthStatus === 'healthy';
    return isExpiringWithin14Days(item) || item.healthStatus !== 'healthy';
  });

  const expiringSoonCount = resources.filter(isExpiringWithin14Days).length;
  const effectiveSyncAt = lastSyncAt ?? internalSyncAt;

  const tabs: { id: ResourceFilter; label: string; count: number }[] = [
    { id: 'all', label: 'Tất cả', count: resources.length },
    {
      id: 'healthy',
      label: 'Khỏe mạnh',
      count: resources.filter((r) => r.healthStatus === 'healthy').length,
    },
    {
      id: 'expiring_soon',
      label: 'Cảnh báo',
      count: resources.filter(
        (r) => isExpiringWithin14Days(r) || r.healthStatus !== 'healthy'
      ).length,
    },
  ];

  return (
    <div id="khu-e" className="space-y-4">
      {/* Compact Status + Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          data-testid="resource-auto-refresh-badge"
          className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400"
        >
          <Clock className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          <span>Tự động kiểm tra mỗi 60 phút · {formatShortDateVi(effectiveSyncAt)}</span>
        </div>

        <button
          type="button"
          disabled={isChecking}
          onClick={() => void handleManualCheckHealth()}
          data-action="checkResourceHealth"
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#162d4b] disabled:opacity-60 dark:bg-sky-600 dark:hover:bg-sky-500"
        >
          <Activity
            className={`h-3.5 w-3.5 ${isChecking ? 'animate-pulse' : ''}`}
            aria-hidden="true"
          />
          <span>Kiểm tra nguồn AI</span>
        </button>
      </div>

      {/* Warning Summary + Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Lọc danh mục nguồn AI"
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-800 dark:bg-slate-950"
        >
          {tabs.map((tab) => {
            const selected = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setFilter(tab.id)}
                className={`h-7 rounded-md px-2.5 text-xs font-medium transition-colors ${
                  selected
                    ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}{' '}
                <span className="font-mono opacity-75">({tab.count})</span>
              </button>
            );
          })}
        </div>

        {expiringSoonCount > 0 && (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-800 dark:text-amber-300">
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{expiringSoonCount} nguồn &lt; 14 ngày</span>
          </span>
        )}
      </div>

      {/* Clean Single-Column Directory (vaultSecretRef strictly omitted) */}
      <div
        data-testid="resource-grid"
        className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800"
      >
        {filteredResources.map((resource) => {
          const healthMeta = HEALTH_DOT[resource.healthStatus];
          const daysLeft = computeDaysUntilExpiry(resource.expiresAt);
          const isUnder14Days = daysLeft !== null && daysLeft < 14;

          return (
            <article
              key={resource.id}
              data-testid={`resource-card-${resource.id}`}
              className={`space-y-1.5 px-4 py-3 ${
                isUnder14Days
                  ? 'bg-amber-50/35 dark:bg-amber-950/15'
                  : 'bg-white dark:bg-slate-900'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    data-testid={`health-dot-${resource.id}`}
                    className={`h-2 w-2 shrink-0 rounded-full ${healthMeta.dotClass}`}
                  />
                  <h3 className="truncate text-xs font-semibold text-slate-900 sm:text-sm dark:text-slate-50">
                    {resource.name}
                  </h3>
                </div>
                <span
                  className={`shrink-0 text-[11px] font-semibold ${healthMeta.textClass}`}
                >
                  {healthMeta.label}
                </span>
              </div>

              {isUnder14Days && (
                <div
                  data-testid={`expiry-warning-${resource.id}`}
                  className="flex items-center gap-1.5 text-xs font-medium text-red-700 dark:text-red-300"
                >
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    Còn {daysLeft} ngày · Hết hạn {formatDateOnlyVi(resource.expiresAt)}
                  </span>
                </div>
              )}

              <p className="text-xs text-slate-600 dark:text-slate-300">
                {resource.quotaSummary}
              </p>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <span className="truncate">{resource.warningNote}</span>
                <span className="inline-flex shrink-0 items-center gap-1 tabular-nums">
                  <CalendarClock className="h-3 w-3" aria-hidden="true" />
                  <span>{formatDateOnlyVi(resource.expiresAt)}</span>
                </span>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
