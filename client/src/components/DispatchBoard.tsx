import { useMemo, useState } from 'react';
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../../server/src/actions";
import {
  ArrowRight,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Columns3,
  ExternalLink,
  FileText,
  HelpCircle,
  LayoutList,
  MessageSquare,
  Plus,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Volume2,
  X,
} from 'lucide-react';
import {
  POLICY_RULE_DEFINITIONS,
  SEAT_BY_KEY,
  SEATS,
} from '../data/studioData';
import type {
  Job,
  JobMessage,
  JobStatus,
  PolicyRuleCode,
  PolicyViolation,
  RoleKey,
} from '../types/studio';
import {
  ALL_JOB_STATUSES,
  ALL_POLICY_RULE_CODES,
  buildRelayHandoffProposal,
  buildViolationsFromSelfChecks,
  calculateProgressPercent,
  canBumpJobProgress,
  filterJobsByCriteria,
  formatShortDateVi,
  getDefaultNextRoleKey,
  getJobSelfChecks,
  groupJobsByStatus,
} from '../utils/studioLogic';
import { SlideDrawer } from './SlideDrawer';
import { JOB_STATUS_META, StatusBadge } from './StatusBadge';

const FIELDS = actionFields<typeof Actions>();

const QA_RULE_SHORT_LABELS: Record<
  PolicyRuleCode,
  { categoryLabel: string; tagVi: string }
> = {
  RULE_VI_TTS_MODEL: {
    categoryLabel: 'TTS model',
    tagVi: 'ElevenLabs eleven_v4',
  },
  RULE_VOICE_FIXED: {
    categoryLabel: 'Voice fix',
    tagVi: 'Giọng cố định theo ngôn ngữ (VI: Dũng Anda · EN: George)',
  },
  RULE_EP2_BGM: {
    categoryLabel: 'Music presence',
    tagVi: 'Nhạc nền ambient từ đầu (Tập 2+)',
  },
  RULE_NO_HYDROGEN_FINAL: {
    categoryLabel: 'Review-only gate',
    tagVi: 'Kiểm duyệt chỉ soát — không xuất bản cuối',
  },
};

export type BoardFilter = 'all' | JobStatus;
export type BoardViewMode = 'list' | 'kanban';

interface DispatchBoardProps {
  jobs: Job[];
  /** Space v4: all per-job message threads (job_messages), createdAt order. */
  messages: JobMessage[];
  activeFilter: BoardFilter;
  onChangeFilter: (filter: BoardFilter) => void;
  selectedRoleFilter?: RoleKey | 'all';
  onChangeRoleFilter?: (role: RoleKey | 'all') => void;
  onUpdateJobStatus: (id: string, status: JobStatus) => void;
  onBumpJobProgress: (id: string) => void;
  onSubmitForApproval: (params: {
    jobId: string;
    fromRoleKey: RoleKey;
    suggestedNextRoleKey: RoleKey;
    summary: string;
    suggestedNextBrief: string;
    artifactIds: string[];
  }) => Promise<void>;
  onRaiseQuestion: (params: {
    jobId: string;
    fromRoleKey: RoleKey;
    question: string;
    quickOptions: string[];
  }) => Promise<void>;
  onUpdateJobQaViolations: (
    jobId: string,
    violations: PolicyViolation[]
  ) => Promise<void>;
  /** Space v4: posts a boss message into the job's thread (addJobMessage). */
  onAddJobMessage: (jobId: string, body: string) => Promise<void>;
}

function formatMessageTimeVi(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
  }).format(date);
}

const GROUP_ORDER: {
  status: JobStatus;
  title: string;
  headerAccent: string;
}[] = [
  {
    status: 'paused_for_input',
    title: 'Chờ chủ trả lời',
    headerAccent:
      'bg-orange-50/70 text-orange-950 dark:bg-orange-950/30 dark:text-orange-200',
  },
  {
    status: 'waiting_user',
    title: 'Chờ duyệt',
    headerAccent:
      'bg-amber-50/70 text-amber-950 dark:bg-amber-950/25 dark:text-amber-200',
  },
  {
    status: 'waiting_qa',
    title: 'Kiểm chứng QA',
    headerAccent:
      'bg-purple-50/70 text-purple-950 dark:bg-purple-950/25 dark:text-purple-200',
  },
  {
    status: 'running',
    title: 'Đang chạy',
    headerAccent:
      'bg-emerald-50/60 text-emerald-950 dark:bg-emerald-950/25 dark:text-emerald-200',
  },
  {
    status: 'queued',
    title: 'Xếp hàng',
    headerAccent:
      'bg-sky-50/60 text-sky-950 dark:bg-sky-950/25 dark:text-sky-200',
  },
  {
    status: 'done',
    title: 'Đã xong',
    headerAccent:
      'bg-slate-50/80 text-slate-800 dark:bg-slate-950/50 dark:text-slate-300',
  },
];

export function DispatchBoard({
  jobs,
  messages,
  activeFilter,
  onChangeFilter,
  selectedRoleFilter,
  onChangeRoleFilter,
  onUpdateJobStatus,
  onBumpJobProgress,
  onSubmitForApproval,
  onRaiseQuestion,
  onUpdateJobQaViolations,
  onAddJobMessage,
}: DispatchBoardProps) {
  // Default collapsed so rows start super clean; click QA ring badge to expand inline real-time checklist
  const [expandedQaChecklistJobId, setExpandedQaChecklistJobId] = useState<
    string | null
  >(null);
  const [inspectJobId, setInspectJobId] = useState<string | null>(null);
  const [relayOverrides, setRelayOverrides] = useState<
    Record<string, RoleKey>
  >({});
  const [busyJobId, setBusyJobId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [internalRoleFilter, setInternalRoleFilter] = useState<
    RoleKey | 'all'
  >('all');
  const [viewMode, setViewMode] = useState<BoardViewMode>('list');
  // Space v4: per-job message thread state (thread lives in the detail drawer)
  const [messageDrafts, setMessageDrafts] = useState<Record<string, string>>(
    {}
  );
  const [messageErrors, setMessageErrors] = useState<Record<string, string>>(
    {}
  );
  const [sendingMessageJobId, setSendingMessageJobId] = useState<
    string | null
  >(null);

  const activeRoleFilter = selectedRoleFilter ?? internalRoleFilter;
  const handleRoleFilterChange = (role: RoleKey | 'all') => {
    setInternalRoleFilter(role);
    onChangeRoleFilter?.(role);
  };

  const filteredJobs = useMemo(
    () =>
      filterJobsByCriteria(jobs, {
        query: searchQuery,
        roleKey: activeRoleFilter,
      }),
    [jobs, searchQuery, activeRoleFilter]
  );

  const grouped = useMemo(
    () => groupJobsByStatus(filteredJobs),
    [filteredJobs]
  );

  const inspectedJob = useMemo(
    () => (inspectJobId ? jobs.find((j) => j.id === inspectJobId) ?? null : null),
    [jobs, inspectJobId]
  );

  const messagesByJob = useMemo(() => {
    const map = new Map<string, JobMessage[]>();
    for (const message of messages) {
      const list = map.get(message.jobId);
      if (list) {
        list.push(message);
      } else {
        map.set(message.jobId, [message]);
      }
    }
    return map;
  }, [messages]);

  const openBossCountByJob = useMemo(() => {
    const map = new Map<string, number>();
    for (const [jobId, list] of messagesByJob) {
      map.set(
        jobId,
        list.filter((m) => m.sender === 'boss' && m.status === 'open').length
      );
    }
    return map;
  }, [messagesByJob]);

  const handleSendBossMessage = async (job: Job) => {
    const body = (messageDrafts[job.id] ?? '').trim();
    if (!body) {
      setMessageErrors((prev) => ({
        ...prev,
        [job.id]: 'Hãy nhập nội dung tin nhắn trước khi gửi.',
      }));
      return;
    }
    setSendingMessageJobId(job.id);
    setMessageErrors((prev) => ({ ...prev, [job.id]: '' }));
    try {
      await onAddJobMessage(job.id, body);
      setMessageDrafts((prev) => ({ ...prev, [job.id]: '' }));
    } catch (error) {
      setMessageErrors((prev) => ({
        ...prev,
        [job.id]:
          error instanceof Error
            ? error.message
            : 'Gửi tin nhắn thất bại, hãy thử lại.',
      }));
    } finally {
      setSendingMessageJobId(null);
    }
  };

  const filterTabs: { id: BoardFilter; label: string; count: number }[] = [
    { id: 'all', label: 'Tất cả', count: filteredJobs.length },
    { id: 'running', label: 'Đang chạy', count: grouped.running.length },
    { id: 'waiting_user', label: 'Chờ duyệt', count: grouped.waiting_user.length },
    { id: 'paused_for_input', label: 'Chờ trả lời', count: grouped.paused_for_input.length },
    { id: 'waiting_qa', label: 'QA', count: grouped.waiting_qa.length },
    { id: 'queued', label: 'Xếp hàng', count: grouped.queued.length },
    { id: 'done', label: 'Đã xong', count: grouped.done.length },
  ];

  const visibleGroups =
    activeFilter === 'all'
      ? GROUP_ORDER.filter((g) => grouped[g.status].length > 0)
      : GROUP_ORDER.filter((g) => g.status === activeFilter);

  const handleToggleRuleCheck = async (
    job: Job,
    ruleCode: PolicyRuleCode,
    checked: boolean
  ) => {
    const currentChecks = getJobSelfChecks(job);
    const nextChecks: Record<PolicyRuleCode, boolean> = {
      ...currentChecks,
      [ruleCode]: checked,
    };
    const nextViolations = buildViolationsFromSelfChecks(nextChecks);
    setBusyJobId(job.id);
    try {
      await onUpdateJobQaViolations(job.id, nextViolations);
    } finally {
      setBusyJobId(null);
    }
  };

  const handleVerifyAllRules = async (job: Job) => {
    setBusyJobId(job.id);
    try {
      await onUpdateJobQaViolations(job.id, []);
    } finally {
      setBusyJobId(null);
    }
  };

  const handleRelaySubmitForApproval = async (job: Job) => {
    const nextSeat =
      relayOverrides[job.id] ??
      job.nextRoleKey ??
      getDefaultNextRoleKey(job.roleKey);
    const proposal = buildRelayHandoffProposal(job, nextSeat);
    setBusyJobId(job.id);
    try {
      await onSubmitForApproval({
        jobId: job.id,
        fromRoleKey: job.roleKey,
        suggestedNextRoleKey: proposal.suggestedNextRoleKey,
        summary: proposal.summary,
        suggestedNextBrief: proposal.suggestedNextBrief,
        artifactIds: job.artifacts.map((a) => a.id),
      });
      setInspectJobId(null);
    } finally {
      setBusyJobId(null);
    }
  };

  const handleTriggerHotQuestion = async (job: Job) => {
    setBusyJobId(job.id);
    try {
      const seat = SEAT_BY_KEY[job.roleKey];
      await onRaiseQuestion({
        jobId: job.id,
        fromRoleKey: job.roleKey,
        question: `${seat?.name ?? job.roleKey} xin ý kiến về "${job.title}": Chủ studio muốn ưu tiên nhịp kể chậm sâu (-22 LUFS) hay xuất kèm bản đề cương tóm tắt chương trước khi chuyển giao?`,
        quickOptions: [
          'Ưu tiên nhịp kể chậm sâu (-22 LUFS) & chuyển giao ngay',
          'Xuất kèm bản tóm tắt chương lên Drive rồi trình duyệt',
          'Giữ nguyên cấu hình chuẩn của Studio',
        ],
      });
      setInspectJobId(null);
    } finally {
      setBusyJobId(null);
    }
  };

  return (
    <>
      <section
        id="khu-c"
        aria-labelledby="heading-khu-c"
        className="space-y-4"
      >
        {/* Clean Toolbar Header */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <h1
              id="heading-khu-c"
              className="text-base font-bold tracking-tight text-slate-900 sm:text-lg dark:text-slate-50"
            >
              Bảng điều phối công việc
            </h1>
            <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
              {filteredJobs.length} việc
            </span>
          </div>

          {/* Search + Seat Filter + View Switcher */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1 sm:w-60 sm:flex-none">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                data-testid="dispatch-search-input"
                placeholder="Tìm tập phim, ghế AI..."
                className="h-9 w-full rounded-lg border border-slate-200 bg-white pr-7 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A5F] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Xóa từ khóa"
                  className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <select
              aria-label="Lọc theo ghế"
              data-testid="dispatch-role-filter"
              value={activeRoleFilter}
              onChange={(e) =>
                handleRoleFilterChange(e.target.value as RoleKey | 'all')
              }
              className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-[#1E3A5F] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <option value="all">Tất cả 9 ghế</option>
              {SEATS.map((s) => (
                <option key={s.roleKey} value={s.roleKey}>
                  {s.name}
                </option>
              ))}
            </select>

            <div
              role="group"
              aria-label="Chế độ xem"
              className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900"
            >
              <button
                type="button"
                data-testid="btn-view-list"
                onClick={() => setViewMode('list')}
                className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors ${
                  viewMode === 'list'
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                <LayoutList className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Danh sách</span>
              </button>
              <button
                type="button"
                data-testid="btn-view-kanban"
                onClick={() => setViewMode('kanban')}
                className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors ${
                  viewMode === 'kanban'
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                <Columns3 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Kanban</span>
              </button>
            </div>
          </div>
        </div>

        {/* Clean Status Filter Strip (Only in List Mode) */}
        {viewMode === 'list' && (
          <div
            role="tablist"
            aria-label="Lọc theo 6 trạng thái"
            className="flex items-center gap-1 overflow-x-auto pb-0.5"
          >
            {filterTabs.map((tab) => {
              const selected = activeFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => onChangeFilter(tab.id)}
                  className={`h-8 rounded-lg px-3 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    selected
                      ? 'bg-[#1E3A5F] text-white dark:bg-sky-600'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  {tab.label}{' '}
                  <span className="font-mono opacity-75">({tab.count})</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Board Surface */}
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          {viewMode === 'kanban' ? (
            <div
              data-testid="dispatch-kanban-view"
              className="grid grid-cols-1 divide-y divide-slate-200 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 xl:divide-x xl:divide-y-0 dark:divide-slate-800"
            >
              {GROUP_ORDER.map((group) => {
                const items = grouped[group.status];
                return (
                  <div
                    key={group.status}
                    data-testid={`kanban-col-${group.status}`}
                    className="flex flex-col bg-slate-50/30 dark:bg-slate-950/20"
                  >
                    <div
                      className={`flex items-center justify-between border-b border-slate-200 px-3 py-2 text-xs dark:border-slate-800 ${group.headerAccent}`}
                    >
                      <span className="truncate font-semibold">{group.title}</span>
                      <span className="font-mono font-bold tabular-nums">
                        {items.length}
                      </span>
                    </div>
                    <div className="flex-1 space-y-2 p-2.5">
                      {items.length === 0 ? (
                        <p className="py-5 text-center text-[11px] text-slate-400">
                          Trống
                        </p>
                      ) : (
                        items.map((job) => {
                          const seat = SEAT_BY_KEY[job.roleKey];
                          const percent = calculateProgressPercent(job);
                          const bumpable = canBumpJobProgress(job);
                          const selfChecks = getJobSelfChecks(job);
                          const passedCount = ALL_POLICY_RULE_CODES.filter(
                            (c) => selfChecks[c]
                          ).length;

                          return (
                            <div
                              key={job.id}
                              data-testid={`kanban-card-${job.id}`}
                              className="space-y-2 rounded-lg border border-slate-200 bg-white p-2.5 text-xs dark:border-slate-800 dark:bg-slate-900"
                            >
                              <div className="flex items-center justify-between gap-1 text-[11px] text-slate-500">
                                <span className="font-medium text-slate-700 dark:text-slate-300">
                                  {seat?.shortTitle ?? job.roleKey}
                                </span>
                                <span className="font-mono tabular-nums">
                                  QA {passedCount}/4
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => setInspectJobId(job.id)}
                                className="block text-left font-semibold leading-snug text-slate-900 hover:text-[#1E3A5F] dark:text-slate-100 dark:hover:text-sky-400"
                              >
                                {job.title}
                              </button>
                              {(openBossCountByJob.get(job.id) ?? 0) > 0 && (
                                <span
                                  data-testid={`kanban-messages-waiting-${job.id}`}
                                  className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
                                >
                                  <MessageSquare
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                  />
                                  <span>
                                    Chờ trả lời:{' '}
                                    {openBossCountByJob.get(job.id)}
                                  </span>
                                </span>
                              )}
                              {percent !== null && (
                                <div className="h-1 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                                  <div
                                    className="h-full bg-emerald-600"
                                    style={{ width: `${percent}%` }}
                                  />
                                </div>
                              )}
                              <div className="flex min-w-0 items-center justify-between gap-1 pt-1">
                                <select
                                  aria-label={`Đổi trạng thái ${job.title}`}
                                  value={job.status}
                                  onChange={(e) =>
                                    onUpdateJobStatus(
                                      job.id,
                                      e.target.value as JobStatus
                                    )
                                  }
                                  className="h-7 min-w-0 flex-1 truncate rounded border border-slate-200 bg-slate-50 px-1.5 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                                >
                                  {ALL_JOB_STATUSES.map((st) => (
                                    <option key={st} value={st}>
                                      {JOB_STATUS_META[st].label}
                                    </option>
                                  ))}
                                </select>
                                {bumpable && (
                                  <button
                                    type="button"
                                    onClick={() => onBumpJobProgress(job.id)}
                                    className="inline-flex h-7 shrink-0 items-center rounded border border-slate-200 bg-white px-1.5 font-mono text-[10px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                                  >
                                    +1
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div
              data-testid="dispatch-list-view"
              className="divide-y divide-slate-200 dark:divide-slate-800"
            >
              {visibleGroups.map((group) => {
                const items = grouped[group.status];

                return (
                  <div
                    key={group.status}
                    data-testid={`job-group-${group.status}`}
                  >
                    <div
                      className={`flex items-center justify-between px-4 py-2 text-xs sm:px-5 ${group.headerAccent}`}
                    >
                      <span className="font-semibold">{group.title}</span>
                      <span className="font-mono tabular-nums opacity-75">
                        {items.length}
                      </span>
                    </div>

                    <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
                      {items.map((job) => {
                        const seat = SEAT_BY_KEY[job.roleKey];
                        const nextSeatKey =
                          relayOverrides[job.id] ??
                          job.nextRoleKey ??
                          getDefaultNextRoleKey(job.roleKey);
                        const nextSeat = SEAT_BY_KEY[nextSeatKey];
                        const percent = calculateProgressPercent(job);
                        const bumpable = canBumpJobProgress(job);
                        const qaReport = job.qaReport ?? {
                          passed: true,
                          checkedBy: 'kiem-chung',
                          violations: [],
                        };
                        const selfChecks = getJobSelfChecks(job);
                        const passedRuleCount = ALL_POLICY_RULE_CODES.filter(
                          (code) => selfChecks[code]
                        ).length;
                        const totalRules = ALL_POLICY_RULE_CODES.length;
                        const allRulesVerified =
                          passedRuleCount === totalRules;
                        const hasViolations =
                          qaReport.violations.length > 0 || !allRulesVerified;
                        const isQaChecklistOpen =
                          expandedQaChecklistJobId === job.id;
                        const isBusy = busyJobId === job.id;

                        const ringRadius = 6;
                        const ringCircumference = 2 * Math.PI * ringRadius;
                        const completionRatio =
                          totalRules > 0 ? passedRuleCount / totalRules : 1;
                        const strokeDashoffset =
                          ringCircumference * (1 - completionRatio);

                        return (
                          <article
                            key={job.id}
                            data-testid={`job-card-${job.id}`}
                            className="space-y-3 px-4 py-3.5 transition-colors hover:bg-slate-50/50 sm:px-5 dark:hover:bg-slate-800/25"
                          >
                            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                              {/* Left: Concise Job Info */}
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex flex-wrap items-center gap-2 text-xs">
                                  <StatusBadge variant={job.status} />
                                  <span className="inline-flex items-center gap-1 font-medium text-slate-600 dark:text-slate-300">
                                    <span>{seat?.shortTitle ?? job.roleKey}</span>
                                    <ArrowRight className="h-3 w-3 text-slate-400" aria-hidden="true" />
                                    <span className="text-[#1E3A5F] dark:text-sky-400">
                                      {nextSeat?.shortTitle ?? nextSeatKey}
                                    </span>
                                  </span>
                                  {job.episodeNumber && (
                                    <span className="font-mono text-[11px] text-slate-500">
                                      · Tập {job.episodeNumber} {job.language ?? ''}
                                    </span>
                                  )}
                                  <span className="text-slate-400 tabular-nums">
                                    · {formatShortDateVi(job.updatedAt)}
                                  </span>
                                </div>

                                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                                  {job.title}
                                </h3>

                                {percent !== null && (
                                  <div className="flex max-w-xs items-center gap-2.5 pt-1">
                                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                                      <div
                                        className={`h-full rounded-full ${
                                          job.status === 'running'
                                            ? 'bg-emerald-600'
                                            : 'bg-slate-400'
                                        }`}
                                        style={{ width: `${percent}%` }}
                                      />
                                    </div>
                                    <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                                      {job.progressDone}/{job.progressTotal}
                                    </span>
                                  </div>
                                )}
                              </div>

                              {/* Right: QA SVG Ring + Quick Actions + Detail Drawer */}
                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                {/* Interactive QA Status Badge with SVG Progress Ring */}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedQaChecklistJobId(
                                      isQaChecklistOpen ? null : job.id
                                    )
                                  }
                                  aria-expanded={isQaChecklistOpen}
                                  aria-label={`Mở rộng checklist QA cho ${job.title}`}
                                  data-testid={`job-qa-badge-${job.id}`}
                                  className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
                                    hasViolations
                                      ? 'border-red-300 bg-red-50 text-red-800 hover:bg-red-100 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300'
                                      : 'border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100/70 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-300'
                                  }`}
                                >
                                  <svg
                                    viewBox="0 0 16 16"
                                    aria-hidden="true"
                                    data-testid={`qa-progress-ring-${job.id}`}
                                    className="h-4 w-4 -rotate-90 shrink-0"
                                  >
                                    <circle
                                      cx="8"
                                      cy="8"
                                      r={ringRadius}
                                      fill="none"
                                      stroke="currentColor"
                                      strokeWidth="2.2"
                                      className="opacity-20"
                                    />
                                    <circle
                                      cx="8"
                                      cy="8"
                                      r={ringRadius}
                                      fill="none"
                                      stroke="currentColor"
                                      strokeWidth="2.2"
                                      strokeLinecap="round"
                                      strokeDasharray={ringCircumference}
                                      strokeDashoffset={strokeDashoffset}
                                      className="transition-all duration-300"
                                    />
                                  </svg>
                                  <span className="font-mono tabular-nums">
                                    QA {passedRuleCount}/{totalRules}
                                  </span>
                                  <span data-testid={`btn-qa-checklist-${job.id}`}>
                                    {isQaChecklistOpen ? (
                                      <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                                    ) : (
                                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                                    )}
                                  </span>
                                </button>

                                <select
                                  aria-label={`Đổi trạng thái ${job.title}`}
                                  data-action="updateJobStatus"
                                  value={job.status}
                                  onChange={(e) =>
                                    onUpdateJobStatus(
                                      job.id,
                                      e.target.value as JobStatus
                                    )
                                  }
                                  className="h-8 rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs font-medium text-slate-700 focus:border-[#1E3A5F] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                                >
                                  {ALL_JOB_STATUSES.map((st) => (
                                    <option key={st} value={st}>
                                      {JOB_STATUS_META[st].label}
                                    </option>
                                  ))}
                                </select>

                                {bumpable && (
                                  <button
                                    type="button"
                                    data-action="bumpJobProgress"
                                    onClick={() => onBumpJobProgress(job.id)}
                                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                                  >
                                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>+1</span>
                                  </button>
                                )}

                                {/* Space v4: per-job message thread — waiting badge + shortcut into the drawer thread */}
                                {(openBossCountByJob.get(job.id) ?? 0) > 0 && (
                                  <span
                                    data-testid={`job-messages-waiting-${job.id}`}
                                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 text-xs font-semibold text-amber-800 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
                                  >
                                    <MessageSquare
                                      className="h-3.5 w-3.5"
                                      aria-hidden="true"
                                    />
                                    <span>
                                      Chờ trả lời:{' '}
                                      {openBossCountByJob.get(job.id)}
                                    </span>
                                  </span>
                                )}

                                <button
                                  type="button"
                                  onClick={() => setInspectJobId(job.id)}
                                  data-testid={`btn-job-messages-${job.id}`}
                                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                                >
                                  <MessageSquare
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  <span>
                                    Tin nhắn (
                                    {messagesByJob.get(job.id)?.length ?? 0})
                                  </span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => setInspectJobId(job.id)}
                                  data-testid={`btn-open-job-drawer-${job.id}`}
                                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#162d4b] dark:bg-sky-600 dark:hover:bg-sky-500"
                                >
                                  <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Chi tiết &amp; Chuyển ghế</span>
                                </button>
                              </div>
                            </div>

                            {/* Expandable Real-Time QA Checklist */}
                            {isQaChecklistOpen && (
                              <div
                                data-testid={`qa-checklist-panel-${job.id}`}
                                className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-950/60"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
                                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                                    <ClipboardCheck className="h-3.5 w-3.5 text-[#1E3A5F] dark:text-sky-400" aria-hidden="true" />
                                    <span>
                                      Checklist tự kiểm QA ({passedRuleCount}/4 đạt)
                                    </span>
                                  </span>
                                  {!allRulesVerified && (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() =>
                                        void handleVerifyAllRules(job)
                                      }
                                      className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                                    >
                                      <CheckSquare className="h-3 w-3" aria-hidden="true" />
                                      <span>Xác nhận đạt 4/4</span>
                                    </button>
                                  )}
                                </div>

                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                  {ALL_POLICY_RULE_CODES.map((code) => {
                                    const def = POLICY_RULE_DEFINITIONS[code];
                                    const shortMeta =
                                      QA_RULE_SHORT_LABELS[code];
                                    const checked = selfChecks[code];

                                    return (
                                      <label
                                        key={code}
                                        data-testid={`qa-check-item-${job.id}-${code}`}
                                        className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 transition-colors ${
                                          checked
                                            ? 'border-emerald-200 bg-white dark:border-emerald-900/60 dark:bg-slate-900'
                                            : 'border-red-200 bg-red-50/60 dark:border-red-900/60 dark:bg-red-950/30'
                                        }`}
                                      >
                                        <input
                                          type="checkbox"
                                          checked={checked}
                                          disabled={isBusy}
                                          onChange={(e) =>
                                            void handleToggleRuleCheck(
                                              job,
                                              code,
                                              e.target.checked
                                            )
                                          }
                                          className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600"
                                        />
                                        <div className="min-w-0 flex-1">
                                          <div className="flex items-center justify-between gap-2">
                                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                                              {shortMeta.categoryLabel}
                                            </span>
                                            <span className="font-mono text-[10px] text-slate-400">
                                              {code}
                                            </span>
                                          </div>
                                          <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                                            {def.title}
                                          </p>
                                        </div>
                                      </label>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Job Detail, Artifacts & Agent B Relay Slide-Over Drawer */}
      <SlideDrawer
        isOpen={Boolean(inspectedJob)}
        onClose={() => setInspectJobId(null)}
        title={inspectedJob?.title ?? 'Chi tiết công việc'}
        subtitle={
          inspectedJob
            ? `${SEAT_BY_KEY[inspectedJob.roleKey]?.name ?? inspectedJob.roleKey} · Cập nhật ${formatShortDateVi(inspectedJob.updatedAt)}`
            : undefined
        }
        widthClass="max-w-xl"
        testId="job-detail-drawer"
      >
        {inspectedJob &&
          (() => {
            const nextSeatKey =
              relayOverrides[inspectedJob.id] ??
              inspectedJob.nextRoleKey ??
              getDefaultNextRoleKey(inspectedJob.roleKey);
            const selfChecks = getJobSelfChecks(inspectedJob);
            const passedRuleCount = ALL_POLICY_RULE_CODES.filter(
              (code) => selfChecks[code]
            ).length;
            const allRulesVerified =
              passedRuleCount === ALL_POLICY_RULE_CODES.length;
            const isBusy = busyJobId === inspectedJob.id;

            return (
              <div className="space-y-5">
                {/* Summary & Status */}
                <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60">
                  <div className="flex items-center justify-between gap-2">
                    <StatusBadge variant={inspectedJob.status} />
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-semibold ${
                        allRulesVerified
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-700 dark:text-red-400'
                      }`}
                    >
                      {allRulesVerified ? (
                        <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                      )}
                      <span>QA {passedRuleCount}/4</span>
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {inspectedJob.detail}
                  </p>
                </div>

                {/* Relay Agent A -> Agent B & Submit for Approval */}
                <div className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                  <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Trình Chủ Studio duyệt &amp; Chuyển ghế kế tiếp
                  </h3>

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <select
                      aria-label="Chọn ghế tiếp quản"
                      value={nextSeatKey}
                      onChange={(e) =>
                        setRelayOverrides((prev) => ({
                          ...prev,
                          [inspectedJob.id]: e.target.value as RoleKey,
                        }))
                      }
                      className="h-9 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      {SEATS.map((s) => (
                        <option key={s.roleKey} value={s.roleKey}>
                          → {s.name}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      disabled={isBusy || !allRulesVerified}
                      data-action="submitForApproval"
                      data-testid={`btn-submit-approval-${inspectedJob.id}`}
                      onClick={() =>
                        void handleRelaySubmitForApproval(inspectedJob)
                      }
                      className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#1E3A5F] px-3.5 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-[#162d4b] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 dark:bg-sky-600 dark:hover:bg-sky-500"
                    >
                      <Send className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {allRulesVerified
                          ? 'Trình duyệt & Chuyển ghế'
                          : `Cần đủ 4/4 QA`}
                      </span>
                    </button>
                  </div>

                  {inspectedJob.status === 'running' && (
                    <button
                      type="button"
                      disabled={isBusy}
                      data-action="raiseQuestion"
                      data-testid={`btn-raise-question-${inspectedJob.id}`}
                      onClick={() =>
                        void handleTriggerHotQuestion(inspectedJob)
                      }
                      className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-orange-200 bg-orange-50/70 px-3 text-xs font-semibold text-orange-800 hover:bg-orange-100/70 dark:border-orange-800/70 dark:bg-orange-950/30 dark:text-orange-200"
                    >
                      <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Gửi câu hỏi nóng lên Bàn Chủ</span>
                    </button>
                  )}
                </div>

                {/* Artifacts Preview */}
                <div className="space-y-2.5">
                  <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide dark:text-slate-400">
                    Hiện vật &amp; Tệp đính kèm ({inspectedJob.artifacts.length})
                  </h3>

                  {inspectedJob.artifacts.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500 dark:border-slate-800">
                      Chưa có tệp hiện vật nào.
                    </p>
                  ) : (
                    inspectedJob.artifacts.map((art) => (
                      <div
                        key={art.id}
                        className="space-y-2 rounded-xl border border-slate-200 p-3.5 text-xs dark:border-slate-800"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex min-w-0 items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
                            {art.type === 'audio_preview' ? (
                              <Volume2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                            ) : (
                              <FileText className="h-4 w-4 shrink-0 text-[#1E3A5F] dark:text-sky-400" aria-hidden="true" />
                            )}
                            <span className="truncate">{art.label}</span>
                          </span>
                          {art.type !== 'audio_preview' && (
                            <a
                              href={art.url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex shrink-0 items-center gap-1 font-medium text-[#1E3A5F] hover:underline dark:text-sky-400"
                            >
                              <span>Mở Drive</span>
                              <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            </a>
                          )}
                        </div>
                        {art.type === 'audio_preview' && (
                          <audio
                            controls
                            preload="metadata"
                            src={art.url}
                            className="h-9 w-full"
                          />
                        )}
                        {art.previewContent && (
                          <pre className="max-h-44 overflow-y-auto rounded-lg bg-slate-50 p-2.5 font-sans text-xs leading-relaxed whitespace-pre-wrap text-slate-700 dark:bg-slate-950 dark:text-slate-300">
                            {art.previewContent}
                          </pre>
                        )}
                      </div>
                    ))
                  )}
                </div>

                {/* Space v4: Per-Job Two-Way Message Thread + Boss Composer */}
                {(() => {
                  const jobMessages =
                    messagesByJob.get(inspectedJob.id) ?? [];
                  const seat = SEAT_BY_KEY[inspectedJob.roleKey];
                  const messageDraft = messageDrafts[inspectedJob.id] ?? '';
                  const messageError = messageErrors[inspectedJob.id] ?? '';
                  const isSendingMessage =
                    sendingMessageJobId === inspectedJob.id;

                  return (
                    <div
                      data-testid={`job-messages-panel-${inspectedJob.id}`}
                      className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60"
                    >
                      <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                        Tin nhắn của việc — Chủ Studio ↔{' '}
                        {seat?.name ?? inspectedJob.roleKey} / Điều phối
                      </h3>

                      {jobMessages.length === 0 ? (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Chưa có tin nhắn nào trong luồng này. Gửi tin đầu
                          tiên để ghế phụ trách và điều phối trả lời ngay tại
                          đây.
                        </p>
                      ) : (
                        <div className="space-y-2.5">
                          {jobMessages.map((message) => {
                            const isBoss = message.sender === 'boss';
                            const isCoordinator =
                              message.sender === 'coordinator';
                            const senderLabel = isBoss
                              ? 'Chủ Studio'
                              : isCoordinator
                                ? 'Điều phối'
                                : message.roleKey
                                  ? (SEAT_BY_KEY[message.roleKey]?.name ??
                                    message.roleKey)
                                  : 'Ghế phụ trách';
                            return (
                              <div
                                key={message.id}
                                data-testid={`job-message-${message.id}`}
                                className={`flex ${isBoss ? 'justify-end' : 'justify-start'}`}
                              >
                                <div
                                  className={`max-w-[85%] rounded-xl px-3 py-2 text-xs ${
                                    isBoss
                                      ? 'rounded-br-sm bg-[#1E3A5F] text-white dark:bg-sky-700'
                                      : isCoordinator
                                        ? 'rounded-bl-sm border border-violet-200 bg-violet-50 text-slate-800 dark:border-violet-800/60 dark:bg-violet-950/40 dark:text-slate-100'
                                        : 'rounded-bl-sm border border-slate-200 bg-white text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100'
                                  }`}
                                >
                                  <div
                                    className={`mb-1 flex flex-wrap items-center gap-1.5 text-[10px] font-semibold ${
                                      isBoss
                                        ? 'text-sky-200'
                                        : isCoordinator
                                          ? 'text-violet-700 dark:text-violet-300'
                                          : 'text-[#1E3A5F] dark:text-sky-300'
                                    }`}
                                  >
                                    <span>{senderLabel}</span>
                                    <span className="font-normal opacity-70">
                                      ·{' '}
                                      {formatMessageTimeVi(message.createdAt)}
                                    </span>
                                    {isBoss &&
                                      (message.status === 'open' ? (
                                        <span className="rounded bg-amber-400/90 px-1.5 py-px font-bold text-amber-950">
                                          Đang chờ trả lời
                                        </span>
                                      ) : (
                                        <span className="rounded bg-emerald-400/25 px-1.5 py-px font-bold text-emerald-200">
                                          Đã trả lời
                                        </span>
                                      ))}
                                  </div>
                                  <p className="leading-relaxed whitespace-pre-wrap">
                                    {message.body}
                                  </p>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleSendBossMessage(inspectedJob);
                        }}
                        className="space-y-1.5 border-t border-slate-200 pt-3 dark:border-slate-800"
                      >
                        <label
                          htmlFor={`job-message-input-${inspectedJob.id}`}
                          className="text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                        >
                          Nhắn cho {seat?.name ?? inspectedJob.roleKey} / Điều
                          phối về việc này
                        </label>
                        <div className="flex items-end gap-2">
                          <textarea
                            id={`job-message-input-${inspectedJob.id}`}
                            {...FIELDS.addJobMessage.body}
                            rows={2}
                            value={messageDraft}
                            disabled={isSendingMessage}
                            onChange={(e) =>
                              setMessageDrafts((prev) => ({
                                ...prev,
                                [inspectedJob.id]: e.target.value,
                              }))
                            }
                            placeholder="Ví dụ: Tập 3 lấy chủ đề người gác hải đăng thời Edo, nhịp kể chậm…"
                            className="min-h-[40px] min-w-0 flex-1 resize-none rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-[#1E3A5F] focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                          />
                          <button
                            type="submit"
                            disabled={isSendingMessage}
                            data-action="addJobMessage"
                            data-testid={`btn-send-message-${inspectedJob.id}`}
                            aria-label={`Gửi tin nhắn vào việc "${inspectedJob.title}"`}
                            className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-lg bg-[#1E3A5F] px-3 py-2 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-[#162d4b] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-sky-600 dark:hover:bg-sky-500"
                          >
                            <Send
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            <span>
                              {isSendingMessage ? 'Đang gửi…' : 'Gửi'}
                            </span>
                          </button>
                        </div>
                        {messageError && (
                          <p
                            role="alert"
                            className="text-[11px] font-medium text-red-700 dark:text-red-300"
                          >
                            {messageError}
                          </p>
                        )}
                      </form>
                    </div>
                  );
                })()}
              </div>
            );
          })()}
      </SlideDrawer>
    </>
  );
}
