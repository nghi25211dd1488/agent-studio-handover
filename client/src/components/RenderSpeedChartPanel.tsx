import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  ChevronDown,
  ChevronUp,
  Pause,
  Play,
  TrendingUp,
} from 'lucide-react';
import type {
  BackendEngineMetrics,
  RenderSpeedProfile,
} from '../api/studioActions';
import {
  appendRenderSpeedSample,
  BASELINE_RENDER_MIN_PER_EP,
  build24hRenderSpeedTrend,
  computeProfileComparisonData,
  createInitialRenderHistory,
  summarizeRenderSpeed,
  type RenderProfileComparisonItem,
  type RenderSpeed24hTrendPoint,
  type RenderSpeedSamplePoint,
} from '../utils/renderSpeedTelemetry';

interface RenderSpeedChartPanelProps {
  renderProfile: RenderSpeedProfile;
  backendMetrics: BackendEngineMetrics | null;
  activeProductionLanes: number;
  isDark?: boolean;
  onChangeRenderProfile: (profile: RenderSpeedProfile) => void;
}

type ComparisonMetricMode = 'speedup' | 'minutes';
type TimelineViewMode = 'trend24h' | 'realtime';

const PROFILE_TABS: ReadonlyArray<{
  id: RenderSpeedProfile;
  label: string;
}> = [
  { id: 'standard', label: 'Chuẩn 1×' },
  { id: 'precision_max', label: 'Siêu chính xác' },
  { id: 'turbo_parallel', label: 'Turbo 3 làn' },
];

const PROFILE_COLORS: Record<
  RenderSpeedProfile,
  { light: string; dark: string; label: string }
> = {
  standard: { light: '#64748b', dark: '#94a3b8', label: 'Chuẩn 1×' },
  precision_max: { light: '#059669', dark: '#34d399', label: 'Siêu chính xác' },
  turbo_parallel: { light: '#1E3A5F', dark: '#38bdf8', label: 'Turbo 3 làn' },
};

interface RealtimeTooltipProps {
  active?: boolean;
  payload?: Array<{
    payload: RenderSpeedSamplePoint;
  }>;
}

function RealtimeTooltip({ active, payload }: RealtimeTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  return (
    <div className="rounded-lg border border-slate-200 bg-white/95 px-3 py-2 text-[11px] shadow-md backdrop-blur-xs dark:border-slate-700 dark:bg-slate-900/95">
      <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-1 font-mono text-[10px] text-slate-500 tabular-nums dark:border-slate-800 dark:text-slate-400">
        <span>{point.timeLabel}</span>
        <span>{point.activeLanes}/3 làn SX</span>
      </div>
      <div className="mt-1.5 space-y-1 font-mono tabular-nums">
        <div className="flex items-center justify-between gap-4 font-semibold text-slate-900 dark:text-slate-100">
          <span>Đang chạy ({PROFILE_COLORS[point.profile].label})</span>
          <span>
            {point.activeSpeedup}× ({point.activeMinutesPerEp}p/tập)
          </span>
        </div>
        <div className="flex items-center justify-between gap-4 text-[10px] text-slate-500 dark:text-slate-400">
          <span>Turbo 3 làn</span>
          <span>{point.turboSpeedup}×</span>
        </div>
        <div className="flex items-center justify-between gap-4 text-[10px] text-emerald-700 dark:text-emerald-400">
          <span>Siêu chính xác</span>
          <span>{point.precisionSpeedup}×</span>
        </div>
        <div className="flex items-center justify-between gap-4 text-[10px] text-slate-500 dark:text-slate-400">
          <span>Chuẩn tuần tự</span>
          <span>{point.standardSpeedup}×</span>
        </div>
        <div className="flex items-center justify-between gap-4 text-[10px] text-slate-400 dark:text-slate-500">
          <span>Gốc (Baseline)</span>
          <span>1.0× ({BASELINE_RENDER_MIN_PER_EP}p)</span>
        </div>
      </div>
    </div>
  );
}

interface Trend24hTooltipProps {
  active?: boolean;
  payload?: Array<{
    payload: RenderSpeed24hTrendPoint;
  }>;
}

function Trend24hTooltip({ active, payload }: Trend24hTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  return (
    <div className="rounded-lg border border-slate-200 bg-white/95 px-3 py-2 text-[11px] shadow-md backdrop-blur-xs dark:border-slate-700 dark:bg-slate-900/95">
      <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-1 font-mono text-[10px] text-slate-500 tabular-nums dark:border-slate-800 dark:text-slate-400">
        <span>Khung {point.hourLabel}</span>
        <span>
          {point.hourIndex === 24 ? 'Hiện tại' : `-${24 - point.hourIndex}h`}
        </span>
      </div>
      <div className="mt-1.5 space-y-1 font-mono tabular-nums">
        <div className="flex items-center justify-between gap-4 font-semibold text-slate-900 dark:text-slate-100">
          <span>Tốc độ dựng</span>
          <span>
            {point.renderSpeedup}× ({point.minutesPerEp}p/tập)
          </span>
        </div>
        <div className="flex items-center justify-between gap-4 text-[10px] font-semibold text-amber-700 dark:text-amber-400">
          <span>Đường xu hướng (OLS)</span>
          <span>{point.trendLineSpeedup}×</span>
        </div>
        <div className="flex items-center justify-between gap-4 text-[10px] text-slate-500 dark:text-slate-400">
          <span>Tốc độ gốc (Baseline)</span>
          <span>
            {point.baselineSpeedup.toFixed(1)}× ({BASELINE_RENDER_MIN_PER_EP}p)
          </span>
        </div>
        <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-1 text-[10px] font-semibold text-emerald-700 dark:border-slate-800 dark:text-emerald-400">
          <span>Cải thiện vs Gốc</span>
          <span>+{point.improvementVsBaselinePercent}%</span>
        </div>
      </div>
    </div>
  );
}

interface ComparisonTooltipProps {
  active?: boolean;
  payload?: Array<{
    payload: RenderProfileComparisonItem;
  }>;
}

function ComparisonTooltip({ active, payload }: ComparisonTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  return (
    <div className="rounded-lg border border-slate-200 bg-white/95 px-3 py-2 text-[11px] shadow-md backdrop-blur-xs dark:border-slate-700 dark:bg-slate-900/95">
      <div className="font-semibold text-slate-900 dark:text-slate-100">
        {row.label} {row.isActive ? '(Đang chọn)' : ''}
      </div>
      <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
        {row.qualityGateLabel} · {row.ttsWorkersPerLane}× luồng TTS/làn
      </div>
      <div className="mt-1.5 space-y-0.5 border-t border-slate-100 pt-1.5 font-mono text-[11px] tabular-nums dark:border-slate-800">
        <div className="flex items-center justify-between gap-4 text-slate-800 dark:text-slate-200">
          <span>Hệ số dựng:</span>
          <span className="font-semibold">{row.speedupFactor}×</span>
        </div>
        <div className="flex items-center justify-between gap-4 text-slate-800 dark:text-slate-200">
          <span>Thời gian/tập:</span>
          <span className="font-semibold">
            {row.minutesPerEp}p (gốc {BASELINE_RENDER_MIN_PER_EP}p)
          </span>
        </div>
        <div className="flex items-center justify-between gap-4 text-emerald-700 dark:text-emerald-400">
          <span>Sản lượng ước tính:</span>
          <span className="font-semibold">{row.episodesPerHour} tập/giờ</span>
        </div>
      </div>
    </div>
  );
}

export function RenderSpeedChartPanel({
  renderProfile,
  backendMetrics,
  activeProductionLanes,
  isDark = false,
  onChangeRenderProfile,
}: RenderSpeedChartPanelProps) {
  const [isExpanded, setIsExpanded] = useState(true);
  const [timelineView, setTimelineView] =
    useState<TimelineViewMode>('trend24h');
  const [isLiveStreaming, setIsLiveStreaming] = useState(true);
  const [comparisonMetric, setComparisonMetric] =
    useState<ComparisonMetricMode>('speedup');

  const effectiveLanes = Math.max(
    1,
    Math.min(
      3,
      backendMetrics?.activeParallelLanes.production ?? activeProductionLanes ?? 1
    )
  );

  const [history, setHistory] = useState<RenderSpeedSamplePoint[]>(() =>
    createInitialRenderHistory({
      profile: renderProfile,
      activeProductionLanes: effectiveLanes,
      backendMetrics,
    })
  );

  const tickRef = useRef(0);
  const prevProfileRef = useRef(renderProfile);
  const prevMutexCountRef = useRef(backendMetrics?.mutexExecutions ?? 0);

  // Immediately record an exact inflection sample whenever the user switches render profile
  // or whenever the server finishes a new automation cycle.
  useEffect(() => {
    const profileChanged = prevProfileRef.current !== renderProfile;
    const currentMutex = backendMetrics?.mutexExecutions ?? 0;
    const cycleCompleted = currentMutex !== prevMutexCountRef.current;

    if (!profileChanged && !cycleCompleted) return;

    prevProfileRef.current = renderProfile;
    prevMutexCountRef.current = currentMutex;
    tickRef.current += 1;

    setHistory((prev) =>
      appendRenderSpeedSample(prev, {
        profile: renderProfile,
        activeProductionLanes: effectiveLanes,
        backendMetrics,
        tickIndex: tickRef.current,
        exactModeSwitch: profileChanged,
      })
    );
  }, [renderProfile, effectiveLanes, backendMetrics]);

  // Real-time 3-second rolling telemetry sampler
  useEffect(() => {
    if (!isLiveStreaming || !isExpanded) return;
    const intervalId = window.setInterval(() => {
      tickRef.current += 1;
      setHistory((prev) =>
        appendRenderSpeedSample(prev, {
          profile: renderProfile,
          activeProductionLanes: effectiveLanes,
          backendMetrics,
          tickIndex: tickRef.current,
        })
      );
    }, 3000);
    return () => window.clearInterval(intervalId);
  }, [isLiveStreaming, isExpanded, renderProfile, effectiveLanes, backendMetrics]);

  const comparisonData = useMemo(
    () => computeProfileComparisonData(effectiveLanes, renderProfile),
    [effectiveLanes, renderProfile]
  );

  const summary = useMemo(
    () =>
      summarizeRenderSpeed({
        activeProfile: renderProfile,
        activeProductionLanes: effectiveLanes,
        backendMetrics,
      }),
    [renderProfile, effectiveLanes, backendMetrics]
  );

  const trend24h = useMemo(
    () =>
      build24hRenderSpeedTrend({
        profile: renderProfile,
        activeProductionLanes: effectiveLanes,
        backendMetrics,
      }),
    [renderProfile, effectiveLanes, backendMetrics]
  );

  const maxMinutesDomain = useMemo(() => {
    const maxMin = Math.max(...comparisonData.map((d) => d.minutesPerEp), 8);
    return Math.ceil((maxMin * 1.3) / 2) * 2;
  }, [comparisonData]);

  const axisTickColor = isDark ? '#94a3b8' : '#64748b';
  const labelTextColor = isDark ? '#e2e8f0' : '#0f172a';
  const gridColor = isDark ? '#1e293b' : '#e2e8f0';
  const activeStrokeColor = isDark
    ? PROFILE_COLORS[renderProfile].dark
    : PROFILE_COLORS[renderProfile].light;
  const trendLineColor = isDark ? '#fbbf24' : '#d97706';
  const baselineLineColor = isDark ? '#64748b' : '#94a3b8';
  const turboLineColor = isDark ? '#38bdf8' : '#1E3A5F';
  const precisionLineColor = isDark ? '#34d399' : '#059669';
  const standardLineColor = isDark ? '#94a3b8' : '#64748b';

  return (
    <div
      data-testid="render-speed-chart-panel"
      className="border-t border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
    >
      {/* Header Toolbar: Single-Row Desktop Layout with Live Readout & Profile Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 xl:flex-nowrap">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
          <div className="flex shrink-0 items-center gap-1.5">
            <Activity
              className="h-4 w-4 shrink-0 text-[#1E3A5F] dark:text-sky-400"
              aria-hidden="true"
            />
            <h2 className="text-xs font-semibold whitespace-nowrap text-slate-900 dark:text-slate-100">
              Tốc độ dựng &amp; So sánh chế độ
            </h2>
          </div>

          <div
            data-testid="render-speed-live-summary"
            className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400"
          >
            <span className="font-semibold whitespace-nowrap text-[#1E3A5F] dark:text-sky-300">
              {summary.activeSpeedup}× ({summary.activeMinutesPerEp}p/tập)
            </span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">
              {summary.episodesPerHour} tập/giờ
            </span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">
              Tiết kiệm {summary.hoursSavedPer100Pack}h/100 tập
            </span>
            {summary.speedGainVsStandardPercent > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-semibold whitespace-nowrap text-emerald-700 dark:text-emerald-400">
                  +{summary.speedGainVsStandardPercent}% vs Chuẩn
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          {/* Interactive Render Mode Switcher directly linked to backend profile */}
          <div
            role="group"
            aria-label="Chọn chế độ dựng video"
            className="inline-flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800"
          >
            {PROFILE_TABS.map((tab) => {
              const active = renderProfile === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`chart-profile-btn-${tab.id}`}
                  aria-pressed={active}
                  onClick={() => onChangeRenderProfile(tab.id)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-white text-[#1E3A5F] shadow-xs dark:bg-slate-900 dark:text-sky-300'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {timelineView === 'realtime' && (
            <button
              type="button"
              data-testid="btn-toggle-render-stream"
              aria-pressed={isLiveStreaming}
              onClick={() => setIsLiveStreaming((prev) => !prev)}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 whitespace-nowrap transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {isLiveStreaming ? (
                <>
                  <Pause className="h-3 w-3" aria-hidden="true" />
                  <span>Tạm dừng</span>
                </>
              ) : (
                <>
                  <Play className="h-3 w-3" aria-hidden="true" />
                  <span>Tiếp tục</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            data-testid="btn-toggle-render-chart"
            aria-expanded={isExpanded}
            onClick={() => setIsExpanded((prev) => !prev)}
            className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-medium text-slate-600 whitespace-nowrap transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <span>{isExpanded ? 'Thu gọn' : 'Mở biểu đồ'}</span>
            {isExpanded ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Charts Body: 2-Column Split (Real-Time Stream + 3-Mode Comparison) */}
      {isExpanded && (
        <div className="grid grid-cols-1 divide-y divide-slate-200 border-t border-slate-100 lg:grid-cols-12 lg:divide-x lg:divide-y-0 dark:divide-slate-800 dark:border-slate-800">
          {/* Left 7 Cols: 24h Render Speed Trend vs Baseline + Real-Time Stream Switcher */}
          <div className="p-4 lg:col-span-7">
            <div className="mb-2.5 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    {timelineView === 'trend24h'
                      ? 'Xu hướng tốc độ dựng 24h vs Gốc'
                      : 'Tốc độ dựng thời gian thực (Hệ số ×)'}
                  </h3>
                  {timelineView === 'trend24h' && (
                    <span
                      data-testid="render-24h-trend-delta"
                      className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold whitespace-nowrap text-amber-700 tabular-nums dark:text-amber-400"
                    >
                      <TrendingUp className="h-3 w-3 shrink-0" aria-hidden="true" />
                      +{trend24h.summary.deltaSpeedup24h}× / 24h (+
                      {trend24h.summary.improvementVsBaselinePercent}% vs Gốc)
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                  {timelineView === 'trend24h'
                    ? `Đường xu hướng hồi quy (+${trend24h.summary.trendSlopePerHour}×/giờ) · Từ ${trend24h.summary.startSpeedup}× → ${trend24h.summary.currentSpeedup}× · Gốc 1.0× (${BASELINE_RENDER_MIN_PER_EP}p/tập)`
                    : `Cập nhật 3s/lần · ${summary.activeProductionLanes}/${summary.productionCapacity} làn Docker XL · Gốc 1.0× (${BASELINE_RENDER_MIN_PER_EP}p/tập)`}
                </p>
              </div>

              <div className="flex shrink-0 items-center">
                <div
                  role="group"
                  aria-label="Chọn khung thời gian biểu đồ tốc độ dựng"
                  className="inline-flex items-center gap-0.5 rounded-md bg-slate-100 p-0.5 dark:bg-slate-800"
                >
                  <button
                    type="button"
                    data-testid="chart-view-24h"
                    aria-pressed={timelineView === 'trend24h'}
                    onClick={() => setTimelineView('trend24h')}
                    className={`rounded px-2 py-0.5 text-[10px] font-medium whitespace-nowrap transition-colors ${
                      timelineView === 'trend24h'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    Xu hướng 24h
                  </button>
                  <button
                    type="button"
                    data-testid="chart-view-realtime"
                    aria-pressed={timelineView === 'realtime'}
                    onClick={() => setTimelineView('realtime')}
                    className={`rounded px-2 py-0.5 text-[10px] font-medium whitespace-nowrap transition-colors ${
                      timelineView === 'realtime'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    Trực tiếp 3s
                  </button>
                </div>
              </div>
            </div>

            {/* Clean inline legend strip */}
            <div className="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-500 dark:text-slate-400">
              {timelineView === 'trend24h' ? (
                <>
                  <span className="inline-flex items-center gap-1 whitespace-nowrap">
                    <span
                      className="h-2 w-2 rounded-xs"
                      style={{ backgroundColor: activeStrokeColor }}
                      aria-hidden="true"
                    />
                    Tốc độ dựng 24h
                  </span>
                  <span className="inline-flex items-center gap-1 font-medium whitespace-nowrap text-amber-700 dark:text-amber-400">
                    <span
                      className="h-0.5 w-3 border-t-2"
                      style={{ borderColor: trendLineColor }}
                      aria-hidden="true"
                    />
                    Đường xu hướng (Trend Line)
                  </span>
                  <span className="inline-flex items-center gap-1 whitespace-nowrap">
                    <span
                      className="h-0.5 w-3 border-t-2 border-dashed"
                      style={{ borderColor: baselineLineColor }}
                      aria-hidden="true"
                    />
                    Tốc độ gốc (Baseline 1.0×)
                  </span>
                </>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1 whitespace-nowrap">
                    <span
                      className="h-2 w-2 rounded-xs"
                      style={{ backgroundColor: activeStrokeColor }}
                      aria-hidden="true"
                    />
                    Đang chạy
                  </span>
                  <span className="inline-flex items-center gap-1 whitespace-nowrap">
                    <span
                      className="h-0.5 w-2.5 border-t-2 border-dashed"
                      style={{ borderColor: turboLineColor }}
                      aria-hidden="true"
                    />
                    Turbo
                  </span>
                  <span className="inline-flex items-center gap-1 whitespace-nowrap">
                    <span
                      className="h-0.5 w-2.5 border-t-2 border-dashed"
                      style={{ borderColor: precisionLineColor }}
                      aria-hidden="true"
                    />
                    Siêu chính xác
                  </span>
                  <span className="inline-flex items-center gap-1 whitespace-nowrap">
                    <span
                      className="h-0.5 w-2.5 border-t-2 border-dashed"
                      style={{ borderColor: standardLineColor }}
                      aria-hidden="true"
                    />
                    Chuẩn
                  </span>
                  <span className="inline-flex items-center gap-1 whitespace-nowrap">
                    <span
                      className="h-0.5 w-2.5 border-t-2 border-dotted"
                      style={{ borderColor: baselineLineColor }}
                      aria-hidden="true"
                    />
                    Gốc 1.0×
                  </span>
                </>
              )}
            </div>

            <div
              data-testid={
                timelineView === 'trend24h'
                  ? 'render-24h-trend-chart'
                  : 'render-realtime-chart'
              }
              className="h-[192px] w-full"
            >
              <ResponsiveContainer width="100%" height="100%">
                {timelineView === 'trend24h' ? (
                  <ComposedChart
                    data={trend24h.points}
                    margin={{ top: 8, right: 14, left: -16, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient
                        id="render24hAreaGrad"
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="1"
                      >
                        <stop
                          offset="5%"
                          stopColor={activeStrokeColor}
                          stopOpacity={isDark ? 0.32 : 0.2}
                        />
                        <stop
                          offset="95%"
                          stopColor={activeStrokeColor}
                          stopOpacity={0.02}
                        />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke={gridColor}
                      vertical={false}
                    />
                    <XAxis
                      dataKey="hourLabel"
                      tick={{ fontSize: 10, fill: axisTickColor }}
                      tickLine={false}
                      axisLine={{ stroke: gridColor }}
                      minTickGap={24}
                    />
                    <YAxis
                      domain={[0.5, 4.0]}
                      ticks={[1, 2, 3, 4]}
                      tickFormatter={(v: number) => `${v}×`}
                      tick={{ fontSize: 10, fill: axisTickColor }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip content={<Trend24hTooltip />} />
                    <ReferenceLine
                      y={1}
                      stroke={baselineLineColor}
                      strokeWidth={1.5}
                      strokeDasharray="5 4"
                      label={{
                        value: 'Gốc 1.0×',
                        position: 'insideTopRight',
                        fill: axisTickColor,
                        fontSize: 10,
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="renderSpeedup"
                      name="Tốc độ dựng 24h"
                      stroke={activeStrokeColor}
                      strokeWidth={2.25}
                      fill="url(#render24hAreaGrad)"
                      dot={false}
                      activeDot={{ r: 4, strokeWidth: 0 }}
                      isAnimationActive={false}
                    />
                    <Line
                      type="linear"
                      dataKey="trendLineSpeedup"
                      name="Đường xu hướng"
                      stroke={trendLineColor}
                      strokeWidth={2}
                      strokeDasharray="6 3"
                      dot={false}
                      activeDot={{ r: 3.5, fill: trendLineColor, strokeWidth: 0 }}
                      isAnimationActive={false}
                    />
                  </ComposedChart>
                ) : (
                  <ComposedChart
                    data={history}
                    margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient
                        id="renderSpeedAreaGrad"
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="1"
                      >
                        <stop
                          offset="5%"
                          stopColor={activeStrokeColor}
                          stopOpacity={isDark ? 0.34 : 0.22}
                        />
                        <stop
                          offset="95%"
                          stopColor={activeStrokeColor}
                          stopOpacity={0.02}
                        />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke={gridColor}
                      vertical={false}
                    />
                    <XAxis
                      dataKey="timeLabel"
                      tick={{ fontSize: 10, fill: axisTickColor }}
                      tickLine={false}
                      axisLine={{ stroke: gridColor }}
                      minTickGap={22}
                    />
                    <YAxis
                      domain={[0.5, 4.0]}
                      ticks={[1, 2, 3, 4]}
                      tickFormatter={(v: number) => `${v}×`}
                      tick={{ fontSize: 10, fill: axisTickColor }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip content={<RealtimeTooltip />} />
                    <ReferenceLine
                      y={1}
                      stroke={baselineLineColor}
                      strokeDasharray="3 3"
                      label={{
                        value: 'Gốc 1.0×',
                        position: 'insideTopRight',
                        fill: axisTickColor,
                        fontSize: 10,
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="turboSpeedup"
                      name="Turbo 3 làn"
                      stroke={turboLineColor}
                      strokeWidth={1.25}
                      strokeDasharray="4 4"
                      dot={false}
                      isAnimationActive={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="precisionSpeedup"
                      name="Siêu chính xác"
                      stroke={precisionLineColor}
                      strokeWidth={1.25}
                      strokeDasharray="3 3"
                      dot={false}
                      isAnimationActive={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="standardSpeedup"
                      name="Chuẩn 1×"
                      stroke={standardLineColor}
                      strokeWidth={1.25}
                      strokeDasharray="2 4"
                      dot={false}
                      isAnimationActive={false}
                    />
                    <Area
                      type="monotone"
                      dataKey="activeSpeedup"
                      name="Tốc độ hiện tại"
                      stroke={activeStrokeColor}
                      strokeWidth={2.5}
                      fill="url(#renderSpeedAreaGrad)"
                      dot={{ r: 2.5, fill: activeStrokeColor, strokeWidth: 0 }}
                      activeDot={{ r: 4.5, strokeWidth: 0 }}
                      isAnimationActive={false}
                    />
                  </ComposedChart>
                )}
              </ResponsiveContainer>
            </div>
          </div>

          {/* Right 5 Cols: 3-Mode Render Profile Comparison */}
          <div className="p-4 lg:col-span-5">
            <div className="mb-2.5 flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  So sánh 3 chế độ dựng
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {comparisonMetric === 'speedup'
                    ? 'Hệ số tăng tốc (× cao hơn là nhanh hơn)'
                    : 'Thời gian dựng 1 tập (phút thấp hơn là nhanh hơn)'}
                </p>
              </div>

              <div
                role="group"
                aria-label="Chọn chỉ số so sánh chế độ dựng"
                className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-slate-100 p-0.5 dark:bg-slate-800"
              >
                <button
                  type="button"
                  data-testid="metric-toggle-speedup"
                  aria-pressed={comparisonMetric === 'speedup'}
                  onClick={() => setComparisonMetric('speedup')}
                  className={`rounded px-2 py-0.5 text-[10px] font-medium whitespace-nowrap transition-colors ${
                    comparisonMetric === 'speedup'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  Tốc độ (×)
                </button>
                <button
                  type="button"
                  data-testid="metric-toggle-minutes"
                  aria-pressed={comparisonMetric === 'minutes'}
                  onClick={() => setComparisonMetric('minutes')}
                  className={`rounded px-2 py-0.5 text-[10px] font-medium whitespace-nowrap transition-colors ${
                    comparisonMetric === 'minutes'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  Phút / tập
                </button>
              </div>
            </div>

            <div
              data-testid="render-comparison-chart"
              className="h-[148px] w-full"
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={comparisonData}
                  layout="vertical"
                  margin={{ top: 4, right: 44, left: 4, bottom: 0 }}
                  barCategoryGap={10}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke={gridColor}
                    horizontal={false}
                  />
                  <XAxis
                    type="number"
                    domain={
                      comparisonMetric === 'speedup'
                        ? [0, 4]
                        : [0, maxMinutesDomain]
                    }
                    tickFormatter={(v: number) =>
                      comparisonMetric === 'speedup' ? `${v}×` : `${v}p`
                    }
                    tick={{ fontSize: 10, fill: axisTickColor }}
                    tickLine={false}
                    axisLine={{ stroke: gridColor }}
                  />
                  <YAxis
                    type="category"
                    dataKey="shortLabel"
                    width={106}
                    tick={{ fontSize: 11, fill: axisTickColor }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    cursor={{
                      fill: isDark
                        ? 'rgba(148, 163, 184, 0.08)'
                        : 'rgba(15, 23, 42, 0.04)',
                    }}
                    content={<ComparisonTooltip />}
                  />
                  <Bar
                    dataKey={
                      comparisonMetric === 'speedup'
                        ? 'speedupFactor'
                        : 'minutesPerEp'
                    }
                    radius={[0, 6, 6, 0]}
                    barSize={22}
                    isAnimationActive={false}
                    onClick={(entry) => {
                      const clicked = entry?.profile as
                        | RenderSpeedProfile
                        | undefined;
                      if (clicked) onChangeRenderProfile(clicked);
                    }}
                    className="cursor-pointer"
                  >
                    {comparisonData.map((row) => {
                      const palette = PROFILE_COLORS[row.profile];
                      const fillColor = isDark ? palette.dark : palette.light;
                      return (
                        <Cell
                          key={row.profile}
                          fill={fillColor}
                          fillOpacity={row.isActive ? 1 : 0.42}
                        />
                      );
                    })}
                    <LabelList
                      dataKey={
                        comparisonMetric === 'speedup'
                          ? 'speedupFactor'
                          : 'minutesPerEp'
                      }
                      position="right"
                      formatter={(val: unknown) =>
                        comparisonMetric === 'speedup'
                          ? `${String(val)}×`
                          : `${String(val)}p`
                      }
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        fill: labelTextColor,
                        fontFamily:
                          'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                      }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            {/* Compact Tabular Comparison Footer Row */}
            <div className="mt-2 grid grid-cols-3 divide-x divide-slate-200 border-t border-slate-100 pt-2 dark:divide-slate-800 dark:border-slate-800">
              {comparisonData.map((row) => (
                <button
                  key={row.profile}
                  type="button"
                  onClick={() => onChangeRenderProfile(row.profile)}
                  className={`px-2 text-left transition-colors hover:opacity-100 ${
                    row.isActive ? 'opacity-100' : 'opacity-65'
                  }`}
                >
                  <div className="truncate text-[10px] font-medium text-slate-500 dark:text-slate-400">
                    {row.shortLabel}
                  </div>
                  <div className="font-mono text-xs font-bold text-slate-900 tabular-nums dark:text-slate-100">
                    {row.speedupFactor}×{' '}
                    <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400">
                      ({row.minutesPerEp}p)
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
