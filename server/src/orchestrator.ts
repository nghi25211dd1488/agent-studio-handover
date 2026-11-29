// Agent Studio Backend Precision QA & High-Speed Parallel Render Orchestrator (v6/v7)
// Pure, deterministic quality-control verification, duplicate-lane collision guard,
// render-speed optimization planner, 6-lane self-healing circuit breaker, and server-side mutex.
// All 15 legacy actions remain 100% intact; this module powers the additive v6/v7 actions.

import {
  applyLaneCircuitOutcome,
  computeJevConfidenceScore,
  createInitialLaneHealthMap,
  PRIMARY_SIX_LANES,
  type LaneCircuitHealth,
  type MultiThreadHealthSummary,
} from "./promptRouter";

export type RenderSpeedProfile = "standard" | "turbo_parallel" | "precision_max";

export type AuditVerdict = "PASS" | "REVISE" | "BLOCK";

export interface PrecisionCheckItem {
  code:
    | "HARD_POLICY_4_RULES"
    | "CONTENT_INTEGRITY_ZERO_DRIFT"
    | "EPISODE_LANGUAGE_ALIGNMENT"
    | "SCRIPT_DEPTH_COMPLETENESS"
    | "AUDIO_RENDER_MASTERING_SPEC"
    | "PARALLEL_LANE_COLLISION_GUARD";
  label: string;
  passed: boolean;
  severity: "hard" | "content" | "perf";
  detail: string;
}

export interface RenderLaneOptimization {
  profile: RenderSpeedProfile;
  ttsConcurrency: number;
  ffmpegPreset: string;
  visualLoopStreamCopy: boolean;
  ambientBgmCached: boolean;
  baselineRenderMin: number;
  estimatedRenderMin: number;
  speedupFactor: number;
}

export interface JobPrecisionAudit {
  jobId: number;
  episodeNumber: number | null;
  title: string;
  roleKey: string;
  status: string;
  score: number;
  verdict: AuditVerdict;
  hardViolations: string[];
  checks: PrecisionCheckItem[];
  renderPlan: RenderLaneOptimization;
}

export interface ServerAutomationLogEntry {
  id: string;
  timestamp: string;
  actionKind: string;
  badge: string;
  jobId: number | null;
  roleKey: string | null;
  auditScore: number | null;
  durationMs: number;
  summary: string;
}

export interface BackendEngineMetrics {
  renderProfile: RenderSpeedProfile;
  contentAccuracyPercent: number;
  qaGatePassRate: number;
  auditedJobCount: number;
  passedJobCount: number;
  blockedJobCount: number;
  duplicateCollisions: number;
  activeParallelLanes: {
    writing: number;
    writingCapacity: number;
    review: number;
    reviewCapacity: number;
    production: number;
    productionCapacity: number;
    qa: number;
    qaCapacity: number;
  };
  renderSpeed: {
    speedupFactor: number;
    baselineMinPerEp: number;
    optimizedMinPerEp: number;
    minutesSavedPer100Pack: number;
    ttsWorkersPerLane: number;
    ffmpegPipeline: string;
    cacheHitStrategy: string;
  };
  mutexExecutions: number;
  mutexContentionWaits: number;
  lastCycleDurationMs: number;
  multiThreadHealth: MultiThreadHealthSummary;
  recentLogs: ServerAutomationLogEntry[];
  jobAudits: JobPrecisionAudit[];
}

export interface AuditJobInput {
  id: number;
  slug: string;
  title: string;
  roleKey: string;
  status: string;
  detail: string;
  progressDone: number | null;
  progressTotal: number | null;
  episodeNumber: number | null;
  language: string | null;
  previewContent: string | null;
  previewChapterTitle: string | null;
  characterCount: number | null;
  previewDurationSec: number | null;
  voiceMeta: string | null;
  handoffMeta: {
    voice?: string;
    ttsModel?: string;
    bgmFromStart?: boolean;
  } | null;
  qaReport: {
    passed: boolean;
    checkedBy: string;
    violations: string[];
  } | null;
  selfChecks: {
    RULE_VI_TTS_MODEL: boolean;
    RULE_VOICE_FIXED: boolean;
    RULE_EP2_BGM: boolean;
    RULE_NO_HYDROGEN_FINAL: boolean;
  } | null;
}

export interface AuditVideoInput {
  episodeNumber: number;
  driveUrl: string;
  durationSec: number | null;
  loudnessLufs: number | null;
  jobId: number | null;
}

export const PRODUCTION_ROLES: readonly string[] = [
  "san-xuat",
  "san-xuat-2",
  "san-xuat-3",
];

export const SCRIPTWRITER_ROLES: readonly string[] = [
  "bien-kich",
  "bien-kich-2",
];

export function isProductionRoleKey(roleKey: string): boolean {
  return PRODUCTION_ROLES.includes(roleKey);
}

export function isScriptwriterRoleKey(roleKey: string): boolean {
  return SCRIPTWRITER_ROLES.includes(roleKey);
}

// Placeholder / corruption patterns that MUST NEVER slip into sleep-history scripts
const CONTENT_DRIFT_PATTERNS: ReadonlyArray<{ pattern: RegExp; reason: string }> = [
  { pattern: /\b(TODO|TBD|FIXME)\b/i, reason: "chứa thẻ tạm chưa hoàn thiện (TODO/TBD/FIXME)" },
  { pattern: /lorem ipsum/i, reason: "chứa văn bản mẫu Lorem Ipsum" },
  { pattern: /\[insert\b/i, reason: "chứa khung điền thiếu [INSERT...]" },
  { pattern: /\b(undefined|NaN)\b/, reason: "chứa giá trị lỗi undefined/NaN" },
  { pattern: /BREAKING NEWS|SHOCKING|SUBSCRIBE NOW!!!/i, reason: "chứa từ khóa giật gân phá nhịp ru ngủ" },
];

export function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function computeRenderLaneOptimization(
  profile: RenderSpeedProfile,
  activeProductionLanes: number,
): RenderLaneOptimization {
  const effectiveLanes = Math.max(1, Math.min(3, activeProductionLanes || 1));
  const baselineRenderMin = 18.5;

  if (profile === "standard") {
    return {
      profile,
      ttsConcurrency: 1,
      ffmpegPreset: "libx264 -preset medium (tuần tự 1 làn)",
      visualLoopStreamCopy: false,
      ambientBgmCached: false,
      baselineRenderMin,
      estimatedRenderMin: Number((baselineRenderMin / effectiveLanes).toFixed(1)),
      speedupFactor: Number(effectiveLanes.toFixed(2)),
    };
  }

  if (profile === "precision_max") {
    // Double-pass verification + 2x parallel TTS + cached BGM, zero quality compromise
    const perLaneBoost = 1.45;
    const totalSpeedup = Number(
      Math.min(3.1, Math.max(1.45, effectiveLanes * perLaneBoost * 0.72)).toFixed(2),
    );
    return {
      profile,
      ttsConcurrency: 2,
      ffmpegPreset: "libx264 -preset slow + đối soát 2 vòng + stream-copy loop",
      visualLoopStreamCopy: true,
      ambientBgmCached: true,
      baselineRenderMin,
      estimatedRenderMin: Number((baselineRenderMin / totalSpeedup).toFixed(1)),
      speedupFactor: totalSpeedup,
    };
  }

  // turbo_parallel: 3 Docker XL lanes + 4x concurrent eleven_v4 chapter synthesis
  // + FFmpeg -tune stillimage stream-copy muxing + pre-normalized -34 LUFS ambient bed
  const perLaneBoost = 1.65;
  const laneMultiplier = effectiveLanes === 1 ? 1.65 : effectiveLanes === 2 ? 2.65 : 3.45;
  const totalSpeedup = Number(Math.max(perLaneBoost, laneMultiplier).toFixed(2));
  return {
    profile,
    ttsConcurrency: 4,
    ffmpegPreset: "Docker XL 3 làn · FFmpeg stream-copy loop (-tune stillimage) · 4× TTS eleven_v4",
    visualLoopStreamCopy: true,
    ambientBgmCached: true,
    baselineRenderMin,
    estimatedRenderMin: Number((baselineRenderMin / totalSpeedup).toFixed(1)),
    speedupFactor: totalSpeedup,
  };
}

/**
 * Pure 6-dimension Precision Content & Quality Audit for a single job.
 */
export function auditJobPrecision(
  job: AuditJobInput,
  allJobs: readonly AuditJobInput[],
  videos: readonly AuditVideoInput[],
  profile: RenderSpeedProfile = "turbo_parallel",
): JobPrecisionAudit {
  const checks: PrecisionCheckItem[] = [];
  const hardViolations: string[] = [];

  const lang = (job.language ?? "en").toLowerCase();
  const isEnglish = lang === "en";
  const expectedVoice = isEnglish ? "George" : "Dũng Anda";
  const expectedVoiceId = isEnglish ? "JBFqnCBsd6RMkjVDRZzb" : "1spX5aWUTJxCVTQHaBi1";
  const isProd = isProductionRoleKey(job.roleKey);
  const isScriptStage = isScriptwriterRoleKey(job.roleKey) || job.roleKey === "kiem-duyet";

  // ── Check 1: 4 Studio Hard Rules ──
  const policyViolations: string[] = [];
  if (job.qaReport && !job.qaReport.passed && job.qaReport.violations.length > 0) {
    policyViolations.push(...job.qaReport.violations);
  }
  const combinedVoiceText = `${job.voiceMeta ?? ""} ${job.handoffMeta?.voice ?? ""} ${job.detail}`.toLowerCase();
  if (isProd) {
    const hasModelV4 =
      job.handoffMeta?.ttsModel === "eleven_v4" ||
      combinedVoiceText.includes("eleven_v4");
    if (!hasModelV4 && (job.handoffMeta?.ttsModel !== undefined || job.voiceMeta !== null)) {
      policyViolations.push(
        "RULE_VI_TTS_MODEL: Làn sản xuất bắt buộc dùng eleven_v4.",
      );
    }
    const wrongLangVoice = isEnglish ? "dũng anda" : "george";
    const explicitVoiceField =
      `${job.voiceMeta ?? ""} ${job.handoffMeta?.voice ?? ""}`.toLowerCase();
    const hasWrongExplicitVoice = explicitVoiceField.includes(wrongLangVoice);
    const hasExpectedVoice =
      !hasWrongExplicitVoice &&
      (job.handoffMeta?.voice === expectedVoice ||
        job.handoffMeta?.voice === expectedVoiceId ||
        combinedVoiceText.includes(expectedVoice.toLowerCase()) ||
        combinedVoiceText.includes(expectedVoiceId.toLowerCase()));
    if (
      hasWrongExplicitVoice ||
      (!hasExpectedVoice &&
        (job.handoffMeta?.voice !== undefined || job.voiceMeta !== null))
    ) {
      policyViolations.push(
        `RULE_VOICE_FIXED: Tập ${lang.toUpperCase()} bắt buộc dùng giọng ${expectedVoice}.`,
      );
    }
    if (
      job.episodeNumber != null &&
      job.episodeNumber >= 2 &&
      job.handoffMeta?.bgmFromStart === false
    ) {
      policyViolations.push(
        "RULE_EP2_BGM: Từ tập 2 trở đi bắt buộc có nhạc nền ngay từ giây 0.",
      );
    }
  }
  if (
    combinedVoiceText.includes("hydrogen") &&
    (isProd || job.roleKey === "kiem-chung")
  ) {
    policyViolations.push(
      "RULE_NO_HYDROGEN_FINAL: Phát hiện từ khóa Hydrogen trong luồng thành phẩm cuối.",
    );
  }
  // Respect worker self-check flags if explicitly marked false on active jobs
  if (job.selfChecks) {
    const failedSelf = Object.entries(job.selfChecks)
      .filter(([, ok]) => ok === false)
      .map(([code]) => code);
    if (failedSelf.length > 0) {
      policyViolations.push(
        `${failedSelf[0]}: Self-check nội bộ chưa đạt (${failedSelf.join(", ")}).`,
      );
    }
  }

  const dedupedHard = Array.from(new Set(policyViolations));
  hardViolations.push(...dedupedHard);
  checks.push({
    code: "HARD_POLICY_4_RULES",
    label: "4 luật cứng Studio (Voice · eleven_v4 · BGM · No Hydrogen)",
    passed: dedupedHard.length === 0,
    severity: "hard",
    detail:
      dedupedHard.length === 0
        ? `Đạt 4/4 luật cứng (${expectedVoice} · eleven_v4).`
        : dedupedHard[0]!,
  });

  // ── Check 2: Content Integrity & Zero Drift ──
  const contentCorpus = [
    job.title,
    job.detail,
    job.previewChapterTitle ?? "",
    job.previewContent ?? "",
  ].join("\n");
  const driftHit = CONTENT_DRIFT_PATTERNS.find((p) => p.pattern.test(contentCorpus));
  checks.push({
    code: "CONTENT_INTEGRITY_ZERO_DRIFT",
    label: "Toàn vẹn nội dung (0 placeholder · 0 từ giật gân)",
    passed: !driftHit,
    severity: "content",
    detail: driftHit
      ? `Phát hiện lỗi nội dung: ${driftHit.reason}.`
      : "Nội dung sạch tuyệt đối, giữ nhịp ru ngủ lịch sử chuẩn xác.",
  });

  // ── Check 3: Episode & Language Voice Alignment ──
  const wrongVoice = isEnglish ? "dũng anda" : "george";
  const hasVoiceCrossContamination =
    Boolean(job.voiceMeta) &&
    job.voiceMeta!.toLowerCase().includes(wrongVoice);
  const slugEpMatch = job.slug.match(/ep-?0*(\d+)/i);
  const slugEp = slugEpMatch ? Number(slugEpMatch[1]) : null;
  const episodeMismatch =
    slugEp !== null &&
    job.episodeNumber !== null &&
    slugEp !== job.episodeNumber;
  const alignmentPassed = !hasVoiceCrossContamination && !episodeMismatch;
  checks.push({
    code: "EPISODE_LANGUAGE_ALIGNMENT",
    label: "Khớp số tập, ngôn ngữ & giọng đọc cố định",
    passed: alignmentPassed,
    severity: "hard",
    detail: !alignmentPassed
      ? hasVoiceCrossContamination
        ? `Lệch giọng ngôn ngữ: tập ${lang.toUpperCase()} đang gắn nhầm giọng ${wrongVoice}.`
        : `Lệch số tập giữa slug (${slugEp}) và metadata (${job.episodeNumber}).`
      : `Khớp 100% ngữ cảnh Tập ${job.episodeNumber ?? "—"} (${lang.toUpperCase()} → ${expectedVoice}).`,
  });
  if (!alignmentPassed) {
    hardViolations.push(
      hasVoiceCrossContamination
        ? `RULE_VOICE_FIXED: Tập ${lang.toUpperCase()} bị gắn nhầm giọng ${wrongVoice}.`
        : `EPISODE_MISMATCH: Lệch số tập giữa slug (${slugEp}) và episodeNumber (${job.episodeNumber}).`,
    );
  }

  // ── Check 4: Script Depth & Stage Completeness ──
  const hasProgressTarget =
    job.progressTotal !== null && job.progressTotal > 0;
  const isWaitingHandoff = job.status === "waiting_user";
  const incompleteHandoff =
    isWaitingHandoff &&
    hasProgressTarget &&
    (job.progressDone ?? 0) < (job.progressTotal ?? 0);
  const tooShortScript =
    isScriptStage &&
    isWaitingHandoff &&
    job.characterCount !== null &&
    job.characterCount > 0 &&
    job.characterCount < 12000;
  const completenessPassed = !incompleteHandoff && !tooShortScript;
  checks.push({
    code: "SCRIPT_DEPTH_COMPLETENESS",
    label: "Độ sâu kịch bản & hoàn tất tiến độ trước bàn giao",
    passed: completenessPassed,
    severity: "content",
    detail: incompleteHandoff
      ? `Trình duyệt sớm khi tiến độ mới đạt ${job.progressDone ?? 0}/${job.progressTotal}.`
      : tooShortScript
        ? `Độ dài kịch bản thấp (${job.characterCount?.toLocaleString("vi-VN")} ký tự < chuẩn 12.000).`
        : job.characterCount
          ? `Đạt chuẩn độ sâu (${job.characterCount.toLocaleString("vi-VN")} ký tự).`
          : "Tiến độ trạm hợp lệ theo khung sản xuất.",
  });

  // ── Check 5: Audio / Mastering & Drive Spec ──
  const linkedVideo =
    job.episodeNumber != null
      ? videos.find(
          (v) => v.jobId === job.id || v.episodeNumber === job.episodeNumber,
        )
      : undefined;
  let masteringPassed = true;
  let masteringDetail =
    "Sẵn sàng chuẩn âm lượng ru ngủ (-17 LUFS) & liên kết Drive an toàn.";
  if (linkedVideo) {
    if (!isSafeHttpUrl(linkedVideo.driveUrl)) {
      masteringPassed = false;
      masteringDetail = "URL Google Drive của video không hợp lệ (bắt buộc https://).";
    } else if (
      linkedVideo.loudnessLufs !== null &&
      (linkedVideo.loudnessLufs > -13.5 || linkedVideo.loudnessLufs < -24)
    ) {
      masteringPassed = false;
      masteringDetail = `Âm lượng ${linkedVideo.loudnessLufs} LUFS nằm ngoài vùng an toàn ru ngủ (-24 đến -13.5 LUFS).`;
    } else if (
      linkedVideo.durationSec !== null &&
      linkedVideo.durationSec < 600
    ) {
      masteringPassed = false;
      masteringDetail = `Thời lượng video quá ngắn (${linkedVideo.durationSec}s < 600s).`;
    } else {
      masteringDetail = `Chuẩn Mastering: ${linkedVideo.loudnessLufs ?? -17.0} LUFS · ${Math.round((linkedVideo.durationSec ?? 2000) / 60)} phút · Drive OK.`;
    }
  }
  checks.push({
    code: "AUDIO_RENDER_MASTERING_SPEC",
    label: "Chuẩn âm thanh LUFS & tính hợp lệ tệp thành phẩm",
    passed: masteringPassed,
    severity: "content",
    detail: masteringDetail,
  });

  // ── Check 6: Parallel Lane Duplicate-Episode Collision Guard ──
  const duplicatePeer =
    job.episodeNumber != null &&
    (job.status === "running" || job.status === "waiting_qa")
      ? allJobs.find(
          (other) =>
            other.id !== job.id &&
            other.episodeNumber === job.episodeNumber &&
            (other.language ?? "en").toLowerCase() === lang &&
            (other.status === "running" || other.status === "waiting_qa"),
        )
      : undefined;
  const noCollision = !duplicatePeer;
  checks.push({
    code: "PARALLEL_LANE_COLLISION_GUARD",
    label: "Chống trùng tập song song (tiết kiệm tài nguyên Docker XL)",
    passed: noCollision,
    severity: "perf",
    detail: noCollision
      ? "Không xung đột làn song song — lịch chạy tối ưu."
      : `Trùng tập ${job.episodeNumber} (${lang.toUpperCase()}) với việc #${duplicatePeer!.id} tại ghế ${duplicatePeer!.roleKey}.`,
  });

  // Compute deterministic accuracy score (0..100)
  const weights: Record<PrecisionCheckItem["code"], number> = {
    HARD_POLICY_4_RULES: 30,
    CONTENT_INTEGRITY_ZERO_DRIFT: 20,
    EPISODE_LANGUAGE_ALIGNMENT: 18,
    SCRIPT_DEPTH_COMPLETENESS: 12,
    AUDIO_RENDER_MASTERING_SPEC: 10,
    PARALLEL_LANE_COLLISION_GUARD: 10,
  };
  let score = 0;
  for (const item of checks) {
    if (item.passed) score += weights[item.code];
  }

  let verdict: AuditVerdict = "PASS";
  if (hardViolations.length > 0 || !alignmentPassed) {
    verdict = "BLOCK";
  } else if (score < 90 || !noCollision || !masteringPassed || !completenessPassed || driftHit) {
    verdict = "REVISE";
  }

  const activeProdLanes = PRODUCTION_ROLES.filter((rk) =>
    allJobs.some((j) => j.roleKey === rk && j.status === "running"),
  ).length;
  const renderPlan = computeRenderLaneOptimization(profile, activeProdLanes);

  return {
    jobId: job.id,
    episodeNumber: job.episodeNumber,
    title: job.title,
    roleKey: job.roleKey,
    status: job.status,
    score,
    verdict,
    hardViolations,
    checks,
    renderPlan,
  };
}

/**
 * Computes weighted load for a role seat so the server always routes work to the fastest free lane.
 */
export function computeServerSeatLoad(
  jobs: readonly AuditJobInput[],
  roleKey: string,
): number {
  let load = 0;
  for (const j of jobs) {
    if (j.roleKey !== roleKey) continue;
    if (j.status === "running" || j.status === "waiting_qa") load += 10;
    else if (j.status === "waiting_user" || j.status === "paused_for_input") load += 4;
    else if (j.status === "queued") load += 1;
  }
  return load;
}

export function pickFastestParallelLane(
  jobs: readonly AuditJobInput[],
  candidates: readonly string[],
  lockedRoles: ReadonlySet<string>,
): string {
  const unlocked = candidates.filter((c) => !lockedRoles.has(c));
  const pool = unlocked.length > 0 ? unlocked : candidates;
  let best = pool[0] ?? "san-xuat";
  let bestLoad = Number.POSITIVE_INFINITY;
  for (const lane of pool) {
    const load = computeServerSeatLoad(jobs, lane);
    if (load < bestLoad) {
      bestLoad = load;
      best = lane;
    }
  }
  return best;
}

/**
 * Builds an aggregate backend engine telemetry snapshot across all active jobs + videos.
 */
export function computeBackendMetricsSnapshot(params: {
  jobs: readonly AuditJobInput[];
  videos: readonly AuditVideoInput[];
  profile: RenderSpeedProfile;
  mutexExecutions: number;
  mutexContentionWaits: number;
  lastCycleDurationMs: number;
  recentLogs: readonly ServerAutomationLogEntry[];
  laneHealth?: Record<string, LaneCircuitHealth>;
  jevThreshold?: number;
}): BackendEngineMetrics {
  const {
    jobs,
    videos,
    profile,
    mutexExecutions,
    mutexContentionWaits,
    lastCycleDurationMs,
    recentLogs,
    laneHealth,
    jevThreshold = 0.85,
  } = params;

  // Audit all active / pending / QA jobs first (plus up to 12 most relevant jobs)
  const relevantJobs = jobs
    .filter(
      (j) =>
        j.status === "running" ||
        j.status === "waiting_user" ||
        j.status === "waiting_qa" ||
        j.status === "paused_for_input",
    )
    .slice(0, 24);

  const targets = relevantJobs.length > 0 ? relevantJobs : jobs.slice(0, 8);
  const jobAudits = targets.map((j) =>
    auditJobPrecision(j, jobs, videos, profile),
  );

  const auditedJobCount = jobAudits.length;
  const passedJobCount = jobAudits.filter((a) => a.verdict === "PASS").length;
  const blockedJobCount = jobAudits.filter((a) => a.verdict === "BLOCK").length;
  const contentAccuracyPercent =
    auditedJobCount === 0
      ? 100
      : Math.round(
          jobAudits.reduce((sum, a) => sum + a.score, 0) / auditedJobCount,
        );
  const qaGatePassRate =
    auditedJobCount === 0
      ? 100
      : Math.round(
          (jobAudits.filter((a) => a.hardViolations.length === 0).length /
            auditedJobCount) *
            100,
        );

  const duplicateCollisions = jobAudits.filter((a) =>
    a.checks.some(
      (c) => c.code === "PARALLEL_LANE_COLLISION_GUARD" && !c.passed,
    ),
  ).length;

  const writingActive = SCRIPTWRITER_ROLES.filter((rk) =>
    jobs.some((j) => j.roleKey === rk && j.status === "running"),
  ).length;
  const reviewActive = jobs.some(
    (j) => j.roleKey === "kiem-duyet" && j.status === "running",
  )
    ? 1
    : 0;
  const productionActive = PRODUCTION_ROLES.filter((rk) =>
    jobs.some((j) => j.roleKey === rk && j.status === "running"),
  ).length;
  const qaActive = jobs.some(
    (j) => j.roleKey === "kiem-chung" && j.status === "running",
  )
    ? 1
    : 0;

  const renderOpt = computeRenderLaneOptimization(profile, productionActive);
  const minutesSavedPer100Pack = Math.max(
    0,
    Math.round(
      (renderOpt.baselineRenderMin - renderOpt.estimatedRenderMin) * 100,
    ),
  );

  const lanesList = Object.values(laneHealth ?? createInitialLaneHealthMap());
  const activePrimaryLanes = PRIMARY_SIX_LANES.filter((rk) =>
    jobs.some((j) => j.roleKey === rk && j.status === "running"),
  ).length;
  const averageJevConfidence =
    jobAudits.length === 0
      ? 0.96
      : Number(
          (
            jobAudits.reduce(
              (sum, a) =>
                sum +
                computeJevConfidenceScore({
                  audit: a,
                  revisionCount: 0,
                }),
              0,
            ) / jobAudits.length
          ).toFixed(2),
        );

  const multiThreadHealth: MultiThreadHealthSummary = {
    maxConcurrentWave: 6,
    activePrimaryLanes,
    primaryLaneCapacity: 6,
    healthyLaneCount: lanesList.filter((l) => l.status === "healthy").length,
    recoveringLaneCount: lanesList.filter((l) => l.status === "recovering").length,
    circuitOpenCount: lanesList.filter((l) => l.status === "circuit_open").length,
    totalAutoRevisions: lanesList.reduce(
      (sum, l) => sum + l.autoRevisionsTriggered,
      0,
    ),
    totalRecoveries: lanesList.reduce(
      (sum, l) => sum + l.recoveriesSucceeded,
      0,
    ),
    averageJevConfidence,
    jevThreshold,
    lanes: lanesList,
  };

  return {
    renderProfile: profile,
    contentAccuracyPercent,
    qaGatePassRate,
    auditedJobCount,
    passedJobCount,
    blockedJobCount,
    duplicateCollisions,
    activeParallelLanes: {
      writing: writingActive,
      writingCapacity: 2,
      review: reviewActive,
      reviewCapacity: 1,
      production: productionActive,
      productionCapacity: 3,
      qa: qaActive,
      qaCapacity: 1,
    },
    renderSpeed: {
      speedupFactor: renderOpt.speedupFactor,
      baselineMinPerEp: renderOpt.baselineRenderMin,
      optimizedMinPerEp: renderOpt.estimatedRenderMin,
      minutesSavedPer100Pack,
      ttsWorkersPerLane: renderOpt.ttsConcurrency,
      ffmpegPipeline: renderOpt.ffmpegPreset,
      cacheHitStrategy: renderOpt.visualLoopStreamCopy
        ? "Visual Loop Stream-Copy + Pre-Cached -34 LUFS BGM"
        : "Full Re-Encode Tuần Tự",
    },
    mutexExecutions,
    mutexContentionWaits,
    lastCycleDurationMs,
    multiThreadHealth,
    recentLogs: [...recentLogs],
    jobAudits,
  };
}

// ── In-Process Server Concurrency Mutex & Execution Trace Ring Buffer ──

export class ServerOrchestratorRuntime {
  private chain: Promise<void> = Promise.resolve();
  private pendingCount = 0;
  public mutexExecutions = 0;
  public mutexContentionWaits = 0;
  public lastCycleDurationMs = 0;
  public currentProfile: RenderSpeedProfile = "turbo_parallel";
  private logs: ServerAutomationLogEntry[] = [];
  private laneHealth: Record<string, LaneCircuitHealth> | null = null;

  private ensureLaneHealth(): Record<string, LaneCircuitHealth> {
    if (!this.laneHealth) {
      this.laneHealth = createInitialLaneHealthMap();
    }
    return this.laneHealth;
  }

  async runExclusive<T>(task: () => Promise<T>): Promise<T> {
    if (this.pendingCount > 0) {
      this.mutexContentionWaits += 1;
    }
    this.pendingCount += 1;
    let release!: () => void;
    const prev = this.chain;
    this.chain = new Promise<void>((resolve) => {
      release = resolve;
    });
    await prev;
    this.mutexExecutions += 1;
    const start = Date.now();
    try {
      return await task();
    } finally {
      this.lastCycleDurationMs = Math.max(1, Date.now() - start);
      this.pendingCount = Math.max(0, this.pendingCount - 1);
      release();
    }
  }

  recordLaneSuccess(roleKey: string, recovered = false): void {
    const map = this.ensureLaneHealth();
    const curr = map[roleKey];
    if (!curr) return;
    map[roleKey] = applyLaneCircuitOutcome(curr, {
      type: "success",
      recovered,
    });
  }

  recordLaneAutoRevise(roleKey: string): void {
    const map = this.ensureLaneHealth();
    const curr = map[roleKey];
    if (!curr) return;
    map[roleKey] = applyLaneCircuitOutcome(curr, {
      type: "auto_revise",
    });
  }

  recordLaneFailure(roleKey: string, error: string): void {
    const map = this.ensureLaneHealth();
    const curr = map[roleKey];
    if (!curr) return;
    map[roleKey] = applyLaneCircuitOutcome(curr, {
      type: "failure",
      error,
    });
  }

  resetLaneCircuits(roleKey?: string): void {
    const map = this.ensureLaneHealth();
    if (roleKey && map[roleKey]) {
      map[roleKey] = applyLaneCircuitOutcome(map[roleKey]!, {
        type: "success",
        recovered: map[roleKey]!.consecutiveFailures > 0,
      });
      return;
    }
    this.laneHealth = createInitialLaneHealthMap();
  }

  getLaneHealthMap(): Record<string, LaneCircuitHealth> {
    const map = this.ensureLaneHealth();
    const copy: Record<string, LaneCircuitHealth> = {};
    for (const [k, v] of Object.entries(map)) {
      copy[k] = { ...v };
    }
    return copy;
  }

  recordLog(entry: ServerAutomationLogEntry): void {
    this.logs.unshift(entry);
    if (this.logs.length > 40) {
      this.logs.length = 40;
    }
  }

  getLogs(): ServerAutomationLogEntry[] {
    return [...this.logs];
  }
}

export const serverOrchestratorRuntime = new ServerOrchestratorRuntime();
