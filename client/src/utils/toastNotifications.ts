import type { BackendEngineMetrics } from '../api/studioActions';
import type { StudioViewTab } from '../components/StudioHeader';
import type { StudioData } from '../types/studio';

export type ToastPriority = 'critical' | 'urgent' | 'success' | 'info';

export type ToastCategory =
  | 'system_error'
  | 'circuit_open'
  | 'qa_block'
  | 'urgent_question'
  | 'auto_revise'
  | 'batch_complete'
  | 'video_ready'
  | 'prompt_saved'
  | 'general';

export interface ToastActionLink {
  label: string;
  targetTab?: StudioViewTab;
  scrollTargetId?: string;
}

export interface PriorityToast {
  id: string;
  priority: ToastPriority;
  category: ToastCategory;
  title: string;
  message: string;
  meta?: string;
  dedupeKey?: string;
  occurrences: number;
  createdAt: number;
  /** Null means sticky — requires manual dismiss (default for critical system errors). */
  autoDismissMs: number | null;
  action?: ToastActionLink;
}

export interface CreateToastInput {
  id?: string;
  priority: ToastPriority;
  category?: ToastCategory;
  title: string;
  message: string;
  meta?: string;
  dedupeKey?: string;
  /** Override default duration; pass null for sticky toast. */
  autoDismissMs?: number | null;
  action?: ToastActionLink;
}

export const TOAST_PRIORITY_WEIGHT: Record<ToastPriority, number> = {
  critical: 4,
  urgent: 3,
  success: 2,
  info: 1,
};

export const DEFAULT_TOAST_DURATION_MS: Record<ToastPriority, number | null> = {
  critical: null, // Sticky until acknowledged by Boss
  urgent: 12000,
  success: 6000,
  info: 4200,
};

export const MAX_VISIBLE_TOASTS = 5;

function compareToastsByPriority(a: PriorityToast, b: PriorityToast): number {
  const weightDiff =
    TOAST_PRIORITY_WEIGHT[b.priority] - TOAST_PRIORITY_WEIGHT[a.priority];
  if (weightDiff !== 0) return weightDiff;
  return b.createdAt - a.createdAt;
}

/**
 * Pure priority queue insertion:
 * - Deduplicates by `dedupeKey` (merges occurrences and refreshes timestamp/message).
 * - Sorts strictly by priority weight (critical > urgent > success > info), then newest first.
 * - Caps queue at `maxVisible`, always evicting the lowest-priority oldest entry so
 *   critical/urgent notifications are never pushed out by routine info toasts.
 */
export function enqueueToast(
  queue: readonly PriorityToast[],
  input: CreateToastInput,
  options?: { nowMs?: number; maxVisible?: number }
): PriorityToast[] {
  const nowMs = options?.nowMs ?? Date.now();
  const maxVisible = Math.max(1, options?.maxVisible ?? MAX_VISIBLE_TOASTS);
  const autoDismissMs =
    input.autoDismissMs !== undefined
      ? input.autoDismissMs
      : DEFAULT_TOAST_DURATION_MS[input.priority];

  const existingIdx = input.dedupeKey
    ? queue.findIndex((t) => t.dedupeKey === input.dedupeKey)
    : -1;

  let next: PriorityToast[];
  if (existingIdx >= 0) {
    const prev = queue[existingIdx]!;
    const updated: PriorityToast = {
      ...prev,
      priority:
        TOAST_PRIORITY_WEIGHT[input.priority] >=
        TOAST_PRIORITY_WEIGHT[prev.priority]
          ? input.priority
          : prev.priority,
      category: input.category ?? prev.category,
      title: input.title,
      message: input.message,
      meta: input.meta ?? prev.meta,
      occurrences: prev.occurrences + 1,
      createdAt: nowMs,
      autoDismissMs,
      action: input.action ?? prev.action,
    };
    next = queue.map((item, idx) => (idx === existingIdx ? updated : item));
  } else {
    const id =
      input.id ??
      `toast-${nowMs}-${Math.random().toString(36).slice(2, 7)}`;
    const entry: PriorityToast = {
      id,
      priority: input.priority,
      category: input.category ?? 'general',
      title: input.title,
      message: input.message,
      meta: input.meta,
      dedupeKey: input.dedupeKey,
      occurrences: 1,
      createdAt: nowMs,
      autoDismissMs,
      action: input.action,
    };
    next = [entry, ...queue];
  }

  next.sort(compareToastsByPriority);

  if (next.length <= maxVisible) {
    return next;
  }

  // Since `next` is sorted (highest priority, newest first), slicing to `maxVisible`
  // naturally drops only the lowest-priority oldest entries!
  return next.slice(0, maxVisible);
}

export function dismissToast(
  queue: readonly PriorityToast[],
  id: string
): PriorityToast[] {
  return queue.filter((t) => t.id !== id);
}

/**
 * Prunes expired timed toasts while keeping sticky toasts (`autoDismissMs === null`)
 * untouched until manually acknowledged.
 */
export function pruneExpiredToasts(
  queue: readonly PriorityToast[],
  nowMs: number = Date.now()
): PriorityToast[] {
  let changed = false;
  const kept = queue.filter((toast) => {
    if (toast.autoDismissMs == null) return true;
    const expired = nowMs - toast.createdAt >= toast.autoDismissMs;
    if (expired) changed = true;
    return !expired;
  });
  return changed ? kept : [...queue];
}

/**
 * Automatically clears sticky/active alerts whose underlying studio condition
 * has been resolved (e.g. an urgent question was answered or a QA block was fixed).
 */
export function reconcileResolvedToasts(
  queue: readonly PriorityToast[],
  studio: StudioData
): PriorityToast[] {
  if (queue.length === 0) return [];
  const openQuestionKeys = new Set(
    studio.questions
      .filter((q) => q.status === 'open')
      .map((q) => `urgent-question-${q.id}`)
  );
  const violatedJobKeys = new Set(
    studio.jobs
      .filter((j) => (j.qaReport?.violations?.length ?? 0) > 0)
      .map((j) => `qa-block-job-${j.id}`)
  );

  let changed = false;
  const kept = queue.filter((toast) => {
    if (
      toast.category === 'urgent_question' &&
      toast.dedupeKey?.startsWith('urgent-question-') &&
      !openQuestionKeys.has(toast.dedupeKey)
    ) {
      changed = true;
      return false;
    }
    if (
      toast.category === 'qa_block' &&
      toast.dedupeKey?.startsWith('qa-block-job-') &&
      !violatedJobKeys.has(toast.dedupeKey)
    ) {
      changed = true;
      return false;
    }
    return true;
  });
  return changed ? kept : [...queue];
}

/**
 * Pure state-transition detector used across live 5s polling and server mutations.
 * Emits prioritized push notifications ONLY for newly appearing critical/urgent/milestone events.
 */
export function detectStudioTransitionToasts(params: {
  prevStudio: StudioData | null;
  nextStudio: StudioData;
  prevMetrics: BackendEngineMetrics | null;
  nextMetrics: BackendEngineMetrics | null;
}): CreateToastInput[] {
  const { prevStudio, nextStudio, prevMetrics, nextMetrics } = params;
  const emitted: CreateToastInput[] = [];

  // 1. Urgent open questions raised by agents (detected even during background polling)
  const prevOpenQuestionIds = new Set(
    (prevStudio?.questions ?? [])
      .filter((q) => q.status === 'open')
      .map((q) => q.id)
  );
  const newOpenQuestions = nextStudio.questions.filter(
    (q) => q.status === 'open' && !prevOpenQuestionIds.has(q.id)
  );
  for (const q of newOpenQuestions.slice(0, 2)) {
    emitted.push({
      priority: 'urgent',
      category: 'urgent_question',
      title: `Câu hỏi khẩn từ ghế ${q.fromRoleKey}`,
      message: q.question,
      meta: 'Tạm dừng luồng · Cần Chủ Studio chốt ngay',
      dedupeKey: `urgent-question-${q.id}`,
      autoDismissMs: null,
      action: {
        label: 'Trả lời ngay',
        targetTab: 'boss',
        scrollTargetId: 'khu-f',
      },
    });
  }

  // Only detect diff transitions below once we have a baseline snapshot
  if (prevStudio) {
    // 2. Newly blocked QA jobs with hard violations
    const prevViolatedIds = new Set(
      prevStudio.jobs
        .filter((j) => (j.qaReport?.violations?.length ?? 0) > 0)
        .map((j) => j.id)
    );
    const newlyViolatedJobs = nextStudio.jobs.filter(
      (j) =>
        (j.qaReport?.violations?.length ?? 0) > 0 && !prevViolatedIds.has(j.id)
    );
    for (const job of newlyViolatedJobs.slice(0, 2)) {
      const firstCode = job.qaReport.violations[0]?.code ?? 'QA_VIOLATION';
      emitted.push({
        priority: 'critical',
        category: 'qa_block',
        title: `Cổng QA khóa cứng: ${firstCode}`,
        message: `"${job.title}" tại ghế ${job.roleKey} vi phạm luật cứng và đã bị chặn bàn giao.`,
        meta: `${job.qaReport.violations.length} vi phạm · Giữ tại Kiểm chứng`,
        dedupeKey: `qa-block-job-${job.id}`,
        action: {
          label: 'Mở Bàn Chủ',
          targetTab: 'boss',
          scrollTargetId: 'khu-f',
        },
      });
    }

    // 3. Newly registered completed episodes in Video Vault
    const prevEpisodes = new Set(prevStudio.videos.map((v) => v.episodeNumber));
    const newVideos = nextStudio.videos.filter(
      (v) => !prevEpisodes.has(v.episodeNumber)
    );
    for (const vid of newVideos.slice(0, 2)) {
      emitted.push({
        priority: 'success',
        category: 'video_ready',
        title: `Hoàn tất & nạp Tập ${vid.episodeNumber} vào Kho Video`,
        message: vid.title,
        meta:
          vid.loudnessLufs != null
            ? `${vid.loudnessLufs.toFixed(2)} LUFS · Sẵn sàng xem thử`
            : 'Sẵn sàng xem thử trong không gian',
        dedupeKey: `video-ready-ep-${vid.episodeNumber}`,
        action: {
          label: 'Mở Kho Video',
          targetTab: 'videos',
        },
      });
    }
  }

  // 4. Circuit breaker tripped open on any of the 6 parallel lanes
  const prevOpenCircuits = new Set(
    (prevMetrics?.multiThreadHealth?.lanes ?? [])
      .filter((l) => l.status === 'circuit_open')
      .map((l) => l.roleKey)
  );
  const newlyTrippedLanes = (
    nextMetrics?.multiThreadHealth?.lanes ?? []
  ).filter(
    (l) => l.status === 'circuit_open' && !prevOpenCircuits.has(l.roleKey)
  );
  for (const lane of newlyTrippedLanes) {
    emitted.push({
      priority: 'critical',
      category: 'circuit_open',
      title: `Ngắt mạch làn ${lane.label}`,
      message:
        lane.lastError ??
        `Làn ${lane.roleKey} vượt quá ${lane.maxRetries} lần thử lại liên tiếp và tạm ngưng nhận việc.`,
      meta: `Retry ${lane.retriesUsed}/${lane.maxRetries} · Cần khôi phục mạch`,
      dedupeKey: `circuit-open-${lane.roleKey}`,
      action: {
        label: 'Mở Prompt Router',
        targetTab: 'router',
      },
    });
  }

  return emitted;
}
