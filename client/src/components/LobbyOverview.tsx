import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  FastForward,
  Pause,
  Play,
} from 'lucide-react';
import { SEAT_BY_KEY, SEATS } from '../data/studioData';
import type { Job, JobStatus, RoleKey } from '../types/studio';
import {
  calculateProgressPercent,
  formatShortDateVi,
  type PipelineAnalytics,
  type StudioStats,
} from '../utils/studioLogic';
import { SlideDrawer } from './SlideDrawer';
import { StatusBadge } from './StatusBadge';

interface LobbyOverviewProps {
  stats: StudioStats;
  analytics: PipelineAnalytics;
  runningJobs: Job[];
  queuedJobs: Job[];
  isAutoPilotActive: boolean;
  onToggleAutoPilot: () => void;
  onRunSingleAutoPilotStep: () => void;
  onSelectStatusFilter: (status: JobStatus) => void;
  onSelectSeatFilter?: (roleKey: RoleKey) => void;
}

const PIPELINE_STATION_ORDER: RoleKey[] = [
  'bien-kich',
  'bien-kich-2',
  'kiem-duyet',
  'san-xuat',
  'san-xuat-2',
  'san-xuat-3',
  'kiem-chung',
  'phan-xu',
];

export function LobbyOverview({
  stats,
  analytics,
  runningJobs,
  queuedJobs,
  isAutoPilotActive,
  onToggleAutoPilot,
  onRunSingleAutoPilotStep,
  onSelectStatusFilter,
  onSelectSeatFilter,
}: LobbyOverviewProps) {
  const [isAnalyticsOpen, setIsAnalyticsOpen] = useState(false);

  const statTiles: {
    status: JobStatus;
    testId: string;
    label: string;
    count: number;
    valueClass: string;
  }[] = [
    {
      status: 'running',
      testId: 'kpi-running',
      label: 'Đang chạy',
      count: stats.running,
      valueClass: 'text-emerald-700 dark:text-emerald-400',
    },
    {
      status: 'waiting_user',
      testId: 'kpi-waiting',
      label: 'Chờ duyệt',
      count: stats.waitingUser,
      valueClass: 'text-amber-700 dark:text-amber-300',
    },
    {
      status: 'paused_for_input',
      testId: 'kpi-paused',
      label: 'Chờ trả lời',
      count: stats.pausedForInput,
      valueClass: 'text-orange-700 dark:text-orange-300',
    },
    {
      status: 'waiting_qa',
      testId: 'kpi-waiting-qa',
      label: 'Kiểm chứng',
      count: stats.waitingQa,
      valueClass: 'text-purple-700 dark:text-purple-300',
    },
    {
      status: 'queued',
      testId: 'kpi-queued',
      label: 'Xếp hàng',
      count: stats.queued,
      valueClass: 'text-sky-700 dark:text-sky-300',
    },
    {
      status: 'done',
      testId: 'kpi-done',
      label: 'Đã xong',
      count: stats.done,
      valueClass: 'text-slate-800 dark:text-slate-200',
    },
  ];

  const activePipelineJobs = [...runningJobs, ...queuedJobs];

  return (
    <>
      <section
        id="khu-a"
        aria-label="Tổng quan dây chuyền sản xuất"
        className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-col divide-y divide-slate-200 lg:flex-row lg:items-center lg:justify-between lg:divide-x lg:divide-y-0 dark:divide-slate-800">
          {/* Compact 6-State Counter Strip */}
          <div className="grid flex-1 grid-cols-3 divide-x divide-y divide-slate-100 sm:grid-cols-6 sm:divide-y-0 dark:divide-slate-800">
            {statTiles.map((tile) => (
              <button
                key={tile.status}
                type="button"
                onClick={() => onSelectStatusFilter(tile.status)}
                data-testid={tile.testId}
                className="flex flex-col justify-center px-3.5 py-3 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50"
              >
                <span className="text-[11px] font-medium text-slate-500 truncate dark:text-slate-400">
                  {tile.label}
                </span>
                <span
                  className={`mt-0.5 font-mono text-xl font-bold tabular-nums ${tile.valueClass}`}
                >
                  {tile.count}
                </span>
              </button>
            ))}
          </div>

          {/* Slim Auto-Pilot + Analytics Drawer Trigger */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 lg:justify-end">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onRunSingleAutoPilotStep}
                data-testid="btn-step-autopilot"
                title="Đẩy tiến độ thêm 1 nhịp"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 whitespace-nowrap transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <FastForward className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Chạy 1 nhịp</span>
              </button>

              <button
                type="button"
                onClick={onToggleAutoPilot}
                data-testid="btn-toggle-autopilot"
                aria-pressed={isAutoPilotActive}
                className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  isAutoPilotActive
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {isAutoPilotActive ? (
                  <>
                    <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Auto-Pilot</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Auto-Pilot</span>
                  </>
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={() => setIsAnalyticsOpen(true)}
              data-testid="btn-open-pipeline-drawer"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 text-xs font-semibold text-slate-700 whitespace-nowrap transition-colors hover:bg-slate-200/80 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Dây chuyền ({analytics.overallCompletionPercent}%)</span>
            </button>
          </div>
        </div>
      </section>

      {/* Pipeline Topology & Active Queue Slide-Over Drawer */}
      <SlideDrawer
        isOpen={isAnalyticsOpen}
        onClose={() => setIsAnalyticsOpen(false)}
        title="Phân tích dây chuyền sản xuất"
        subtitle={`Hoàn thành ${analytics.overallCompletionPercent}% · Chuẩn QA ${analytics.qaCompliancePercent}% · ~${analytics.estimatedNarrationMinutes} phút thu âm`}
        testId="pipeline-analytics-drawer"
      >
        <div className="space-y-6">
          {/* Bottleneck Notice */}
          {analytics.bottleneckReason && (
            <div
              data-testid="pipeline-bottleneck-banner"
              className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-200"
            >
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
                aria-hidden="true"
              />
              <div>
                <p className="font-semibold">Điểm nghẽn hiện tại</p>
                <p className="mt-0.5 leading-relaxed opacity-90">
                  {analytics.bottleneckReason}
                </p>
              </div>
            </div>
          )}

          {/* 5 AI Seat Workloads */}
          <div className="space-y-2.5" data-testid="pipeline-topology-bar">
            <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide dark:text-slate-400">
              Tải công việc theo 9 ghế
            </h3>
            <div className="space-y-2">
              {PIPELINE_STATION_ORDER.map((roleKey, idx) => {
                const seat =
                  SEAT_BY_KEY[roleKey] ??
                  SEATS.find((s) => s.roleKey === roleKey)!;
                const load = analytics.seatWorkloads[roleKey];
                const isBottleneck = analytics.bottleneckRoleKey === roleKey;

                return (
                  <button
                    key={roleKey}
                    type="button"
                    data-testid={`topology-node-${roleKey}`}
                    onClick={() => {
                      onSelectSeatFilter?.(roleKey);
                      setIsAnalyticsOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-left transition-colors ${
                      seat.standby
                        ? 'border-slate-200 bg-slate-50/70 opacity-75 dark:border-slate-800 dark:bg-slate-900/50'
                        : isBottleneck
                          ? 'border-amber-300 bg-amber-50/40 hover:bg-amber-50 dark:border-amber-800 dark:bg-amber-950/20'
                          : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {idx + 1}. {seat.name}
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                        Chạy: {load.activeCount} · Chờ:{' '}
                        {load.queuedCount + load.waitingCount} · Xong:{' '}
                        {load.doneCount}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums dark:text-slate-300">
                        {seat.standby ? 'Khóa' : `${load.utilizationPercent}%`}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Running & Queued Pipeline */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide dark:text-slate-400">
                Đang chạy &amp; Xếp hàng
              </h3>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                {activePipelineJobs.length} việc
              </span>
            </div>

            {activePipelineJobs.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                Hiện không có việc nào đang chạy hoặc xếp hàng.
              </p>
            ) : (
              <div className="space-y-2.5">
                {activePipelineJobs.map((job) => {
                  const seat = SEAT_BY_KEY[job.roleKey];
                  const percent = calculateProgressPercent(job);
                  return (
                    <div
                      key={job.id}
                      className="space-y-2 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <StatusBadge variant={job.status} />
                        <span className="text-slate-400 tabular-nums">
                          {formatShortDateVi(job.updatedAt)}
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {job.title}
                      </p>
                      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                        <span>{seat?.name ?? job.roleKey}</span>
                        <span className="font-mono tabular-nums">
                          {percent !== null
                            ? `${job.progressDone}/${job.progressTotal} (${percent}%)`
                            : 'Đang xử lý'}
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          className={`h-full rounded-full ${
                            job.status === 'queued'
                              ? 'bg-sky-500'
                              : 'bg-emerald-600'
                          }`}
                          style={{
                            width: `${percent !== null ? percent : job.status === 'queued' ? 8 : 38}%`,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </SlideDrawer>
    </>
  );
}
