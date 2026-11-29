import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  addDispatch,
  addJobMessage,
  answerQuestion,
  approveAndHandoff,
  bumpJobProgress,
  checkResourceHealth,
  deleteDispatch,
  fetchBootstrapIfChanged,
  getBackendEngineMetrics,
  getPromptRouterConfig,
  getStudio,
  promoteDispatch,
  raiseQuestion,
  readInitialStudioBootstrap,
  registerVideo,
  requestRevision,
  resetPromptRouterDefaults,
  runAutomationCycle,
  runPrecisionAudit,
  setJobPolicyViolationsForPreview,
  simulatePromptRoute,
  submitForApproval,
  updateAgentPromptProfile,
  updateJobStatus,
  type BackendEngineMetrics,
  type PromptRouterConfigResponse,
  type RenderSpeedProfile,
  type RoutingStrategy,
  type SimulationFaultPreset,
} from './api/studioActions';
import { BossDesk } from './components/BossDesk';
import type { BoardFilter } from './components/DispatchBoard';
import { LobbyOverview } from './components/LobbyOverview';
import { OfficeFloorPlan } from './components/OfficeFloorPlan';
import { PriorityToastStack } from './components/PriorityToastStack';
import { SlideDrawer } from './components/SlideDrawer';
import { StudioFooter } from './components/StudioFooter';
import { StudioHeader, type StudioViewTab } from './components/StudioHeader';
import { VideoVault } from './components/VideoVault';
import type {
  ApprovalRequest,
  JobStatus,
  PolicyViolation,
  RoleKey,
  StudioData,
  VideoEntry,
} from './types/studio';

const AUTO_HEALTH_REFRESH_INTERVAL_MS = 60 * 60 * 1000;

const BriefIntakeDesk = lazy(() =>
  import('./components/BriefIntakeDesk').then((m) => ({
    default: m.BriefIntakeDesk,
  }))
);
const CommandPaletteModal = lazy(() =>
  import('./components/CommandPaletteModal').then((m) => ({
    default: m.CommandPaletteModal,
  }))
);
const DispatchBoard = lazy(() =>
  import('./components/DispatchBoard').then((m) => ({
    default: m.DispatchBoard,
  }))
);
const PromptRouterStudio = lazy(() =>
  import('./components/PromptRouterStudio').then((m) => ({
    default: m.PromptRouterStudio,
  }))
);
const ResourceRoom = lazy(() =>
  import('./components/ResourceRoom').then((m) => ({
    default: m.ResourceRoom,
  }))
);
import {
  computeDaysUntilExpiry,
  computePipelineAnalytics,
  computeStudioStats,
  groupJobsByStatus,
} from './utils/studioLogic';
import {
  detectStudioTransitionToasts,
  dismissToast,
  enqueueToast,
  pruneExpiredToasts,
  reconcileResolvedToasts,
  type CreateToastInput,
  type PriorityToast,
  type ToastActionLink,
} from './utils/toastNotifications';
import {
  computeDepartmentFlowSummary,
  DEFAULT_AUTOMATION_POLICY,
  type AutomationLogEntry,
  type AutomationLogKind,
  type AutomationPolicy,
} from './utils/workflowEngine';

function normalizeServerLogKind(kind: string): AutomationLogKind {
  switch (kind) {
    case 'complete_and_register_video':
    case 'jev_auto_approve':
    case 'submit_completed_job':
    case 'start_idle_lane_job':
    case 'bump_running_job':
    case 'promote_dispatch':
    case 'precision_audit':
    case 'turbo_render_step':
    case 'qa_blocked':
    case 'auto_revise_round_1':
    case 'self_heal_recovery':
      return kind;
    default:
      return 'bump_running_job';
  }
}

const EMPTY_STUDIO: StudioData = {
  jobs: [],
  dispatches: [],
  approvals: [],
  questions: [],
  presences: [],
  resources: [],
  messages: [],
  videos: [],
};

export function App() {
  const initialBootstrap = useMemo(() => readInitialStudioBootstrap(), []);
  const [studio, setStudio] = useState<StudioData | null>(
    () => initialBootstrap?.studio ?? null
  );
  const [isLoading, setIsLoading] = useState(() => !initialBootstrap);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Focused 4-workspace tab navigation (defaults to Boss Desk — Bàn Chủ)
  const [activeTab, setActiveTab] = useState<StudioViewTab>('boss');
  const [boardFilter, setBoardFilter] = useState<BoardFilter>('all');
  const [roleFilter, setRoleFilter] = useState<RoleKey | 'all'>('all');

  // Slide-Over Drawers & Modals
  const [isBriefDrawerOpen, setIsBriefDrawerOpen] = useState(false);
  const [isResourceDrawerOpen, setIsResourceDrawerOpen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);

  // Closed-Loop Workflow Automation & Backend Precision Engine State
  const [isAutoPilotActive, setIsAutoPilotActive] = useState(false);
  const [isRunningCycle, setIsRunningCycle] = useState(false);
  const [isAuditingQa, setIsAuditingQa] = useState(false);
  const runningCycleRef = useRef(false);
  const bootstrapEtagRef = useRef<string | null>(
    initialBootstrap?.etag ?? null
  );
  const [renderProfile, setRenderProfile] =
    useState<RenderSpeedProfile>('turbo_parallel');
  const [backendMetrics, setBackendMetrics] =
    useState<BackendEngineMetrics | null>(
      () => initialBootstrap?.metrics ?? null
    );
  const [routerConfig, setRouterConfig] =
    useState<PromptRouterConfigResponse | null>(null);
  const [isLoadingRouterConfig, setIsLoadingRouterConfig] = useState(false);
  const [automationPolicy, setAutomationPolicy] = useState<AutomationPolicy>(
    DEFAULT_AUTOMATION_POLICY
  );
  const [automationLog, setAutomationLog] = useState<AutomationLogEntry[]>([]);

  const [lastHealthSyncAt, setLastHealthSyncAt] = useState<string>(() =>
    new Date().toISOString()
  );
  const [toasts, setToasts] = useState<PriorityToast[]>([]);
  const isToastPausedRef = useRef(false);
  const prevStudioRef = useRef<StudioData | null>(
    initialBootstrap?.studio ?? null
  );
  const prevMetricsRef = useRef<BackendEngineMetrics | null>(
    initialBootstrap?.metrics ?? null
  );
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof document === 'undefined') return false;
    return document.documentElement.classList.contains('dark');
  });

  const pushToast = useCallback((input: CreateToastInput) => {
    setToasts((prev) => enqueueToast(prev, input));
  }, []);

  const showNotice = useCallback(
    (message: string, title = 'Cập nhật Studio') => {
      pushToast({
        priority: 'info',
        category: 'general',
        title,
        message,
      });
    },
    [pushToast]
  );

  const handleDismissToast = useCallback((id: string) => {
    setToasts((prev) => dismissToast(prev, id));
  }, []);

  const handleClearAllToasts = useCallback(() => {
    setToasts([]);
  }, []);

  const handleTriggerToastAction = useCallback(
    (action: ToastActionLink, toastId: string) => {
      if (action.targetTab) {
        setActiveTab(action.targetTab);
      }
      if (action.scrollTargetId) {
        window.setTimeout(() => {
          document
            .getElementById(action.scrollTargetId!)
            ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 80);
      }
      setToasts((prev) => dismissToast(prev, toastId));
    },
    []
  );

  const applyStudioSnapshot = useCallback(
    (
      nextStudio: StudioData,
      nextMetrics?: BackendEngineMetrics | null
    ): Set<string> => {
      const resolvedMetrics =
        nextMetrics !== undefined ? nextMetrics : prevMetricsRef.current;
      const detected = detectStudioTransitionToasts({
        prevStudio: prevStudioRef.current,
        nextStudio,
        prevMetrics: prevMetricsRef.current,
        nextMetrics: resolvedMetrics,
      });

      prevStudioRef.current = nextStudio;
      if (nextMetrics !== undefined) {
        prevMetricsRef.current = nextMetrics;
      }

      setStudio(nextStudio);
      if (nextMetrics) {
        setBackendMetrics(nextMetrics);
      }

      setToasts((prev) => {
        let queue = reconcileResolvedToasts(prev, nextStudio);
        for (const item of detected) {
          queue = enqueueToast(queue, item);
        }
        return queue;
      });

      return new Set(
        detected
          .map((item) => item.dedupeKey)
          .filter((key): key is string => Boolean(key))
      );
    },
    []
  );

  const appendAutomationLogs = useCallback((entries: AutomationLogEntry[]) => {
    if (entries.length === 0) return;
    setAutomationLog((prev) => [...entries, ...prev].slice(0, 24));
  }, []);

  // Auto-prune expired timed toasts every 500ms (pauses cleanly while hovered)
  useEffect(() => {
    const intervalId = window.setInterval(() => {
      if (isToastPausedRef.current) return;
      setToasts((prev) =>
        prev.length === 0 ? prev : pruneExpiredToasts(prev, Date.now())
      );
    }, 500);
    return () => window.clearInterval(intervalId);
  }, []);

  // Global keyboard shortcut: Ctrl+K / Cmd+K to open Command Palette
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  const loadStudio = useCallback(
    async (isManualRefresh = false) => {
      if (isManualRefresh) {
        setIsRefreshing(true);
      } else if (!prevStudioRef.current) {
        setIsLoading(true);
      }

      try {
        const [data, metrics, router] = await Promise.all([
          getStudio(),
          getBackendEngineMetrics({ renderProfile }).catch(() => null),
          isManualRefresh || activeTab === 'router'
            ? getPromptRouterConfig().catch(() => null)
            : Promise.resolve(null),
        ]);
        applyStudioSnapshot(data, metrics);
        if (router) setRouterConfig(router);
        if (isManualRefresh) {
          showNotice(
            'Đã đồng bộ toàn bộ dữ liệu Studio, Prompt Router và động cơ kiểm định nội dung.',
            'Đồng bộ hoàn tất'
          );
        }
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Không thể tải dữ liệu từ máy chủ Agent Studio.';
        pushToast({
          priority: 'critical',
          category: 'system_error',
          title: 'Lỗi kết nối hệ thống Studio',
          message: msg,
          meta: 'Kiểm tra kết nối backend hoặc thử đồng bộ lại',
          dedupeKey: 'system-load-error',
        });
      } finally {
        setIsLoading(false);
        setIsLoadingRouterConfig(false);
        setIsRefreshing(false);
      }
    },
    [renderProfile, activeTab, applyStudioSnapshot, showNotice, pushToast]
  );

  // Skip initial network waterfall when SSR bootstrap already hydrated Frame 1
  const didInitialMountRef = useRef(false);
  useEffect(() => {
    if (!didInitialMountRef.current) {
      didInitialMountRef.current = true;
      if (initialBootstrap) {
        return;
      }
    }
    void loadStudio(false);
  }, [initialBootstrap, loadStudio]);

  // Lazy-fetch Prompt Router configuration only when visiting Prompt Router tab
  useEffect(() => {
    if (activeTab !== 'router' || routerConfig) return;
    let cancelled = false;
    setIsLoadingRouterConfig(true);
    void getPromptRouterConfig()
      .then((cfg) => {
        if (!cancelled) setRouterConfig(cfg);
      })
      .catch(() => {
        // Non-blocking fallback
      })
      .finally(() => {
        if (!cancelled) setIsLoadingRouterConfig(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab, routerConfig]);

  // Visibility-aware ETag polling every 5 seconds (HTTP 304 = 0 bytes when unchanged)
  useEffect(() => {
    let cancelled = false;
    const intervalId = window.setInterval(() => {
      if (runningCycleRef.current) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      void (async () => {
        try {
          const result = await fetchBootstrapIfChanged(bootstrapEtagRef.current);
          if (!cancelled && result.changed) {
            bootstrapEtagRef.current = result.etag;
            applyStudioSnapshot(result.studio, result.metrics);
          }
        } catch {
          // Keep showing the last good snapshot.
        }
      })();
    }, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [applyStudioSnapshot]);

  const handleCheckResourceHealth = useCallback(
    async (options?: { silent?: boolean }) => {
      try {
        const next = await checkResourceHealth({ providerIds: ['all'] });
        applyStudioSnapshot(next);
        setLastHealthSyncAt(new Date().toISOString());
        if (!options?.silent) {
          pushToast({
            priority: 'success',
            category: 'general',
            title: 'Kiểm tra Nguồn AI hoàn tất',
            message:
              'Đã cập nhật tình trạng sức khỏe và hạn dùng cho toàn bộ nhà cung cấp AI.',
          });
        }
      } catch (err) {
        if (!options?.silent) {
          pushToast({
            priority: 'critical',
            category: 'system_error',
            title: 'Lỗi kiểm tra sức khỏe Nguồn AI',
            message:
              err instanceof Error ? err.message : 'Không thể kiểm tra nguồn AI.',
          });
        }
      }
    },
    [applyStudioSnapshot, pushToast]
  );

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      void handleCheckResourceHealth({ silent: true });
    }, AUTO_HEALTH_REFRESH_INTERVAL_MS);
    return () => window.clearInterval(intervalId);
  }, [handleCheckResourceHealth]);

  const handleToggleTheme = () => {
    setIsDark((prev) => {
      const next = !prev;
      if (next) {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
      try {
        localStorage.setItem('agent-studio-theme', next ? 'dark' : 'light');
      } catch {
        // Ignore storage restrictions
      }
      return next;
    });
  };

  const handleAddDispatch = async (
    brief: string,
    roleKey: RoleKey,
    nextRoleKey?: RoleKey
  ) => {
    const next = await addDispatch({ brief, roleKey, nextRoleKey });
    setStudio(next);
    showNotice('Đã thêm brief mới vào hàng chờ tiếp nhận (addDispatch).');
  };

  const handleDeleteDispatch = async (id: string) => {
    const next = await deleteDispatch({ id });
    setStudio(next);
    showNotice('Đã xóa brief khỏi hàng chờ tiếp nhận (deleteDispatch).');
  };

  const handlePromoteDispatch = async (id: string) => {
    const next = await promoteDispatch({ id });
    setStudio(next);
    showNotice(
      'Đã nâng brief thành việc mới ở trạng thái Đang xếp hàng — queued (promoteDispatch).'
    );
  };

  const handleUpdateJobStatus = useCallback(
    async (id: string, status: JobStatus) => {
      const next = await updateJobStatus({ id, status });
      setStudio(next);
      showNotice(`Đã cập nhật trạng thái việc sang ${status} (updateJobStatus).`);
    },
    [showNotice]
  );

  const handleBumpJobProgress = useCallback(
    async (id: string) => {
      const next = await bumpJobProgress({ id });
      setStudio(next);
      showNotice('Đã tăng tiến độ công việc thêm 1 bước (bumpJobProgress).');
    },
    [showNotice]
  );

  const handleSubmitForApproval = async (params: {
    jobId: string;
    fromRoleKey: RoleKey;
    suggestedNextRoleKey: RoleKey;
    summary: string;
    suggestedNextBrief: string;
    artifactIds: string[];
  }) => {
    const next = await submitForApproval(params);
    setStudio(next);
    showNotice(
      `Ghế ${params.fromRoleKey} đã trình kết quả lên Bàn Chủ Studio để xem/nghe thử và duyệt bàn giao sang ${params.suggestedNextRoleKey} (submitForApproval).`
    );
  };

  const handleRaiseQuestion = async (params: {
    jobId: string;
    fromRoleKey: RoleKey;
    question: string;
    quickOptions: string[];
  }) => {
    try {
      const next = await raiseQuestion(params);
      const emittedKeys = applyStudioSnapshot(next);
      const created = next.questions.find(
        (q) => q.jobId === params.jobId && q.status === 'open'
      );
      const dedupeKey = created
        ? `urgent-question-${created.id}`
        : `urgent-question-job-${params.jobId}`;
      if (!emittedKeys.has(dedupeKey)) {
        pushToast({
          priority: 'urgent',
          category: 'urgent_question',
          title: `Câu hỏi khẩn từ ghế ${params.fromRoleKey}`,
          message: params.question,
          meta: 'Tạm dừng luồng · Cần Chủ Studio chốt ngay',
          dedupeKey,
          autoDismissMs: null,
          action: {
            label: 'Trả lời ngay',
            targetTab: 'boss',
            scrollTargetId: 'khu-f',
          },
        });
      }
    } catch (err) {
      pushToast({
        priority: 'critical',
        category: 'system_error',
        title: 'Không thể gửi câu hỏi khẩn',
        message:
          err instanceof Error ? err.message : 'Lỗi máy chủ khi gửi câu hỏi.',
      });
    }
  };

  const handleApproveAndHandoff = async (params: {
    approvalId: string;
    targetRoleKey: RoleKey;
    overrideBrief?: string;
    autoStart: boolean;
  }) => {
    try {
      const next = await approveAndHandoff(params);
      applyStudioSnapshot(next);
      pushToast({
        priority: 'success',
        category: 'general',
        title: `Đã duyệt & bàn giao sang ${params.targetRoleKey}`,
        message: params.autoStart
          ? 'Công việc đã được kích hoạt chạy ngay trên làn đích.'
          : 'Công việc đã được xếp hàng chờ trên làn đích.',
      });
    } catch (err) {
      pushToast({
        priority: 'critical',
        category: 'system_error',
        title: 'Lỗi duyệt bàn giao',
        message:
          err instanceof Error
            ? err.message
            : 'Không thể duyệt bàn giao trên server.',
      });
    }
  };

  const handleRequestRevision = async (params: {
    approvalId: string;
    feedback: string;
  }) => {
    const next = await requestRevision(params);
    applyStudioSnapshot(next);
    pushToast({
      priority: 'urgent',
      category: 'auto_revise',
      title: 'Đã gửi yêu cầu chỉnh sửa',
      message: 'Công việc đã quay lại trạng thái Đang chạy kèm phản hồi của Chủ Studio.',
    });
  };

  const handleAnswerQuestion = async (params: {
    questionId: string;
    reply: string;
  }) => {
    const next = await answerQuestion(params);
    applyStudioSnapshot(next);
    pushToast({
      priority: 'success',
      category: 'general',
      title: 'Đã chốt câu hỏi khẩn',
      message: `Chỉ đạo "${params.reply.slice(0, 72)}" đã được chuyển xuống làn sản xuất để tiếp tục.`,
    });
  };

  const handleAddJobMessage = async (jobId: string, body: string) => {
    const next = await addJobMessage({ jobId, sender: 'boss', body });
    applyStudioSnapshot(next);
    showNotice(
      'Đã gửi tin nhắn của Chủ Studio vào luồng của việc — đang chờ ghế phản hồi.',
      'Đã gửi tin nhắn'
    );
  };

  const handleTogglePolicyViolationPreview = async (
    jobId: string,
    violations: PolicyViolation[]
  ) => {
    const next = await setJobPolicyViolationsForPreview({ jobId, violations });
    const emittedKeys = applyStudioSnapshot(next);
    const qaKey = `qa-block-job-${jobId}`;
    if (violations.length > 0) {
      if (!emittedKeys.has(qaKey)) {
        pushToast({
          priority: 'critical',
          category: 'qa_block',
          title: `Cổng QA khóa cứng (${violations.map((v) => v.code).join(', ')})`,
          message:
            'Phát hiện vi phạm 4 luật cứng QA — đã khóa nút Duyệt & Chuyển đội thi công.',
          meta: `${violations.length} vi phạm · Giữ tại Kiểm chứng`,
          dedupeKey: qaKey,
          action: {
            label: 'Mở Bàn Chủ',
            targetTab: 'boss',
            scrollTargetId: 'khu-f',
          },
        });
      }
    } else {
      pushToast({
        priority: 'success',
        category: 'general',
        title: 'Đạt đủ 4/4 luật cứng Muse QA',
        message: 'Đã mở khóa nút Duyệt & Chuyển đội thi công cho thẻ việc.',
      });
    }
  };

  const currentStudio = studio ?? EMPTY_STUDIO;
  const jobs = currentStudio.jobs;
  const dispatches = currentStudio.dispatches;
  const approvals = currentStudio.approvals;
  const questions = currentStudio.questions;
  const presences = currentStudio.presences;
  const resources = currentStudio.resources;
  const messages = currentStudio.messages;
  const videos = currentStudio.videos;

  /**
   * Executes 1..N prioritized closed-loop actions atomically on the server
   * inside the backend concurrency mutex, enforcing 6-dimension precision QA,
   * duplicate-episode collision guards, and turbo parallel render optimization
   * in a single round-trip.
   */
  const executePlannedAutomationCycle = useCallback(
    async (maxActions: number) => {
      if (runningCycleRef.current) return;
      runningCycleRef.current = true;
      setIsRunningCycle(true);

      try {
        const result = await runAutomationCycle({
          maxActions,
          renderProfile,
          policy: {
            autoBalanceLanes: automationPolicy.autoBalanceLanes,
            autoSubmitCompleted: automationPolicy.autoSubmitCompleted,
            jevAutoApproveSafe: automationPolicy.jevAutoApproveSafe,
            autoRegisterCompletedVideo:
              automationPolicy.autoRegisterCompletedVideo,
            autoPromoteDispatches: automationPolicy.autoPromoteDispatches,
          },
        });

        applyStudioSnapshot(result.studio, result.metrics);
        if (result.metrics.multiThreadHealth) {
          setRouterConfig((prev) =>
            prev
              ? { ...prev, multiThreadHealth: result.metrics.multiThreadHealth! }
              : prev
          );
        }

        const nowIso = new Date().toISOString();
        const executedLogs: AutomationLogEntry[] = result.executedActions.map(
          (item, index) => ({
            id: `srv-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: nowIso,
            kind: normalizeServerLogKind(item.kind),
            badge: item.badge,
            summary: item.summary,
            auditScore: item.auditScore,
            durationMs: result.durationMs,
          })
        );

        const blockedLogs: AutomationLogEntry[] = result.skippedBlocked.map(
          (blk, index) => ({
            id: `blk-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: nowIso,
            kind: 'qa_blocked',
            badge: 'CHẶN QA',
            summary: `Job #${blk.jobId}: ${blk.reason}`,
            durationMs: result.durationMs,
          })
        );

        const combinedLogs = [...executedLogs, ...blockedLogs];
        appendAutomationLogs(combinedLogs);

        // Emit prioritized push notifications for batch completion, auto-revision, and QA blocks
        if (blockedLogs.length > 0) {
          pushToast({
            priority: 'critical',
            category: 'qa_block',
            title: `Cổng QA chặn ${blockedLogs.length} thẻ vi phạm`,
            message: blockedLogs[0]!.summary,
            meta: `Khóa cứng 4 luật QA · ${result.durationMs}ms`,
            dedupeKey: `cycle-qa-blocked-${blockedLogs.length}`,
            action: {
              label: 'Xử lý tại Bàn Chủ',
              targetTab: 'boss',
              scrollTargetId: 'khu-f',
            },
          });
        }

        const autoRevised = executedLogs.filter(
          (l) => l.kind === 'auto_revise_round_1'
        );
        if (autoRevised.length > 0) {
          pushToast({
            priority: 'urgent',
            category: 'auto_revise',
            title: `Jev kích hoạt Tự sửa Vòng 1 (${autoRevised.length} thẻ)`,
            message: autoRevised[0]!.summary,
            meta: 'Giới hạn tối đa 1 vòng tự sửa · Đang chạy lại',
            action: {
              label: 'Mở Prompt Router',
              targetTab: 'router',
            },
          });
        }

        if (executedLogs.length === 0 && blockedLogs.length === 0) {
          showNotice(
            'Mọi làn đang ổn định hoặc đang chờ Chủ Studio chốt ngoại lệ QA / câu hỏi mở.',
            'Động cơ Backend ổn định'
          );
        } else if (maxActions >= 6 && executedLogs.length > 0) {
          const healthyLanes =
            result.metrics.multiThreadHealth?.healthyLaneCount ?? 6;
          const badgeCounts = new Map<string, number>();
          for (const log of executedLogs) {
            badgeCounts.set(log.badge, (badgeCounts.get(log.badge) ?? 0) + 1);
          }
          const breakdown = Array.from(badgeCounts.entries())
            .map(([badge, count]) => `${count}× ${badge}`)
            .join(' · ');
          const leadSummary = executedLogs[0]!.summary;
          const shortLead =
            leadSummary.length > 76
              ? `${leadSummary.slice(0, 73)}…`
              : leadSummary;
          pushToast({
            priority: 'success',
            category: 'batch_complete',
            title: `Hoàn tất batch 6 luồng (${executedLogs.length} tác vụ)`,
            message: `${breakdown} — ${shortLead}`,
            meta: `${result.durationMs}ms · Dựng ${result.metrics.renderSpeed.speedupFactor}× · ${healthyLanes}/6 làn khỏe`,
            action: {
              label: 'Xem Prompt Router',
              targetTab: 'router',
            },
          });
        } else if (executedLogs.length === 1) {
          pushToast({
            priority: 'success',
            category: 'batch_complete',
            title: `Hoàn tất nhịp: ${executedLogs[0]!.badge}`,
            message: executedLogs[0]!.summary,
            meta: `${result.durationMs}ms · QA ${executedLogs[0]!.auditScore ?? 100}/100`,
          });
        } else if (executedLogs.length > 1) {
          pushToast({
            priority: 'success',
            category: 'batch_complete',
            title: `Hoàn tất ${executedLogs.length} tác vụ đồng thời`,
            message: executedLogs.map((l) => l.badge).join(' · '),
            meta: `${result.durationMs}ms · Tốc độ ${result.metrics.renderSpeed.speedupFactor}×`,
          });
        }
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Không thể chạy chu kỳ tự động trên server.';
        pushToast({
          priority: 'critical',
          category: 'system_error',
          title: 'Lỗi nghiêm trọng chu kỳ tự động',
          message: msg,
          meta: 'Hệ thống đã bảo toàn dữ liệu nguyên tử · Thử lại sau khi kiểm tra',
          dedupeKey: 'cycle-critical-error',
        });
      } finally {
        runningCycleRef.current = false;
        setIsRunningCycle(false);
      }
    },
    [
      renderProfile,
      automationPolicy,
      applyStudioSnapshot,
      appendAutomationLogs,
      showNotice,
      pushToast,
    ]
  );

  const handleRunPrecisionAudit = useCallback(async () => {
    if (isAuditingQa) return;
    setIsAuditingQa(true);
    try {
      const started = performance.now();
      const result = await runPrecisionAudit({
        renderProfile,
        enforceGate: true,
      });
      const elapsedMs = Math.max(1, Math.round(performance.now() - started));
      if (result.enforcedBlockedJobIds.length > 0) {
        const freshStudio = await getStudio();
        applyStudioSnapshot(freshStudio, result.metrics);
      } else {
        prevMetricsRef.current = result.metrics;
        setBackendMetrics(result.metrics);
      }
      appendAutomationLogs([
        {
          id: `audit-${Date.now()}`,
          timestamp: result.checkedAt,
          kind: 'precision_audit',
          badge: 'KIỂM ĐỊNH 6 CHIỀU',
          summary: `Đạt ${result.metrics.contentAccuracyPercent}% độ chính xác (${result.metrics.passedJobCount}/${result.metrics.auditedJobCount} thẻ sạch) · Dựng ${result.metrics.renderSpeed.speedupFactor}× (~${result.metrics.renderSpeed.optimizedMinPerEp}p/tập).`,
          auditScore: result.metrics.contentAccuracyPercent,
          durationMs: elapsedMs,
        },
      ]);
      if (result.enforcedBlockedJobIds.length > 0) {
        pushToast({
          priority: 'critical',
          category: 'qa_block',
          title: `Khóa cứng ${result.enforcedBlockedJobIds.length} thẻ vi phạm QA`,
          message: `Kiểm định 6 chiều đạt ${result.metrics.contentAccuracyPercent}% — các thẻ lỗi đã bị chuyển về Kiểm chứng.`,
          meta: `${elapsedMs}ms · Khóa cứng 4 luật QA`,
          action: {
            label: 'Xem Bảng điều phối',
            targetTab: 'dispatch',
          },
        });
      } else {
        pushToast({
          priority: 'success',
          category: 'general',
          title: `Kiểm định 6 chiều đạt ${result.metrics.contentAccuracyPercent}%`,
          message: `${result.metrics.passedJobCount}/${result.metrics.auditedJobCount} thẻ đạt chuẩn tuyệt đối · Dựng ${result.metrics.renderSpeed.speedupFactor}× (~${result.metrics.renderSpeed.optimizedMinPerEp}p/tập).`,
          meta: `${elapsedMs}ms · 0 vi phạm luật cứng`,
        });
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Lỗi khi chạy kiểm định 6 chiều.';
      pushToast({
        priority: 'critical',
        category: 'system_error',
        title: 'Lỗi nghiêm trọng bộ kiểm định QA',
        message: msg,
        dedupeKey: 'qa-audit-error',
      });
    } finally {
      setIsAuditingQa(false);
    }
  }, [
    isAuditingQa,
    renderProfile,
    applyStudioSnapshot,
    appendAutomationLogs,
    pushToast,
  ]);

  const handleChangeRenderProfile = useCallback(
    (nextProfile: RenderSpeedProfile) => {
      setRenderProfile(nextProfile);
      void getBackendEngineMetrics({ renderProfile: nextProfile })
        .then((metrics) => {
          prevMetricsRef.current = metrics;
          setBackendMetrics(metrics);
          showNotice(
            `Đã chuyển chế độ dựng sang ${
              nextProfile === 'turbo_parallel'
                ? `Turbo 3 làn (${metrics.renderSpeed.speedupFactor}× · ~${metrics.renderSpeed.optimizedMinPerEp}p/tập)`
                : nextProfile === 'precision_max'
                  ? `Siêu chính xác (${metrics.renderSpeed.speedupFactor}× · Khóa QA ≥90đ)`
                  : `Chuẩn (${metrics.renderSpeed.speedupFactor}×)`
            }.`,
            'Đổi chế độ dựng'
          );
        })
        .catch(() => {
          // Keep last metrics snapshot
        });
    },
    [showNotice]
  );

  const handleRunSingleAutoPilotStep = useCallback(async () => {
    await executePlannedAutomationCycle(1);
  }, [executePlannedAutomationCycle]);

  const handleRunSmartBatchCycle = useCallback(async () => {
    await executePlannedAutomationCycle(6);
  }, [executePlannedAutomationCycle]);

  const handleSaveAgentPromptProfile = useCallback(
    async (params: {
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
    }) => {
      try {
        const res = await updateAgentPromptProfile(params);
        setRouterConfig((prev) =>
          prev ? { ...prev, profiles: res.profiles } : prev
        );
        pushToast({
          priority: 'success',
          category: 'prompt_saved',
          title: `Đã lưu Prompt Router · ${params.roleKey}`,
          message: `Cập nhật lên phiên bản v${res.profile.version} (ngưỡng Jev ≥ ${params.jevConfidenceThreshold.toFixed(2)}, khóa cứng 4 luật QA).`,
        });
      } catch (err) {
        pushToast({
          priority: 'critical',
          category: 'system_error',
          title: 'Lỗi lưu hồ sơ Prompt Router',
          message:
            err instanceof Error ? err.message : 'Không thể lưu cấu hình Prompt.',
        });
        throw err;
      }
    },
    [pushToast]
  );

  const handleResetPromptRouterDefaults = useCallback(
    async (roleKey?: RoleKey) => {
      const res = await resetPromptRouterDefaults({ roleKey });
      const freshConfig = await getPromptRouterConfig().catch(() => null);
      if (freshConfig) {
        setRouterConfig(freshConfig);
      } else {
        setRouterConfig((prev) =>
          prev ? { ...prev, profiles: res.profiles } : prev
        );
      }
      showNotice(
        roleKey
          ? `Đã khôi phục Prompt mặc định và mạch sức khỏe cho ghế ${roleKey}.`
          : `Đã khôi phục mặc định toàn bộ ${res.resetCount} ghế AI và đặt lại mạch 6 làn.`
      );
    },
    [showNotice]
  );

  const handleSimulatePromptRoute = useCallback(
    async (params: {
      jobId?: string | null;
      title: string;
      detail: string;
      episodeNumber?: number | null;
      language: 'en' | 'vi';
      sourceRoleKey?: RoleKey | null;
      revisionCount: number;
      faultPreset: SimulationFaultPreset;
      renderProfile: RenderSpeedProfile;
    }) => {
      return simulatePromptRoute(params);
    },
    []
  );

  // Continuous Auto-Pilot interval respects automationPolicy.tickIntervalSec
  useEffect(() => {
    if (!isAutoPilotActive) return;
    const intervalMs = automationPolicy.tickIntervalSec * 1000;
    const intervalId = window.setInterval(() => {
      void executePlannedAutomationCycle(1);
    }, intervalMs);
    return () => window.clearInterval(intervalId);
  }, [
    isAutoPilotActive,
    automationPolicy.tickIntervalSec,
    executePlannedAutomationCycle,
  ]);

  const handleChangeAutomationPolicy = useCallback(
    (patch: Partial<AutomationPolicy>) => {
      setAutomationPolicy((prev) => ({ ...prev, ...patch }));
    },
    []
  );

  const stats = useMemo(() => computeStudioStats(jobs), [jobs]);
  const grouped = useMemo(() => groupJobsByStatus(jobs), [jobs]);
  const pipelineAnalytics = useMemo(
    () => computePipelineAnalytics(jobs, questions, approvals),
    [jobs, questions, approvals]
  );
  const flowSummary = useMemo(
    () =>
      computeDepartmentFlowSummary(
        currentStudio,
        automationPolicy,
        backendMetrics
      ),
    [currentStudio, automationPolicy, backendMetrics]
  );

  const pendingApprovalCount = useMemo(
    () => approvals.filter((a) => a.status === 'pending').length,
    [approvals]
  );
  const openQuestionCount = useMemo(
    () => questions.filter((q) => q.status === 'open').length,
    [questions]
  );
  const openMessageCount = useMemo(
    () =>
      messages.filter((m) => m.sender === 'boss' && m.status === 'open').length,
    [messages]
  );
  const completedVideoCount = videos.length;
  const expiringResourceCount = useMemo(
    () =>
      resources.filter((r) => {
        const d = computeDaysUntilExpiry(r.expiresAt);
        return d !== null && d < 14;
      }).length,
    [resources]
  );

  const handleQuickApproveFromPalette = (apr: ApprovalRequest) => {
    void handleApproveAndHandoff({
      approvalId: apr.id,
      targetRoleKey: apr.suggestedNextRoleKey,
      overrideBrief: apr.suggestedNextBrief,
      autoStart: true,
    });
  };

  const handleUpdateVideoSource = useCallback(
    async (
      video: VideoEntry,
      next: {
        driveFileId: string;
        driveUrl: string;
        durationSec?: number | null;
        sizeBytes?: number | null;
      }
    ) => {
      const updatedStudio = await registerVideo({
        episodeNumber: video.episodeNumber,
        title: video.title,
        driveFileId: next.driveFileId,
        driveUrl: next.driveUrl,
        durationSec: next.durationSec ?? video.durationSec ?? undefined,
        sizeBytes: next.sizeBytes ?? video.sizeBytes ?? undefined,
        loudnessLufs: video.loudnessLufs ?? undefined,
        completedAt: video.completedAt ?? new Date().toISOString(),
        jobId: video.jobId ?? undefined,
      });
      bootstrapEtagRef.current = null;
      applyStudioSnapshot(updatedStudio);
      pushToast({
        priority: 'success',
        category: 'general',
        title: `Đã cập nhật nguồn video Tập #${String(video.episodeNumber).padStart(3, '0')}`,
        message: 'Đã lưu link Google Drive / MP4 mới vào Kho Video và sẵn sàng phát ngay.',
      });
    },
    [applyStudioSnapshot, pushToast]
  );

  return (
    <div className="flex min-h-screen w-full max-w-full flex-col overflow-x-clip bg-slate-50 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100">
      <StudioHeader
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        isDark={isDark}
        onToggleTheme={handleToggleTheme}
        pendingApprovalCount={pendingApprovalCount}
        openQuestionCount={openQuestionCount}
        completedVideoCount={completedVideoCount}
        pendingDispatchCount={dispatches.length}
        expiringResourceCount={expiringResourceCount}
        openMessageCount={openMessageCount}
        isRefreshing={isRefreshing}
        onRefresh={() => void loadStudio(true)}
        onOpenBriefDrawer={() => setIsBriefDrawerOpen(true)}
        onOpenResourceDrawer={() => setIsResourceDrawerOpen(true)}
        onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
        onJumpToMessages={() => setActiveTab('dispatch')}
      />

      {isCommandPaletteOpen && (
        <Suspense fallback={null}>
          <CommandPaletteModal
            isOpen={isCommandPaletteOpen}
            onClose={() => setIsCommandPaletteOpen(false)}
            jobs={jobs}
            dispatches={dispatches}
            resources={resources}
            approvals={approvals}
            questions={questions}
            isAutoPilotActive={isAutoPilotActive}
            onToggleAutoPilot={() => setIsAutoPilotActive((prev) => !prev)}
            onRunSingleAutoPilotStep={() =>
              void handleRunSingleAutoPilotStep()
            }
            onNavigateTab={setActiveTab}
            onOpenBriefDrawer={() => setIsBriefDrawerOpen(true)}
            onOpenResourceDrawer={() => setIsResourceDrawerOpen(true)}
            onFilterBySeat={(roleKey) => {
              setRoleFilter(roleKey);
              setBoardFilter('all');
              setActiveTab('dispatch');
            }}
            onBumpJobProgress={(jobId) => void handleBumpJobProgress(jobId)}
            onQuickApprove={handleQuickApproveFromPalette}
            onCheckResourceHealth={() => void handleCheckResourceHealth()}
          />
        </Suspense>
      )}

      <SlideDrawer
        isOpen={isBriefDrawerOpen}
        onClose={() => setIsBriefDrawerOpen(false)}
        title="Giao việc mới"
        subtitle="Gửi brief vào hàng chờ và chọn chuỗi bàn giao Agent A → B"
        testId="brief-intake-drawer"
      >
        {isBriefDrawerOpen && (
          <Suspense
            fallback={
              <div className="h-40 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
            }
          >
            <BriefIntakeDesk
              dispatches={dispatches}
              onAddDispatch={handleAddDispatch}
              onPromoteDispatch={handlePromoteDispatch}
              onDeleteDispatch={handleDeleteDispatch}
            />
          </Suspense>
        )}
      </SlideDrawer>

      <SlideDrawer
        isOpen={isResourceDrawerOpen}
        onClose={() => setIsResourceDrawerOpen(false)}
        title="Nguồn AI & Sức khỏe hệ thống"
        subtitle={`${resources.length} nhà cung cấp AI · Tự động kiểm tra mỗi 60 phút`}
        testId="resource-room-drawer"
      >
        {isResourceDrawerOpen && (
          <Suspense
            fallback={
              <div className="h-40 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
            }
          >
            <ResourceRoom
              resources={resources}
              lastSyncAt={lastHealthSyncAt}
              onCheckResourceHealth={handleCheckResourceHealth}
            />
          </Suspense>
        )}
      </SlideDrawer>

      <PriorityToastStack
        toasts={toasts}
        onDismiss={handleDismissToast}
        onClearAll={handleClearAllToasts}
        onPauseChange={(paused) => {
          isToastPausedRef.current = paused;
        }}
        onTriggerAction={handleTriggerToastAction}
      />

      <main className="mx-auto w-full min-w-0 max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
        {isLoading ? (
          <div aria-busy="true" className="space-y-4">
            <div className="h-20 rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
            <div className="h-52 rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
          </div>
        ) : activeTab === 'boss' ? (
          <div className="min-w-0 space-y-8">
            <LobbyOverview
              stats={stats}
              analytics={pipelineAnalytics}
              flowSummary={flowSummary}
              runningJobs={grouped.running}
              queuedJobs={grouped.queued}
              isAutoPilotActive={isAutoPilotActive}
              isRunningCycle={isRunningCycle}
              isAuditingQa={isAuditingQa}
              renderProfile={renderProfile}
              backendMetrics={backendMetrics}
              automationPolicy={automationPolicy}
              automationLog={automationLog}
              onChangeAutomationPolicy={handleChangeAutomationPolicy}
              onChangeRenderProfile={handleChangeRenderProfile}
              onRunPrecisionAudit={() => void handleRunPrecisionAudit()}
              onToggleAutoPilot={() => setIsAutoPilotActive((prev) => !prev)}
              onRunSingleAutoPilotStep={() =>
                void handleRunSingleAutoPilotStep()
              }
              onRunSmartBatchCycle={() => void handleRunSmartBatchCycle()}
              onSelectStatusFilter={(status) => {
                setBoardFilter(status);
                setActiveTab('dispatch');
              }}
              onSelectSeatFilter={(roleKey) => {
                setRoleFilter(roleKey);
                setBoardFilter('all');
                setActiveTab('dispatch');
              }}
              onOpenVault={() => setActiveTab('videos')}
              isDark={isDark}
            />

            <OfficeFloorPlan
              jobs={jobs}
              presences={presences}
              questions={questions}
              isDark={isDark}
            />

            <BossDesk
              jobs={jobs}
              approvals={approvals}
              questions={questions}
              onApproveAndHandoff={handleApproveAndHandoff}
              onRequestRevision={handleRequestRevision}
              onAnswerQuestion={handleAnswerQuestion}
              onTogglePolicyViolationPreview={
                handleTogglePolicyViolationPreview
              }
            />

            <VideoVault
              videos={videos}
              compact
              onOpenFullVault={() => setActiveTab('videos')}
              onUpdateVideoSource={handleUpdateVideoSource}
            />
          </div>
        ) : activeTab === 'router' ? (
          <Suspense
            fallback={
              <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
            }
          >
            <PromptRouterStudio
              departments={routerConfig?.departments ?? []}
              guardrails={routerConfig?.guardrails ?? []}
              profiles={routerConfig?.profiles ?? []}
              multiThreadHealth={
                routerConfig?.multiThreadHealth ??
                backendMetrics?.multiThreadHealth ??
                null
              }
              backendMetrics={backendMetrics}
              jobs={jobs}
              renderProfile={renderProfile}
              isLoadingConfig={isLoadingRouterConfig}
              isRunningCycle={isRunningCycle}
              isAuditingQa={isAuditingQa}
              onSaveProfile={handleSaveAgentPromptProfile}
              onResetDefaults={handleResetPromptRouterDefaults}
              onRunSimulation={handleSimulatePromptRoute}
              onRunSixLaneWave={handleRunSmartBatchCycle}
              onRunPrecisionAudit={handleRunPrecisionAudit}
            />
          </Suspense>
        ) : activeTab === 'videos' ? (
          <VideoVault
            videos={videos}
            onUpdateVideoSource={handleUpdateVideoSource}
          />
        ) : activeTab === 'dispatch' ? (
          <Suspense
            fallback={
              <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
            }
          >
            <DispatchBoard
              jobs={jobs}
              messages={messages}
              approvals={approvals}
              activeFilter={boardFilter}
              onChangeFilter={setBoardFilter}
              selectedRoleFilter={roleFilter}
              onChangeRoleFilter={setRoleFilter}
              onUpdateJobStatus={(id, status) =>
                void handleUpdateJobStatus(id, status)
              }
              onBumpJobProgress={(id) => void handleBumpJobProgress(id)}
              onSubmitForApproval={handleSubmitForApproval}
              onRaiseQuestion={handleRaiseQuestion}
              onUpdateJobQaViolations={handleTogglePolicyViolationPreview}
              onAddJobMessage={handleAddJobMessage}
            />
          </Suspense>
        ) : (
          <OfficeFloorPlan
            jobs={jobs}
            presences={presences}
            questions={questions}
            isDark={isDark}
            eager3D
          />
        )}
      </main>

      <StudioFooter />
    </div>
  );
}
