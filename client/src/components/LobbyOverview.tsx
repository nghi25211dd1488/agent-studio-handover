import { lazy, Suspense, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Cpu,
  FastForward,
  Film,
  Gauge,
  Layers,
  Pause,
  Play,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Zap,
} from 'lucide-react';
import type {
  BackendEngineMetrics,
  RenderSpeedProfile,
} from '../api/studioActions';
import { SEAT_BY_KEY, SEATS } from '../data/studioData';
import type { DepartmentKey } from '../scene/officeLayout';
import type { Job, JobStatus, RoleKey } from '../types/studio';
import {
  calculateProgressPercent,
  formatShortDateVi,
  type PipelineAnalytics,
  type StudioStats,
} from '../utils/studioLogic';
import type {
  AutomationLogEntry,
  AutomationLogKind,
  AutomationPolicy,
  ClosedLoopFlowSummary,
} from '../utils/workflowEngine';
const RenderSpeedChartPanel = lazy(() =>
  import('./RenderSpeedChartPanel').then((m) => ({
    default: m.RenderSpeedChartPanel,
  }))
);
import { SlideDrawer } from './SlideDrawer';
import { StatusBadge } from './StatusBadge';

interface LobbyOverviewProps {
  stats: StudioStats;
  analytics: PipelineAnalytics;
  flowSummary: ClosedLoopFlowSummary;
  runningJobs: Job[];
  queuedJobs: Job[];
  isAutoPilotActive: boolean;
  isRunningCycle: boolean;
  isAuditingQa: boolean;
  renderProfile: RenderSpeedProfile;
  backendMetrics: BackendEngineMetrics | null;
  automationPolicy: AutomationPolicy;
  automationLog: AutomationLogEntry[];
  onChangeAutomationPolicy: (patch: Partial<AutomationPolicy>) => void;
  onChangeRenderProfile: (profile: RenderSpeedProfile) => void;
  onRunPrecisionAudit: () => void;
  onToggleAutoPilot: () => void;
  onRunSingleAutoPilotStep: () => void;
  onRunSmartBatchCycle: () => void;
  onSelectStatusFilter: (status: JobStatus) => void;
  onSelectSeatFilter?: (roleKey: RoleKey) => void;
  onOpenVault?: () => void;
  isDark?: boolean;
}

const PIPELINE_STATION_ORDER: RoleKey[] = [
  'bien-kich',
  'bien-kich-2',
  'kiem-duyet',
  'san-xuat',
  'san-xuat-2',
  'san-xuat-3',
  'kiem-chung',
  'bien-tap',
  'phan-xu',
];

const DEPT_DOT_CLASSES: Record<DepartmentKey, string> = {
  writing: 'bg-sky-600 dark:bg-sky-400',
  qa: 'bg-indigo-600 dark:bg-indigo-400',
  production: 'bg-emerald-600 dark:bg-emerald-400',
  executive: 'bg-amber-600 dark:bg-amber-400',
};

const LOG_BADGE_CLASSES: Record<AutomationLogKind, string> = {
  complete_and_register_video:
    'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  jev_auto_approve:
    'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200',
  submit_completed_job:
    'border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300',
  start_idle_lane_job:
    'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
  bump_running_job:
    'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
  promote_dispatch:
    'border-teal-200 bg-teal-50 text-teal-800 dark:border-teal-800 dark:bg-teal-950/60 dark:text-teal-300',
  precision_audit:
    'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-200',
  turbo_render_step:
    'border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-700 dark:bg-sky-950/70 dark:text-sky-200',
  qa_blocked:
    'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-700 dark:bg-rose-950/70 dark:text-rose-200',
  auto_revise_round_1:
    'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-700 dark:bg-amber-950/70 dark:text-amber-200',
  self_heal_recovery:
    'border-teal-300 bg-teal-50 text-teal-900 dark:border-teal-700 dark:bg-teal-950/70 dark:text-teal-200',
};

const RENDER_PROFILE_OPTIONS: Array<{
  id: RenderSpeedProfile;
  label: string;
  hint: string;
}> = [
  { id: 'standard', label: 'Chuẩn 1×', hint: 'Tuần tự cơ bản' },
  {
    id: 'turbo_parallel',
    label: 'Turbo 3 làn',
    hint: '4× TTS + FFmpeg stream-copy',
  },
  {
    id: 'precision_max',
    label: 'Siêu chính xác',
    hint: 'Khóa kiểm định nội dung ≥90đ',
  },
];

export function LobbyOverview({
  stats,
  analytics,
  flowSummary,
  runningJobs,
  queuedJobs,
  isAutoPilotActive,
  isRunningCycle,
  isAuditingQa,
  renderProfile,
  backendMetrics,
  automationPolicy,
  automationLog,
  onChangeAutomationPolicy,
  onChangeRenderProfile,
  onRunPrecisionAudit,
  onToggleAutoPilot,
  onRunSingleAutoPilotStep,
  onRunSmartBatchCycle,
  onSelectStatusFilter,
  onSelectSeatFilter,
  onOpenVault,
  isDark = false,
}: LobbyOverviewProps) {
  const [isAnalyticsOpen, setIsAnalyticsOpen] = useState(false);
  const [mountCharts, setMountCharts] = useState(false);

  // Hydrate heavy Recharts bundle strictly after first paint so DOMContentLoaded & load stay sub-0.5s
  useEffect(() => {
    let cancelled = false;
    const activate = () => {
      if (!cancelled) setMountCharts(true);
    };
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(activate, { timeout: 350 });
      return () => {
        cancelled = true;
        w.cancelIdleCallback?.(id);
      };
    }
    const timer = window.setTimeout(activate, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  const displayedLogs: AutomationLogEntry[] =
    automationLog.length > 0
      ? automationLog
      : (backendMetrics?.recentLogs ?? []).map((entry) => ({
          id: entry.id,
          timestamp: entry.timestamp,
          kind: (entry.actionKind in LOG_BADGE_CLASSES
            ? entry.actionKind
            : 'bump_running_job') as AutomationLogKind,
          badge: entry.badge,
          summary: entry.summary,
          auditScore: entry.auditScore,
          durationMs: entry.durationMs,
        }));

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

  const policyToggles: {
    key: keyof Omit<AutomationPolicy, 'tickIntervalSec'>;
    label: string;
    desc: string;
  }[] = [
    {
      key: 'autoBalanceLanes',
      label: 'Tự cân bằng làn song song (2 Biên kịch · 3 Sản xuất)',
      desc: 'Tự động rút tập kế tiếp từ hàng đợi khi bất kỳ ghế nào rảnh.',
    },
    {
      key: 'autoSubmitCompleted',
      label: 'Tự động trình duyệt & chọn làn tối ưu khi đạt 100%',
      desc: 'Định tuyến sang làn Sản xuất ít tải nhất và ghi phán quyết mở đầu.',
    },
    {
      key: 'jevAutoApproveSafe',
      label: 'Người Phán Xử Jev tự duyệt khi đạt 4/4 luật cứng QA',
      desc: 'Tự động bàn giao các thẻ sạch QA; thẻ vi phạm hoặc có câu hỏi mở luôn giữ lại.',
    },
    {
      key: 'autoRegisterCompletedVideo',
      label: 'Tự động nạp Kho Video khi Kiểm chứng hoàn tất',
      desc: 'Đóng thẻ QA và gọi registerVideo (idempotent theo số tập).',
    },
    {
      key: 'autoPromoteDispatches',
      label: 'Tự động nâng Brief hàng chờ khi ghế dưới 2 việc',
      desc: 'Chuyển brief mới từ Quầy tiếp nhận vào hàng đợi thi công.',
    },
  ];

  return (
    <>
      <section
        id="khu-a"
        aria-label="Tổng quan dây chuyền sản xuất và điều phối tự động hóa"
        className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
      >
        {/* Top Row: 6 KPI Tiles + Automation Engine Controls */}
        <div className="flex flex-col divide-y divide-slate-200 xl:flex-row xl:items-center xl:justify-between xl:divide-x xl:divide-y-0 dark:divide-slate-800">
          <div className="grid flex-1 grid-cols-3 divide-x divide-y divide-slate-100 sm:grid-cols-6 sm:divide-y-0 dark:divide-slate-800">
            {statTiles.map((tile) => (
              <button
                key={tile.status}
                type="button"
                onClick={() => onSelectStatusFilter(tile.status)}
                data-testid={tile.testId}
                className="flex flex-col justify-center px-2.5 py-2.5 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50"
              >
                <span className="text-[11px] font-medium whitespace-nowrap text-slate-500 dark:text-slate-400">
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

          <div className="flex shrink-0 flex-wrap items-center justify-between gap-1.5 px-3 py-2.5 xl:justify-end">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={isAuditingQa}
                onClick={onRunPrecisionAudit}
                data-testid="btn-run-precision-audit"
                title="Quét kiểm định 6 chiều nội dung & 4 luật cứng QA ngay trên Server"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 text-xs font-semibold text-emerald-900 whitespace-nowrap transition-colors hover:bg-emerald-100/80 disabled:opacity-50 dark:border-emerald-800/80 dark:bg-emerald-950/40 dark:text-emerald-200 dark:hover:bg-emerald-900/50"
              >
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isAuditingQa ? 'Đang quét...' : 'Kiểm định QA'}</span>
              </button>

              <button
                type="button"
                disabled={isRunningCycle}
                onClick={onRunSingleAutoPilotStep}
                data-testid="btn-step-autopilot"
                title="Thực thi 1 bước ưu tiên cao nhất trong luồng tự động hóa trên server"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 whitespace-nowrap transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <FastForward className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Chạy 1 nhịp</span>
              </button>

              <button
                type="button"
                disabled={isRunningCycle}
                onClick={onRunSmartBatchCycle}
                data-testid="btn-batch-cycle"
                title="Thực thi nguyên tử tối đa 6 làn song song kèm tự phục hồi lỗi & kiểm định Jev ≥ 0.85"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#1E3A5F] bg-[#1E3A5F] px-2.5 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-[#162d4b] disabled:opacity-50 dark:border-sky-500 dark:bg-sky-600 dark:hover:bg-sky-500"
              >
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isRunningCycle ? 'Đang xử lý...' : 'Sóng 6 làn'}</span>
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
                    <span>Auto-Pilot ({automationPolicy.tickIntervalSec}s)</span>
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
              <span>Luồng &amp; Backend ({analytics.overallCompletionPercent}%)</span>
            </button>
          </div>
        </div>

        {/* Bottom Row: Closed-Loop 4-Department Flow Strip -> Kho Video */}
        <div
          data-testid="closed-loop-flow-strip"
          className="space-y-2 border-t border-slate-200 bg-slate-50/70 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-950/40"
        >
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {flowSummary.stages.map((stage, idx) => (
              <div key={stage.key} className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  data-testid={`flow-stage-${stage.key}`}
                  onClick={() => setIsAnalyticsOpen(true)}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-left transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
                >
                  <span
                    aria-hidden="true"
                    className={`h-2 w-2 shrink-0 rounded-full ${DEPT_DOT_CLASSES[stage.key]}`}
                  />
                  <div className="leading-tight">
                    <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                      {stage.shortName}
                    </div>
                    <div className="font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                      {stage.key === 'executive'
                        ? `${stage.waitingCount} chờ duyệt`
                        : `${stage.activeLanes}/${stage.capacity} làn · ${stage.queuedCount} chờ`}
                    </div>
                  </div>
                </button>
                {idx < flowSummary.stages.length - 1 && (
                  <ArrowRight
                    className="h-3.5 w-3.5 shrink-0 text-slate-400"
                    aria-hidden="true"
                  />
                )}
              </div>
            ))}

            <ArrowRight
              className="h-3.5 w-3.5 shrink-0 text-slate-400"
              aria-hidden="true"
            />

            <button
              type="button"
              data-testid="flow-stage-vault"
              onClick={onOpenVault}
              className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-left transition-colors hover:bg-emerald-50 dark:border-emerald-800/70 dark:bg-emerald-950/40"
            >
              <Film
                className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400"
                aria-hidden="true"
              />
              <div className="leading-tight">
                <div className="text-[11px] font-semibold text-emerald-900 dark:text-emerald-200">
                  Kho Video
                </div>
                <div className="font-mono text-[10px] font-semibold text-emerald-700 tabular-nums dark:text-emerald-300">
                  {flowSummary.vaultCount}/{flowSummary.vaultTarget} tập
                </div>
              </div>
            </button>
          </div>

          {/* Live Next Planned Action Preview + Compact Backend Accuracy & Speed Readout */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300">
            <div
              data-testid="next-planned-action-preview"
              className="flex min-w-0 flex-1 items-center gap-1.5"
            >
              <Sparkles
                className="h-3.5 w-3.5 shrink-0 text-[#1E3A5F] dark:text-sky-400"
                aria-hidden="true"
              />
              <span className="truncate">
                {flowSummary.nextPlannedAction
                  ? `Tác vụ tự động kế tiếp: ${flowSummary.nextPlannedAction.reason}`
                  : 'Chu trình tự động ổn định — không còn tác vụ chờ xử lý.'}
              </span>
            </div>

            {backendMetrics && (
              <button
                type="button"
                onClick={() => setIsAnalyticsOpen(true)}
                data-testid="backend-inline-metrics"
                className="inline-flex max-w-full flex-wrap items-center gap-x-2 gap-y-1 text-left font-mono text-[11px] text-slate-600 tabular-nums transition-colors hover:text-[#1E3A5F] dark:text-slate-300 dark:hover:text-sky-300"
              >
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                  <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                  Nội dung {backendMetrics.contentAccuracyPercent}%
                </span>
                <span className="text-slate-300 dark:text-slate-700">·</span>
                <span className="inline-flex items-center gap-1 font-semibold text-[#1E3A5F] dark:text-sky-400">
                  <Zap className="h-3 w-3" aria-hidden="true" />
                  Dựng {backendMetrics.renderSpeed.speedupFactor}× (~
                  {backendMetrics.renderSpeed.optimizedMinPerEp}p/tập)
                </span>
                {backendMetrics.multiThreadHealth && (
                  <>
                    <span className="text-slate-300 dark:text-slate-700">·</span>
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      Jev {backendMetrics.multiThreadHealth.averageJevConfidence.toFixed(2)} ·{' '}
                      {backendMetrics.multiThreadHealth.healthyLaneCount}/6 làn khỏe
                    </span>
                  </>
                )}
              </button>
            )}
          </div>

          {/* Dedicated Auto-Revision (1-Round Limit) vs Manual Intervention Ratio Section */}
          <div
            data-testid="flow-auto-revision-section"
            className="flex flex-col gap-2 border-t border-slate-200/80 pt-2.5 lg:flex-row lg:items-center lg:justify-between dark:border-slate-800/80"
          >
            <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px]">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
                <RefreshCw
                  className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                  aria-hidden="true"
                />
                <span>Tự sửa 1 vòng vs Can thiệp thủ công</span>
              </span>

              <span
                aria-hidden="true"
                className="text-slate-300 dark:text-slate-700"
              >
                ·
              </span>

              <span
                data-testid="auto-revision-ratio-label"
                className="font-mono font-bold text-slate-900 tabular-nums dark:text-slate-100"
              >
                Tỷ lệ {flowSummary.autoRevisionSummary.ratioLabel}
              </span>

              <span
                aria-hidden="true"
                className="text-slate-300 dark:text-slate-700"
              >
                ·
              </span>

              <span
                data-testid="auto-revision-success-count"
                className="font-mono font-semibold text-emerald-700 tabular-nums dark:text-emerald-400"
              >
                Tự sửa đạt (≤{flowSummary.autoRevisionSummary.maxAutoRevisionRounds} vòng):{' '}
                {flowSummary.autoRevisionSummary.autoRevisedSuccessCount} (
                {flowSummary.autoRevisionSummary.autoRevisedPercent}%)
              </span>

              <span
                aria-hidden="true"
                className="text-slate-300 dark:text-slate-700"
              >
                ·
              </span>

              <span
                data-testid="manual-intervention-count"
                className="font-mono font-semibold text-amber-700 tabular-nums dark:text-amber-400"
              >
                Can thiệp thủ công (&gt;
                {flowSummary.autoRevisionSummary.maxAutoRevisionRounds} vòng / chặn QA):{' '}
                {flowSummary.autoRevisionSummary.manualInterventionCount} (
                {flowSummary.autoRevisionSummary.manualInterventionPercent}%)
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-3">
              {/* Dual-segment ratio progress bar */}
              <div
                data-testid="auto-revision-ratio-bar"
                role="img"
                aria-label={`Tự sửa thành công ${flowSummary.autoRevisionSummary.autoRevisedPercent}%, cần can thiệp thủ công ${flowSummary.autoRevisionSummary.manualInterventionPercent}%`}
                className="flex h-2 w-36 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
              >
                {flowSummary.autoRevisionSummary.totalEvaluatedCount > 0 ? (
                  <>
                    <div
                      className="h-full bg-emerald-600 transition-all dark:bg-emerald-500"
                      style={{
                        width: `${flowSummary.autoRevisionSummary.autoRevisedPercent}%`,
                      }}
                    />
                    <div
                      className="h-full bg-amber-500 transition-all dark:bg-amber-400"
                      style={{
                        width: `${flowSummary.autoRevisionSummary.manualInterventionPercent}%`,
                      }}
                    />
                  </>
                ) : (
                  <div className="h-full w-full bg-slate-300 dark:bg-slate-700" />
                )}
              </div>

              <button
                type="button"
                data-testid="btn-inspect-revision-flow"
                onClick={() => setIsAnalyticsOpen(true)}
                className="text-[11px] font-medium whitespace-nowrap text-[#1E3A5F] transition-colors hover:underline dark:text-sky-400"
              >
                Xem chi tiết QA
              </button>
            </div>
          </div>
        </div>

        {/* Real-Time Render Speed & 3-Mode Comparison Visualization (Idle-Hydrated Lazy Recharts) */}
        {mountCharts ? (
          <Suspense
            fallback={
              <div className="min-h-[290px] border-t border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <div className="h-5 w-48 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
                <div className="mt-4 h-48 animate-pulse rounded-lg bg-slate-50 dark:bg-slate-950/60" />
              </div>
            }
          >
            <RenderSpeedChartPanel
              renderProfile={renderProfile}
              backendMetrics={backendMetrics}
              activeProductionLanes={flowSummary.parallelProductionBusy}
              isDark={isDark}
              onChangeRenderProfile={onChangeRenderProfile}
            />
          </Suspense>
        ) : (
          <div
            data-testid="render-speed-chart-placeholder"
            className="min-h-[290px] border-t border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                Tốc độ dựng &amp; So sánh chế độ
              </span>
              <span className="font-mono tabular-nums">
                {backendMetrics?.renderSpeed.speedupFactor ?? 3.45}× (~
                {backendMetrics?.renderSpeed.optimizedMinPerEp ?? 5.4}p/tập)
              </span>
            </div>
            <div className="mt-4 h-48 rounded-lg bg-slate-50 dark:bg-slate-950/60" />
          </div>
        )}
      </section>

      {/* Pipeline Topology, Automation Policy & Live Execution Log Drawer */}
      <SlideDrawer
        isOpen={isAnalyticsOpen}
        onClose={() => setIsAnalyticsOpen(false)}
        title="Điều phối Luồng & Tự động hóa"
        subtitle={`Hoàn thành ${analytics.overallCompletionPercent}% · Chuẩn QA ${analytics.qaCompliancePercent}% · Sản xuất ${flowSummary.parallelProductionBusy}/3 làn · Biên kịch ${flowSummary.parallelWritingBusy}/2 làn`}
        testId="pipeline-analytics-drawer"
      >
        <div className="space-y-6">
          {/* Backend Precision Content QA & High-Speed Render Engine */}
          <div
            data-testid="backend-precision-panel"
            className="space-y-3.5 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/90"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Cpu
                  className="h-4 w-4 text-[#1E3A5F] dark:text-sky-400"
                  aria-hidden="true"
                />
                <h3 className="text-xs font-bold tracking-wide text-slate-900 uppercase dark:text-slate-100">
                  Động cơ Backend: Chính xác Nội dung &amp; Tăng tốc Dựng
                </h3>
              </div>

              <button
                type="button"
                disabled={isAuditingQa}
                onClick={onRunPrecisionAudit}
                data-testid="btn-drawer-run-audit"
                className="inline-flex h-7 items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-semibold text-emerald-900 transition-colors hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
              >
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isAuditingQa ? 'Đang kiểm định...' : 'Quét 6 chiều QA'}</span>
              </button>
            </div>

            {/* 3-Mode Render Speed Profile Switcher */}
            <div className="grid grid-cols-3 gap-1.5 rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-slate-800 dark:bg-slate-950">
              {RENDER_PROFILE_OPTIONS.map((opt) => {
                const active = renderProfile === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`render-profile-${opt.id}`}
                    onClick={() => onChangeRenderProfile(opt.id)}
                    className={`rounded-md px-2 py-1.5 text-left transition-colors ${
                      active
                        ? 'bg-[#1E3A5F] text-white shadow-xs dark:bg-sky-600'
                        : 'text-slate-700 hover:bg-white dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div className="text-[11px] font-semibold leading-tight">
                      {opt.label}
                    </div>
                    <div
                      className={`mt-0.5 truncate text-[10px] ${
                        active
                          ? 'text-sky-100'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {opt.hint}
                    </div>
                  </button>
                );
              })}
            </div>

            {backendMetrics && (
              <>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-950/60">
                    <div className="flex items-center gap-1 text-[10px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                      <ShieldCheck className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                      Chính xác nội dung
                    </div>
                    <div
                      data-testid="metric-content-accuracy"
                      className="mt-1 font-mono text-lg font-bold text-emerald-700 tabular-nums dark:text-emerald-400"
                    >
                      {backendMetrics.contentAccuracyPercent}%
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">
                      {backendMetrics.passedJobCount}/
                      {backendMetrics.auditedJobCount} thẻ đạt ·{' '}
                      {backendMetrics.blockedJobCount} bị chặn
                    </div>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-950/60">
                    <div className="flex items-center gap-1 text-[10px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                      <Gauge className="h-3 w-3 text-[#1E3A5F] dark:text-sky-400" />
                      Tốc độ dựng
                    </div>
                    <div
                      data-testid="metric-render-speedup"
                      className="mt-1 font-mono text-lg font-bold text-[#1E3A5F] tabular-nums dark:text-sky-400"
                    >
                      {backendMetrics.renderSpeed.speedupFactor}×
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">
                      {backendMetrics.renderSpeed.optimizedMinPerEp}p/tập (gốc{' '}
                      {backendMetrics.renderSpeed.baselineMinPerEp}p) · Tiết kiệm{' '}
                      {backendMetrics.renderSpeed.minutesSavedPer100Pack}p
                    </div>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-950/60">
                    <div className="flex items-center gap-1 text-[10px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                      <Zap className="h-3 w-3 text-amber-600 dark:text-amber-400" />
                      Khóa đồng thời
                    </div>
                    <div
                      data-testid="metric-mutex-safety"
                      className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums dark:text-slate-100"
                    >
                      {backendMetrics.duplicateCollisions === 0
                        ? '0 trùng làn'
                        : `${backendMetrics.duplicateCollisions} xung đột`}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">
                      Mutex {backendMetrics.mutexExecutions} lượt ·{' '}
                      {backendMetrics.lastCycleDurationMs}ms/chu kỳ
                    </div>
                  </div>
                </div>

                {/* Render Engine Pipeline Architecture Note */}
                <div className="rounded-lg border border-slate-200/80 bg-slate-50 px-3 py-2 text-[11px] leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-950/70 dark:text-slate-300">
                  <span className="font-semibold text-slate-800 dark:text-slate-100">
                    Luồng dựng tối ưu:
                  </span>{' '}
                  {backendMetrics.renderSpeed.ttsWorkersPerLane} luồng đọc{' '}
                  <span className="font-mono text-[10px]">eleven_v4</span> song
                  song/làn · {backendMetrics.renderSpeed.ffmpegPipeline} ·{' '}
                  {backendMetrics.renderSpeed.cacheHitStrategy}.
                </div>

                {/* 6-Dimension Server Audit Results per Active Job */}
                {backendMetrics.jobAudits.length > 0 && (
                  <div
                    data-testid="backend-job-audit-list"
                    className="space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      <span>Kiểm định 6 chiều trên Server</span>
                      <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                        {backendMetrics.jobAudits.length} việc đang theo dõi
                      </span>
                    </div>
                    <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
                      {backendMetrics.jobAudits.slice(0, 8).map((audit) => {
                        const failedChecks = audit.checks.filter(
                          (c) => !c.passed
                        );
                        return (
                          <div
                            key={audit.jobId}
                            className="rounded-lg border border-slate-200 bg-slate-50/50 px-2.5 py-2 text-[11px] dark:border-slate-800 dark:bg-slate-950/50"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate font-semibold text-slate-800 dark:text-slate-100">
                                {audit.episodeNumber != null
                                  ? `Tập ${audit.episodeNumber} — `
                                  : ''}
                                {audit.title}
                              </span>
                              <div className="flex shrink-0 items-center gap-1.5 font-mono text-[10px] tabular-nums">
                                <span className="font-semibold text-slate-700 dark:text-slate-300">
                                  {audit.score}/100
                                </span>
                                <span
                                  className={`rounded border px-1.5 py-0.5 font-bold ${
                                    audit.verdict === 'PASS'
                                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                      : audit.verdict === 'REVISE'
                                        ? 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                        : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                                  }`}
                                >
                                  {audit.verdict}
                                </span>
                              </div>
                            </div>
                            {failedChecks.length > 0 ? (
                              <p className="mt-1 text-[10px] text-rose-700 dark:text-rose-300">
                                {failedChecks
                                  .map((c) => `${c.label}: ${c.detail}`)
                                  .join(' · ')}
                              </p>
                            ) : (
                              <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                                Đạt đủ 6/6 tiêu chí (4 luật cứng · chống lệch nội
                                dung · giọng đọc · cấu trúc kịch bản · chống trùng
                                làn)
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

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

          {/* Automation Policy Engine Controls */}
          <div
            data-testid="automation-policy-panel"
            className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/60"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <SlidersHorizontal
                  className="h-4 w-4 text-[#1E3A5F] dark:text-sky-400"
                  aria-hidden="true"
                />
                <h3 className="text-xs font-bold tracking-wide text-slate-800 uppercase dark:text-slate-100">
                  Quy tắc Tự động hóa (Closed-Loop Engine)
                </h3>
              </div>

              <div className="flex items-center gap-1 rounded-md border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-950">
                {([3, 6, 10] as const).map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    data-testid={`tick-interval-${sec}`}
                    onClick={() =>
                      onChangeAutomationPolicy({ tickIntervalSec: sec })
                    }
                    className={`rounded px-2 py-0.5 font-mono text-[11px] font-semibold transition-colors ${
                      automationPolicy.tickIntervalSec === sec
                        ? 'bg-[#1E3A5F] text-white dark:bg-sky-600'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              {policyToggles.map((item) => {
                const enabled = automationPolicy[item.key];
                return (
                  <label
                    key={item.key}
                    className="flex cursor-pointer items-start justify-between gap-3 rounded-lg border border-slate-200/80 bg-white px-3 py-2.5 dark:border-slate-800 dark:bg-slate-950/60"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {item.label}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {item.desc}
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      data-testid={`policy-toggle-${item.key}`}
                      checked={enabled}
                      onChange={(e) =>
                        onChangeAutomationPolicy({
                          [item.key]: e.target.checked,
                        })
                      }
                      className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-[#1E3A5F] focus:ring-[#1E3A5F] dark:border-slate-600 dark:bg-slate-800"
                    />
                  </label>
                );
              })}
            </div>
          </div>

          {/* Live Automation Execution Log */}
          <div className="space-y-2.5" data-testid="automation-execution-log">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                Nhật ký điều phối tự động (Server)
              </h3>
              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                {displayedLogs.length} sự kiện
              </span>
            </div>

            {displayedLogs.length === 0 ? (
              <div className="flex items-center gap-2 rounded-xl border border-dashed border-slate-200 p-3.5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <CheckCircle2 className="h-4 w-4 shrink-0 opacity-70" />
                <span>
                  Nhấn “Kiểm định QA”, “Chạy 1 nhịp” hoặc “Sóng 6 làn” để xem động cơ server điều phối nguyên tử và ghi nhật ký trực tiếp.
                </span>
              </div>
            ) : (
              <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                {displayedLogs.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-start justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${LOG_BADGE_CLASSES[entry.kind]}`}
                        >
                          {entry.badge}
                        </span>
                        {entry.auditScore != null && (
                          <span className="font-mono text-[10px] font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
                            QA {entry.auditScore}đ
                          </span>
                        )}
                        {entry.durationMs != null && (
                          <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                            {entry.durationMs}ms
                          </span>
                        )}
                      </div>
                      <p className="leading-snug text-slate-800 dark:text-slate-200">
                        {entry.summary}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-[10px] text-slate-400 tabular-nums">
                      {formatShortDateVi(entry.timestamp)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 9 AI Seat Workloads */}
          <div className="space-y-2.5" data-testid="pipeline-topology-bar">
            <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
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

                    <div className="flex shrink-0 items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums dark:text-slate-300">
                        {seat.standby ? 'Khóa' : `${load.utilizationPercent}%`}
                      </span>
                      <ArrowRight
                        className="h-3.5 w-3.5 text-slate-400"
                        aria-hidden="true"
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Running & Queued Pipeline */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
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
                {activePipelineJobs.slice(0, 12).map((job) => {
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
