import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Command,
  Film,
  HelpCircle,
  Layers,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { SEAT_BY_KEY, SEATS } from '../data/studioData';
import type {
  AgentQuestion,
  ApprovalRequest,
  Dispatch,
  Job,
  ResourceProvider,
  RoleKey,
} from '../types/studio';
import {
  canBumpJobProgress,
  normalizeSearchVi,
} from '../utils/studioLogic';
import { StatusBadge } from './StatusBadge';
import type { StudioViewTab } from './StudioHeader';

interface CommandPaletteModalProps {
  isOpen: boolean;
  onClose: () => void;
  jobs: Job[];
  /** Space extension: the palette also searches the brief queue… */
  dispatches: Dispatch[];
  /** …and the AI resource registry, both from the same getStudio payload. */
  resources: ResourceProvider[];
  approvals: ApprovalRequest[];
  questions: AgentQuestion[];
  isAutoPilotActive: boolean;
  onToggleAutoPilot: () => void;
  onRunSingleAutoPilotStep: () => void;
  onNavigateTab: (tab: StudioViewTab) => void;
  onOpenBriefDrawer: () => void;
  onOpenResourceDrawer: () => void;
  onFilterBySeat: (roleKey: RoleKey) => void;
  onBumpJobProgress: (jobId: string) => void;
  onQuickApprove: (approval: ApprovalRequest) => void;
  onCheckResourceHealth: () => void;
}

export function CommandPaletteModal({
  isOpen,
  onClose,
  jobs,
  dispatches,
  resources,
  approvals,
  questions,
  isAutoPilotActive,
  onToggleAutoPilot,
  onRunSingleAutoPilotStep,
  onNavigateTab,
  onOpenBriefDrawer,
  onOpenResourceDrawer,
  onFilterBySeat,
  onBumpJobProgress,
  onQuickApprove,
  onCheckResourceHealth,
}: CommandPaletteModalProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      window.setTimeout(() => {
        inputRef.current?.focus();
      }, 30);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const normalizedQuery = useMemo(() => normalizeSearchVi(query), [query]);

  const pendingApprovals = useMemo(
    () =>
      approvals.filter((a) => {
        if (a.status !== 'pending') return false;
        if (!normalizedQuery) return true;
        return normalizeSearchVi(
          `${a.title} ${a.summary} ${a.fromRoleKey} ${a.suggestedNextRoleKey}`
        ).includes(normalizedQuery);
      }),
    [approvals, normalizedQuery]
  );

  const openQuestions = useMemo(
    () =>
      questions.filter((q) => {
        if (q.status !== 'open') return false;
        if (!normalizedQuery) return true;
        return normalizeSearchVi(`${q.question} ${q.fromRoleKey}`).includes(
          normalizedQuery
        );
      }),
    [questions, normalizedQuery]
  );

  const matchedJobs = useMemo(
    () =>
      jobs.filter((j) => {
        if (!normalizedQuery) return true;
        return normalizeSearchVi(
          `${j.title} ${j.detail} ${j.roleKey} ${j.status} tập ${j.episodeNumber ?? ''}`
        ).includes(normalizedQuery);
      }),
    [jobs, normalizedQuery]
  );

  const matchedSeats = useMemo(
    () =>
      SEATS.filter((s) => {
        if (!normalizedQuery) return true;
        return normalizeSearchVi(
          `${s.name} ${s.agentName} ${s.roleKey} ${s.model}`
        ).includes(normalizedQuery);
      }),
    [normalizedQuery]
  );

  // Space extension (kept from the previous port): briefs and AI resources
  // are searchable too. Sections render only while a query is typed, so the
  // palette stays compact on open.
  const matchedDispatches = useMemo(
    () =>
      dispatches.filter((d) => {
        if (!normalizedQuery) return false;
        return normalizeSearchVi(
          `${d.brief} ${d.roleKey} ${d.nextRoleKey ?? ''}`
        ).includes(normalizedQuery);
      }),
    [dispatches, normalizedQuery]
  );

  const matchedResources = useMemo(
    () =>
      resources.filter((r) => {
        if (!normalizedQuery) return false;
        return normalizeSearchVi(
          `${r.name} ${r.category} ${r.quotaSummary}`
        ).includes(normalizedQuery);
      }),
    [resources, normalizedQuery]
  );

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Bảng lệnh nhanh Agent Studio"
      data-testid="command-palette-modal"
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/55 p-4 pt-16 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[82vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Top Search Input */}
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <Search
            className="h-4 w-4 shrink-0 text-slate-400"
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            data-testid="command-palette-input"
            placeholder="Tìm tập phim, mở Kho Video, giao brief hoặc lọc ghế AI..."
            className="min-w-0 flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
          />
          <span className="hidden rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 sm:inline dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
            ESC
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng bảng lệnh nhanh"
            data-testid="btn-close-command-palette"
            className="rounded-lg p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Command & Entity Results */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
          {/* Quick Actions */}
          <div className="space-y-1.5">
            <div className="font-semibold text-slate-500 dark:text-slate-400">
              Thao tác nhanh
            </div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenBriefDrawer();
                }}
                className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-left font-medium text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5 shrink-0 text-[#1E3A5F] dark:text-sky-400" aria-hidden="true" />
                <span>Giao việc mới</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onNavigateTab('videos');
                  onClose();
                }}
                className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-left font-medium text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Film className="h-3.5 w-3.5 shrink-0 text-[#1E3A5F] dark:text-sky-400" aria-hidden="true" />
                <span>Mở Kho Video &amp; Drive</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenResourceDrawer();
                }}
                className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-left font-medium text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Activity className="h-3.5 w-3.5 shrink-0 text-[#1E3A5F] dark:text-sky-400" aria-hidden="true" />
                <span>Mở Nguồn AI</span>
              </button>

              <button
                type="button"
                data-testid="cmd-toggle-autopilot"
                onClick={() => {
                  onToggleAutoPilot();
                  onClose();
                }}
                className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-left font-medium transition-colors ${
                  isAutoPilotActive
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                    : 'border-slate-200 bg-slate-50/70 text-slate-800 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                <Play className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {isAutoPilotActive ? 'Tắt Auto-Pilot' : 'Bật Auto-Pilot'}
                </span>
              </button>

              <button
                type="button"
                data-testid="cmd-step-autopilot"
                onClick={() => {
                  onRunSingleAutoPilotStep();
                  onClose();
                }}
                className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-left font-medium text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Chạy 1 nhịp dây chuyền</span>
              </button>

              <button
                type="button"
                data-testid="cmd-check-health"
                onClick={() => {
                  onCheckResourceHealth();
                  onClose();
                }}
                className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-left font-medium text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Quét sức khỏe nguồn AI</span>
              </button>
            </div>
          </div>

          {/* Pending Approvals & Open Questions */}
          {(pendingApprovals.length > 0 || openQuestions.length > 0) && (
            <div className="space-y-1.5">
              <div className="font-semibold text-amber-800 dark:text-amber-300">
                Cần quyết định ngay (
                {pendingApprovals.length + openQuestions.length})
              </div>
              <div className="space-y-1.5">
                {pendingApprovals.map((apr) => {
                  const sourceJob = jobs.find((j) => j.id === apr.sourceJobId);
                  const hasViolation =
                    (sourceJob?.qaReport?.violations?.length ?? 0) > 0;
                  return (
                    <div
                      key={apr.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/50 px-3 py-2 dark:border-amber-900/60 dark:bg-amber-950/20"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {apr.title}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {SEAT_BY_KEY[apr.fromRoleKey]?.shortTitle} →{' '}
                          {SEAT_BY_KEY[apr.suggestedNextRoleKey]?.shortTitle}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {!hasViolation && (
                          <button
                            type="button"
                            onClick={() => {
                              onQuickApprove(apr);
                              onClose();
                            }}
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800"
                          >
                            <Send className="h-3 w-3" aria-hidden="true" />
                            <span>Duyệt ngay</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            onNavigateTab('boss');
                            onClose();
                          }}
                          className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                        >
                          Mở Bàn Chủ
                        </button>
                      </div>
                    </div>
                  );
                })}

                {openQuestions.map((q) => (
                  <div
                    key={q.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-orange-200 bg-orange-50/50 px-3 py-2 dark:border-orange-900/60 dark:bg-orange-950/20"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
                        <HelpCircle
                          className="h-3.5 w-3.5 text-orange-600"
                          aria-hidden="true"
                        />
                        <span>{SEAT_BY_KEY[q.fromRoleKey]?.name}</span>
                      </div>
                      <div className="line-clamp-1 text-[11px] text-slate-600 dark:text-slate-300">
                        {q.question}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onNavigateTab('boss');
                        onClose();
                      }}
                      className="rounded-md bg-orange-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-orange-700"
                    >
                      Trả lời
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Filter by 5 AI Seats */}
          {matchedSeats.length > 0 && (
            <div className="space-y-1.5">
              <div className="font-semibold text-slate-500 dark:text-slate-400">
                Lọc theo ghế chuyên trách
              </div>
              <div className="flex flex-wrap gap-1.5">
                {matchedSeats.map((seat) => (
                  <button
                    key={seat.roleKey}
                    type="button"
                    data-testid={`cmd-seat-${seat.roleKey}`}
                    onClick={() => {
                      onFilterBySeat(seat.roleKey);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <span>{seat.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Matched Briefs — only while searching (Space extension) */}
          {matchedDispatches.length > 0 && (
            <div className="space-y-1.5">
              <div className="font-semibold text-slate-500 dark:text-slate-400">
                Brief đang chờ tiếp nhận khớp ({matchedDispatches.length})
              </div>
              <div className="space-y-1.5">
                {matchedDispatches.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    data-testid={`cmd-dispatch-row-${d.id}`}
                    onClick={() => {
                      onClose();
                      onOpenBriefDrawer();
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-left transition-colors hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-800/80 dark:hover:bg-slate-800"
                  >
                    <span className="min-w-0 flex-1 truncate font-medium text-slate-800 dark:text-slate-100">
                      {d.brief}
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">
                      Ghế: {d.roleKey}
                      {d.nextRoleKey ? ` → ${d.nextRoleKey}` : ''}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Matched AI Resources — only while searching (Space extension) */}
          {matchedResources.length > 0 && (
            <div className="space-y-1.5">
              <div className="font-semibold text-slate-500 dark:text-slate-400">
                Nguồn AI khớp ({matchedResources.length})
              </div>
              <div className="space-y-1.5">
                {matchedResources.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    data-testid={`cmd-resource-row-${r.id}`}
                    onClick={() => {
                      onClose();
                      onOpenResourceDrawer();
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-left transition-colors hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-800/80 dark:hover:bg-slate-800"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-slate-800 dark:text-slate-100">
                        {r.name}
                      </span>
                      <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {r.quotaSummary}
                      </span>
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">
                      {r.category} · {r.healthStatus}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Matched Jobs List */}
          <div className="space-y-1.5">
            <div className="font-semibold text-slate-500 dark:text-slate-400">
              Công việc ({matchedJobs.length})
            </div>

            {matchedJobs.length === 0 ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-6 text-center text-slate-500 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400">
                Không tìm thấy công việc khớp &ldquo;{query}&rdquo;.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                {matchedJobs.map((job) => {
                  const seat = SEAT_BY_KEY[job.roleKey];
                  const bumpable = canBumpJobProgress(job);
                  const passedQa =
                    (job.qaReport?.violations?.length ?? 0) === 0;
                  return (
                    <div
                      key={job.id}
                      data-testid={`cmd-job-row-${job.id}`}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusBadge variant={job.status} />
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {job.title}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                          <span>{seat?.name ?? job.roleKey}</span>
                          {job.nextRoleKey && (
                            <span className="inline-flex items-center gap-0.5">
                              <ArrowRight className="h-3 w-3" aria-hidden="true" />
                              <span>
                                {SEAT_BY_KEY[job.nextRoleKey]?.shortTitle ??
                                  job.nextRoleKey}
                              </span>
                            </span>
                          )}
                          <span>·</span>
                          <span className="inline-flex items-center gap-1">
                            {passedQa ? (
                              <ShieldCheck className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                            ) : (
                              <CheckCircle2 className="h-3 w-3 text-red-600" aria-hidden="true" />
                            )}
                            <span>{passedQa ? 'QA 4/4' : 'Vi phạm QA'}</span>
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {bumpable && (
                          <button
                            type="button"
                            onClick={() => {
                              onBumpJobProgress(job.id);
                              onClose();
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                          >
                            <Plus className="h-3 w-3" aria-hidden="true" />
                            <span>+1</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            onNavigateTab('dispatch');
                            onClose();
                          }}
                          className="inline-flex items-center gap-1 rounded-md bg-[#1E3A5F] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#162d4b] dark:bg-sky-600 dark:hover:bg-sky-500"
                        >
                          <Layers className="h-3 w-3" aria-hidden="true" />
                          <span>Mở</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Clean Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-2 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
          <div className="flex items-center gap-1.5">
            <Command className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Mở nhanh ở mọi nơi bằng Ctrl+K / ⌘K</span>
          </div>
        </div>
      </div>
    </div>
  );
}
