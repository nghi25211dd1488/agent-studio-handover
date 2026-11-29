import { useMemo, useState } from 'react';
import { actionFields } from "@hatch/space-sdk/fields";
import type { Actions } from "../../../server/src/actions";
import {
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileText,
  Filter,
  Gavel,
  HelpCircle,
  History,
  Link as LinkIcon,
  MessageSquare,
  Music,
  Play,
  Plus,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Video,
} from 'lucide-react';
import {
  getEpisodeContentPillar,
  SEAT_BY_KEY,
  SEATS,
  STUDIO_HARD_RULES,
} from '../data/studioData';
import type {
  ApprovalRequest,
  ArtifactType,
  Job,
  JobArtifact,
  JobMessage,
  JobStatus,
  PolicyViolation,
  RoleKey,
} from '../types/studio';
import {
  buildRelayHandoffProposal,
  buildViolationsFromSelfChecks,
  calculateProgressPercent,
  canBumpJobProgress,
  formatShortDateVi,
  getJobSelfChecks,
  normalizeSearchVi,
} from '../utils/studioLogic';
import { PopupModal, SlideDrawer } from './SlideDrawer';
import { JOB_STATUS_META, StatusBadge } from './StatusBadge';

const FIELDS = actionFields<typeof Actions>();

export type BoardFilter = 'all' | JobStatus;
type EpisodeRangeFilter = 'all' | '1-25' | '26-50' | '51-75' | '76-101';

interface DispatchBoardProps {
  jobs: Job[];
  messages?: JobMessage[];
  approvals?: ApprovalRequest[];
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
  onUpdateJobQaViolations?: (
    jobId: string,
    violations: PolicyViolation[]
  ) => Promise<void>;
  onAddJobMessage?: (jobId: string, body: string) => Promise<void>;
}

const ARTIFACT_ICON: Record<ArtifactType, typeof FileText> = {
  script: FileText,
  audio_preview: Music,
  video: Video,
  drive_link: LinkIcon,
};

const EPISODE_RANGES: {
  id: EpisodeRangeFilter;
  label: string;
  min?: number;
  max?: number;
}[] = [
  { id: 'all', label: 'Tất cả tập' },
  { id: '1-25', label: 'Tập 1–25', min: 1, max: 25 },
  { id: '26-50', label: 'Tập 26–50', min: 26, max: 50 },
  { id: '51-75', label: 'Tập 51–75', min: 51, max: 75 },
  { id: '76-101', label: 'Tập 76–101', min: 76, max: 101 },
];

export function DispatchBoard({
  jobs,
  messages = [],
  approvals = [],
  activeFilter,
  onChangeFilter,
  selectedRoleFilter = 'all',
  onChangeRoleFilter,
  onUpdateJobStatus,
  onBumpJobProgress,
  onSubmitForApproval,
  onRaiseQuestion,
  onUpdateJobQaViolations,
  onAddJobMessage,
}: DispatchBoardProps) {
  const [selectedArtifact, setSelectedArtifact] = useState<{
    jobTitle: string;
    artifact: JobArtifact;
  } | null>(null);

  const [inspectedJobId, setInspectedJobId] = useState<string | null>(null);
  const [customQuestionText, setCustomQuestionText] = useState('');
  const [messageDraft, setMessageDraft] = useState('');
  const [isSendingMessage, setIsSendingMessage] = useState(false);

  // Scalable filtering & pagination state for >100 jobs
  const [searchQuery, setSearchQuery] = useState('');
  const [episodeRange, setEpisodeRange] = useState<EpisodeRangeFilter>('all');
  const [pageSize, setPageSize] = useState<number>(20);
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Group messages by jobId
  const messagesByJobId = useMemo(() => {
    const map = new Map<string, JobMessage[]>();
    for (const msg of messages) {
      const arr = map.get(msg.jobId) ?? [];
      arr.push(msg);
      map.set(msg.jobId, arr);
    }
    return map;
  }, [messages]);

  const filteredJobs = useMemo(() => {
    const q = normalizeSearchVi(searchQuery);
    const rangeObj = EPISODE_RANGES.find((r) => r.id === episodeRange);

    return jobs.filter((job) => {
      if (selectedRoleFilter !== 'all' && job.roleKey !== selectedRoleFilter) {
        return false;
      }
      if (activeFilter !== 'all' && job.status !== activeFilter) {
        return false;
      }
      if (rangeObj?.min !== undefined && rangeObj?.max !== undefined) {
        const ep = job.episodeNumber ?? 0;
        if (ep < rangeObj.min || ep > rangeObj.max) {
          return false;
        }
      }
      if (!q) return true;
      const epPadded =
        typeof job.episodeNumber === 'number'
          ? `ep ${job.episodeNumber} tap ${job.episodeNumber} #${job.episodeNumber} ${String(
              job.episodeNumber
            ).padStart(3, '0')}`
          : '';
      return normalizeSearchVi(
        `${epPadded} ${job.title} ${job.detail} ${job.roleKey} ${job.status}`
      ).includes(q);
    });
  }, [jobs, selectedRoleFilter, activeFilter, searchQuery, episodeRange]);

  const totalPages = Math.max(1, Math.ceil(filteredJobs.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);

  const paginatedJobs = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredJobs.slice(start, start + pageSize);
  }, [filteredJobs, safePage, pageSize]);

  const inspectedJob = useMemo(
    () => jobs.find((j) => j.id === inspectedJobId) ?? null,
    [jobs, inspectedJobId]
  );

  const inspectedJobMessages = useMemo(() => {
    if (!inspectedJob) return [];
    return messagesByJobId.get(inspectedJob.id) ?? [];
  }, [inspectedJob, messagesByJobId]);

  const inspectedJevRulings = useMemo(() => {
    return inspectedJobMessages.filter(
      (m) => m.sender === 'coordinator' || m.roleKey === 'phan-xu'
    );
  }, [inspectedJobMessages]);

  const inspectedJobApprovals = useMemo(() => {
    if (!inspectedJob) return [];
    return approvals.filter(
      (apr) =>
        apr.sourceJobId === inspectedJob.id ||
        (inspectedJob.episodeNumber !== undefined &&
          apr.title.includes(`Tập ${inspectedJob.episodeNumber}`)) ||
        apr.title === inspectedJob.title
    );
  }, [approvals, inspectedJob]);

  const roleCounts = useMemo(() => {
    const counts: Record<RoleKey | 'all', number> = {
      all: jobs.length,
      'bien-kich': 0,
      'bien-kich-2': 0,
      'kiem-duyet': 0,
      'san-xuat': 0,
      'san-xuat-2': 0,
      'san-xuat-3': 0,
      'kiem-chung': 0,
      'phan-xu': 0,
      'bien-tap': 0,
    };
    for (const j of jobs) {
      counts[j.roleKey] = (counts[j.roleKey] ?? 0) + 1;
    }
    return counts;
  }, [jobs]);

  const roleTabs: { key: RoleKey | 'all'; label: string }[] = [
    { key: 'all', label: 'Tất cả ghế' },
    ...SEATS.map((seat) => ({
      key: seat.roleKey,
      label: seat.shortTitle,
    })),
  ];

  const statusFilters: { key: BoardFilter; label: string }[] = [
    { key: 'all', label: 'Mọi trạng thái' },
    { key: 'running', label: JOB_STATUS_META.running.label },
    { key: 'waiting_qa', label: JOB_STATUS_META.waiting_qa.label },
    {
      key: 'paused_for_input',
      label: JOB_STATUS_META.paused_for_input.shortLabel,
    },
    { key: 'waiting_user', label: JOB_STATUS_META.waiting_user.label },
    { key: 'queued', label: JOB_STATUS_META.queued.label },
    { key: 'done', label: JOB_STATUS_META.done.label },
  ];

  const hasActiveFilter =
    selectedRoleFilter !== 'all' ||
    activeFilter !== 'all' ||
    episodeRange !== 'all' ||
    searchQuery.trim().length > 0;

  const handleTriggerSubmitApproval = (job: Job) => {
    const proposal = buildRelayHandoffProposal(job);
    void onSubmitForApproval({
      jobId: job.id,
      fromRoleKey: job.roleKey,
      suggestedNextRoleKey: proposal.suggestedNextRoleKey,
      summary: proposal.summary,
      suggestedNextBrief: proposal.suggestedNextBrief,
      artifactIds: job.artifacts.map((a) => a.id),
    });
  };

  return (
    <section
      id="khu-c"
      aria-labelledby="heading-khu-c"
      className="scroll-mt-20 overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
    >
      {/* Top Filter & Search Bar */}
      <div className="space-y-3 border-b border-slate-200 bg-slate-50/70 px-4 py-3.5 sm:px-5 dark:border-slate-800 dark:bg-slate-900/60">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h1
              id="heading-khu-c"
              className="text-sm font-bold tracking-tight text-slate-900 sm:text-base dark:text-slate-50"
            >
              Bảng điều phối công việc
            </h1>
            <span
              data-testid="dispatch-total-badge"
              className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-xs font-semibold text-slate-700 tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {filteredJobs.length}/{jobs.length} việc
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasActiveFilter && (
              <button
                type="button"
                onClick={() => {
                  onChangeRoleFilter?.('all');
                  onChangeFilter('all');
                  setEpisodeRange('all');
                  setSearchQuery('');
                  setCurrentPage(1);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Xóa lọc</span>
              </button>
            )}

            <select
              aria-label="Lọc theo trạng thái công việc"
              value={activeFilter}
              onChange={(e) => {
                onChangeFilter(e.target.value as BoardFilter);
                setCurrentPage(1);
              }}
              className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-[#1E3A5F] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              {statusFilters.map((st) => (
                <option key={st.key} value={st.key}>
                  {st.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Search Input + Episode Range Quick Pills */}
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              data-testid="dispatch-search-input"
              placeholder="Tìm nhanh theo số tập (vd: #12, ep 005) hoặc tiêu đề..."
              className="h-8 w-full rounded-lg border border-slate-200 bg-white pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A5F] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div
            role="group"
            aria-label="Lọc theo khoảng số tập"
            data-testid="episode-range-filter"
            className="flex flex-wrap items-center gap-1"
          >
            <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <Filter className="h-3 w-3" aria-hidden="true" />
              <span>Khoảng tập:</span>
            </span>
            {EPISODE_RANGES.map((range) => {
              const active = episodeRange === range.id;
              return (
                <button
                  key={range.id}
                  type="button"
                  data-testid={`episode-range-${range.id}`}
                  onClick={() => {
                    setEpisodeRange(range.id);
                    setCurrentPage(1);
                  }}
                  className={`h-7 rounded-md border px-2 text-xs font-medium transition-colors ${
                    active
                      ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white dark:border-sky-500 dark:bg-sky-600'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  {range.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 9-Seat Role Filter Tabs */}
        <div
          role="tablist"
          aria-label="Lọc theo ghế chuyên trách"
          className="flex items-center gap-1 overflow-x-auto pb-0.5"
        >
          {roleTabs.map((tab) => {
            const isSelected = selectedRoleFilter === tab.key;
            const count = roleCounts[tab.key] ?? 0;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => {
                  onChangeRoleFilter?.(tab.key);
                  setCurrentPage(1);
                }}
                className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors ${
                  isSelected
                    ? 'bg-[#1E3A5F] text-white dark:bg-sky-600'
                    : 'text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`font-mono text-[10px] tabular-nums ${
                    isSelected
                      ? 'text-white/80'
                      : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Job Rows List */}
      <div className="p-4 sm:p-5">
        {filteredJobs.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 px-6 py-10 text-center dark:border-slate-800">
            <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
              Không có công việc khớp bộ lọc hiện tại.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              {paginatedJobs.map((job) => {
                const seat = SEAT_BY_KEY[job.roleKey];
                const nextSeat = job.nextRoleKey
                  ? SEAT_BY_KEY[job.nextRoleKey]
                  : null;
                const progressPct = calculateProgressPercent(job) ?? 0;
                const bumpAllowed =
                  job.status === 'running' && canBumpJobProgress(job);
                const submitAllowed =
                  job.status === 'running' || job.status === 'waiting_qa';
                const questionAllowed =
                  job.status === 'running' || job.status === 'waiting_qa';

                const qaViolations = job.qaReport?.violations ?? [];
                const hasQaViolations = qaViolations.length > 0;
                const jobMsgs = messagesByJobId.get(job.id) ?? [];
                const msgCount = jobMsgs.length;
                const hasJevRuling = jobMsgs.some(
                  (m) => m.sender === 'coordinator' || m.roleKey === 'phan-xu'
                );
                const pillar =
                  typeof job.episodeNumber === 'number'
                    ? getEpisodeContentPillar(job.episodeNumber, job.title)
                    : null;

                return (
                  <article
                    key={job.id}
                    data-testid={`job-card-${job.id}`}
                    className={`flex flex-col gap-3 bg-white p-4 transition-colors hover:bg-slate-50/60 sm:flex-row sm:items-center sm:justify-between dark:bg-slate-900 dark:hover:bg-slate-800/40 ${
                      job.status === 'done' ? 'opacity-80' : ''
                    }`}
                  >
                    {/* Left Info Column */}
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge variant={job.status} />
                        {typeof job.episodeNumber === 'number' && (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            #{String(job.episodeNumber).padStart(3, '0')}
                          </span>
                        )}
                        {pillar && (
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${pillar.badgeClass}`}
                          >
                            {pillar.shortLabel}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                          <span>{seat?.shortTitle ?? job.roleKey}</span>
                          {nextSeat && (
                            <>
                              <ArrowRight
                                className="h-3 w-3 text-slate-400"
                                aria-hidden="true"
                              />
                              <span className="text-[#1E3A5F] dark:text-sky-400">
                                {nextSeat.shortTitle}
                              </span>
                            </>
                          )}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-medium ${
                            hasQaViolations
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {hasQaViolations ? (
                            <>
                              <ShieldAlert
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              <span>{qaViolations.length} vi phạm QA</span>
                            </>
                          ) : (
                            <>
                              <ShieldCheck
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              <span>QA 4/4</span>
                            </>
                          )}
                        </span>
                        {hasJevRuling && (
                          <span className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200">
                            <Gavel className="h-2.5 w-2.5" aria-hidden="true" />
                            <span>Có phán quyết Jev</span>
                          </span>
                        )}
                      </div>

                      <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                        {job.title}
                      </h2>

                      {/* Progress Bar */}
                      <div className="flex items-center gap-3 pt-0.5">
                        <div className="h-1.5 w-36 overflow-hidden rounded-full bg-slate-100 sm:w-48 dark:bg-slate-800">
                          <div
                            data-testid={`job-progress-bar-${job.id}`}
                            className={`h-full rounded-full transition-all duration-300 ${
                              job.status === 'done'
                                ? 'bg-slate-400 dark:bg-slate-500'
                                : 'bg-emerald-600 dark:bg-emerald-500'
                            }`}
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                        <span
                          data-testid={`job-progress-step-${job.id}`}
                          className="font-mono text-xs text-slate-600 tabular-nums dark:text-slate-400"
                        >
                          {job.progressDone}/{job.progressTotal} ·{' '}
                          {job.progressLabel}
                        </span>
                      </div>
                    </div>

                    {/* Right Primary Actions */}
                    <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                      {job.status === 'queued' && (
                        <button
                          type="button"
                          data-action="updateJobStatus"
                          onClick={() => onUpdateJobStatus(job.id, 'running')}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-700 px-3 text-xs font-semibold text-white transition-colors hover:bg-emerald-800"
                        >
                          <Play className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Bắt đầu chạy</span>
                        </button>
                      )}

                      {bumpAllowed && (
                        <button
                          type="button"
                          data-action="bumpJobProgress"
                          onClick={() => onBumpJobProgress(job.id)}
                          aria-label={`Tăng tiến độ cho "${job.title}"`}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Tiến độ +1</span>
                        </button>
                      )}

                      {submitAllowed && (
                        <button
                          type="button"
                          data-action="submitForApproval"
                          onClick={() => handleTriggerSubmitApproval(job)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#162d4b] dark:bg-sky-600 dark:hover:bg-sky-500"
                        >
                          <Send className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Gửi duyệt</span>
                        </button>
                      )}

                      {msgCount > 0 && (
                        <button
                          type="button"
                          onClick={() => setInspectedJobId(job.id)}
                          data-testid={`job-msg-badge-${job.id}`}
                          aria-label={`${msgCount} tin nhắn trong luồng việc`}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 text-xs font-semibold text-sky-900 transition-colors hover:bg-sky-100 dark:border-sky-800/80 dark:bg-sky-950/60 dark:text-sky-200"
                        >
                          <MessageSquare
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          <span className="font-mono tabular-nums">
                            {msgCount}
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setInspectedJobId(job.id)}
                        data-testid={`btn-inspect-job-${job.id}`}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Chi tiết{questionAllowed ? ' / Hỏi' : ''}</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Pagination & Windowing Bar for >100 Jobs */}
            <div
              data-testid="dispatch-pagination-bar"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span>
                  Đang hiển thị{' '}
                  <strong className="font-mono text-slate-900 dark:text-slate-100">
                    {(safePage - 1) * pageSize + 1}–
                    {Math.min(safePage * pageSize, filteredJobs.length)}
                  </strong>{' '}
                  trên tổng{' '}
                  <strong className="font-mono text-slate-900 dark:text-slate-100">
                    {filteredJobs.length}
                  </strong>{' '}
                  việc
                </span>

                <select
                  aria-label="Số việc mỗi trang"
                  data-testid="dispatch-page-size"
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  className="h-7 rounded border border-slate-200 bg-white px-2 font-mono text-[11px] text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <option value={20}>20 việc / trang</option>
                  <option value={50}>50 việc / trang</option>
                  <option value={200}>
                    Hiện toàn bộ ({filteredJobs.length})
                  </option>
                </select>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  data-testid="dispatch-prev-page"
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Trước</span>
                </button>

                <span className="px-2 font-mono text-xs font-semibold text-slate-800 tabular-nums dark:text-slate-200">
                  Trang {safePage}/{totalPages}
                </span>

                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() =>
                    setCurrentPage((p) => Math.min(totalPages, p + 1))
                  }
                  data-testid="dispatch-next-page"
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <span>Sau</span>
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Deep Job Detail SlideDrawer */}
      <SlideDrawer
        isOpen={Boolean(inspectedJob)}
        onClose={() => {
          setInspectedJobId(null);
          setCustomQuestionText('');
          setMessageDraft('');
        }}
        title={inspectedJob?.title ?? 'Chi tiết công việc'}
        subtitle={
          inspectedJob
            ? `${SEAT_BY_KEY[inspectedJob.roleKey]?.name ?? inspectedJob.roleKey}${
                typeof inspectedJob.episodeNumber === 'number'
                  ? ` · Tập #${String(inspectedJob.episodeNumber).padStart(3, '0')}`
                  : ''
              } · Cập nhật ${formatShortDateVi(inspectedJob.updatedAt)}`
            : undefined
        }
        badge={
          inspectedJob ? <StatusBadge variant={inspectedJob.status} /> : null
        }
        testId="job-detail-drawer"
      >
        {inspectedJob && (
          <div className="space-y-5 text-xs">
            {/* Task Description */}
            <div className="space-y-1.5">
              <h3 className="font-bold text-slate-900 dark:text-slate-100">
                Mô tả nhiệm vụ
              </h3>
              <p className="leading-relaxed text-slate-600 dark:text-slate-300">
                {inspectedJob.detail}
              </p>
            </div>

            {/* Highlighted Jev (Người Phán Xử) Rulings Section */}
            <div
              data-testid="drawer-jev-rulings"
              className="space-y-2 rounded-xl border border-amber-200/90 bg-amber-50/50 p-3.5 dark:border-amber-900/60 dark:bg-amber-950/20"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-bold text-amber-950 dark:text-amber-200">
                  <Gavel className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                  <span>Phán quyết của Người Phán Xử (Jev)</span>
                </div>
                <span className="font-mono text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                  {inspectedJevRulings.length} phán quyết
                </span>
              </div>

              {inspectedJevRulings.length === 0 ? (
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  Chưa có phán quyết nào từ Người Phán Xử (Jev) trên việc này. Khi ghế gửi duyệt hoặc chuyển cổng bàn giao, Jev sẽ ghi phán quyết tại đây.
                </p>
              ) : (
                <ul className="space-y-2">
                  {inspectedJevRulings.map((ruling) => (
                    <li
                      key={ruling.id}
                      className="rounded-lg border border-amber-300/80 bg-white p-2.5 shadow-2xs dark:border-amber-800/70 dark:bg-slate-900"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-amber-900 dark:text-amber-300">
                        <span>Người Phán Xử (Jev · TypeSafe)</span>
                        <span className="font-mono text-[10px] font-normal text-slate-500">
                          {formatShortDateVi(ruling.createdAt)}
                        </span>
                      </div>
                      <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-slate-800 dark:text-slate-100">
                        {ruling.body}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Approvals & Handoff History Section */}
            <div
              data-testid="drawer-approvals-history"
              className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-slate-100">
                  <History className="h-3.5 w-3.5 text-[#1E3A5F] dark:text-sky-400" />
                  <span>
                    Lịch sử gửi duyệt &amp; bàn giao (
                    {inspectedJobApprovals.length})
                  </span>
                </div>
              </div>

              {inspectedJobApprovals.length === 0 ? (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Việc này chưa có phiếu gửi duyệt bàn giao nào trong lịch sử.
                </p>
              ) : (
                <ul className="space-y-2">
                  {inspectedJobApprovals.map((apr) => {
                    const fromSeat = SEAT_BY_KEY[apr.fromRoleKey];
                    const toSeat = SEAT_BY_KEY[apr.suggestedNextRoleKey];
                    const statusBadge =
                      apr.status === 'approved'
                        ? {
                            text: 'Đã duyệt bàn giao',
                            cls: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-300',
                          }
                        : apr.status === 'revision'
                          ? {
                              text: 'Yêu cầu sửa lại',
                              cls: 'bg-red-100 text-red-900 dark:bg-red-950/70 dark:text-red-300',
                            }
                          : {
                              text: 'Đang chờ duyệt',
                              cls: 'bg-amber-100 text-amber-900 dark:bg-amber-950/70 dark:text-amber-300',
                            };
                    return (
                      <li
                        key={apr.id}
                        className="rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="inline-flex items-center gap-1 font-semibold text-slate-800 dark:text-slate-200">
                            <span>
                              {fromSeat?.shortTitle ?? apr.fromRoleKey}
                            </span>
                            <ArrowRight className="h-3 w-3 text-slate-400" />
                            <span>
                              {toSeat?.shortTitle ?? apr.suggestedNextRoleKey}
                            </span>
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${statusBadge.cls}`}
                          >
                            {statusBadge.text}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
                          {apr.summary}
                        </p>
                        {apr.revisionNote && (
                          <p className="mt-1 rounded bg-red-50 px-2 py-1 text-[11px] text-red-800 italic dark:bg-red-950/50 dark:text-red-200">
                            Góp ý sửa: “{apr.revisionNote}”
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* Two-Way Message Thread (Chủ Studio <-> Ghế AI / Điều phối) */}
            <div
              data-testid="job-message-thread"
              className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-bold text-slate-900 dark:text-slate-100">
                  <MessageSquare
                    className="h-3.5 w-3.5 text-[#1E3A5F] dark:text-sky-400"
                    aria-hidden="true"
                  />
                  <span>
                    Luồng trao đổi đầy đủ ({inspectedJobMessages.length})
                  </span>
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Chủ studio ↔{' '}
                  {SEAT_BY_KEY[inspectedJob.roleKey]?.shortTitle} / Jev
                </span>
              </div>

              {inspectedJobMessages.length === 0 ? (
                <p
                  data-testid="job-messages-empty"
                  className="rounded-lg border border-dashed border-slate-200 bg-white px-3 py-3 text-center text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400"
                >
                  Chưa có tin nhắn nào trên việc này. Nhắn bên dưới để gửi chỉ đạo trực tiếp cho ghế hoặc điều phối.
                </p>
              ) : (
                <ul className="max-h-72 space-y-2 overflow-y-auto pr-1">
                  {inspectedJobMessages.map((msg) => {
                    const isBoss = msg.sender === 'boss';
                    const isCoordinator = msg.sender === 'coordinator';
                    const seatLabel = msg.roleKey
                      ? (SEAT_BY_KEY[msg.roleKey]?.shortTitle ?? msg.roleKey)
                      : null;
                    const senderLabel = isBoss
                      ? 'Chủ Studio'
                      : isCoordinator
                        ? 'Người Phán Xử (Jev)'
                        : (seatLabel ?? 'Ghế AI');

                    return (
                      <li
                        key={msg.id}
                        data-testid={`job-message-item-${msg.id}`}
                        className={`rounded-lg border px-3 py-2 ${
                          isBoss
                            ? 'border-[#1E3A5F]/25 bg-white text-slate-900 dark:border-sky-500/30 dark:bg-slate-900 dark:text-slate-100'
                            : isCoordinator
                              ? 'border-amber-300/90 bg-amber-50/70 text-slate-900 dark:border-amber-700/70 dark:bg-amber-950/35 dark:text-slate-100'
                              : 'border-emerald-200 bg-emerald-50/60 text-slate-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-slate-100'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span
                            className={`font-bold ${
                              isBoss
                                ? 'text-[#1E3A5F] dark:text-sky-400'
                                : isCoordinator
                                  ? 'text-amber-800 dark:text-amber-300'
                                  : 'text-emerald-800 dark:text-emerald-300'
                            }`}
                          >
                            {senderLabel}
                          </span>
                          <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                            {formatShortDateVi(msg.createdAt)}
                          </span>
                        </div>
                        <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                          {msg.body}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              )}

              {onAddJobMessage && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const trimmed = messageDraft.trim();
                    if (!trimmed || isSendingMessage) return;
                    setIsSendingMessage(true);
                    try {
                      await onAddJobMessage(inspectedJob.id, trimmed);
                      setMessageDraft('');
                    } finally {
                      setIsSendingMessage(false);
                    }
                  }}
                  className="flex items-center gap-2 pt-1"
                >
                  <input
                    type="text"
                    {...FIELDS.addJobMessage.body}
                    value={messageDraft}
                    onChange={(e) => setMessageDraft(e.target.value)}
                    data-testid="job-message-input"
                    placeholder="Nhắn chỉ đạo hoặc phản hồi vào việc này..."
                    aria-label="Nội dung tin nhắn gửi vào việc"
                    className="h-8 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A5F] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="submit"
                    disabled={!messageDraft.trim() || isSendingMessage}
                    data-action="addJobMessage"
                    data-testid="job-message-send-btn"
                    className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-[#1E3A5F] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#162d4b] disabled:opacity-50 dark:bg-sky-600 dark:hover:bg-sky-500"
                  >
                    <Send className="h-3 w-3" aria-hidden="true" />
                    <span>Gửi</span>
                  </button>
                </form>
              )}
            </div>

            {/* 4 Hard Rules Compliance */}
            <div className="space-y-2 rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900 dark:text-slate-100">
                  Kiểm định 4 Luật QA cứng
                </span>
                {onUpdateJobQaViolations && (
                  <button
                    type="button"
                    onClick={() => {
                      const currentViolations =
                        inspectedJob.qaReport?.violations ?? [];
                      if (currentViolations.length > 0) {
                        void onUpdateJobQaViolations(inspectedJob.id, []);
                      } else {
                        const checks = getJobSelfChecks(inspectedJob);
                        const nextViolations = buildViolationsFromSelfChecks({
                          ...checks,
                          RULE_EP2_BGM: false,
                        });
                        void onUpdateJobQaViolations(
                          inspectedJob.id,
                          nextViolations
                        );
                      }
                    }}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  >
                    {(inspectedJob.qaReport?.violations?.length ?? 0) > 0
                      ? 'Gỡ cờ vi phạm QA'
                      : 'Giả lập vi phạm QA'}
                  </button>
                )}
              </div>
              <ul className="space-y-1.5">
                {STUDIO_HARD_RULES.map((rule) => {
                  const violated =
                    inspectedJob.qaReport?.violations?.some(
                      (v) => v.code === rule.code
                    ) ?? false;
                  return (
                    <li
                      key={rule.code}
                      className="flex items-start gap-2 text-slate-700 dark:text-slate-300"
                    >
                      {violated ? (
                        <ShieldAlert
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600"
                          aria-hidden="true"
                        />
                      ) : (
                        <CheckCircle2
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600"
                          aria-hidden="true"
                        />
                      )}
                      <div>
                        <code className="font-mono text-[11px] font-bold">
                          {rule.code}
                        </code>
                        <span className="ml-1.5">{rule.text}</span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>

            {/* Artifacts List */}
            {inspectedJob.artifacts && inspectedJob.artifacts.length > 0 && (
              <div className="space-y-2">
                <h3 className="font-bold text-slate-900 dark:text-slate-100">
                  Tệp đầu ra đính kèm ({inspectedJob.artifacts.length})
                </h3>
                <div className="flex flex-wrap gap-2">
                  {inspectedJob.artifacts.map((art) => {
                    const ArtIcon = ARTIFACT_ICON[art.type] ?? FileText;
                    return (
                      <button
                        key={art.id}
                        type="button"
                        onClick={() =>
                          setSelectedArtifact({
                            jobTitle: inspectedJob.title,
                            artifact: art,
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      >
                        <ArtIcon
                          className="h-3.5 w-3.5 text-[#1E3A5F] dark:text-sky-400"
                          aria-hidden="true"
                        />
                        <span>{art.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Raise Question Form */}
            {(inspectedJob.status === 'running' ||
              inspectedJob.status === 'waiting_qa') && (
              <div className="space-y-2 rounded-xl border border-orange-200 bg-orange-50/40 p-3.5 dark:border-orange-900/50 dark:bg-orange-950/20">
                <label
                  htmlFor="raise-question-input"
                  className="block font-bold text-orange-950 dark:text-orange-200"
                >
                  Đặt câu hỏi cho Chủ Studio (Tạm dừng chờ trả lời)
                </label>
                <div className="flex gap-2">
                  <input
                    id="raise-question-input"
                    type="text"
                    value={customQuestionText}
                    onChange={(e) => setCustomQuestionText(e.target.value)}
                    placeholder="Nhập câu hỏi hoặc để trống dùng mẫu mặc định..."
                    className="h-8 flex-1 rounded-lg border border-orange-300 bg-white px-2.5 text-xs text-slate-900 focus:outline-none dark:border-orange-800 dark:bg-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    data-action="raiseQuestion"
                    onClick={() => {
                      const qText =
                        customQuestionText.trim() ||
                        `Cần Chủ Studio chốt phương án triển khai cho "${inspectedJob.title}" tại ghế ${inspectedJob.roleKey}?`;
                      void onRaiseQuestion({
                        jobId: inspectedJob.id,
                        fromRoleKey: inspectedJob.roleKey,
                        question: qText,
                        quickOptions: [
                          'Giữ nguyên theo chuẩn Pack 100 tập',
                          'Tăng thêm chi tiết đời thường lịch sử',
                          'Ưu tiên bàn giao nhanh sang trạm kế',
                        ],
                      });
                      setCustomQuestionText('');
                    }}
                    className="inline-flex h-8 items-center gap-1 rounded-lg bg-orange-600 px-3 text-xs font-semibold text-white hover:bg-orange-700"
                  >
                    <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Hỏi Chủ</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </SlideDrawer>

      {/* Artifact Preview Modal */}
      <PopupModal
        isOpen={Boolean(selectedArtifact)}
        onClose={() => setSelectedArtifact(null)}
        title={selectedArtifact?.artifact.label ?? 'Chi tiết tệp đầu ra'}
        subtitle={selectedArtifact?.jobTitle}
        testId="artifact-modal"
      >
        {selectedArtifact && (
          <div className="space-y-3 text-xs">
            {selectedArtifact.artifact.previewChapterTitle && (
              <div className="rounded-lg bg-slate-100 px-3 py-2 font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                {selectedArtifact.artifact.previewChapterTitle}
              </div>
            )}
            <pre className="max-h-[55vh] overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-4 font-sans text-xs leading-relaxed whitespace-pre-wrap text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
              {selectedArtifact.artifact.previewContent ??
                `Tệp đính kèm: ${selectedArtifact.artifact.url}`}
            </pre>
          </div>
        )}
      </PopupModal>
    </section>
  );
}
