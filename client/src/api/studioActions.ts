// Data adapter: the UI ported from the team's repo talks to this module
// with the exact same function signatures as the repo's
// src/api/studioActions.ts — but where the repo persisted to
// localStorage, every call here goes to the Space's real server actions
// (the 15 actions in server/src/actions.ts) and the returned StudioData
// is always a fresh read of the durable backend state.
//
// Normalizations at this boundary (backend → repo UI types):
// - numeric row ids become string ids (repo types use string ids);
// - job language 'vi' | 'en' (backend) becomes 'VI' | 'EN' (repo);
// - backend qaReport.violations are "CODE: message" strings; they are
//   parsed back into { code, message } PolicyViolation objects;
// - backend nullable progress counters become 0 and a null qaReport
//   becomes a passing report, matching the repo's non-nullable types;
// - a dispatch's backend { title, note } pair is joined into the repo's
//   single `brief` field;
// - v3: the server no longer returns vaultSecretRef / neonQuota at all
//   (kept server-side, like the repo's sanitizeStudioDataForClient);
// - v3: the job's selfChecks map lands in qaReport.selfChecks, and the
//   job-level preview fields (written by updateJobPreview) are bridged
//   into a readable display artifact when no artifact carries preview
//   content yet, so Khu C / Khu F readers can show them.

import { api, type ApiResponse } from '../api';
import type {
  AgentPresence,
  AgentQuestion,
  ApprovalRequest,
  ArtifactType,
  Dispatch,
  Job,
  JobMessage,
  MessageSender,
  PolicyRuleCode,
  PolicyViolation,
  ResourceProvider,
  RoleKey,
  StudioData,
  VideoEntry,
} from '../types/studio';

type BackendStudio = ApiResponse<typeof api, 'getStudio'>;
type BackendJob = BackendStudio['jobs'][number];
type BackendDispatch = BackendStudio['dispatches'][number];
type BackendApproval = BackendStudio['approvals'][number];
type BackendQuestion = BackendStudio['questions'][number];
type BackendPresence = BackendStudio['presences'][number];
type BackendResource = BackendStudio['resources'][number];
type BackendMessage = BackendStudio['messages'][number];
type BackendVideo = BackendStudio['videos'][number];

const POLICY_CODES: PolicyRuleCode[] = [
  'RULE_VI_TTS_MODEL',
  'RULE_VOICE_FIXED',
  'RULE_EP2_BGM',
  'RULE_NO_HYDROGEN_FINAL',
];

function parseViolation(raw: string): PolicyViolation {
  const sep = raw.indexOf(':');
  const codePart = sep > 0 ? raw.slice(0, sep).trim() : '';
  const code = (POLICY_CODES as string[]).includes(codePart)
    ? (codePart as PolicyRuleCode)
    : 'RULE_VI_TTS_MODEL';
  return {
    code,
    message: sep > 0 ? raw.slice(sep + 1).trim() : raw,
  };
}

function toRoleKey(value: string): RoleKey {
  return value as RoleKey;
}

function mapJob(job: BackendJob): Job {
  const artifacts: Job['artifacts'] = job.artifacts.map((a) => ({
    id: a.id,
    type: a.type as ArtifactType,
    label: a.label,
    url: a.url,
    version: a.version,
    createdAt: a.createdAt,
    previewContent: a.previewContent ?? undefined,
    previewChapterTitle: a.previewChapterTitle ?? undefined,
    characterCount: a.characterCount ?? undefined,
    previewDurationSec: a.previewDurationSec ?? undefined,
    voiceMeta: a.voiceMeta ?? undefined,
  }));

  // Preview bridge (v3): job-level preview fields written through
  // updateJobPreview become a readable display artifact when no real
  // artifact carries preview content yet.
  const hasJobPreview =
    job.previewContent != null ||
    job.previewChapterTitle != null ||
    job.characterCount != null ||
    job.previewDurationSec != null ||
    job.voiceMeta != null;
  if (hasJobPreview && !artifacts.some((a) => a.previewContent)) {
    artifacts.push({
      id: `job-preview-${job.id}`,
      type: 'script',
      label: job.previewChapterTitle ?? job.title,
      url: '',
      version: 1,
      createdAt: job.updatedAt,
      previewContent: job.previewContent ?? undefined,
      previewChapterTitle: job.previewChapterTitle ?? undefined,
      characterCount: job.characterCount ?? undefined,
      previewDurationSec: job.previewDurationSec ?? undefined,
      voiceMeta: job.voiceMeta ?? undefined,
    });
  }

  const selfChecks = job.selfChecks ?? undefined;
  return {
    id: String(job.id),
    slug: job.slug,
    title: job.title,
    detail: job.detail,
    roleKey: toRoleKey(job.roleKey),
    status: job.status,
    progressDone: job.progressDone ?? 0,
    progressTotal: job.progressTotal ?? 0,
    progressLabel: job.progressLabel ?? '',
    updatedAt: job.updatedAt,
    episodeNumber: job.episodeNumber ?? undefined,
    language:
      job.language === 'vi'
        ? 'VI'
        : job.language === 'en'
          ? 'EN'
          : undefined,
    parentJobId: job.parentJobId != null ? String(job.parentJobId) : null,
    nextRoleKey: job.nextRoleKey ? toRoleKey(job.nextRoleKey) : null,
    revisionCount: job.revisionCount,
    activeQuestionId:
      job.activeQuestionId != null ? String(job.activeQuestionId) : null,
    artifacts,
    qaReport: job.qaReport
      ? {
          passed: job.qaReport.passed,
          checkedBy: toRoleKey(job.qaReport.checkedBy),
          violations: job.qaReport.violations.map(parseViolation),
          selfChecks,
        }
      : { passed: true, checkedBy: 'kiem-chung', violations: [], selfChecks },
  };
}

function mapDispatch(dispatch: BackendDispatch): Dispatch {
  return {
    id: String(dispatch.id),
    brief: dispatch.note
      ? `${dispatch.title} — ${dispatch.note}`
      : dispatch.title,
    roleKey: toRoleKey(dispatch.roleKey),
    nextRoleKey: dispatch.nextRoleKey
      ? toRoleKey(dispatch.nextRoleKey)
      : null,
    createdAt: dispatch.createdAt,
  };
}

function mapApproval(approval: BackendApproval): ApprovalRequest {
  return {
    id: String(approval.id),
    sourceJobId: String(approval.sourceJobId),
    fromRoleKey: toRoleKey(approval.fromRoleKey),
    suggestedNextRoleKey: toRoleKey(approval.suggestedNextRoleKey),
    title: approval.title,
    summary: approval.summary,
    suggestedNextBrief: approval.suggestedNextBrief,
    artifactIds: approval.artifactIds,
    status: approval.status,
    revisionNote: approval.revisionNote ?? undefined,
    createdAt: approval.createdAt,
    resolvedAt: approval.resolvedAt ?? undefined,
    needsPush: approval.needsPush,
  };
}

function mapQuestion(question: BackendQuestion): AgentQuestion {
  return {
    id: String(question.id),
    jobId: String(question.jobId),
    fromRoleKey: toRoleKey(question.fromRoleKey),
    question: question.question,
    quickOptions: question.quickOptions,
    checkpointId: question.resumeContext?.checkpointId ?? undefined,
    status: question.status,
    bossReply: question.bossReply ?? undefined,
    resumeContext: question.bossReply
      ? `Chủ studio đã chốt: ${question.bossReply}`
      : undefined,
    createdAt: question.createdAt,
    answeredAt: question.answeredAt ?? undefined,
    needsPush: question.needsPush,
  };
}

function mapPresence(presence: BackendPresence): AgentPresence {
  return {
    roleKey: toRoleKey(presence.roleKey),
    seatStatus: presence.seatStatus,
    locked: presence.locked,
    lockReason: presence.lockReason ?? undefined,
    location: presence.location,
    activeJobId:
      presence.activeJobId != null ? String(presence.activeJobId) : null,
    bubbleText: presence.bubbleText,
    updatedAt: presence.updatedAt,
  };
}

function mapMessage(message: BackendMessage): JobMessage {
  return {
    id: String(message.id),
    jobId: String(message.jobId),
    sender: message.sender,
    roleKey: message.roleKey ? toRoleKey(message.roleKey) : null,
    body: message.body,
    status: message.status,
    createdAt: message.createdAt,
    answeredAt: message.answeredAt ?? undefined,
  };
}

function mapVideo(video: BackendVideo): VideoEntry {
  return {
    id: String(video.id),
    episodeNumber: video.episodeNumber,
    title: video.title,
    driveFileId: video.driveFileId,
    driveUrl: video.driveUrl,
    durationSec: video.durationSec,
    sizeBytes: video.sizeBytes,
    loudnessLufs: video.loudnessLufs,
    completedAt: video.completedAt,
    jobId: video.jobId != null ? String(video.jobId) : null,
  };
}

function mapResource(resource: BackendResource): ResourceProvider {
  return {
    id: resource.id,
    name: resource.name,
    category: resource.category,
    quotaSummary: resource.quotaSummary,
    healthStatus: resource.healthStatus,
    lastVerifiedAt: resource.lastVerifiedAt ?? '',
    expiresAt: resource.expiresAt,
    warningNote: resource.warningNote ?? '',
    commercialAllowed: resource.commercialAllowed,
    allowedForFinalOutput: resource.allowedForFinalOutput,
    // The server no longer sends vaultSecretRef at all (v3 sanitize).
  };
}

// QA-gate preview overlay (BossDesk's "Thử kịch bản vi phạm" toggle
// and the Khu C self-check checklist in the repo): a visual, in-memory
// overlay so the owner can see the locked-approve state. The repo's
// own setJobPolicyViolationsForPreview endpoint is deliberately NOT
// ported (per the port brief) — the real policy gate runs server-side
// inside submitForApproval / approveAndHandoff. Since v3 the overlay
// also persists the derived self-check map through updateJobPreview,
// so the worker's checklist state is durable; the overlay itself only
// drives the violation banner / locked-button display.
const previewViolations = new Map<string, PolicyViolation[]>();

function applyPreviewOverlay(data: StudioData): StudioData {
  if (previewViolations.size === 0) return data;
  return {
    ...data,
    jobs: data.jobs.map((job) => {
      const violations = previewViolations.get(job.id);
      if (!violations) return job;
      return {
        ...job,
        status: 'waiting_qa' as const,
        qaReport: {
          passed: false,
          checkedBy: 'kiem-chung' as const,
          violations,
          selfChecks: job.qaReport.selfChecks,
        },
      };
    }),
  };
}

function mapStudio(data: BackendStudio): StudioData {
  return applyPreviewOverlay({
    jobs: data.jobs.map(mapJob),
    dispatches: data.dispatches.map(mapDispatch),
    approvals: data.approvals.map(mapApproval),
    questions: data.questions.map(mapQuestion),
    presences: data.presences.map(mapPresence),
    resources: data.resources.map(mapResource),
    messages: data.messages.map(mapMessage),
    videos: data.videos.map(mapVideo),
  });
}

async function refresh(): Promise<StudioData> {
  return mapStudio(await api.getStudio({}));
}

/**
 * Action 1/12: getStudio
 */
export async function getStudio(): Promise<StudioData> {
  return refresh();
}

/**
 * Action 2/12: addDispatch — the repo's single `brief` field maps to the
 * backend dispatch title (note stays empty).
 */
export async function addDispatch(params: {
  brief: string;
  roleKey: RoleKey;
  nextRoleKey?: RoleKey;
}): Promise<StudioData> {
  await api.addDispatch({
    title: params.brief,
    note: '',
    roleKey: params.roleKey,
    nextRoleKey: params.nextRoleKey ?? null,
    priority: 'normal',
  });
  return refresh();
}

/**
 * Action 3/12: deleteDispatch
 */
export async function deleteDispatch(params: {
  id: string;
}): Promise<StudioData> {
  await api.deleteDispatch({ id: Number(params.id) });
  return refresh();
}

/**
 * Action 4/12: promoteDispatch (creates a new Job in `queued` status)
 */
export async function promoteDispatch(params: {
  id: string;
}): Promise<StudioData> {
  await api.promoteDispatch({ id: Number(params.id) });
  return refresh();
}

/**
 * Action 5/12: updateJobStatus
 */
export async function updateJobStatus(params: {
  id: string;
  status: Job['status'];
}): Promise<StudioData> {
  await api.updateJobStatus({ id: Number(params.id), status: params.status });
  return refresh();
}

/**
 * Action 6/12: bumpJobProgress
 */
export async function bumpJobProgress(params: {
  id: string;
}): Promise<StudioData> {
  await api.bumpJobProgress({ id: Number(params.id) });
  return refresh();
}

/**
 * Action 7/12: submitForApproval (Worker/Muse action — exposed for
 * contract completeness; the UI only displays its results in Khu F)
 */
export async function submitForApproval(params: {
  jobId: string;
  fromRoleKey: RoleKey;
  suggestedNextRoleKey: RoleKey;
  summary: string;
  suggestedNextBrief: string;
  artifactIds: string[];
}): Promise<StudioData> {
  await api.submitForApproval({
    jobId: Number(params.jobId),
    fromRoleKey: params.fromRoleKey,
    suggestedNextRoleKey: params.suggestedNextRoleKey,
    summary: params.summary,
    suggestedNextBrief: params.suggestedNextBrief,
    artifactIds: params.artifactIds,
  });
  return refresh();
}

/**
 * Action 8/12: approveAndHandoff (Chủ studio — Khu F)
 */
export async function approveAndHandoff(params: {
  approvalId: string;
  targetRoleKey: RoleKey;
  overrideBrief?: string;
  autoStart: boolean;
}): Promise<StudioData> {
  await api.approveAndHandoff({
    approvalId: Number(params.approvalId),
    targetRoleKey: params.targetRoleKey,
    overrideBrief: params.overrideBrief ?? null,
    autoStart: params.autoStart,
  });
  return refresh();
}

/**
 * Action 9/12: requestRevision (Chủ studio — Khu F)
 */
export async function requestRevision(params: {
  approvalId: string;
  feedback: string;
}): Promise<StudioData> {
  await api.requestRevision({
    approvalId: Number(params.approvalId),
    feedback: params.feedback,
  });
  return refresh();
}

/**
 * Action 10/12: raiseQuestion (Worker action — exposed for contract
 * completeness)
 */
export async function raiseQuestion(params: {
  jobId: string;
  fromRoleKey: RoleKey;
  question: string;
  quickOptions: string[];
  checkpointId?: string;
}): Promise<StudioData> {
  await api.raiseQuestion({
    jobId: Number(params.jobId),
    fromRoleKey: params.fromRoleKey,
    question: params.question,
    quickOptions: params.quickOptions,
    checkpointId: params.checkpointId ?? null,
  });
  return refresh();
}

/**
 * Action 11/12: answerQuestion (Chủ studio — Khu F)
 */
export async function answerQuestion(params: {
  questionId: string;
  reply: string;
}): Promise<StudioData> {
  await api.answerQuestion({
    questionId: Number(params.questionId),
    reply: params.reply,
  });
  return refresh();
}

/**
 * Action 12/12: checkResourceHealth (Khu E)
 */
export async function checkResourceHealth(params: {
  providerIds: string[];
}): Promise<StudioData> {
  await api.checkResourceHealth({ providerIds: params.providerIds });
  return refresh();
}

/**
 * Action 13/13: updateJobPreview (Worker/Muse channel — v3) —
 * updates a job's preview payload and/or its 4-rule self-check map.
 */
export async function updateJobPreview(params: {
  jobId: string;
  previewContent?: string | null;
  previewChapterTitle?: string | null;
  characterCount?: number | null;
  previewDurationSec?: number | null;
  voiceMeta?: string | null;
  selfChecks?: Partial<Record<PolicyRuleCode, boolean>>;
}): Promise<StudioData> {
  await api.updateJobPreview({
    jobId: Number(params.jobId),
    previewContent: params.previewContent,
    previewChapterTitle: params.previewChapterTitle,
    characterCount: params.characterCount,
    previewDurationSec: params.previewDurationSec,
    voiceMeta: params.voiceMeta,
    selfChecks: params.selfChecks,
  });
  return refresh();
}

/**
 * Action 14/14: addJobMessage (v4) — posts a message into a job's
 * two-way thread. The Khu C composer always sends as the boss; seat
 * and coordinator replies (posted by the worker/coordinator) close the
 * job's oldest still-open boss message server-side.
 */
export async function addJobMessage(params: {
  jobId: string;
  sender: MessageSender;
  roleKey?: RoleKey;
  body: string;
}): Promise<StudioData> {
  await api.addJobMessage({
    jobId: Number(params.jobId),
    sender: params.sender,
    roleKey: params.roleKey ?? null,
    body: params.body,
  });
  return refresh();
}

/**
 * Action 15/15: registerVideo (v5) — registers a finished episode in
 * the video vault after its Drive upload. Idempotent on
 * episodeNumber: re-registering updates the existing row. Called by
 * the production pipeline (worker), not from the vault UI.
 */
export async function registerVideo(params: {
  episodeNumber: number;
  title: string;
  driveFileId: string;
  driveUrl: string;
  durationSec?: number | null;
  sizeBytes?: number | null;
  loudnessLufs?: number | null;
  completedAt: string;
  jobId?: string | null;
}): Promise<StudioData> {
  await api.registerVideo({
    episodeNumber: params.episodeNumber,
    title: params.title,
    driveFileId: params.driveFileId,
    driveUrl: params.driveUrl,
    durationSec: params.durationSec ?? null,
    sizeBytes: params.sizeBytes ?? null,
    loudnessLufs: params.loudnessLufs ?? null,
    completedAt: params.completedAt,
    jobId: params.jobId ? Number(params.jobId) : null,
  });
  return refresh();
}

/**
 * QA preview toggle (see applyPreviewOverlay): shows or clears the
 * POLICY_VIOLATION banner state on a job card. Since v3 it also
 * persists the self-check map implied by the violations through
 * updateJobPreview (a rule named in `violations` counts as
 * self-checked = false, every other rule as true), so the Khu C
 * checklist survives reloads; the server policy gate still has the
 * final say at submit/approve time.
 */
export async function setJobPolicyViolationsForPreview(params: {
  jobId: string;
  violations: PolicyViolation[];
}): Promise<StudioData> {
  const violatedCodes = new Set(params.violations.map((v) => v.code));
  const selfChecks = Object.fromEntries(
    POLICY_CODES.map((code) => [code, !violatedCodes.has(code)])
  ) as Record<PolicyRuleCode, boolean>;
  try {
    await api.updateJobPreview({
      jobId: Number(params.jobId),
      selfChecks,
    });
  } catch {
    // Best effort: the visual overlay below still reflects the toggle
    // even if the durable write is unavailable.
  }
  if (params.violations.length > 0) {
    previewViolations.set(params.jobId, params.violations);
  } else {
    previewViolations.delete(params.jobId);
  }
  return refresh();
}

// ── v6 Backend Precision QA, High-Speed Render Optimization & Atomic Cycle API ──

export type RenderSpeedProfile = 'standard' | 'turbo_parallel' | 'precision_max';

export interface BackendPrecisionCheckItem {
  code: string;
  label: string;
  passed: boolean;
  severity: 'hard' | 'content' | 'perf';
  detail: string;
}

export interface BackendJobPrecisionAudit {
  jobId: number;
  episodeNumber: number | null;
  title: string;
  roleKey: string;
  status: string;
  score: number;
  verdict: 'PASS' | 'REVISE' | 'BLOCK';
  hardViolations: string[];
  checks: BackendPrecisionCheckItem[];
  renderPlan: {
    profile: RenderSpeedProfile;
    ttsConcurrency: number;
    ffmpegPreset: string;
    visualLoopStreamCopy: boolean;
    ambientBgmCached: boolean;
    baselineRenderMin: number;
    estimatedRenderMin: number;
    speedupFactor: number;
  };
}

export interface BackendServerLogEntry {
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

export interface LaneCircuitHealth {
  roleKey: RoleKey;
  departmentKey: 'writing' | 'qa' | 'production' | 'executive';
  label: string;
  status: 'healthy' | 'recovering' | 'circuit_open';
  consecutiveFailures: number;
  retriesUsed: number;
  maxRetries: number;
  recoveriesSucceeded: number;
  autoRevisionsTriggered: number;
  lastError: string | null;
  lastUpdatedAt: string;
}

export interface MultiThreadHealthSummary {
  maxConcurrentWave: number;
  activePrimaryLanes: number;
  primaryLaneCapacity: number;
  healthyLaneCount: number;
  recoveringLaneCount: number;
  circuitOpenCount: number;
  totalAutoRevisions: number;
  totalRecoveries: number;
  averageJevConfidence: number;
  jevThreshold: number;
  lanes: LaneCircuitHealth[];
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
  multiThreadHealth?: MultiThreadHealthSummary;
  recentLogs: BackendServerLogEntry[];
  jobAudits: BackendJobPrecisionAudit[];
}

export async function getBackendEngineMetrics(params?: {
  renderProfile?: RenderSpeedProfile;
}): Promise<BackendEngineMetrics> {
  const res = await api.getBackendEngineMetrics({
    renderProfile: params?.renderProfile,
  });
  return res.metrics as BackendEngineMetrics;
}

export async function runPrecisionAudit(params?: {
  jobId?: string | null;
  renderProfile?: RenderSpeedProfile;
  enforceGate?: boolean;
}): Promise<{
  checkedAt: string;
  metrics: BackendEngineMetrics;
  enforcedBlockedJobIds: number[];
}> {
  const res = await api.runPrecisionAudit({
    jobId: params?.jobId ? Number(params.jobId) : null,
    renderProfile: params?.renderProfile ?? 'turbo_parallel',
    enforceGate: params?.enforceGate ?? false,
  });
  return {
    checkedAt: res.checkedAt,
    metrics: res.metrics as BackendEngineMetrics,
    enforcedBlockedJobIds: res.enforcedBlockedJobIds,
  };
}

export async function runAutomationCycle(params: {
  maxActions: number;
  renderProfile: RenderSpeedProfile;
  policy: {
    autoBalanceLanes: boolean;
    autoSubmitCompleted: boolean;
    jevAutoApproveSafe: boolean;
    autoRegisterCompletedVideo: boolean;
    autoPromoteDispatches: boolean;
  };
}): Promise<{
  durationMs: number;
  renderProfile: RenderSpeedProfile;
  executedActions: Array<{
    kind: string;
    badge: string;
    jobId: number | null;
    roleKey: string | null;
    auditScore: number | null;
    summary: string;
  }>;
  skippedBlocked: Array<{ jobId: number; reason: string }>;
  metrics: BackendEngineMetrics;
  studio: StudioData;
}> {
  const res = await api.runAutomationCycle({
    maxActions: params.maxActions,
    renderProfile: params.renderProfile,
    policy: params.policy,
  });
  return {
    durationMs: res.durationMs,
    renderProfile: res.renderProfile,
    executedActions: res.executedActions,
    skippedBlocked: res.skippedBlocked,
    metrics: res.metrics as BackendEngineMetrics,
    studio: mapStudio(res.studio),
  };
}

// ── v7 Prompt Router, Department Guardrails & Live Routing Simulator API ──

export type RoutingStrategy =
  | 'least_loaded_parallel'
  | 'fixed_handoff'
  | 'qa_gate_branch'
  | 'jev_confidence_gate';

export type RoutingDecision =
  | 'PROCEED_AUTO'
  | 'AUTO_REVISE_ROUND_1'
  | 'BLOCK_ESCALATE';

export type SimulationFaultPreset =
  | 'none'
  | 'wrong_voice'
  | 'content_drift'
  | 'short_script'
  | 'missing_bgm';

export interface ImmutableGuardrail {
  code: PolicyRuleCode;
  title: string;
  directive: string;
}

export interface DepartmentPromptCharter {
  departmentKey: 'writing' | 'qa' | 'production' | 'executive';
  roomCode: string;
  name: string;
  mission: string;
  departmentGuardrails: string[];
  parallelCapacity: number;
  memberRoleKeys: RoleKey[];
}

export interface AgentPromptProfile {
  roleKey: RoleKey;
  departmentKey: 'writing' | 'qa' | 'production' | 'executive';
  seatName: string;
  agentName: string;
  modelRoute: string;
  version: number;
  systemPrompt: string;
  outputContract: string;
  routingStrategy: RoutingStrategy;
  primaryNextRoleKey: RoleKey;
  fallbackRoleKey: RoleKey;
  jevConfidenceThreshold: number;
  maxAutoRevisions: number;
  maxRetries: number;
  temperatureHint: number;
  strictQaLocked: boolean;
  updatedAt: string;
}

export interface PromptRouterConfigResponse {
  departments: DepartmentPromptCharter[];
  guardrails: ImmutableGuardrail[];
  profiles: AgentPromptProfile[];
  multiThreadHealth: MultiThreadHealthSummary;
}

export interface PromptRouteSimulationResult {
  resolvedDepartmentKey: 'writing' | 'qa' | 'production' | 'executive';
  resolvedDepartmentName: string;
  assignedRoleKey: RoleKey;
  assignedSeatName: string;
  assignedModelRoute: string;
  nextRoleKey: RoleKey;
  fallbackRoleKey: RoleKey;
  routingReason: string;
  compiledPrompt: string;
  promptProfileVersion: number;
  audit: BackendJobPrecisionAudit;
  jevConfidence: number;
  jevThreshold: number;
  decision: RoutingDecision;
  decisionSummary: string;
  revisionDirective: string | null;
  estimatedRenderMin: number;
  speedupFactor: number;
}

export async function getPromptRouterConfig(): Promise<PromptRouterConfigResponse> {
  const res = await api.getPromptRouterConfig({});
  return {
    departments: res.departments as DepartmentPromptCharter[],
    guardrails: res.guardrails as ImmutableGuardrail[],
    profiles: res.profiles as AgentPromptProfile[],
    multiThreadHealth: res.multiThreadHealth as MultiThreadHealthSummary,
  };
}

export async function updateAgentPromptProfile(params: {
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
}): Promise<{ profile: AgentPromptProfile; profiles: AgentPromptProfile[] }> {
  const res = await api.updateAgentPromptProfile(params);
  return {
    profile: res.profile as AgentPromptProfile,
    profiles: res.profiles as AgentPromptProfile[],
  };
}

export async function resetPromptRouterDefaults(params?: {
  roleKey?: RoleKey;
}): Promise<{ profiles: AgentPromptProfile[]; resetCount: number }> {
  const res = await api.resetPromptRouterDefaults({
    roleKey: params?.roleKey,
  });
  return {
    profiles: res.profiles as AgentPromptProfile[],
    resetCount: res.resetCount,
  };
}

export async function simulatePromptRoute(params: {
  jobId?: string | null;
  title: string;
  detail: string;
  episodeNumber?: number | null;
  language: 'en' | 'vi';
  sourceRoleKey?: RoleKey | null;
  characterCount?: number | null;
  voiceMeta?: string | null;
  revisionCount: number;
  faultPreset: SimulationFaultPreset;
  renderProfile: RenderSpeedProfile;
}): Promise<PromptRouteSimulationResult> {
  const res = await api.simulatePromptRoute({
    jobId: params.jobId ? Number(params.jobId) : null,
    title: params.title,
    detail: params.detail,
    episodeNumber: params.episodeNumber ?? null,
    language: params.language,
    sourceRoleKey: params.sourceRoleKey ?? null,
    characterCount: params.characterCount ?? null,
    voiceMeta: params.voiceMeta ?? null,
    revisionCount: params.revisionCount,
    faultPreset: params.faultPreset,
    renderProfile: params.renderProfile,
  });
  return res.simulation as PromptRouteSimulationResult;
}

export interface HydratedStudioBootstrap {
  revision: number;
  etag: string;
  studio: StudioData;
  metrics: BackendEngineMetrics | null;
}

/**
 * Synchronously reads server-injected `window.__AGENT_STUDIO_BOOTSTRAP__` on Frame 1
 * so React renders live dashboard data immediately with zero initial API waterfall.
 */
export function readInitialStudioBootstrap(): HydratedStudioBootstrap | null {
  if (typeof window === 'undefined') return null;
  const raw = (
    window as unknown as {
      __AGENT_STUDIO_BOOTSTRAP__?: {
        revision?: number;
        etag?: string;
        studio?: BackendStudio;
        metrics?: BackendEngineMetrics | null;
      };
    }
  ).__AGENT_STUDIO_BOOTSTRAP__;

  if (!raw || !raw.studio || !Array.isArray(raw.studio.jobs)) {
    return null;
  }

  try {
    return {
      revision: typeof raw.revision === 'number' ? raw.revision : 1,
      etag: typeof raw.etag === 'string' ? raw.etag : '',
      studio: mapStudio(raw.studio),
      metrics: raw.metrics ?? null,
    };
  } catch {
    return null;
  }
}

/**
 * Polls `/api/bootstrap` with ETag (`If-None-Match`) so unchanged studio snapshots
 * return HTTP 304 (0-byte body) for ultra-low latency and mobile battery efficiency.
 */
export async function fetchBootstrapIfChanged(
  currentEtag: string | null
): Promise<
  | { changed: false }
  | {
      changed: true;
      etag: string;
      studio: StudioData;
      metrics: BackendEngineMetrics | null;
    }
> {
  const headers: Record<string, string> = {};
  if (currentEtag) {
    headers['If-None-Match'] = currentEtag;
  }
  const res = await fetch('/api/bootstrap', {
    method: 'GET',
    headers,
    cache: 'no-cache',
  });
  if (res.status === 304) {
    return { changed: false };
  }
  if (!res.ok) {
    throw new Error(`Bootstrap sync failed (${res.status})`);
  }
  const payload = (await res.json()) as {
    data?: {
      etag?: string;
      studio?: BackendStudio;
      metrics?: BackendEngineMetrics | null;
    };
  };
  if (!payload?.data?.studio) {
    throw new Error('Dữ liệu đồng bộ Studio không hợp lệ.');
  }
  return {
    changed: true,
    etag: payload.data.etag ?? res.headers.get('ETag') ?? '',
    studio: mapStudio(payload.data.studio),
    metrics: payload.data.metrics ?? null,
  };
}

