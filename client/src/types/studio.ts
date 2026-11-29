export type RoleKey =
  | 'bien-kich'
  | 'bien-kich-2'
  | 'kiem-duyet'
  | 'san-xuat'
  | 'san-xuat-2'
  | 'san-xuat-3'
  | 'kiem-chung'
  | 'phan-xu'
  | 'bien-tap';

/** The three parallel production lanes (Sản xuất 1/2/3). */
export const PRODUCTION_ROLE_KEYS: readonly RoleKey[] = [
  'san-xuat',
  'san-xuat-2',
  'san-xuat-3',
];

export function isProductionRoleKey(roleKey: RoleKey): boolean {
  return PRODUCTION_ROLE_KEYS.includes(roleKey);
}

/** Both scriptwriter seats run the identical Sol 6.1 Xhigh config. */
export function isScriptwriterRoleKey(roleKey: RoleKey): boolean {
  return roleKey === 'bien-kich' || roleKey === 'bien-kich-2';
}

export type JobStatus =
  | 'queued'
  | 'running'
  | 'waiting_qa'
  | 'paused_for_input'
  | 'waiting_user'
  | 'done';

export type ArtifactType =
  | 'script'
  | 'audio_preview'
  | 'video'
  | 'drive_link';

export interface JobArtifact {
  id: string;
  type: ArtifactType;
  label: string;
  url: string;
  version: number;
  createdAt: string;
  /** Rich readable script/research/QA preview content for Boss Desk & Dispatch Board */
  previewContent?: string;
  previewChapterTitle?: string;
  characterCount?: number;
  previewDurationSec?: number;
  voiceMeta?: string;
}

export type PolicyRuleCode =
  | 'RULE_VI_TTS_MODEL'
  | 'RULE_VOICE_FIXED'
  | 'RULE_EP2_BGM'
  | 'RULE_NO_HYDROGEN_FINAL';

export interface PolicyViolation {
  code: PolicyRuleCode;
  message: string;
}

export interface QAReport {
  passed: boolean;
  checkedBy: RoleKey;
  violations: PolicyViolation[];
  /** Interactive worker self-verification checklist map for the 4 studio policy rules */
  selfChecks?: Record<PolicyRuleCode, boolean>;
}

export interface Job {
  id: string;
  slug: string;
  title: string;
  detail: string;
  roleKey: RoleKey;
  status: JobStatus;
  progressDone: number;
  progressTotal: number;
  progressLabel: string;
  updatedAt: string;
  // V2 fields
  episodeNumber?: number;
  language?: 'VI' | 'EN';
  parentJobId?: string | null;
  /** Pre-configured next Agent B seat to hand off to when Agent A finishes */
  nextRoleKey?: RoleKey | null;
  revisionCount: number;
  activeQuestionId?: string | null;
  artifacts: JobArtifact[];
  qaReport: QAReport;
}

export interface Dispatch {
  id: string;
  brief: string;
  roleKey: RoleKey;
  /** Optional Agent B relay seat when Agent A finishes this brief */
  nextRoleKey?: RoleKey | null;
  createdAt: string;
}

export type ApprovalStatus = 'pending' | 'approved' | 'revision';

export interface ApprovalRequest {
  id: string;
  sourceJobId: string;
  fromRoleKey: RoleKey;
  suggestedNextRoleKey: RoleKey;
  title: string;
  summary: string;
  suggestedNextBrief: string;
  artifactIds: string[];
  status: ApprovalStatus;
  revisionNote?: string;
  createdAt: string;
  resolvedAt?: string;
  needsPush: boolean;
}

export type QuestionStatus = 'open' | 'answered';

export interface AgentQuestion {
  id: string;
  jobId: string;
  fromRoleKey: RoleKey;
  question: string;
  quickOptions: string[];
  checkpointId?: string;
  status: QuestionStatus;
  bossReply?: string;
  resumeContext?: string;
  createdAt: string;
  answeredAt?: string;
  needsPush: boolean;
}

export type SeatPresenceStatus = 'working' | 'idle' | 'waiting' | 'locked';

export interface AgentPresence {
  roleKey: RoleKey;
  seatStatus: SeatPresenceStatus;
  locked: boolean;
  lockReason?: string;
  location: string;
  activeJobId: string | null;
  bubbleText: string;
  updatedAt: string;
}

export type ResourceHealthStatus = 'healthy' | 'warning' | 'expired';

export interface ResourceProvider {
  id: string;
  name: string;
  category: string;
  quotaSummary: string;
  healthStatus: ResourceHealthStatus;
  lastVerifiedAt: string;
  expiresAt: string | null;
  warningNote: string;
  commercialAllowed: boolean;
  allowedForFinalOutput: boolean;
  /** Internal server reference only — NEVER display on UI */
  vaultSecretRef?: string;
}

export type MessageSender = 'boss' | 'seat' | 'coordinator';

export type JobMessageStatus = 'open' | 'replied';

export interface JobMessage {
  id: string;
  jobId: string;
  sender: MessageSender;
  /** Related seat for seat messages; null for boss / coordinator. */
  roleKey?: RoleKey | null;
  body: string;
  /** Only meaningful for boss messages: open = waiting for a reply. */
  status: JobMessageStatus;
  createdAt: string;
  answeredAt?: string;
}

/** One finished episode in the video vault (server `videos` table). */
export interface VideoEntry {
  id: string;
  episodeNumber: number;
  title: string;
  driveFileId: string;
  driveUrl: string;
  durationSec?: number | null;
  sizeBytes?: number | null;
  loudnessLufs?: number | null;
  completedAt?: string | null;
  jobId?: string | null;
}

export interface StudioData {
  jobs: Job[];
  dispatches: Dispatch[];
  approvals: ApprovalRequest[];
  questions: AgentQuestion[];
  presences: AgentPresence[];
  resources: ResourceProvider[];
  /** Per-job message threads, sorted by createdAt — group by jobId. */
  messages: JobMessage[];
  /** Completed videos on Google Drive, sorted by episodeNumber. */
  videos: VideoEntry[];
}

export interface SeatConfig {
  roleKey: RoleKey;
  name: string;
  shortTitle: string;
  agentName: string;
  model: string;
  portraitUrl: string;
  standby?: boolean;
  standbyReason?: string;
}

export type StudioActionName =
  | 'getStudio'
  | 'addDispatch'
  | 'deleteDispatch'
  | 'promoteDispatch'
  | 'updateJobStatus'
  | 'bumpJobProgress'
  | 'submitForApproval'
  | 'approveAndHandoff'
  | 'requestRevision'
  | 'raiseQuestion'
  | 'answerQuestion'
  | 'checkResourceHealth'
  | 'updateJobPreview'
  | 'addJobMessage'
  | 'registerVideo';

export interface ActionMapping {
  action: StudioActionName;
  group: 'v1' | 'v2';
  area: string;
  trigger: string;
  params: string;
  purpose: string;
}
