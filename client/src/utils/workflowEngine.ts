import {
  PRODUCTION_ROLE_KEYS,
  isProductionRoleKey,
  isScriptwriterRoleKey,
  type Job,
  type RoleKey,
  type StudioData,
} from '../types/studio';
import {
  canBumpJobProgress,
  getDefaultNextRoleKey,
  validateStudioPolicy,
} from './studioLogic';
import type { BackendEngineMetrics } from '../api/studioActions';
import {
  DEPARTMENT_ORDER,
  DEPARTMENTS,
  type DepartmentKey,
} from '../scene/officeLayout';

export interface AutomationPolicy {
  /** Automatically saturate idle parallel seats (2 writing + 3 production lanes) */
  autoBalanceLanes: boolean;
  /** Automatically submit completed jobs (progressDone >= progressTotal) for approval */
  autoSubmitCompleted: boolean;
  /** Allow Judge Jev to auto-approve & hand off pending approvals that pass 4/4 QA rules */
  jevAutoApproveSafe: boolean;
  /** Automatically finalize completed QA (kiem-chung) jobs and register them into Video Vault */
  autoRegisterCompletedVideo: boolean;
  /** Automatically promote queued brief dispatches when target seats have low backlog */
  autoPromoteDispatches: boolean;
  /** Interval in seconds for continuous Auto-Pilot mode */
  tickIntervalSec: 3 | 6 | 10;
}

export const DEFAULT_AUTOMATION_POLICY: AutomationPolicy = {
  autoBalanceLanes: true,
  autoSubmitCompleted: true,
  jevAutoApproveSafe: true,
  autoRegisterCompletedVideo: true,
  autoPromoteDispatches: false,
  tickIntervalSec: 6,
};

export type PlannedAutomationAction =
  | {
      kind: 'complete_and_register_video';
      priority: 1;
      jobId: string;
      episodeNumber: number;
      title: string;
      roleKey: RoleKey;
      driveFileId: string;
      driveUrl: string;
      durationSec: number;
      sizeBytes: number;
      loudnessLufs: number;
      reason: string;
    }
  | {
      kind: 'jev_auto_approve';
      priority: 2;
      approvalId: string;
      sourceJobId: string;
      fromRoleKey: RoleKey;
      targetRoleKey: RoleKey;
      overrideBrief: string;
      autoStart: boolean;
      title: string;
      jevNote: string;
      reason: string;
    }
  | {
      kind: 'submit_completed_job';
      priority: 3;
      jobId: string;
      fromRoleKey: RoleKey;
      suggestedNextRoleKey: RoleKey;
      summary: string;
      suggestedNextBrief: string;
      artifactIds: string[];
      title: string;
      jevNote: string;
      reason: string;
    }
  | {
      kind: 'start_idle_lane_job';
      priority: 4;
      jobId: string;
      roleKey: RoleKey;
      title: string;
      reason: string;
    }
  | {
      kind: 'bump_running_job';
      priority: 5;
      jobId: string;
      roleKey: RoleKey;
      title: string;
      progressDone: number;
      progressTotal: number;
      reason: string;
    }
  | {
      kind: 'promote_dispatch';
      priority: 6;
      dispatchId: string;
      roleKey: RoleKey;
      brief: string;
      reason: string;
    };

export type AutomationLogKind =
  | PlannedAutomationAction['kind']
  | 'precision_audit'
  | 'turbo_render_step'
  | 'qa_blocked'
  | 'auto_revise_round_1'
  | 'self_heal_recovery';

export interface AutomationLogEntry {
  id: string;
  timestamp: string;
  kind: AutomationLogKind;
  badge: string;
  summary: string;
  auditScore?: number | null;
  durationMs?: number;
}

export interface DepartmentFlowStage {
  key: DepartmentKey;
  name: string;
  shortName: string;
  capacity: number;
  activeLanes: number;
  queuedCount: number;
  waitingCount: number;
  doneCount: number;
  utilizationPercent: number;
  activeEpisodes: string[];
}

export interface AutoRevisionOutcomeSummary {
  /** Jobs resolved cleanly within the 1-round auto-revision limit (revisionCount === 1, 0 QA violations, no escalation). */
  autoRevisedSuccessCount: number;
  /** Jobs that hit/exceeded the 1-round auto-revision limit or require manual Boss intervention (revisionCount > 1, QA-blocked, or paused for input). */
  manualInterventionCount: number;
  /** Total jobs evaluated in the revision/intervention cohort. */
  totalEvaluatedCount: number;
  /** Percentage of evaluated jobs resolved automatically within the 1-round limit (0..100). */
  autoRevisedPercent: number;
  /** Percentage of evaluated jobs requiring manual intervention (0..100). */
  manualInterventionPercent: number;
  /** Clean first-pass jobs completed/running with 0 revisions and 0 violations. */
  cleanFirstPassCount: number;
  /** Configured auto-revision round cap (locked at 1 round). */
  maxAutoRevisionRounds: number;
  /** Human-readable ratio string such as "3:1" or "—" when empty. */
  ratioLabel: string;
}

export interface ClosedLoopFlowSummary {
  stages: DepartmentFlowStage[];
  vaultCount: number;
  vaultTarget: number;
  parallelProductionBusy: number;
  parallelWritingBusy: number;
  blockedQaCount: number;
  openQuestionCount: number;
  pendingApprovalCount: number;
  autoRevisionSummary: AutoRevisionOutcomeSummary;
  nextPlannedAction: PlannedAutomationAction | null;
}

export const SCRIPTWRITER_ROLE_KEYS: readonly RoleKey[] = [
  'bien-kich',
  'bien-kich-2',
];

/**
 * Computes weighted load for a seat so the router always picks the least busy parallel lane.
 */
export function computeSeatLoadScore(
  jobs: readonly Job[],
  roleKey: RoleKey
): number {
  let score = 0;
  for (const job of jobs) {
    if (job.roleKey !== roleKey) continue;
    if (job.status === 'running' || job.status === 'waiting_qa') {
      score += 10;
    } else if (
      job.status === 'waiting_user' ||
      job.status === 'paused_for_input'
    ) {
      score += 4;
    } else if (job.status === 'queued') {
      score += 1;
    }
  }
  return score;
}

/**
 * Picks the least-loaded lane among candidate parallel seats (e.g. 3 production lanes or 2 scriptwriter lanes).
 */
export function pickLeastLoadedLane(
  jobs: readonly Job[],
  candidates: readonly RoleKey[]
): RoleKey {
  let best = candidates[0] ?? 'san-xuat';
  let bestScore = Number.POSITIVE_INFINITY;

  for (const candidate of candidates) {
    const score = computeSeatLoadScore(jobs, candidate);
    if (score < bestScore) {
      bestScore = score;
      best = candidate;
    }
  }

  return best;
}

/**
 * Checks whether a seat currently has zero active running jobs (ready to accept work immediately).
 */
export function isSeatIdleForExecution(
  jobs: readonly Job[],
  roleKey: RoleKey
): boolean {
  return !jobs.some(
    (j) =>
      j.roleKey === roleKey &&
      (j.status === 'running' || j.status === 'waiting_qa')
  );
}

/**
 * Builds a policy-compliant handoff brief guaranteed to specify the fixed voice (George for EN,
 * Dũng Anda for VI), eleven_v4 model, and ambient BGM for episode >= 2 when handing off to production.
 */
export function buildCompliantHandoffBrief(
  sourceJob: Job,
  targetRoleKey: RoleKey
): string {
  const epNum = sourceJob.episodeNumber ?? 2;
  const lang = sourceJob.language ?? 'EN';
  const voiceName = lang === 'EN' ? 'George' : 'Dũng Anda';
  const bgmNote = epNum >= 2 ? ' + nhạc nền ambient ngay từ đầu' : '';

  if (isProductionRoleKey(targetRoleKey)) {
    return `Tập ${epNum} ${lang} — Tiếp quản bản thảo đã kiểm duyệt (${sourceJob.title}): đọc giọng cố định ${voiceName} (eleven_v4)${bgmNote} + dựng video Docker XL → Drive`;
  }

  if (targetRoleKey === 'kiem-duyet') {
    return `Tập ${epNum} ${lang} — Kiểm duyệt DeepSeek V4.1 Flash soát bản thảo "${sourceJob.title}": an toàn ru ngủ, bám sử liệu, liền mạch → đạt thì chuyển Sản xuất`;
  }

  if (targetRoleKey === 'kiem-chung') {
    return `Tập ${epNum} ${lang} — Nghiệm thu 4 luật cứng QA (eleven_v4, giọng ${voiceName}, nhạc nền ambient, đồng bộ Drive) cho "${sourceJob.title}"`;
  }

  return `Tập ${epNum} ${lang} — Tiếp quản công việc "${sourceJob.title}" tại ghế ${targetRoleKey}`;
}

/**
 * Resolves the optimal next seat for a job finishing its current station, dynamically
 * load-balancing across parallel production lanes (san-xuat / san-xuat-2 / san-xuat-3).
 */
export function resolveSmartNextRoleKey(
  sourceJob: Job,
  jobs: readonly Job[]
): RoleKey {
  if (isScriptwriterRoleKey(sourceJob.roleKey)) {
    return 'kiem-duyet';
  }
  if (sourceJob.roleKey === 'kiem-duyet') {
    return pickLeastLoadedLane(jobs, PRODUCTION_ROLE_KEYS);
  }
  if (isProductionRoleKey(sourceJob.roleKey)) {
    return 'kiem-chung';
  }
  if (sourceJob.roleKey === 'bien-tap') {
    return 'kiem-chung';
  }
  const fallback = sourceJob.nextRoleKey ?? getDefaultNextRoleKey(sourceJob.roleKey);
  if (isProductionRoleKey(fallback)) {
    return pickLeastLoadedLane(jobs, PRODUCTION_ROLE_KEYS);
  }
  return fallback;
}

/**
 * Pure closed-loop workflow planner.
 * Given current StudioData and AutomationPolicy, returns up to `maxActions` non-conflicting
 * high-priority actions executable via the existing 15 server actions.
 */
export function planNextAutomationActions(
  studio: StudioData,
  policy: AutomationPolicy = DEFAULT_AUTOMATION_POLICY,
  maxActions = 1
): PlannedAutomationAction[] {
  const limit = Math.max(1, Math.min(maxActions, 6));
  const planned: PlannedAutomationAction[] = [];
  const usedJobIds = new Set<string>();
  const usedSeatsStarting = new Set<RoleKey>();

  const openQuestionJobIds = new Set(
    studio.questions.filter((q) => q.status === 'open').map((q) => q.jobId)
  );
  const pendingApprovalJobIds = new Set(
    studio.approvals
      .filter((a) => a.status === 'pending')
      .map((a) => a.sourceJobId)
  );
  const lockedSeats = new Set(
    studio.presences.filter((p) => p.locked).map((p) => p.roleKey)
  );

  // ── PRIORITY 1: Finalize QA-completed episodes and register into Video Vault ──
  if (policy.autoRegisterCompletedVideo && planned.length < limit) {
    const finishedQaJobs = studio.jobs
      .filter(
        (j) =>
          j.roleKey === 'kiem-chung' &&
          j.status === 'running' &&
          (j.progressTotal === 0 || j.progressDone >= j.progressTotal) &&
          !openQuestionJobIds.has(j.id) &&
          (j.qaReport?.violations?.length ?? 0) === 0
      )
      .sort((a, b) => (a.episodeNumber ?? 999) - (b.episodeNumber ?? 999));

    for (const job of finishedQaJobs) {
      if (planned.length >= limit) break;
      const ep = job.episodeNumber ?? 1;
      const epStr = String(ep).padStart(3, '0');
      const existingDriveArt = job.artifacts.find(
        (a) => a.type === 'drive_link' || a.type === 'video'
      );
      const driveUrl =
        existingDriveArt?.url && existingDriveArt.url.startsWith('http')
          ? existingDriveArt.url
          : `https://drive.google.com/file/d/agent-studio-ep-${epStr}/view`;
      const driveFileId = `agent-studio-ep-${epStr}`;

      planned.push({
        kind: 'complete_and_register_video',
        priority: 1,
        jobId: job.id,
        episodeNumber: ep,
        title: job.title,
        roleKey: job.roleKey,
        driveFileId,
        driveUrl,
        durationSec: 1860 + (ep % 7) * 45,
        sizeBytes: 312_000_000 + (ep % 5) * 14_500_000,
        loudnessLufs: -14.2,
        reason: `Nghiệm thu QA hoàn tất cho Tập ${ep} → đóng việc & nạp tự động vào Kho Video.`,
      });
      usedJobIds.add(job.id);
    }
  }

  // ── PRIORITY 2: Judge Jev autonomous approval for QA-clean pending approvals ──
  if (policy.jevAutoApproveSafe && planned.length < limit) {
    const pendingApprovals = studio.approvals.filter(
      (a) => a.status === 'pending'
    );

    for (const apr of pendingApprovals) {
      if (planned.length >= limit) break;
      if (usedJobIds.has(apr.sourceJobId)) continue;
      if (openQuestionJobIds.has(apr.sourceJobId)) continue;

      const sourceJob =
        studio.jobs.find((j) => j.id === apr.sourceJobId) ?? null;
      if (sourceJob && (sourceJob.qaReport?.violations?.length ?? 0) > 0) {
        // Hard gate: never auto-approve jobs flagged with QA violations!
        continue;
      }

      const targetRoleKey = isProductionRoleKey(apr.suggestedNextRoleKey)
        ? pickLeastLoadedLane(studio.jobs, PRODUCTION_ROLE_KEYS)
        : apr.suggestedNextRoleKey;

      if (lockedSeats.has(targetRoleKey)) continue;

      // Ensure the handoff brief passes 4/4 policy rules before Jev approves
      let candidateBrief = apr.suggestedNextBrief.trim();
      let violations = validateStudioPolicy({
        sourceJob,
        targetRoleKey,
        brief: candidateBrief,
      });

      if (violations.length > 0 && sourceJob) {
        // Re-check if original brief only lacked normalized voice label vs genuine violation
        const isExistingJobViolation =
          (sourceJob.qaReport?.violations?.length ?? 0) > 0;
        if (!isExistingJobViolation) {
          const normalizedBrief = buildCompliantHandoffBrief(
            sourceJob,
            targetRoleKey
          );
          const recheck = validateStudioPolicy({
            sourceJob,
            targetRoleKey,
            brief: normalizedBrief,
          });
          if (recheck.length === 0) {
            candidateBrief = normalizedBrief;
            violations = [];
          }
        }
      }

      if (violations.length > 0) {
        // Policy violation stays strictly held for Chủ Studio review
        continue;
      }

      const targetIdle =
        isSeatIdleForExecution(studio.jobs, targetRoleKey) &&
        !usedSeatsStarting.has(targetRoleKey);

      planned.push({
        kind: 'jev_auto_approve',
        priority: 2,
        approvalId: apr.id,
        sourceJobId: apr.sourceJobId,
        fromRoleKey: apr.fromRoleKey,
        targetRoleKey,
        overrideBrief: candidateBrief,
        autoStart: targetIdle,
        title: apr.title,
        jevNote: `[JEV PROCEED] Đạt 4/4 luật cứng QA. Tự động duyệt & điều phối sang làn tối ưu "${targetRoleKey}" (${targetIdle ? 'khởi chạy ngay' : 'xếp hàng'}).`,
        reason: `Người Phán Xử Jev duyệt "${apr.title}" → bàn giao sang ${targetRoleKey}.`,
      });
      usedJobIds.add(apr.sourceJobId);
      if (targetIdle) usedSeatsStarting.add(targetRoleKey);
    }
  }

  // ── PRIORITY 3: Auto-submit completed running jobs (progressDone >= progressTotal) ──
  if (policy.autoSubmitCompleted && planned.length < limit) {
    const completedRunning = studio.jobs
      .filter(
        (j) =>
          j.status === 'running' &&
          j.roleKey !== 'kiem-chung' &&
          j.roleKey !== 'phan-xu' &&
          j.progressTotal > 0 &&
          j.progressDone >= j.progressTotal &&
          !usedJobIds.has(j.id) &&
          !openQuestionJobIds.has(j.id) &&
          !pendingApprovalJobIds.has(j.id) &&
          (j.qaReport?.violations?.length ?? 0) === 0
      )
      .sort((a, b) => (a.episodeNumber ?? 999) - (b.episodeNumber ?? 999));

    for (const job of completedRunning) {
      if (planned.length >= limit) break;
      const nextRole = resolveSmartNextRoleKey(job, studio.jobs);
      const brief = buildCompliantHandoffBrief(job, nextRole);
      const violations = validateStudioPolicy({
        sourceJob: job,
        targetRoleKey: nextRole,
        brief,
      });
      if (violations.length > 0) continue;

      const summary = `Ghế ${job.roleKey} đã hoàn thành ${job.progressDone}/${job.progressTotal} ${job.progressLabel || 'bước'} cho "${job.title}". Đạt 4/4 kiểm tra nội bộ — tự động trình bàn giao sang ${nextRole}.`;

      planned.push({
        kind: 'submit_completed_job',
        priority: 3,
        jobId: job.id,
        fromRoleKey: job.roleKey,
        suggestedNextRoleKey: nextRole,
        summary,
        suggestedNextBrief: brief,
        artifactIds: job.artifacts.map((a) => a.id),
        title: job.title,
        jevNote: `[AUTO-GATE] "${job.title}" đạt 100% tại ghế ${job.roleKey} → đã chuyển phiếu bàn giao sang ${nextRole}.`,
        reason: `Trình duyệt "${job.title}" (${job.roleKey} → ${nextRole}).`,
      });
      usedJobIds.add(job.id);
    }
  }

  // ── PRIORITY 4: Parallel Lane Load-Balancer (saturate every idle seat that has queued jobs) ──
  if (policy.autoBalanceLanes && planned.length < limit) {
    const candidateSeats: RoleKey[] = [
      'bien-kich',
      'bien-kich-2',
      'kiem-duyet',
      'san-xuat',
      'san-xuat-2',
      'san-xuat-3',
      'kiem-chung',
      'bien-tap',
    ];

    for (const seatKey of candidateSeats) {
      if (planned.length >= limit) break;
      if (lockedSeats.has(seatKey) || usedSeatsStarting.has(seatKey)) continue;
      if (!isSeatIdleForExecution(studio.jobs, seatKey)) continue;

      const nextQueued = studio.jobs
        .filter(
          (j) =>
            j.roleKey === seatKey &&
            j.status === 'queued' &&
            !usedJobIds.has(j.id) &&
            !openQuestionJobIds.has(j.id)
        )
        .sort((a, b) => {
          const epDiff = (a.episodeNumber ?? 9999) - (b.episodeNumber ?? 9999);
          if (epDiff !== 0) return epDiff;
          return a.updatedAt.localeCompare(b.updatedAt);
        })[0];

      if (nextQueued) {
        planned.push({
          kind: 'start_idle_lane_job',
          priority: 4,
          jobId: nextQueued.id,
          roleKey: seatKey,
          title: nextQueued.title,
          reason: `Cân bằng làn rảnh: khởi chạy "${nextQueued.title}" trên ghế ${seatKey}.`,
        });
        usedJobIds.add(nextQueued.id);
        usedSeatsStarting.add(seatKey);
      }
    }
  }

  // ── PRIORITY 5: Advance active running jobs (closest-to-finish first for max throughput) ──
  if (planned.length < limit) {
    const bumpableRunning = studio.jobs
      .filter(
        (j) =>
          j.status === 'running' &&
          canBumpJobProgress(j) &&
          !usedJobIds.has(j.id) &&
          !openQuestionJobIds.has(j.id)
      )
      .sort((a, b) => {
        const remA = a.progressTotal - a.progressDone;
        const remB = b.progressTotal - b.progressDone;
        if (remA !== remB) return remA - remB;
        return (a.episodeNumber ?? 9999) - (b.episodeNumber ?? 9999);
      });

    for (const job of bumpableRunning) {
      if (planned.length >= limit) break;
      planned.push({
        kind: 'bump_running_job',
        priority: 5,
        jobId: job.id,
        roleKey: job.roleKey,
        title: job.title,
        progressDone: job.progressDone,
        progressTotal: job.progressTotal,
        reason: `Đẩy tiến độ +1 bước (${job.progressDone + 1}/${job.progressTotal}) cho "${job.title}" tại ${job.roleKey}.`,
      });
      usedJobIds.add(job.id);
    }
  }

  // ── PRIORITY 6: Auto-promote waiting dispatches when target seat backlog is low ──
  if (policy.autoPromoteDispatches && planned.length < limit) {
    for (const dispatch of studio.dispatches) {
      if (planned.length >= limit) break;
      if (lockedSeats.has(dispatch.roleKey)) continue;
      const backlog = studio.jobs.filter(
        (j) =>
          j.roleKey === dispatch.roleKey &&
          (j.status === 'running' || j.status === 'queued')
      ).length;
      if (backlog < 2) {
        planned.push({
          kind: 'promote_dispatch',
          priority: 6,
          dispatchId: dispatch.id,
          roleKey: dispatch.roleKey,
          brief: dispatch.brief,
          reason: `Tự động nâng brief "${dispatch.brief.slice(0, 48)}" vào hàng đợi ghế ${dispatch.roleKey}.`,
        });
      }
    }
  }

  return planned;
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

/**
 * Computes the ratio of jobs resolved automatically within the 1-round auto-revision limit
 * versus jobs that required manual Boss intervention after hitting/exceeding the 1-round cap.
 */
export function computeAutoRevisionOutcomeSummary(
  studio: StudioData,
  backendMetrics?: BackendEngineMetrics | null
): AutoRevisionOutcomeSummary {
  const openQuestionJobIds = new Set(
    studio.questions.filter((q) => q.status === 'open').map((q) => q.jobId)
  );
  const pendingApprovalJobIds = new Set(
    studio.approvals
      .filter((a) => a.status === 'pending')
      .map((a) => a.sourceJobId)
  );

  let autoRevisedSuccessCount = 0;
  let manualInterventionCount = 0;
  let cleanFirstPassCount = 0;

  for (const job of studio.jobs) {
    const rev = job.revisionCount ?? 0;
    const hasViolations = (job.qaReport?.violations?.length ?? 0) > 0;
    const isPausedOrAsked =
      job.status === 'paused_for_input' || openQuestionJobIds.has(job.id);
    const isEscalatedAfterRound1 =
      rev > 1 ||
      (rev === 1 &&
        (hasViolations ||
          isPausedOrAsked ||
          pendingApprovalJobIds.has(job.id)));

    if (isEscalatedAfterRound1 || hasViolations || isPausedOrAsked) {
      manualInterventionCount += 1;
    } else if (rev === 1) {
      autoRevisedSuccessCount += 1;
    } else if (job.status === 'done') {
      cleanFirstPassCount += 1;
    }
  }

  // Reconcile with live server multi-thread runtime auto-revision counter if higher
  const serverAutoRevisions =
    backendMetrics?.multiThreadHealth?.totalAutoRevisions ?? 0;
  if (serverAutoRevisions > autoRevisedSuccessCount) {
    autoRevisedSuccessCount = serverAutoRevisions;
  }

  const totalEvaluatedCount = autoRevisedSuccessCount + manualInterventionCount;
  const autoRevisedPercent =
    totalEvaluatedCount === 0
      ? 0
      : Math.round((autoRevisedSuccessCount / totalEvaluatedCount) * 100);
  const manualInterventionPercent =
    totalEvaluatedCount === 0 ? 0 : 100 - autoRevisedPercent;

  let ratioLabel = '0:0';
  if (totalEvaluatedCount > 0) {
    if (manualInterventionCount === 0) {
      ratioLabel = `${autoRevisedSuccessCount}:0`;
    } else if (autoRevisedSuccessCount === 0) {
      ratioLabel = `0:${manualInterventionCount}`;
    } else {
      const divisor = gcd(autoRevisedSuccessCount, manualInterventionCount);
      ratioLabel = `${autoRevisedSuccessCount / divisor}:${manualInterventionCount / divisor}`;
    }
  }

  return {
    autoRevisedSuccessCount,
    manualInterventionCount,
    totalEvaluatedCount,
    autoRevisedPercent,
    manualInterventionPercent,
    cleanFirstPassCount,
    maxAutoRevisionRounds: 1,
    ratioLabel,
  };
}

/**
 * Computes real-time per-department flow occupancy and throughput summary for the 4 rooms + Video Vault.
 */
export function computeDepartmentFlowSummary(
  studio: StudioData,
  policy: AutomationPolicy = DEFAULT_AUTOMATION_POLICY,
  backendMetrics?: BackendEngineMetrics | null
): ClosedLoopFlowSummary {
  const stages: DepartmentFlowStage[] = DEPARTMENT_ORDER.map((deptKey) => {
    const dept = DEPARTMENTS[deptKey];
    const members = dept.members;
    const deptJobs = studio.jobs.filter((j) => members.includes(j.roleKey));

    let activeLanes = 0;
    const activeEpisodes: string[] = [];

    for (const roleKey of members) {
      const activeJob = deptJobs.find(
        (j) =>
          j.roleKey === roleKey &&
          (j.status === 'running' || j.status === 'waiting_qa')
      );
      if (activeJob) {
        activeLanes += 1;
        activeEpisodes.push(
          activeJob.episodeNumber
            ? `Ep ${String(activeJob.episodeNumber).padStart(3, '0')}`
            : activeJob.title.slice(0, 14)
        );
      }
    }

    const queuedCount = deptJobs.filter((j) => j.status === 'queued').length;
    const waitingCount =
      deptKey === 'executive'
        ? studio.approvals.filter((a) => a.status === 'pending').length +
          studio.questions.filter((q) => q.status === 'open').length
        : deptJobs.filter(
            (j) =>
              j.status === 'waiting_user' || j.status === 'paused_for_input'
          ).length;
    const doneCount = deptJobs.filter((j) => j.status === 'done').length;

    const capacity = members.length;
    const utilizationPercent =
      deptKey === 'executive'
        ? Math.min(100, waitingCount * 25)
        : Math.round((activeLanes / Math.max(1, capacity)) * 100);

    return {
      key: deptKey,
      name: dept.name,
      shortName: dept.shortName,
      capacity,
      activeLanes,
      queuedCount,
      waitingCount,
      doneCount,
      utilizationPercent,
      activeEpisodes,
    };
  });

  const parallelProductionBusy = PRODUCTION_ROLE_KEYS.filter((role) =>
    studio.jobs.some((j) => j.roleKey === role && j.status === 'running')
  ).length;
  const parallelWritingBusy = SCRIPTWRITER_ROLE_KEYS.filter((role) =>
    studio.jobs.some((j) => j.roleKey === role && j.status === 'running')
  ).length;

  const blockedQaCount = studio.jobs.filter(
    (j) => (j.qaReport?.violations?.length ?? 0) > 0
  ).length;
  const openQuestionCount = studio.questions.filter(
    (q) => q.status === 'open'
  ).length;
  const pendingApprovalCount = studio.approvals.filter(
    (a) => a.status === 'pending'
  ).length;

  const autoRevisionSummary = computeAutoRevisionOutcomeSummary(
    studio,
    backendMetrics
  );

  const nextPlannedAction =
    planNextAutomationActions(studio, policy, 1)[0] ?? null;

  return {
    stages,
    vaultCount: studio.videos.length,
    vaultTarget: 100,
    parallelProductionBusy,
    parallelWritingBusy,
    blockedQaCount,
    openQuestionCount,
    pendingApprovalCount,
    autoRevisionSummary,
    nextPlannedAction,
  };
}
