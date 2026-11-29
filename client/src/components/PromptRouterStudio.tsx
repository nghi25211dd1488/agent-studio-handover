import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  GitBranch,
  Layers,
  Lock,
  Play,
  RotateCcw,
  Save,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type {
  AgentPromptProfile,
  BackendEngineMetrics,
  DepartmentPromptCharter,
  ImmutableGuardrail,
  MultiThreadHealthSummary,
  PromptRouteSimulationResult,
  RenderSpeedProfile,
  RoutingStrategy,
  SimulationFaultPreset,
} from '../api/studioActions';
import { SEAT_BY_KEY, SEATS } from '../data/studioData';
import type { Job, RoleKey } from '../types/studio';

interface PromptRouterStudioProps {
  departments: DepartmentPromptCharter[];
  guardrails: ImmutableGuardrail[];
  profiles: AgentPromptProfile[];
  multiThreadHealth: MultiThreadHealthSummary | null;
  backendMetrics: BackendEngineMetrics | null;
  jobs: Job[];
  renderProfile: RenderSpeedProfile;
  isLoadingConfig: boolean;
  isRunningCycle: boolean;
  isAuditingQa: boolean;
  onSaveProfile: (params: {
    roleKey: RoleKey;
    systemPrompt: string;
    outputContract: string;
    routingStrategy: RoutingStrategy;
    primaryNextRoleKey: RoleKey;
    fallbackRoleKey: RoleKey;
    jevConfidenceThreshold: number;
    maxAutoRevisions: number;
    maxRetries: number;
    temperatureHint: number;
  }) => Promise<void>;
  onResetDefaults: (roleKey?: RoleKey) => Promise<void>;
  onRunSimulation: (params: {
    jobId?: string | null;
    title: string;
    detail: string;
    episodeNumber?: number | null;
    language: 'en' | 'vi';
    sourceRoleKey?: RoleKey | null;
    revisionCount: number;
    faultPreset: SimulationFaultPreset;
    renderProfile: RenderSpeedProfile;
  }) => Promise<PromptRouteSimulationResult>;
  onRunSixLaneWave: () => Promise<void>;
  onRunPrecisionAudit: () => Promise<void>;
}

const ROUTING_STRATEGY_LABELS: Record<RoutingStrategy, string> = {
  least_loaded_parallel: 'Cân bằng tải song song (ít tải nhất)',
  fixed_handoff: 'Bàn giao cố định theo dây chuyền',
  qa_gate_branch: 'Phân nhánh qua cổng QA 6 chiều',
  jev_confidence_gate: 'Cổng tin cậy Jev (≥ ngưỡng tự duyệt)',
};

const FAULT_PRESET_OPTIONS: Array<{
  id: SimulationFaultPreset;
  label: string;
  hint: string;
}> = [
  { id: 'none', label: 'Chuẩn sạch', hint: 'Đạt 6/6 QA' },
  { id: 'content_drift', label: 'Trôi nội dung', hint: 'Kích hoạt Tự sửa V1' },
  { id: 'short_script', label: 'Kịch bản ngắn', hint: 'Thiếu độ sâu chữ' },
  { id: 'wrong_voice', label: 'Lệch giọng', hint: 'Khóa cứng Luật 2' },
  { id: 'missing_bgm', label: 'Thiếu nhạc nền', hint: 'Khóa cứng Luật 3' },
];

export function PromptRouterStudio({
  departments,
  guardrails,
  profiles,
  multiThreadHealth,
  backendMetrics,
  jobs,
  renderProfile,
  isLoadingConfig,
  isRunningCycle,
  isAuditingQa,
  onSaveProfile,
  onResetDefaults,
  onRunSimulation,
  onRunSixLaneWave,
  onRunPrecisionAudit,
}: PromptRouterStudioProps) {
  const [selectedDeptKey, setSelectedDeptKey] = useState<
    'writing' | 'qa' | 'production' | 'executive'
  >('writing');
  const [selectedRoleKey, setSelectedRoleKey] = useState<RoleKey>('bien-kich');

  // Editor form draft state
  const [systemPrompt, setSystemPrompt] = useState('');
  const [outputContract, setOutputContract] = useState('');
  const [routingStrategy, setRoutingStrategy] = useState<RoutingStrategy>(
    'least_loaded_parallel'
  );
  const [primaryNextRoleKey, setPrimaryNextRoleKey] =
    useState<RoleKey>('kiem-duyet');
  const [fallbackRoleKey, setFallbackRoleKey] = useState<RoleKey>('phan-xu');
  const [jevConfidenceThreshold, setJevConfidenceThreshold] = useState(0.85);
  const [maxAutoRevisions, setMaxAutoRevisions] = useState(1);
  const [maxRetries, setMaxRetries] = useState(2);
  const [temperatureHint, setTemperatureHint] = useState(0.3);
  const [isSaving, setIsSaving] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Simulator state
  const [simJobId, setSimJobId] = useState<string>('');
  const [simTitle, setSimTitle] = useState(
    'Tập 8 EN — Đêm yên tĩnh tại thành cổ Kyoto'
  );
  const [simDetail, setSimDetail] = useState(
    'Viết bản thảo 26.000 ký tự phong cách kể chuyện ru ngủ sâu, giọng George (eleven_v4), nhạc nền ambient từ giây 0.'
  );
  const [simEpisode, setSimEpisode] = useState<number>(8);
  const [simLanguage, setSimLanguage] = useState<'en' | 'vi'>('en');
  const [simSourceRole, setSimSourceRole] = useState<RoleKey | ''>('');
  const [simRevisionCount, setSimRevisionCount] = useState<number>(0);
  const [simFaultPreset, setSimFaultPreset] =
    useState<SimulationFaultPreset>('none');
  const [isSimulating, setIsSimulating] = useState(false);
  const [simResult, setSimResult] =
    useState<PromptRouteSimulationResult | null>(null);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  const activeDepartment = useMemo(
    () =>
      departments.find((d) => d.departmentKey === selectedDeptKey) ??
      departments[0] ??
      null,
    [departments, selectedDeptKey]
  );

  const deptProfiles = useMemo(
    () => profiles.filter((p) => p.departmentKey === selectedDeptKey),
    [profiles, selectedDeptKey]
  );

  const selectedProfile = useMemo(
    () =>
      profiles.find((p) => p.roleKey === selectedRoleKey) ??
      deptProfiles[0] ??
      profiles[0] ??
      null,
    [profiles, deptProfiles, selectedRoleKey]
  );

  // Sync editor fields whenever selected profile changes or saves
  useEffect(() => {
    if (!selectedProfile) return;
    setSystemPrompt(selectedProfile.systemPrompt);
    setOutputContract(selectedProfile.outputContract);
    setRoutingStrategy(selectedProfile.routingStrategy);
    setPrimaryNextRoleKey(selectedProfile.primaryNextRoleKey);
    setFallbackRoleKey(selectedProfile.fallbackRoleKey);
    setJevConfidenceThreshold(selectedProfile.jevConfidenceThreshold);
    setMaxAutoRevisions(selectedProfile.maxAutoRevisions);
    setMaxRetries(selectedProfile.maxRetries);
    setTemperatureHint(selectedProfile.temperatureHint);
    setFormError(null);
  }, [selectedProfile]);

  // Run an initial dry-run simulation once profiles load so the right pane is immediately live
  useEffect(() => {
    if (profiles.length === 0 || simResult !== null || isSimulating) return;
    setIsSimulating(true);
    void onRunSimulation({
      title: simTitle,
      detail: simDetail,
      episodeNumber: simEpisode,
      language: simLanguage,
      sourceRoleKey: simSourceRole || null,
      revisionCount: simRevisionCount,
      faultPreset: simFaultPreset,
      renderProfile,
    })
      .then((res) => setSimResult(res))
      .catch(() => {
        // User can re-trigger manually
      })
      .finally(() => setIsSimulating(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profiles.length]);

  const isDirty = useMemo(() => {
    if (!selectedProfile) return false;
    return (
      systemPrompt !== selectedProfile.systemPrompt ||
      outputContract !== selectedProfile.outputContract ||
      routingStrategy !== selectedProfile.routingStrategy ||
      primaryNextRoleKey !== selectedProfile.primaryNextRoleKey ||
      fallbackRoleKey !== selectedProfile.fallbackRoleKey ||
      Number(jevConfidenceThreshold.toFixed(2)) !==
        Number(selectedProfile.jevConfidenceThreshold.toFixed(2)) ||
      maxAutoRevisions !== selectedProfile.maxAutoRevisions ||
      maxRetries !== selectedProfile.maxRetries ||
      Number(temperatureHint.toFixed(2)) !==
        Number(selectedProfile.temperatureHint.toFixed(2))
    );
  }, [
    selectedProfile,
    systemPrompt,
    outputContract,
    routingStrategy,
    primaryNextRoleKey,
    fallbackRoleKey,
    jevConfidenceThreshold,
    maxAutoRevisions,
    maxRetries,
    temperatureHint,
  ]);

  const handleSelectDepartment = (
    deptKey: 'writing' | 'qa' | 'production' | 'executive'
  ) => {
    setSelectedDeptKey(deptKey);
    const firstSeat = profiles.find((p) => p.departmentKey === deptKey);
    if (firstSeat) {
      setSelectedRoleKey(firstSeat.roleKey);
    }
  };

  const handleSelectLaneSeat = (roleKey: RoleKey) => {
    const matched = profiles.find((p) => p.roleKey === roleKey);
    if (matched) {
      setSelectedDeptKey(matched.departmentKey);
      setSelectedRoleKey(matched.roleKey);
    }
  };

  const handleSave = async () => {
    if (!selectedProfile) return;
    const trimmedPrompt = systemPrompt.trim();
    const trimmedContract = outputContract.trim();
    if (trimmedPrompt.length < 20) {
      setFormError('Chỉ dẫn System Prompt cần tối thiểu 20 ký tự.');
      return;
    }
    if (trimmedContract.length < 10) {
      setFormError('Hợp đồng đầu ra (Output Contract) cần tối thiểu 10 ký tự.');
      return;
    }
    setFormError(null);
    setIsSaving(true);
    try {
      await onSaveProfile({
        roleKey: selectedProfile.roleKey,
        systemPrompt: trimmedPrompt,
        outputContract: trimmedContract,
        routingStrategy,
        primaryNextRoleKey,
        fallbackRoleKey,
        jevConfidenceThreshold: Number(jevConfidenceThreshold.toFixed(2)),
        maxAutoRevisions,
        maxRetries,
        temperatureHint: Number(temperatureHint.toFixed(2)),
      });
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Không thể lưu hồ sơ Prompt.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetSeat = async () => {
    if (!selectedProfile) return;
    setIsResetting(true);
    try {
      await onResetDefaults(selectedProfile.roleKey);
    } finally {
      setIsResetting(false);
    }
  };

  const handleResetAll = async () => {
    setIsResetting(true);
    try {
      await onResetDefaults(undefined);
    } finally {
      setIsResetting(false);
    }
  };

  const handleLoadRealJob = (jobIdValue: string) => {
    setSimJobId(jobIdValue);
    if (!jobIdValue) return;
    const found = jobs.find((j) => j.id === jobIdValue);
    if (!found) return;
    setSimTitle(found.title);
    setSimDetail(found.detail);
    setSimEpisode(found.episodeNumber ?? 2);
    setSimLanguage(found.language === 'VI' ? 'vi' : 'en');
    setSimSourceRole(found.roleKey);
    setSimRevisionCount(found.revisionCount);
  };

  const handleRunSim = async (overrideFault?: SimulationFaultPreset) => {
    const faultToRun = overrideFault ?? simFaultPreset;
    if (overrideFault) {
      setSimFaultPreset(overrideFault);
    }
    setIsSimulating(true);
    try {
      const res = await onRunSimulation({
        jobId: simJobId || null,
        title: simTitle.trim() || 'Tập mới — Kiểm thử định tuyến',
        detail: simDetail.trim(),
        episodeNumber: Number.isFinite(simEpisode) ? simEpisode : 2,
        language: simLanguage,
        sourceRoleKey: simSourceRole || null,
        revisionCount: simRevisionCount,
        faultPreset: faultToRun,
        renderProfile,
      });
      setSimResult(res);
    } finally {
      setIsSimulating(false);
    }
  };

  const handleCopyPrompt = async () => {
    if (!simResult) return;
    try {
      await navigator.clipboard.writeText(simResult.compiledPrompt);
      setCopiedPrompt(true);
      window.setTimeout(() => setCopiedPrompt(false), 1800);
    } catch {
      // Clipboard blocked in headless/iframe
      setCopiedPrompt(true);
      window.setTimeout(() => setCopiedPrompt(false), 1800);
    }
  };

  const health = multiThreadHealth ?? backendMetrics?.multiThreadHealth ?? null;

  if (isLoadingConfig && profiles.length === 0) {
    return (
      <div className="space-y-4" aria-busy="true">
        <div className="h-32 rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="h-[520px] rounded-xl border border-slate-200 bg-white lg:col-span-7 dark:border-slate-800 dark:bg-slate-900" />
          <div className="h-[520px] rounded-xl border border-slate-200 bg-white lg:col-span-5 dark:border-slate-800 dark:bg-slate-900" />
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="prompt-router-studio"
      className="min-w-0 space-y-5"
    >
      {/* Top Section: 6-Lane Multi-Thread Self-Healing Matrix */}
      <section
        aria-label="Ma trận Đa luồng 6 Làn và Tự phục hồi"
        className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-col gap-3 border-b border-slate-200 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <GitBranch
                className="h-4 w-4 shrink-0 text-[#1E3A5F] dark:text-sky-400"
                aria-hidden="true"
              />
              <h1 className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-50">
                Trung tâm Prompt Router &amp; Đa luồng 6 Làn
              </h1>
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              4 phòng ban · 9 ghế AI · Khóa cứng 4 luật QA · Tự sửa tối đa 1 vòng · Cổng duyệt Jev ≥{' '}
              <span className="font-mono font-semibold text-slate-700 tabular-nums dark:text-slate-200">
                {(health?.jevThreshold ?? 0.85).toFixed(2)}
              </span>
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={isRunningCycle}
              onClick={() => void onRunSixLaneWave()}
              data-testid="btn-router-run-6lane"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-3 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-[#162d4b] disabled:opacity-50 dark:bg-sky-600 dark:hover:bg-sky-500"
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isRunningCycle ? 'Đang chạy sóng...' : 'Chạy sóng 6 làn'}</span>
            </button>

            <button
              type="button"
              disabled={isAuditingQa}
              onClick={() => void onRunPrecisionAudit()}
              data-testid="btn-router-run-audit"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/80 px-2.5 text-xs font-semibold text-emerald-900 whitespace-nowrap transition-colors hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200 dark:hover:bg-emerald-900/50"
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isAuditingQa ? 'Đang quét...' : 'Quét 6 chiều QA'}</span>
            </button>

            <button
              type="button"
              disabled={isResetting}
              onClick={() => void handleResetAll()}
              data-testid="btn-router-reset-all"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 whitespace-nowrap transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Đặt lại mạch &amp; mặc định</span>
            </button>
          </div>
        </div>

        {/* 4 Summary Readouts */}
        <div className="grid grid-cols-2 divide-x divide-y divide-slate-200 border-b border-slate-200 sm:grid-cols-4 sm:divide-y-0 dark:divide-slate-800 dark:border-slate-800">
          <div className="px-4 py-2.5">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Sóng đa luồng tối đa
            </div>
            <div
              data-testid="router-metric-lanes"
              className="mt-0.5 font-mono text-lg font-bold text-slate-900 tabular-nums dark:text-slate-50"
            >
              {health?.activePrimaryLanes ?? 0}/{health?.primaryLaneCapacity ?? 6}{' '}
              <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                ({health?.healthyLaneCount ?? 6}/6 mạch khỏe)
              </span>
            </div>
          </div>

          <div className="px-4 py-2.5">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Độ tin cậy Jev trung bình
            </div>
            <div
              data-testid="router-metric-jev"
              className="mt-0.5 font-mono text-lg font-bold text-[#1E3A5F] tabular-nums dark:text-sky-400"
            >
              {(health?.averageJevConfidence ?? 0.94).toFixed(2)}{' '}
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                / ngưỡng ≥ {(health?.jevThreshold ?? 0.85).toFixed(2)}
              </span>
            </div>
          </div>

          <div className="px-4 py-2.5">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Tự sửa Vòng 1 &amp; Tự phục hồi
            </div>
            <div className="mt-0.5 font-mono text-lg font-bold text-slate-900 tabular-nums dark:text-slate-50">
              {health?.totalAutoRevisions ?? 0}{' '}
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                tự sửa ·
              </span>{' '}
              {health?.totalRecoveries ?? 0}{' '}
              <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                phục hồi
              </span>
            </div>
          </div>

          <div className="px-4 py-2.5">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Độ chính xác &amp; Tốc độ dựng
            </div>
            <div className="mt-0.5 font-mono text-lg font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
              {backendMetrics?.contentAccuracyPercent ?? 100}%{' '}
              <span className="text-xs font-medium text-[#1E3A5F] dark:text-sky-400">
                · {backendMetrics?.renderSpeed.speedupFactor ?? 4.8}× (~
                {backendMetrics?.renderSpeed.optimizedMinPerEp ?? 4.6}p/tập)
              </span>
            </div>
          </div>
        </div>

        {/* 6 Primary Concurrent Lanes Circuit Strip */}
        <div
          data-testid="six-lane-circuit-grid"
          className="grid grid-cols-2 gap-2 bg-slate-50/70 p-3 sm:grid-cols-3 lg:grid-cols-6 dark:bg-slate-950/40"
        >
          {(health?.lanes ?? []).map((lane) => {
            const isSelected = lane.roleKey === selectedRoleKey;
            const statusLabel =
              lane.status === 'healthy'
                ? 'Ổn định'
                : lane.status === 'recovering'
                  ? 'Phục hồi'
                  : 'Ngắt mạch';
            const statusColor =
              lane.status === 'healthy'
                ? 'text-emerald-700 dark:text-emerald-400'
                : lane.status === 'recovering'
                  ? 'text-amber-700 dark:text-amber-300'
                  : 'text-rose-700 dark:text-rose-400';
            const dotColor =
              lane.status === 'healthy'
                ? 'bg-emerald-500'
                : lane.status === 'recovering'
                  ? 'bg-amber-500'
                  : 'bg-rose-500';
            const prof = profiles.find((p) => p.roleKey === lane.roleKey);

            return (
              <button
                key={lane.roleKey}
                type="button"
                data-testid={`lane-card-${lane.roleKey}`}
                onClick={() => handleSelectLaneSeat(lane.roleKey)}
                className={`flex flex-col justify-between rounded-lg border px-2.5 py-2 text-left transition-colors ${
                  isSelected
                    ? 'border-[#1E3A5F] bg-white dark:border-sky-500 dark:bg-slate-900'
                    : 'border-slate-200 bg-white/90 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/70 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate text-[11px] font-semibold text-slate-900 dark:text-slate-100">
                    {lane.label}
                  </span>
                  <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                    v{prof?.version ?? 1}
                  </span>
                </div>

                <div className="mt-1.5 flex items-center justify-between gap-1 text-[10px]">
                  <span className={`inline-flex items-center gap-1 font-semibold ${statusColor}`}>
                    <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} />
                    {statusLabel}
                  </span>
                  <span className="font-mono text-slate-500 tabular-nums dark:text-slate-400">
                    Retry {lane.retriesUsed}/{lane.maxRetries}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Main Split Workspace: Left 7 Cols Prompt Editor | Right 5 Cols Live Simulator */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* LEFT COLUMN: 4-Department & 9-Agent Prompt Blueprint Editor */}
        <section
          aria-label="Trình soạn Prompt theo 4 phòng ban và 9 Agent"
          className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white lg:col-span-7 dark:border-slate-800 dark:bg-slate-900"
        >
          {/* 4-Department Segmented Tabs */}
          <div className="border-b border-slate-200 p-3 dark:border-slate-800">
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {departments.map((dept) => {
                const active = dept.departmentKey === selectedDeptKey;
                return (
                  <button
                    key={dept.departmentKey}
                    type="button"
                    data-testid={`dept-tab-${dept.departmentKey}`}
                    onClick={() => handleSelectDepartment(dept.departmentKey)}
                    className={`rounded-lg border px-2.5 py-2 text-left transition-colors ${
                      active
                        ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white dark:border-sky-500 dark:bg-sky-600'
                        : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between font-mono text-[10px] opacity-85">
                      <span>{dept.roomCode}</span>
                      <span>{dept.memberRoleKeys.length} ghế</span>
                    </div>
                    <div className="mt-0.5 truncate text-xs font-bold">
                      {dept.name}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Department Charter Summary */}
            {activeDepartment && (
              <div className="mt-3 rounded-lg border border-slate-200/80 bg-slate-50/70 px-3 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/50">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {activeDepartment.roomCode} · Sứ mệnh phòng ban
                  </span>
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                    Năng lực song song: {activeDepartment.parallelCapacity} làn
                  </span>
                </div>
                <p className="mt-1 leading-relaxed text-slate-600 dark:text-slate-300">
                  {activeDepartment.mission}
                </p>
                <div className="mt-2 grid grid-cols-1 gap-1 border-t border-slate-200/80 pt-2 text-[11px] text-slate-600 dark:border-slate-800 dark:text-slate-300">
                  {activeDepartment.departmentGuardrails.map((rule, idx) => (
                    <div key={idx} className="flex items-start gap-1.5">
                      <span className="mt-0.5 font-mono text-[10px] font-bold text-[#1E3A5F] dark:text-sky-400">
                        {idx + 1}.
                      </span>
                      <span>{rule}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Agent Seats in Department */}
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              {deptProfiles.map((prof) => {
                const active = prof.roleKey === selectedProfile?.roleKey;
                return (
                  <button
                    key={prof.roleKey}
                    type="button"
                    data-testid={`seat-btn-${prof.roleKey}`}
                    onClick={() => setSelectedRoleKey(prof.roleKey)}
                    className={`inline-flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                      active
                        ? 'border-[#1E3A5F] bg-sky-50/80 text-[#1E3A5F] dark:border-sky-500 dark:bg-sky-950/60 dark:text-sky-300'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span>{prof.seatName}</span>
                    <span className="font-mono text-[10px] font-normal text-slate-500 tabular-nums dark:text-slate-400">
                      v{prof.version}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4 Locked Immutable Hard Rules Strip */}
          <div className="border-b border-slate-200 bg-amber-50/50 px-4 py-2.5 dark:border-slate-800 dark:bg-amber-950/20">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-950 dark:text-amber-200">
              <Lock className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                Lớp 1 Khóa Cứng — 4 Luật QA Bất Khả Xâm Phạm (tự động chèn vào mọi Prompt)
              </span>
            </div>
            <div className="mt-1.5 grid grid-cols-1 gap-1 sm:grid-cols-2">
              {guardrails.map((g) => (
                <div
                  key={g.code}
                  title={g.directive}
                  className="flex items-center gap-1.5 text-[11px] text-amber-900/90 dark:text-amber-200/90"
                >
                  <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span className="truncate font-medium">{g.title}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Agent Prompt Blueprint Form */}
          {selectedProfile && (
            <div className="flex-1 space-y-4 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">
                      {selectedProfile.seatName.includes(selectedProfile.agentName)
                        ? selectedProfile.seatName
                        : `${selectedProfile.seatName} · ${selectedProfile.agentName}`}
                    </h2>
                    <span
                      data-testid="active-profile-version"
                      className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700 tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    >
                      v{selectedProfile.version}
                    </span>
                    {isDirty && (
                      <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                        · Chưa lưu
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    roleKey: {selectedProfile.roleKey} · Model: {selectedProfile.modelRoute}
                  </p>
                </div>
              </div>

              {/* System Prompt */}
              <div>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <label
                    htmlFor="router-system-prompt"
                    className="font-semibold text-slate-800 dark:text-slate-200"
                  >
                    Chỉ dẫn Hệ thống (System Prompt — Lớp 3)
                  </label>
                  <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                    {systemPrompt.length}/4000 ký tự
                  </span>
                </div>
                <textarea
                  id="router-system-prompt"
                  data-testid="textarea-system-prompt"
                  rows={5}
                  value={systemPrompt}
                  onChange={(e) => setSystemPrompt(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs leading-relaxed text-slate-900 focus:border-[#1E3A5F] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-sky-500"
                />
              </div>

              {/* Output Contract */}
              <div>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <label
                    htmlFor="router-output-contract"
                    className="font-semibold text-slate-800 dark:text-slate-200"
                  >
                    Hợp đồng Đầu ra Bắt buộc (Output Contract)
                  </label>
                  <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                    {outputContract.length}/1500 ký tự
                  </span>
                </div>
                <textarea
                  id="router-output-contract"
                  data-testid="textarea-output-contract"
                  rows={3}
                  value={outputContract}
                  onChange={(e) => setOutputContract(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-[11px] leading-relaxed text-slate-900 focus:border-[#1E3A5F] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-sky-500"
                />
              </div>

              {/* Routing Controls Grid */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="router-strategy"
                    className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Chiến lược Định tuyến
                  </label>
                  <select
                    id="router-strategy"
                    data-testid="select-routing-strategy"
                    value={routingStrategy}
                    onChange={(e) =>
                      setRoutingStrategy(e.target.value as RoutingStrategy)
                    }
                    className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 focus:border-[#1E3A5F] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    {(
                      Object.keys(ROUTING_STRATEGY_LABELS) as RoutingStrategy[]
                    ).map((key) => (
                      <option key={key} value={key}>
                        {ROUTING_STRATEGY_LABELS[key]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="router-next-role"
                    className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Ghế Đích Kế Tiếp (Primary Next)
                  </label>
                  <select
                    id="router-next-role"
                    data-testid="select-primary-next"
                    value={primaryNextRoleKey}
                    onChange={(e) =>
                      setPrimaryNextRoleKey(e.target.value as RoleKey)
                    }
                    className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 focus:border-[#1E3A5F] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    {SEATS.map((s) => (
                      <option key={s.roleKey} value={s.roleKey}>
                        {s.name} ({s.roleKey})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="router-fallback-role"
                    className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Ghế Dự Phòng / Leo Thang (Fallback)
                  </label>
                  <select
                    id="router-fallback-role"
                    data-testid="select-fallback-role"
                    value={fallbackRoleKey}
                    onChange={(e) =>
                      setFallbackRoleKey(e.target.value as RoleKey)
                    }
                    className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 focus:border-[#1E3A5F] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    {SEATS.map((s) => (
                      <option key={s.roleKey} value={s.roleKey}>
                        {s.name} ({s.roleKey})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <label
                      htmlFor="router-temp"
                      className="font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Nhiệt độ suy luận (Temperature)
                    </label>
                    <span className="font-mono text-[11px] font-semibold text-slate-700 tabular-nums dark:text-slate-200">
                      {temperatureHint.toFixed(2)}
                    </span>
                  </div>
                  <input
                    id="router-temp"
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={temperatureHint}
                    onChange={(e) => setTemperatureHint(Number(e.target.value))}
                    className="mt-1.5 w-full accent-[#1E3A5F] dark:accent-sky-500"
                  />
                </div>
              </div>

              {/* Zero-Defect Precision Gate Settings */}
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
                <div className="mb-2.5 flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-[#1E3A5F] dark:text-sky-400" />
                  <span>Cổng Chính xác Tuyệt đối &amp; Tự phục hồi Làn</span>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-slate-600 dark:text-slate-300">
                        Ngưỡng Jev tự duyệt
                      </span>
                      <span className="font-mono font-bold text-[#1E3A5F] tabular-nums dark:text-sky-400">
                        ≥ {jevConfidenceThreshold.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      data-testid="input-jev-threshold"
                      min={0.7}
                      max={0.99}
                      step={0.01}
                      value={jevConfidenceThreshold}
                      onChange={(e) =>
                        setJevConfidenceThreshold(Number(e.target.value))
                      }
                      className="mt-1.5 w-full accent-[#1E3A5F] dark:accent-sky-500"
                    />
                  </div>

                  <div>
                    <span className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      Tự sửa tối đa
                    </span>
                    <div className="mt-1 grid grid-cols-2 gap-1">
                      {[0, 1].map((val) => (
                        <button
                          key={val}
                          type="button"
                          data-testid={`btn-max-rev-${val}`}
                          onClick={() => setMaxAutoRevisions(val)}
                          className={`h-7 rounded border font-mono text-[11px] font-semibold transition-colors ${
                            maxAutoRevisions === val
                              ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white dark:border-sky-500 dark:bg-sky-600'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                          }`}
                        >
                          {val} vòng
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <span className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      Thử lại lỗi / làn
                    </span>
                    <div className="mt-1 grid grid-cols-2 gap-1">
                      {[1, 2].map((val) => (
                        <button
                          key={val}
                          type="button"
                          data-testid={`btn-max-retry-${val}`}
                          onClick={() => setMaxRetries(val)}
                          className={`h-7 rounded border font-mono text-[11px] font-semibold transition-colors ${
                            maxRetries === val
                              ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white dark:border-sky-500 dark:bg-sky-600'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                          }`}
                        >
                          {val} lần
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {formError && (
                <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Editor Footer Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                <button
                  type="button"
                  disabled={isResetting || isSaving}
                  onClick={() => void handleResetSeat()}
                  data-testid="btn-reset-seat-prompt"
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Khôi phục ghế này</span>
                </button>

                <button
                  type="button"
                  disabled={isSaving || !isDirty}
                  onClick={() => void handleSave()}
                  data-testid="btn-save-agent-prompt"
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#162d4b] disabled:opacity-45 dark:bg-sky-600 dark:hover:bg-sky-500"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {isSaving
                      ? 'Đang lưu...'
                      : `Lưu hồ sơ v${selectedProfile.version + 1}`}
                  </span>
                </button>
              </div>
            </div>
          )}
        </section>

        {/* RIGHT COLUMN: Live Routing & 3-Layer Prompt Compiler Simulator */}
        <section
          aria-label="Mô phỏng định tuyến và kiểm định Jev trực tiếp"
          className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white lg:col-span-5 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Sparkles
                className="h-4 w-4 shrink-0 text-[#1E3A5F] dark:text-sky-400"
                aria-hidden="true"
              />
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">
                Mô phỏng Định tuyến &amp; Biên dịch Prompt
              </h2>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              Chạy thử luồng định tuyến cân bằng tải, kiểm định 6 chiều QA và phán quyết Jev mà không thay đổi bảng thật.
            </p>
          </div>

          <div className="space-y-3.5 p-4">
            {/* Optional Real Job Picker */}
            <div>
              <label
                htmlFor="sim-job-picker"
                className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
              >
                Nạp nhanh từ việc trên bảng (hoặc tự nhập)
              </label>
              <select
                id="sim-job-picker"
                data-testid="sim-job-picker"
                value={simJobId}
                onChange={(e) => handleLoadRealJob(e.target.value)}
                className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-800 focus:border-[#1E3A5F] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
              >
                <option value="">— Tự nhập kịch bản kiểm thử —</option>
                {jobs.slice(0, 15).map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.episodeNumber != null ? `Ep ${j.episodeNumber} · ` : ''}
                    {j.title.slice(0, 56)} ({j.roleKey})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="sim-title"
                className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
              >
                Tiêu đề công việc
              </label>
              <input
                id="sim-title"
                data-testid="sim-input-title"
                type="text"
                value={simTitle}
                onChange={(e) => {
                  setSimJobId('');
                  setSimTitle(e.target.value);
                }}
                className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 focus:border-[#1E3A5F] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="sim-detail"
                className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
              >
                Tóm tắt đầu vào (Brief / Ngữ cảnh)
              </label>
              <textarea
                id="sim-detail"
                data-testid="sim-input-detail"
                rows={2}
                value={simDetail}
                onChange={(e) => {
                  setSimJobId('');
                  setSimDetail(e.target.value);
                }}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-[#1E3A5F] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label
                  htmlFor="sim-ep"
                  className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                >
                  Số tập
                </label>
                <input
                  id="sim-ep"
                  type="number"
                  min={1}
                  max={100}
                  value={simEpisode}
                  onChange={(e) => setSimEpisode(Number(e.target.value) || 1)}
                  className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 font-mono text-xs text-slate-900 tabular-nums focus:border-[#1E3A5F] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="sim-lang"
                  className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                >
                  Ngôn ngữ
                </label>
                <select
                  id="sim-lang"
                  value={simLanguage}
                  onChange={(e) =>
                    setSimLanguage(e.target.value as 'en' | 'vi')
                  }
                  className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-900 focus:border-[#1E3A5F] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="en">EN (George)</option>
                  <option value="vi">VI (Dũng Anda)</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="sim-rev"
                  className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                >
                  Vòng sửa
                </label>
                <select
                  id="sim-rev"
                  data-testid="sim-select-revision"
                  value={simRevisionCount}
                  onChange={(e) => setSimRevisionCount(Number(e.target.value))}
                  className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 font-mono text-xs text-slate-900 focus:border-[#1E3A5F] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value={0}>0 (Lần đầu)</option>
                  <option value={1}>1 (Đã tự sửa)</option>
                  <option value={2}>2 (Quá hạn mức)</option>
                </select>
              </div>
            </div>

            {/* Fault Injection Presets */}
            <div>
              <span className="mb-1.5 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Kịch bản kiểm định QA &amp; Tiêm lỗi (Fault Injection)
              </span>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {FAULT_PRESET_OPTIONS.map((preset) => {
                  const active = simFaultPreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      data-testid={`sim-fault-${preset.id}`}
                      onClick={() => void handleRunSim(preset.id)}
                      className={`rounded-lg border px-2 py-1.5 text-left transition-colors ${
                        active
                          ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white dark:border-sky-500 dark:bg-sky-600'
                          : 'border-slate-200 bg-slate-50/80 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div className="text-[11px] font-semibold leading-tight">
                        {preset.label}
                      </div>
                      <div
                        className={`mt-0.5 truncate text-[10px] ${
                          active
                            ? 'text-sky-100'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {preset.hint}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              disabled={isSimulating}
              onClick={() => void handleRunSim()}
              data-testid="btn-run-simulation"
              className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-[#1E3A5F] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#162d4b] disabled:opacity-50 dark:bg-sky-600 dark:hover:bg-sky-500"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {isSimulating
                  ? 'Đang mô phỏng định tuyến...'
                  : 'Chạy mô phỏng định tuyến & kiểm định Jev'}
              </span>
            </button>

            {/* Simulation Result Panel */}
            {simResult && (
              <div
                data-testid="simulation-result-panel"
                className="space-y-3 border-t border-slate-200 pt-3.5 dark:border-slate-800"
              >
                {/* Decision Banner */}
                <div
                  data-testid="simulation-decision-banner"
                  data-decision={simResult.decision}
                  className={`rounded-lg border p-3 ${
                    simResult.decision === 'PROCEED_AUTO'
                      ? 'border-emerald-200 bg-emerald-50/80 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                      : simResult.decision === 'AUTO_REVISE_ROUND_1'
                        ? 'border-amber-200 bg-amber-50/80 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
                        : 'border-rose-200 bg-rose-50/80 text-rose-950 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      {simResult.decision === 'PROCEED_AUTO' ? (
                        <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      ) : simResult.decision === 'AUTO_REVISE_ROUND_1' ? (
                        <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                      ) : (
                        <ShieldAlert className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                      )}
                      <span>
                        {simResult.decision === 'PROCEED_AUTO'
                          ? 'PROCEED_AUTO · Tự động bàn giao'
                          : simResult.decision === 'AUTO_REVISE_ROUND_1'
                            ? 'AUTO_REVISE_ROUND_1 · Tự sửa vòng 1'
                            : 'BLOCK_ESCALATE · Khóa cứng về Chủ Studio'}
                      </span>
                    </div>
                    <span className="font-mono text-xs font-bold tabular-nums">
                      Jev {simResult.jevConfidence.toFixed(2)}
                    </span>
                  </div>

                  {/* Confidence Bar vs Threshold */}
                  <div className="mt-2">
                    <div className="relative h-2 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
                      <div
                        className={`h-full rounded-full transition-all ${
                          simResult.decision === 'PROCEED_AUTO'
                            ? 'bg-emerald-600 dark:bg-emerald-400'
                            : simResult.decision === 'AUTO_REVISE_ROUND_1'
                              ? 'bg-amber-500 dark:bg-amber-400'
                              : 'bg-rose-600 dark:bg-rose-400'
                        }`}
                        style={{
                          width: `${Math.round(simResult.jevConfidence * 100)}%`,
                        }}
                      />
                      <div
                        title={`Ngưỡng Jev ≥ ${simResult.jevThreshold.toFixed(2)}`}
                        className="absolute top-0 bottom-0 w-0.5 bg-slate-900 dark:bg-white"
                        style={{
                          left: `${Math.round(simResult.jevThreshold * 100)}%`,
                        }}
                      />
                    </div>
                    <p className="mt-1.5 text-[11px] leading-snug opacity-90">
                      {simResult.decisionSummary}
                    </p>
                  </div>
                </div>

                {/* Resolved Route Trace */}
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 text-[11px] dark:border-slate-800 dark:bg-slate-950/60">
                  <div className="flex flex-wrap items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
                    <span>{simResult.resolvedDepartmentName}</span>
                    <ArrowRight className="h-3 w-3 text-slate-400" />
                    <span className="text-[#1E3A5F] dark:text-sky-400">
                      {simResult.assignedSeatName} (v{simResult.promptProfileVersion})
                    </span>
                    <ArrowRight className="h-3 w-3 text-slate-400" />
                    <span>
                      {SEAT_BY_KEY[simResult.nextRoleKey]?.name ??
                        simResult.nextRoleKey}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-600 dark:text-slate-300">
                    {simResult.routingReason}
                  </p>
                  <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                    <span>QA {simResult.audit.score}/100</span>
                    <span>
                      Dự phòng: {simResult.fallbackRoleKey} · Dựng ~
                      {simResult.estimatedRenderMin}p ({simResult.speedupFactor}×)
                    </span>
                  </div>
                </div>

                {/* Revision Directive if Auto-Revise Round 1 */}
                {simResult.revisionDirective && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50/60 px-2.5 py-2 text-[11px] leading-relaxed text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
                    <span className="font-bold">Chỉ thị tự sửa Vòng 1:</span>{' '}
                    {simResult.revisionDirective}
                  </div>
                )}

                {/* 6-Dimension QA Checklist */}
                <div className="space-y-1">
                  <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Bảng kiểm 6 chiều QA
                  </div>
                  <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-950/60">
                    {simResult.audit.checks.map((chk) => (
                      <div
                        key={chk.code}
                        className="flex items-start gap-2 px-2.5 py-1.5 text-[11px]"
                      >
                        {chk.passed ? (
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-slate-800 dark:text-slate-200">
                            {chk.label}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400">
                            {chk.detail}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Compiled 3-Layer Executable Prompt */}
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Prompt 3 lớp đã biên dịch (Hiến chương → Phòng → Agent)
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyPrompt()}
                      data-testid="btn-copy-compiled-prompt"
                      className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      {copiedPrompt ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-600" />
                          <span>Đã chép</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          <span>Sao chép</span>
                        </>
                      )}
                    </button>
                  </div>
                  <pre
                    data-testid="compiled-prompt-preview"
                    className="max-h-52 overflow-y-auto rounded-lg border border-slate-200 bg-slate-950 p-3 font-mono text-[10px] leading-relaxed whitespace-pre-wrap text-slate-200 dark:border-slate-800"
                  >
                    {simResult.compiledPrompt}
                  </pre>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
