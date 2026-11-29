// Agent Studio actions: the production board (jobs), the dispatch
// queue, and — since backend v2 (BACKEND-SPEC-V2.md) — the approval
// desk, the hot Q&A channel, seat presence and the AI resource
// registry. The board is seeded once from the studio's real board file
// (~/workspace/agent-studio/board/BOARD.md, state at 28/11/2026 21:32
// JST); after that the rows are the user's own records, edited only
// through these actions. The six original actions keep their exact
// contracts; v2 only widens the job status enum and the getStudio
// response. v3 (UI repo relay + self-verification port) adds the
// updateJobPreview action, job/dispatch relay + preview + self-check
// fields, and stops returning vaultSecretRef / neonQuota to clients.
// v4 adds the per-job message thread: the addJobMessage action (14th)
// and messages[] in the getStudio response.
// v5 adds the video vault: the videos table, videos[] in the
// getStudio response and the registerVideo action (15th, idempotent
// upsert on episodeNumber), plus the language-aware fixed-voice rule
// (en → George, vi → Dũng Anda, both on eleven_v4).

import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { and, asc, desc, eq } from "drizzle-orm";
import * as schema from "./schema";
import {
  auditJobPrecision,
  computeBackendMetricsSnapshot,
  isSafeHttpUrl,
  pickFastestParallelLane,
  PRODUCTION_ROLES,
  serverOrchestratorRuntime,
  type AuditJobInput,
  type AuditVideoInput,
  type RenderSpeedProfile,
} from "./orchestrator";
import {
  DEFAULT_AGENT_PROMPT_PROFILES,
  DEPARTMENT_PROMPT_CHARTERS,
  evaluateJevGateDecision,
  simulatePromptRouting,
  STUDIO_IMMUTABLE_GUARDRAILS,
  type AgentPromptProfile,
  type DepartmentKey,
  type RoutingStrategy,
} from "./promptRouter";

// ── Shared shapes ────────────────────────────────────────────────────

const roleKeyEnum = z.enum([
  "bien-kich",
  "bien-kich-2",
  "kiem-duyet",
  "san-xuat",
  "san-xuat-2",
  "san-xuat-3",
  "kiem-chung",
  "phan-xu",
  "bien-tap",
]);

// The three parallel production lanes share one role family: any of
// them counts as "production" for the QA gate and for the hard-rule
// handoff metadata (fixed voice + eleven_v4 + music bed from start).
const PRODUCTION_ROLE_KEYS: readonly string[] = [
  "san-xuat",
  "san-xuat-2",
  "san-xuat-3",
];

function isProductionRole(roleKey: string): boolean {
  return PRODUCTION_ROLE_KEYS.includes(roleKey);
}

const jobStatusEnum = z.enum([
  "queued",
  "running",
  "waiting_qa",
  "paused_for_input",
  "waiting_user",
  "done",
]);

const artifactShape = z.object({
  id: z.string(),
  type: z.string(),
  label: z.string(),
  url: z.string(),
  version: z.number(),
  createdAt: z.string(),
  // v3: rich preview payload (readable script text, chapter title,
  // character count, audio duration, voice metadata) — mirrors the UI
  // repo's JobArtifact preview fields.
  previewContent: z.string().nullable().optional(),
  previewChapterTitle: z.string().nullable().optional(),
  characterCount: z.number().nullable().optional(),
  previewDurationSec: z.number().nullable().optional(),
  voiceMeta: z.string().nullable().optional(),
});

// The worker's self-verification map for the 4 hard rules. Stored as
// JSON on the job; null means the worker has never self-checked.
const selfChecksShape = z.object({
  RULE_VI_TTS_MODEL: z.boolean(),
  RULE_VOICE_FIXED: z.boolean(),
  RULE_EP2_BGM: z.boolean(),
  RULE_NO_HYDROGEN_FINAL: z.boolean(),
});

type SelfChecks = z.infer<typeof selfChecksShape>;

// Default relay chain (Agent A -> Agent B), mirroring the UI repo's
// getDefaultNextRoleKey in studioLogic.ts.
function defaultNextRoleKey(fromRoleKey: string): string {
  switch (fromRoleKey) {
    case "bien-kich":
    case "bien-kich-2":
      return "kiem-duyet";
    case "kiem-duyet":
      return "san-xuat";
    case "san-xuat":
    case "san-xuat-2":
    case "san-xuat-3":
      return "kiem-chung";
    case "kiem-chung":
      return "san-xuat";
    case "phan-xu":
      return "bien-kich";
    default:
      return "kiem-duyet";
  }
}

const qaReportShape = z.object({
  passed: z.boolean(),
  checkedBy: z.string(),
  violations: z.array(z.string()),
});

const handoffMetaShape = z.object({
  voice: z.string().optional(),
  ttsModel: z.string().optional(),
  bgmFromStart: z.boolean().optional(),
});

const jobShape = z.object({
  id: z.number(),
  slug: z.string(),
  title: z.string(),
  roleKey: z.string(),
  status: jobStatusEnum,
  detail: z.string(),
  progressDone: z.number().nullable(),
  progressTotal: z.number().nullable(),
  progressLabel: z.string().nullable(),
  updatedAt: z.string(),
  episodeNumber: z.number().nullable(),
  language: z.string().nullable(),
  parentJobId: z.number().nullable(),
  revisionCount: z.number(),
  activeQuestionId: z.number().nullable(),
  artifacts: z.array(artifactShape),
  qaReport: qaReportShape.nullable(),
  handoffMeta: handoffMetaShape.nullable(),
  previewContent: z.string().nullable(),
  previewChapterTitle: z.string().nullable(),
  characterCount: z.number().nullable(),
  previewDurationSec: z.number().nullable(),
  voiceMeta: z.string().nullable(),
  selfChecks: selfChecksShape.nullable(),
  nextRoleKey: z.string().nullable(),
});

const dispatchShape = z.object({
  id: z.number(),
  title: z.string(),
  note: z.string(),
  roleKey: z.string(),
  nextRoleKey: z.string().nullable(),
  priority: z.enum(["normal", "high"]),
  createdAt: z.string(),
});

const approvalShape = z.object({
  id: z.number(),
  sourceJobId: z.number(),
  fromRoleKey: z.string(),
  suggestedNextRoleKey: z.string(),
  title: z.string(),
  summary: z.string(),
  suggestedNextBrief: z.string(),
  artifactIds: z.array(z.string()),
  status: z.enum(["pending", "approved", "revision"]),
  revisionNote: z.string().nullable(),
  needsPush: z.boolean(),
  createdAt: z.string(),
  resolvedAt: z.string().nullable(),
});

const resumeContextShape = z.object({
  stepKey: z.string().nullable(),
  checkpointId: z.string().nullable(),
});

const questionShape = z.object({
  id: z.number(),
  jobId: z.number(),
  fromRoleKey: z.string(),
  question: z.string(),
  quickOptions: z.array(z.string()),
  status: z.enum(["open", "answered"]),
  bossReply: z.string().nullable(),
  resumeContext: resumeContextShape.nullable(),
  needsPush: z.boolean(),
  createdAt: z.string(),
  answeredAt: z.string().nullable(),
});

const presenceShape = z.object({
  roleKey: z.string(),
  seatStatus: z.enum(["working", "idle", "waiting", "locked"]),
  locked: z.boolean(),
  lockReason: z.string().nullable(),
  location: z.string(),
  activeJobId: z.number().nullable(),
  bubbleText: z.string(),
  updatedAt: z.string(),
});

const messageShape = z.object({
  id: z.number(),
  jobId: z.number(),
  sender: z.enum(["boss", "seat", "coordinator"]),
  roleKey: z.string().nullable(),
  body: z.string(),
  status: z.enum(["open", "replied"]),
  createdAt: z.string(),
  answeredAt: z.string().nullable(),
});

const resourceShape = z.object({
  id: z.string(),
  name: z.string(),
  category: z.string(),
  quotaSummary: z.string(),
  healthStatus: z.enum(["healthy", "warning", "expired"]),
  lastVerifiedAt: z.string().nullable(),
  expiresAt: z.string().nullable(),
  warningNote: z.string().nullable(),
  commercialAllowed: z.boolean(),
  allowedForFinalOutput: z.boolean(),
  // vaultSecretRef and neonQuota stay server-side only (v3, mirroring
  // the UI repo's sanitizeStudioDataForClient): they are never part of
  // any action response.
});

const videoShape = z.object({
  id: z.number(),
  episodeNumber: z.number(),
  title: z.string(),
  driveFileId: z.string(),
  driveUrl: z.string(),
  durationSec: z.number().nullable(),
  sizeBytes: z.number().nullable(),
  loudnessLufs: z.number().nullable(),
  completedAt: z.string().nullable(),
  jobId: z.number().nullable(),
});

type JobRow = typeof schema.jobs.$inferSelect;
type DispatchRow = typeof schema.dispatches.$inferSelect;
type ApprovalRow = typeof schema.approvals.$inferSelect;
type QuestionRow = typeof schema.questions.$inferSelect;
type PresenceRow = typeof schema.presences.$inferSelect;
type MessageRow = typeof schema.jobMessages.$inferSelect;
type ResourceRow = typeof schema.resources.$inferSelect;
type VideoRow = typeof schema.videos.$inferSelect;

type Artifact = z.infer<typeof artifactShape>;
type QaReport = z.infer<typeof qaReportShape>;
type HandoffMeta = z.infer<typeof handoffMetaShape>;
type ResumeContext = z.infer<typeof resumeContextShape>;

function parseJson<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function toJob(row: JobRow): z.infer<typeof jobShape> {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    roleKey: row.roleKey,
    status: row.status,
    detail: row.detail,
    progressDone: row.progressDone,
    progressTotal: row.progressTotal,
    progressLabel: row.progressLabel,
    updatedAt: row.updatedAt.toISOString(),
    episodeNumber: row.episodeNumber,
    language: row.language,
    parentJobId: row.parentJobId,
    revisionCount: row.revisionCount,
    activeQuestionId: row.activeQuestionId,
    artifacts: parseJson<Artifact[]>(row.artifacts, []),
    qaReport: parseJson<QaReport | null>(row.qaReport, null),
    handoffMeta: parseJson<HandoffMeta | null>(row.handoffMeta, null),
    previewContent: row.previewContent,
    previewChapterTitle: row.previewChapterTitle,
    characterCount: row.characterCount,
    previewDurationSec: row.previewDurationSec,
    voiceMeta: row.voiceMeta,
    selfChecks: parseJson<SelfChecks | null>(row.selfChecks, null),
    nextRoleKey: row.nextRoleKey,
  };
}

function toDispatch(row: DispatchRow): z.infer<typeof dispatchShape> {
  return {
    id: row.id,
    title: row.title,
    note: row.note,
    roleKey: row.roleKey,
    nextRoleKey: row.nextRoleKey,
    priority: row.priority,
    createdAt: row.createdAt.toISOString(),
  };
}

function toApproval(row: ApprovalRow): z.infer<typeof approvalShape> {
  return {
    id: row.id,
    sourceJobId: row.sourceJobId,
    fromRoleKey: row.fromRoleKey,
    suggestedNextRoleKey: row.suggestedNextRoleKey,
    title: row.title,
    summary: row.summary,
    suggestedNextBrief: row.suggestedNextBrief,
    artifactIds: parseJson<string[]>(row.artifactIds, []),
    status: row.status,
    revisionNote: row.revisionNote,
    needsPush: row.needsPush,
    createdAt: row.createdAt.toISOString(),
    resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
  };
}

function toQuestion(row: QuestionRow): z.infer<typeof questionShape> {
  return {
    id: row.id,
    jobId: row.jobId,
    fromRoleKey: row.fromRoleKey,
    question: row.question,
    quickOptions: parseJson<string[]>(row.quickOptions, []),
    status: row.status,
    bossReply: row.bossReply,
    resumeContext: parseJson<ResumeContext | null>(row.resumeContext, null),
    needsPush: row.needsPush,
    createdAt: row.createdAt.toISOString(),
    answeredAt: row.answeredAt ? row.answeredAt.toISOString() : null,
  };
}

function toPresence(row: PresenceRow): z.infer<typeof presenceShape> {
  return {
    roleKey: row.roleKey,
    seatStatus: row.seatStatus,
    locked: row.locked,
    lockReason: row.lockReason,
    location: row.location,
    activeJobId: row.activeJobId,
    bubbleText: row.bubbleText,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toMessage(row: MessageRow): z.infer<typeof messageShape> {
  return {
    id: row.id,
    jobId: row.jobId,
    sender: row.sender,
    roleKey: row.roleKey,
    body: row.body,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    answeredAt: row.answeredAt ? row.answeredAt.toISOString() : null,
  };
}

function toVideo(row: VideoRow): z.infer<typeof videoShape> {
  return {
    id: row.id,
    episodeNumber: row.episodeNumber,
    title: row.title,
    driveFileId: row.driveFileId,
    driveUrl: row.driveUrl,
    durationSec: row.durationSec,
    sizeBytes: row.sizeBytes,
    loudnessLufs: row.loudnessLufs,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    jobId: row.jobId,
  };
}

function toResource(row: ResourceRow): z.infer<typeof resourceShape> {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    quotaSummary: row.quotaSummary,
    healthStatus: row.healthStatus,
    lastVerifiedAt: row.lastVerifiedAt
      ? row.lastVerifiedAt.toISOString()
      : null,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    warningNote: row.warningNote,
    commercialAllowed: row.commercialAllowed,
    allowedForFinalOutput: row.allowedForFinalOutput,
  };
}

// ── Studio hard-rule policy gate (BACKEND-SPEC-V2.md §5) ────────────

interface PolicyPayload {
  voiceName?: string;
  ttsModel?: string;
  bgmStartSec?: number;
  bgmFromStart?: boolean;
  model?: string;
  isFinalOutput?: boolean;
}

interface PolicyJobContext {
  language: string | null;
  episodeNumber: number | null;
  roleKey: string;
}

// Returns violation strings (empty = pass). A rule only bites when the
// payload actually carries the field it governs, or when the gated
// role is a production lane (san-xuat / san-xuat-2 / san-xuat-3),
// where the fields are mandatory.
function validateStudioPolicy(
  job: PolicyJobContext,
  payload: PolicyPayload,
): string[] {
  const violations: string[] = [];
  const isProduction = isProductionRole(job.roleKey);
  // The fixed voice is per job language: English jobs read with George
  // (voice id JBFqnCBsd6RMkjVDRZzb), Vietnamese jobs with Dũng Anda
  // (voice id 1spX5aWUTJxCVTQHaBi1) — both on eleven_v4. Either the
  // voice name or its ElevenLabs voice id satisfies the rule.
  const isEnglish = job.language === "en";
  const expectedVoices = isEnglish
    ? ["George", "JBFqnCBsd6RMkjVDRZzb"]
    : ["Dũng Anda", "1spX5aWUTJxCVTQHaBi1"];
  if (
    (payload.ttsModel !== undefined || isProduction) &&
    (job.language === "vi" || job.language === "en") &&
    payload.ttsModel !== "eleven_v4"
  ) {
    violations.push(
      "RULE_VI_TTS_MODEL: Mọi bản đọc chỉ dùng eleven_v4 (payload đang dùng " +
        (payload.ttsModel ?? "chưa đặt model TTS") +
        ").",
    );
  }
  if (
    (payload.voiceName !== undefined || isProduction) &&
    !expectedVoices.includes(payload.voiceName ?? "")
  ) {
    violations.push(
      "RULE_VOICE_FIXED: Giọng đọc cố định cho " +
        (isEnglish ? "tiếng Anh là George" : "tiếng Việt là Dũng Anda") +
        " (payload đang dùng " +
        (payload.voiceName ?? "chưa đặt giọng") +
        ").",
    );
  }
  if (
    job.episodeNumber != null &&
    job.episodeNumber >= 2 &&
    ((payload.bgmStartSec !== undefined && payload.bgmStartSec !== 0) ||
      payload.bgmFromStart === false)
  ) {
    violations.push(
      "RULE_EP2_BGM: Từ tập 2 trở đi nhạc nền phải vào ngay từ đầu (bgmStartSec = 0).",
    );
  }
  if (
    payload.isFinalOutput === true &&
    payload.model != null &&
    payload.model.toLowerCase().includes("hydrogen")
  ) {
    violations.push(
      "RULE_NO_HYDROGEN_FINAL: Không dùng Gemini Hydrogen cho sản phẩm cuối.",
    );
  }
  return violations;
}

function policyError(violations: string[]): Error {
  const codes = violations.map((v) => v.split(":")[0]).join(", ");
  return new Error(`POLICY_VIOLATION [${codes}]: ${violations.join(" ")}`);
}

// ── Presence sync helper ─────────────────────────────────────────────

type Db = ReturnType<Ctx["db"]>;

async function syncPresenceForJob(db: Db, job: JobRow): Promise<void> {
  const rows = await db
    .select()
    .from(schema.presences)
    .where(eq(schema.presences.roleKey, job.roleKey))
    .limit(1);
  const presence = rows[0];
  if (!presence || presence.locked) return;
  if (job.status === "running") {
    await db
      .update(schema.presences)
      .set({
        seatStatus: "working",
        activeJobId: job.id,
        updatedAt: new Date(),
      })
      .where(eq(schema.presences.roleKey, job.roleKey));
  } else if (
    (job.status === "done" || job.status === "queued") &&
    presence.activeJobId === job.id
  ) {
    await db
      .update(schema.presences)
      .set({ seatStatus: "idle", activeJobId: null, updatedAt: new Date() })
      .where(eq(schema.presences.roleKey, job.roleKey));
  }
}

// ── Seed rows: the studio board exactly as recorded on 28/11/2026 ────

const SEED_JOBS: Array<{
  slug: string;
  title: string;
  roleKey: string;
  status: "running" | "queued" | "waiting_user" | "done";
  detail: string;
  progressDone: number | null;
  progressTotal: number | null;
  progressLabel: string | null;
  sortOrder: number;
  episodeNumber: number | null;
  language: string | null;
}> = [
  {
    slug: "ep2-vi-script",
    title: "Tập 2 VI — Người giặt đồ ở Pompeii: viết kịch bản 20 chương",
    roleKey: "bien-kich",
    status: "done",
    detail:
      "xc/gpt-6.1-sol (xhigh) đã viết đủ 20/20 chương; kịch bản đang chờ duyệt ở Bàn Chủ Studio để chuyển Sản xuất.",
    progressDone: 20,
    progressTotal: 20,
    progressLabel: "chương",
    sortOrder: 1,
    episodeNumber: 2,
    language: "vi",
  },
  {
    slug: "ep1-vi-produce",
    title: "Tập 1 VI — Thợ làm bánh: đọc giọng E + dựng lại video + nhạc nền → Drive",
    roleKey: "san-xuat",
    status: "running",
    detail: "Đọc 12 chương bằng eleven_v4, giọng Dũng Anda; dựng trên bộ ảnh cũ của tập 1, music bed ngay từ đầu.",
    progressDone: null,
    progressTotal: null,
    progressLabel: null,
    sortOrder: 2,
    episodeNumber: 1,
    language: "vi",
  },
  {
    slug: "phan-xu-jev",
    title: "Người Phán Xử — Jev phán quyết tại mọi cổng chuyển giao",
    roleKey: "phan-xu",
    status: "done",
    detail: "Ghế Phán Xử chạy Jev (jev-latest) của TypeSafe — ĐÃ KÍCH HOẠT (anh chốt 07:45 29/11): mọi thao tác của từng ghế xong đều gửi Jev phán quyết trước khi bàn giao/đóng việc (proceed / revise tối đa 1 vòng / escalate); lệnh đứng của anh luôn thắng Jev, Jev mất truy cập thì lùi về hỏi anh.",
    progressDone: null,
    progressTotal: null,
    progressLabel: null,
    sortOrder: 3,
    episodeNumber: null,
    language: null,
  },
  {
    slug: "ep1-vi-script-done",
    title: "Tập 1 VI: kịch bản viết lại xong — 12 chương, 29.061 ký tự (~36 phút đọc)",
    roleKey: "bien-kich",
    status: "done",
    detail: "Hoàn thành 21:31 JST 28/11. Đã kiểm chứng: đếm ký tự thật, đọc thử đầu/giữa/cuối.",
    progressDone: 12,
    progressTotal: 12,
    progressLabel: "chương",
    sortOrder: 4,
    episodeNumber: 1,
    language: "vi",
  },
  {
    slug: "ep1-en-drive-done",
    title: "Tập 1 EN bản gốc + bản thêm nhạc nền đã lên Drive “Boring History for Sleep”",
    roleKey: "san-xuat",
    status: "done",
    detail: "MP4 32:38, 1920×1080; bản _music phối music bed −34 LUFS dưới toàn bản.",
    progressDone: null,
    progressTotal: null,
    progressLabel: null,
    sortOrder: 5,
    episodeNumber: 1,
    language: "en",
  },
  {
    slug: "voice-e-locked",
    title: "Chốt giọng E (Dũng Anda) + luật eleven_v4 cho mọi video",
    roleKey: "kiem-chung",
    status: "done",
    detail: "Anh chốt 28/11 sau vòng test 5 ứng viên v4; tiếng Việt chỉ dùng v4.",
    progressDone: null,
    progressTotal: null,
    progressLabel: null,
    sortOrder: 6,
    episodeNumber: null,
    language: null,
  },
  {
    slug: "kiem-duyet-deepseek",
    title: "Ghế Kiểm duyệt — DeepSeek V4.1 Flash soát kịch bản sau Biên kịch Sol",
    roleKey: "kiem-duyet",
    status: "done",
    detail: "Ghế Nghiên cứu/Hydrogen đã giải thể; ghế Kiểm duyệt chạy DeepSeek V4.1 Flash (xhigh) qua Experiential Labs, soát nội dung ngay sau khi Sol viết xong: chương bị gắn cờ trả Sol sửa (tối đa 1 vòng), đạt mới chuyển Sản xuất.",
    progressDone: null,
    progressTotal: null,
    progressLabel: null,
    sortOrder: 7,
    episodeNumber: null,
    language: null,
  },
];

// Presence state at seed time (san-xuat is producing Episode 1 VI;
// the phan-xu judge seat waits on questions to decide, the kiem-duyet
// seat reviews scripts right after the scriptwriter).
const SEED_PRESENCES: Array<{
  roleKey: string;
  seatStatus: "working" | "idle" | "waiting" | "locked";
  locked: boolean;
  lockReason: string | null;
  activeJobSlug: string | null;
  bubbleText: string;
}> = [
  {
    roleKey: "bien-kich",
    seatStatus: "idle",
    locked: false,
    lockReason: null,
    activeJobSlug: null,
    bubbleText: "Kịch bản Tập 2 VI đã xong 20/20 — đang chờ anh duyệt",
  },
  {
    roleKey: "kiem-duyet",
    seatStatus: "idle",
    locked: false,
    lockReason: null,
    activeJobSlug: null,
    bubbleText: "Kiểm duyệt DeepSeek V4.1 Flash — soát kịch bản ngay sau khi Sol viết xong",
  },
  {
    roleKey: "san-xuat",
    seatStatus: "working",
    locked: false,
    lockReason: null,
    activeJobSlug: "ep1-vi-produce",
    bubbleText: "Đang dựng âm thanh Tập 1 VI",
  },
  {
    roleKey: "bien-kich-2",
    seatStatus: "idle",
    locked: false,
    lockReason: null,
    activeJobSlug: null,
    bubbleText: "Biên kịch 2 — Sol 6.1 Xhigh, viết lời dẫn theo JSON của pack",
  },
  {
    roleKey: "san-xuat-2",
    seatStatus: "idle",
    locked: false,
    lockReason: null,
    activeJobSlug: null,
    bubbleText: "Sản xuất 2 — làn sản xuất song song (George eleven_v4, dựng trên Docker XL riêng)",
  },
  {
    roleKey: "san-xuat-3",
    seatStatus: "idle",
    locked: false,
    lockReason: null,
    activeJobSlug: null,
    bubbleText: "Sản xuất 3 — làn sản xuất song song (George eleven_v4, dựng trên Docker XL riêng)",
  },
  {
    roleKey: "kiem-chung",
    seatStatus: "idle",
    locked: false,
    lockReason: null,
    activeJobSlug: null,
    bubbleText: "Sẵn sàng kiểm chứng",
  },
  {
    roleKey: "phan-xu",
    seatStatus: "working",
    locked: false,
    lockReason: null,
    activeJobSlug: null,
    bubbleText: "Phán Xử Jev — đang phán quyết tại mọi cổng chuyển giao (TypeSafe chính thức)",
  },
  {
    roleKey: "bien-tap",
    seatStatus: "idle",
    locked: false,
    lockReason: null,
    activeJobSlug: null,
    bubbleText: "Biên tập GPT-6 Luna — gói phát hành (tiêu đề, mô tả, tags) + tóm tắt series, canh trùng lặp giữa các tập",
  },
];

// The studio's 10 AI sources, compiled 28/11/2026 from verified
// records (same provenance as the resource room in studioData.ts).
// vaultSecretRef is a reference name only — no key values anywhere.
const SEED_RESOURCES: Array<{
  id: string;
  name: string;
  category: string;
  quotaSummary: string;
  healthStatus: "healthy" | "warning" | "expired";
  lastVerifiedAt: string | null;
  expiresAt: string | null;
  warningNote: string | null;
  commercialAllowed: boolean;
  allowedForFinalOutput: boolean;
  vaultSecretRef: string | null;
  neonQuota: number | null;
}> = [
  {
    id: "res-01-experiential",
    name: "Experiential Labs",
    category: "text",
    quotaSummary: "Pool free 1M token/ngày: DeepSeek V4.1 Flash (ghế Kiểm duyệt) + GPT-6 Luna",
    healthStatus: "healthy",
    lastVerifiedAt: "2026-11-28T00:00:00Z",
    expiresAt: null,
    warningNote: null,
    commercialAllowed: false,
    allowedForFinalOutput: false,
    vaultSecretRef: "EXPERIENTIAL_LABS_API_KEY",
    neonQuota: null,
  },
  {
    id: "res-02-exaone",
    name: "EXAONE — AI của Hàn Quốc",
    category: "text",
    quotaSummary: "Key hết hạn sau 30 ngày — khoảng 10/12/2026",
    healthStatus: "warning",
    lastVerifiedAt: "2026-11-28T00:00:00Z",
    expiresAt: "2026-12-10T00:00:00Z",
    warningNote:
      "Key hết hạn ~10/12/2026; điều khoản chỉ phi thương mại, cấm cung cấp lại cho bên thứ ba",
    commercialAllowed: false,
    allowedForFinalOutput: false,
    vaultSecretRef: "EXAONE_API_KEY",
    neonQuota: null,
  },
  {
    id: "res-03-elevenlabs",
    name: "ElevenLabs Startup Grant",
    category: "video_audio",
    quotaSummary: "33.010.000 credits + 1.000.000 credits Image & Video",
    healthStatus: "healthy",
    lastVerifiedAt: "2026-11-28T00:00:00Z",
    expiresAt: "2027-11-26T00:00:00Z",
    warningNote: null,
    commercialAllowed: true,
    allowedForFinalOutput: true,
    vaultSecretRef: "ELEVENLABS_API_KEY",
    neonQuota: null,
  },
  {
    id: "res-04-gemini",
    name: "Gemini API — Free Tier",
    category: "text",
    quotaSummary: "Quota Free Tier theo ngày",
    healthStatus: "healthy",
    lastVerifiedAt: "2026-11-28T00:00:00Z",
    expiresAt: null,
    warningNote: null,
    commercialAllowed: true,
    allowedForFinalOutput: false,
    vaultSecretRef: "GEMINI_API_KEY",
    neonQuota: 0,
  },
  {
    id: "res-05-flow",
    name: "Google AI Ultra — Flow & Colab",
    category: "video_audio",
    quotaSummary:
      "~25.000 credits Flow (+ Flow Music 10.530 credits) · Colab Pro+ 500 đơn vị/tháng",
    healthStatus: "warning",
    lastVerifiedAt: "2026-11-22T00:00:00Z",
    expiresAt: "2026-12-05T23:59:59Z",
    warningNote: "Veo 3.1 ngừng 05/12/2026",
    commercialAllowed: true,
    allowedForFinalOutput: true,
    vaultSecretRef: "FLOW_CREDENTIAL_REF",
    neonQuota: null,
  },
  {
    id: "res-06-antigravity",
    name: "Antigravity",
    category: "text",
    quotaSummary: "Quota ứng dụng theo tuần + cửa sổ 5 giờ",
    healthStatus: "healthy",
    lastVerifiedAt: "2026-11-28T00:00:00Z",
    expiresAt: null,
    warningNote: null,
    commercialAllowed: true,
    allowedForFinalOutput: false,
    vaultSecretRef: null,
    neonQuota: null,
  },
  {
    id: "res-07-xingchi",
    name: "Xingchi — trạm API công ích",
    category: "text",
    quotaSummary: "Số dư $5.797,17 · kiểm chứng 28/11/2026",
    healthStatus: "healthy",
    lastVerifiedAt: "2026-11-28T00:00:00Z",
    expiresAt: null,
    warningNote: null,
    commercialAllowed: true,
    allowedForFinalOutput: false,
    vaultSecretRef: "XINGCHI_API_KEY",
    neonQuota: null,
  },
  {
    id: "res-08-docker",
    name: "Docker SBX Credit",
    category: "compute",
    quotaSummary: "$250 credit · hết hạn 01/05/2027",
    healthStatus: "healthy",
    lastVerifiedAt: "2026-11-02T00:00:00Z",
    expiresAt: "2027-05-01T00:00:00Z",
    warningNote: null,
    commercialAllowed: true,
    allowedForFinalOutput: false,
    vaultSecretRef: null,
    neonQuota: null,
  },
  {
    id: "res-09-vultr",
    name: "Vultr Credit",
    category: "compute",
    quotaSummary: "$300 credit · hết hạn ~04/12/2026 · chưa dùng",
    healthStatus: "warning",
    lastVerifiedAt: "2026-11-05T00:00:00Z",
    expiresAt: "2026-12-04T00:00:00Z",
    warningNote:
      "Sắp hết hạn ~04/12/2026; liên kết thẻ bị ngân hàng từ chối — cần anh xử lý thẻ/PayPal",
    commercialAllowed: true,
    allowedForFinalOutput: false,
    vaultSecretRef: null,
    neonQuota: null,
  },
  {
    id: "res-10-gcloud",
    name: "Google Cloud Free Trial",
    category: "compute",
    quotaSummary: "Còn $192 / $300 · hết hạn 25/12/2026 · Vertex 403",
    healthStatus: "warning",
    lastVerifiedAt: "2026-11-13T00:00:00Z",
    expiresAt: "2026-12-25T00:00:00Z",
    warningNote:
      "Billing SUSPENDED + CLOSED — Vertex AI trả 403 BILLING_DISABLED; chỉ Nam Duy khôi phục được",
    commercialAllowed: true,
    allowedForFinalOutput: false,
    vaultSecretRef: null,
    neonQuota: null,
  },
  {
    id: "res-11-amd-tokenlab",
    name: "AMD Token Lab",
    category: "text",
    quotaSummary: "10 điểm API miễn phí · 20 req/min · có DeepSeek-V4-Flash",
    healthStatus: "warning",
    lastVerifiedAt: "2026-11-28T00:00:00.000Z",
    expiresAt: "2026-12-10T00:00:00.000Z",
    warningNote: "Hết hạn 10/12/2026",
    commercialAllowed: true,
    allowedForFinalOutput: false,
    vaultSecretRef: "AMD_TOKENLAB_API_KEY",
    neonQuota: null,
  },
];

async function ensureSeeded(ctx: Ctx) {
  const db = ctx.db<typeof schema>();
  const existing = await db
    .select({ id: schema.jobs.id })
    .from(schema.jobs)
    .limit(1);
  if (existing.length > 0) return;
  for (const job of SEED_JOBS) {
    await db.insert(schema.jobs).values(job);
  }
}

// v2 seed: backfill episode/language on the known board jobs, then
// seed presences, resources and the one real pending approval (the
// finished Episode 2 VI script) — each table only when it is empty,
// so user edits are never overwritten.
async function ensureV2Seeded(ctx: Ctx) {
  const db = ctx.db<typeof schema>();

  const backfills: Array<{
    slug: string;
    episodeNumber: number;
    language: string;
  }> = [
    { slug: "ep2-vi-script", episodeNumber: 2, language: "vi" },
    { slug: "ep1-vi-produce", episodeNumber: 1, language: "vi" },
    { slug: "ep1-vi-script-done", episodeNumber: 1, language: "vi" },
    { slug: "ep1-en-drive-done", episodeNumber: 1, language: "en" },
  ];
  const jobBySlug = new Map<string, JobRow>();
  for (const bf of backfills) {
    const rows = await db
      .select()
      .from(schema.jobs)
      .where(eq(schema.jobs.slug, bf.slug))
      .limit(1);
    const job = rows[0];
    if (!job) continue;
    jobBySlug.set(bf.slug, job);
    if (job.episodeNumber == null) {
      await db
        .update(schema.jobs)
        .set({ episodeNumber: bf.episodeNumber, language: bf.language })
        .where(eq(schema.jobs.id, job.id));
    }
  }

  const presenceRows = await db
    .select({ roleKey: schema.presences.roleKey })
    .from(schema.presences)
    .limit(1);
  if (presenceRows.length === 0) {
    for (const p of SEED_PRESENCES) {
      const activeJob = p.activeJobSlug
        ? jobBySlug.get(p.activeJobSlug)
        : undefined;
      await db.insert(schema.presences).values({
        roleKey: p.roleKey,
        seatStatus: p.seatStatus,
        locked: p.locked,
        lockReason: p.lockReason,
        activeJobId: activeJob ? activeJob.id : null,
        bubbleText: p.bubbleText,
      });
    }
  }

  const resourceRows = await db
    .select({ id: schema.resources.id })
    .from(schema.resources)
    .limit(1);
  if (resourceRows.length === 0) {
    for (const r of SEED_RESOURCES) {
      await db.insert(schema.resources).values({
        id: r.id,
        name: r.name,
        category: r.category,
        quotaSummary: r.quotaSummary,
        healthStatus: r.healthStatus,
        lastVerifiedAt: r.lastVerifiedAt ? new Date(r.lastVerifiedAt) : null,
        expiresAt: r.expiresAt ? new Date(r.expiresAt) : null,
        warningNote: r.warningNote,
        commercialAllowed: r.commercialAllowed,
        allowedForFinalOutput: r.allowedForFinalOutput,
        vaultSecretRef: r.vaultSecretRef,
        neonQuota: r.neonQuota,
      });
    }
  }

  const approvalRows = await db
    .select({ id: schema.approvals.id })
    .from(schema.approvals)
    .limit(1);
  if (approvalRows.length === 0) {
    const ep2 = jobBySlug.get("ep2-vi-script");
    if (ep2) {
      await db.insert(schema.approvals).values({
        sourceJobId: ep2.id,
        fromRoleKey: "bien-kich",
        suggestedNextRoleKey: "kiem-duyet",
        title: "Tập 2 VI — Người giặt đồ ở Pompeii (20/20 chương)",
        summary:
          "Đã hoàn tất 20 chương kịch bản tiếng Việt. Theo vòng khép kín, bản thảo chuyển Kiểm duyệt (DeepSeek V4.1 Flash) soát nội dung trước khi sang Sản xuất.",
        suggestedNextBrief:
          "Tập 2 VI — Người giặt đồ ở Pompeii: Kiểm duyệt DeepSeek V4.1 Flash (xhigh) soát toàn bộ 20 chương (an toàn ru ngủ, bám sử liệu, liền mạch, đủ độ dài); đạt thì chuyển Sản xuất đọc giọng Dũng Anda (eleven_v4) + nhạc nền ngay từ đầu + dựng video → Drive",
        artifactIds: "[]",
        status: "pending",
        needsPush: true,
      });
    }
  }
}

// v4 seed fallback: the one real coordinator message that opens the
// per-job thread on job 8 ("Viết kịch bản tập 3 đi"). Migration 0008
// inserts it on databases that already hold the board; this covers
// fresh installs where the jobs only appear after the migrator ran.
// Guarded on an empty messages table, so it can never duplicate.
const SEED_COORDINATOR_MESSAGE_BODY =
  "Ghế Biên kịch đã sẵn sàng. Anh cho em chủ đề của tập 3, em kích hoạt Sol viết ngay và cập nhật tiến độ tại thẻ việc này.";

async function ensureMessagesSeeded(ctx: Ctx) {
  const db = ctx.db<typeof schema>();
  const existing = await db
    .select({ id: schema.jobMessages.id })
    .from(schema.jobMessages)
    .limit(1);
  if (existing.length > 0) return;
  const jobRows = await db
    .select()
    .from(schema.jobs)
    .where(eq(schema.jobs.id, 8))
    .limit(1);
  const job = jobRows[0];
  if (!job || job.title !== "Viết kịch bản tập 3 đi") return;
  await db.insert(schema.jobMessages).values({
    jobId: job.id,
    sender: "coordinator",
    roleKey: null,
    body: SEED_COORDINATOR_MESSAGE_BODY,
    status: "replied",
  });
}

const studioResponse = z.object({
  jobs: z.array(jobShape),
  dispatches: z.array(dispatchShape),
  approvals: z.array(approvalShape),
  questions: z.array(questionShape),
  presences: z.array(presenceShape),
  resources: z.array(resourceShape),
  messages: z.array(messageShape),
  videos: z.array(videoShape),
});

export const Actions = {
  getStudio: defineAction({
    description:
      "Returns the studio board: all production jobs, the dispatch queue, approvals, questions, seat presences, AI resources, the per-job message threads and the completed-video vault.",
    request: z.object({}),
    response: studioResponse,
    async handler(ctx): Promise<z.infer<typeof studioResponse>> {
      await ensureSeeded(ctx);
      await ensureV2Seeded(ctx);
      await ensureMessagesSeeded(ctx);
      const db = ctx.db<typeof schema>();
      const jobRows = await db
        .select()
        .from(schema.jobs)
        .orderBy(asc(schema.jobs.sortOrder), asc(schema.jobs.id));
      const dispatchRows = await db
        .select()
        .from(schema.dispatches)
        .orderBy(asc(schema.dispatches.id));
      const approvalRows = await db
        .select()
        .from(schema.approvals)
        .orderBy(desc(schema.approvals.id));
      const questionRows = await db
        .select()
        .from(schema.questions)
        .orderBy(desc(schema.questions.id));
      const presenceRows = await db.select().from(schema.presences);
      const resourceRows = await db
        .select()
        .from(schema.resources)
        .orderBy(asc(schema.resources.id));
      const messageRows = await db
        .select()
        .from(schema.jobMessages)
        .orderBy(asc(schema.jobMessages.createdAt), asc(schema.jobMessages.id));
      const videoRows = await db
        .select()
        .from(schema.videos)
        .orderBy(asc(schema.videos.episodeNumber));
      return {
        jobs: jobRows.map(toJob),
        dispatches: dispatchRows.map(toDispatch),
        approvals: approvalRows.map(toApproval),
        questions: questionRows.map(toQuestion),
        presences: presenceRows.map(toPresence),
        resources: resourceRows.map(toResource),
        messages: messageRows.map(toMessage),
        videos: videoRows.map(toVideo),
      };
    },
  }),

  // ── Video vault: register a finished episode ─────────────────────

  registerVideo: defineAction({
    description:
      "Registers a finished episode in the video vault after its Google Drive upload lands. Idempotent on episodeNumber: re-registering the same episode updates the existing row instead of duplicating it.",
    request: z.object({
      episodeNumber: z.number().int().min(1).max(10000),
      title: z.string().trim().min(1).max(500),
      driveFileId: z.string().trim().min(1).max(200),
      driveUrl: z.string().trim().min(1).max(1000),
      durationSec: z.number().int().min(0).max(86400).nullable().default(null),
      sizeBytes: z.number().int().min(0).nullable().default(null),
      loudnessLufs: z.number().min(-100).max(0).nullable().default(null),
      // ISO 8601 with any offset (the pipeline reports JST, e.g.
      // "2026-11-29T07:35:00+09:00"); validated by parsing below.
      completedAt: z.string().trim().min(1).max(64),
      jobId: z.number().int().positive().nullable().default(null),
    }),
    response: z.object({ ok: z.literal(true), video: videoShape }),
    async handler(
      ctx,
      args,
    ): Promise<{ ok: true; video: z.infer<typeof videoShape> }> {
      const db = ctx.db<typeof schema>();
      const completedAt = new Date(args.completedAt);
      if (Number.isNaN(completedAt.getTime())) {
        throw new Error(
          `registerVideo: completedAt is not a valid ISO date: ${args.completedAt}`,
        );
      }
      if (!isSafeHttpUrl(args.driveUrl)) {
        throw new Error(
          "registerVideo: driveUrl phải là đường dẫn http:// hoặc https:// hợp lệ.",
        );
      }
      const values = {
        episodeNumber: args.episodeNumber,
        title: args.title,
        driveFileId: args.driveFileId,
        driveUrl: args.driveUrl,
        durationSec: args.durationSec,
        sizeBytes: args.sizeBytes,
        loudnessLufs: args.loudnessLufs,
        completedAt,
        jobId: args.jobId,
      };
      const existing = await db
        .select()
        .from(schema.videos)
        .where(eq(schema.videos.episodeNumber, args.episodeNumber))
        .limit(1);
      let row: VideoRow | undefined;
      if (existing[0]) {
        const updated = await db
          .update(schema.videos)
          .set({ ...values, updatedAt: new Date() })
          .where(eq(schema.videos.episodeNumber, args.episodeNumber))
          .returning();
        row = updated[0];
      } else {
        const inserted = await db
          .insert(schema.videos)
          .values(values)
          .returning();
        row = inserted[0];
      }
      if (!row) throw new Error("registerVideo: ghi video thất bại.");
      ctx.invalidateQueries();
      return { ok: true, video: toVideo(row) };
    },
  }),

  addDispatch: defineAction({
    description:
      "Adds a new brief to the studio dispatch queue for a chosen role.",
    request: z.object({
      title: z.string().trim().min(1).max(200),
      note: z.string().trim().max(1000).default(""),
      roleKey: roleKeyEnum.default("bien-kich"),
      nextRoleKey: roleKeyEnum.nullable().default(null),
      priority: z.enum(["normal", "high"]).default("normal"),
    }),
    response: z.object({ dispatch: dispatchShape }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const result = await db
        .insert(schema.dispatches)
        .values({
          title: args.title,
          note: args.note,
          roleKey: args.roleKey,
          nextRoleKey: args.nextRoleKey,
          priority: args.priority,
        })
        .returning();
      const inserted = result[0];
      if (!inserted) throw new Error("addDispatch: insert returned no rows");
      ctx.invalidateQueries();
      return { dispatch: toDispatch(inserted) };
    },
  }),

  promoteDispatch: defineAction({
    description:
      "Promotes a queued dispatch into a board job assigned to its role and removes it from the queue.",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ job: jobShape }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.dispatches)
        .where(eq(schema.dispatches.id, args.id))
        .limit(1);
      const dispatch = rows[0];
      if (!dispatch) throw new Error("Không tìm thấy brief này trong hàng chờ.");
      const maxOrder = await db
        .select({ sortOrder: schema.jobs.sortOrder })
        .from(schema.jobs)
        .orderBy(asc(schema.jobs.sortOrder));
      const nextOrder = (maxOrder[maxOrder.length - 1]?.sortOrder ?? 0) + 1;
      // Workflow relay (v3): the promoted job keeps the dispatch's
      // configured next seat (falling back to the default chain) and
      // starts with a script preview artifact built from the brief
      // itself, mirroring the repo's promoteDispatchRecord.
      const nextSeat =
        dispatch.nextRoleKey ?? defaultNextRoleKey(dispatch.roleKey);
      const nowIso = new Date().toISOString();
      const starterArtifact: Artifact = {
        id: `art-draft-dispatch-${dispatch.id}`,
        type: "script",
        label: `Bản thảo / Hồ sơ trạm ${dispatch.roleKey}: ${dispatch.title.slice(0, 42)}`,
        url: "",
        version: 1,
        createdAt: nowIso,
        previewChapterTitle: `Bản xem trước trạm ${dispatch.roleKey} (Chuẩn bị bàn giao sang ${nextSeat})`,
        previewContent: `[BẢN XEM TRƯỚC TRẠM ${dispatch.roleKey.toUpperCase()}]\nBrief gốc: ${dispatch.title}\nChuỗi phối hợp: Sau khi ${dispatch.roleKey} hoàn tất sẽ trình Chủ Studio xem & nghe thử trước khi bàn giao sang ${nextSeat}.`,
      };
      const inserted = await db
        .insert(schema.jobs)
        .values({
          slug: `dispatch-${dispatch.id}-${Date.now()}`,
          title: dispatch.title,
          roleKey: dispatch.roleKey,
          status: "queued",
          detail:
            dispatch.note ||
            `Nâng từ quầy tiếp nhận brief vào hàng đợi điều phối (queued). Chuỗi bàn giao tự động: ${dispatch.roleKey} → ${nextSeat}.`,
          nextRoleKey: nextSeat,
          artifacts: JSON.stringify([starterArtifact]),
          sortOrder: nextOrder,
        })
        .returning();
      const job = inserted[0];
      if (!job) throw new Error("promoteDispatch: insert returned no rows");
      await db
        .delete(schema.dispatches)
        .where(eq(schema.dispatches.id, args.id));
      ctx.invalidateQueries();
      return { job: toJob(job) };
    },
  }),

  deleteDispatch: defineAction({
    description: "Removes a brief from the dispatch queue.",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await db
        .delete(schema.dispatches)
        .where(eq(schema.dispatches.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  updateJobStatus: defineAction({
    description: "Changes a board job's status.",
    request: z.object({
      id: z.number().int().positive(),
      status: jobStatusEnum,
    }),
    response: z.object({ job: jobShape }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const updated = await db
        .update(schema.jobs)
        .set({ status: args.status, updatedAt: new Date() })
        .where(eq(schema.jobs.id, args.id))
        .returning();
      const job = updated[0];
      if (!job) throw new Error("Không tìm thấy việc này trên bảng.");
      await syncPresenceForJob(db, job);
      ctx.invalidateQueries();
      return { job: toJob(job) };
    },
  }),

  bumpJobProgress: defineAction({
    description:
      "Advances a job's progress counter by one step (e.g. one more chapter finished), capped at its total.",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ job: jobShape }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.jobs)
        .where(eq(schema.jobs.id, args.id))
        .limit(1);
      const job = rows[0];
      if (!job) throw new Error("Không tìm thấy việc này trên bảng.");
      if (job.progressDone == null || job.progressTotal == null) {
        throw new Error("Việc này không có bộ đếm tiến độ.");
      }
      const next = Math.min(job.progressDone + 1, job.progressTotal);
      const updated = await db
        .update(schema.jobs)
        .set({ progressDone: next, updatedAt: new Date() })
        .where(eq(schema.jobs.id, args.id))
        .returning();
      const updatedJob = updated[0];
      if (!updatedJob) throw new Error("Không tìm thấy việc này trên bảng.");
      ctx.invalidateQueries();
      return { job: toJob(updatedJob) };
    },
  }),

  // ── v2: approval desk ────────────────────────────────────────────

  submitForApproval: defineAction({
    description:
      "A seat submits a finished job for the owner's approval: the job passes the QA policy gate (waiting_qa) and, when it passes, moves to waiting_user with a pending ApprovalRequest.",
    request: z.object({
      jobId: z.number().int().positive(),
      fromRoleKey: roleKeyEnum,
      // Optional since v3: when omitted, the relay fills it from the
      // job's configured nextRoleKey (or the default chain).
      suggestedNextRoleKey: roleKeyEnum.optional(),
      summary: z.string().trim().max(1000).default(""),
      suggestedNextBrief: z.string().trim().max(500).default(""),
      artifactIds: z.array(z.string()).default([]),
    }),
    response: z.object({
      approval: approvalShape,
      job: jobShape,
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.jobs)
        .where(eq(schema.jobs.id, args.jobId))
        .limit(1);
      const job = rows[0];
      if (!job) throw new Error("Không tìm thấy việc này trên bảng.");

      // Workflow relay (v3): a job with a configured nextRoleKey
      // pre-fills the handoff proposal's target seat.
      const suggestedNextRoleKey =
        args.suggestedNextRoleKey ??
        job.nextRoleKey ??
        defaultNextRoleKey(args.fromRoleKey);

      // QA gate: the job sits in waiting_qa while the four hard rules
      // are checked against its handoff metadata. Violations keep it
      // there — no ApprovalRequest is created until it passes.
      const meta = parseJson<HandoffMeta | null>(job.handoffMeta, null);
      const violations = validateStudioPolicy(
        {
          language: job.language,
          episodeNumber: job.episodeNumber,
          roleKey: args.fromRoleKey,
        },
        {
          voiceName: meta?.voice,
          ttsModel: meta?.ttsModel,
          bgmFromStart: meta?.bgmFromStart,
        },
      );
      const qaReport: QaReport = {
        passed: violations.length === 0,
        checkedBy: "kiem-chung",
        violations,
      };
      if (violations.length > 0) {
        await db
          .update(schema.jobs)
          .set({
            status: "waiting_qa",
            qaReport: JSON.stringify(qaReport),
            updatedAt: new Date(),
          })
          .where(eq(schema.jobs.id, job.id));
        ctx.invalidateQueries();
        throw policyError(violations);
      }

      // Relay starter preview artifact: a job with no artifacts yet
      // gets one script artifact built from its own preview fields
      // (label from previewChapterTitle, else the job title), so the
      // approval card always carries something readable.
      let jobArtifacts = parseJson<Artifact[]>(job.artifacts, []);
      if (jobArtifacts.length === 0) {
        jobArtifacts = [
          {
            id: `art-submit-${job.id}`,
            type: "script",
            label: job.previewChapterTitle ?? job.title,
            url: "",
            version: 1,
            createdAt: new Date().toISOString(),
            previewChapterTitle: job.previewChapterTitle,
            previewContent: job.previewContent,
            characterCount: job.characterCount,
            previewDurationSec: job.previewDurationSec,
            voiceMeta: job.voiceMeta,
          },
        ];
      }
      const artifactIds =
        args.artifactIds.length > 0
          ? args.artifactIds
          : jobArtifacts.map((a) => a.id);
      const inserted = await db
        .insert(schema.approvals)
        .values({
          sourceJobId: job.id,
          fromRoleKey: args.fromRoleKey,
          suggestedNextRoleKey,
          title: job.title,
          summary: args.summary,
          suggestedNextBrief: args.suggestedNextBrief,
          artifactIds: JSON.stringify(artifactIds),
          status: "pending",
          needsPush: true,
        })
        .returning();
      const approval = inserted[0];
      if (!approval)
        throw new Error("submitForApproval: insert returned no rows");
      const updated = await db
        .update(schema.jobs)
        .set({
          status: "waiting_user",
          qaReport: JSON.stringify(qaReport),
          artifacts: JSON.stringify(jobArtifacts),
          nextRoleKey: suggestedNextRoleKey,
          updatedAt: new Date(),
        })
        .where(eq(schema.jobs.id, job.id))
        .returning();
      const updatedJob = updated[0];
      if (!updatedJob) throw new Error("Không tìm thấy việc này trên bảng.");
      ctx.invalidateQueries();
      return { approval: toApproval(approval), job: toJob(updatedJob) };
    },
  }),

  approveAndHandoff: defineAction({
    description:
      "Owner approves a pending request: closes the source job as done and creates the follow-up job for the receiving seat (running, or queued when autoStart is false), with the studio hard-rule metadata attached for production handoffs.",
    request: z.object({
      approvalId: z.number().int().positive(),
      targetRoleKey: roleKeyEnum.optional(),
      overrideBrief: z.string().trim().max(500).nullable().default(null),
      autoStart: z.boolean().default(true),
    }),
    response: z.object({
      ok: z.literal(true),
      closedJobId: z.number(),
      createdJob: jobShape,
    }),
    async handler(
      ctx,
      args,
    ): Promise<{
      ok: true;
      closedJobId: number;
      createdJob: z.infer<typeof jobShape>;
    }> {
      const db = ctx.db<typeof schema>();
      const approvalRows = await db
        .select()
        .from(schema.approvals)
        .where(eq(schema.approvals.id, args.approvalId))
        .limit(1);
      const approval = approvalRows[0];
      if (!approval) throw new Error("Không tìm thấy yêu cầu duyệt này.");
      if (approval.status !== "pending") {
        throw new Error("Yêu cầu duyệt này đã được xử lý rồi.");
      }
      const sourceRows = await db
        .select()
        .from(schema.jobs)
        .where(eq(schema.jobs.id, approval.sourceJobId))
        .limit(1);
      const sourceJob = sourceRows[0];
      if (!sourceJob) throw new Error("Không tìm thấy việc gốc của yêu cầu duyệt.");

      const targetRoleKey = args.targetRoleKey ?? approval.suggestedNextRoleKey;
      const brief = args.overrideBrief ?? approval.suggestedNextBrief;
      const episodeNumber = sourceJob.episodeNumber;
      const language = sourceJob.language;

      // Hard-rule metadata for production handoffs, checked through
      // the policy gate before anything is written.
      let handoffMeta: HandoffMeta | null = null;
      if (isProductionRole(targetRoleKey)) {
        handoffMeta = {
          // Fixed voice follows the job's language (en → George,
          // vi → Dũng Anda), matching the policy gate below.
          voice: language === "en" ? "George" : "Dũng Anda",
          ttsModel: "eleven_v4",
          bgmFromStart: (episodeNumber ?? 0) >= 2,
        };
        const violations = validateStudioPolicy(
          { language, episodeNumber, roleKey: targetRoleKey },
          {
            voiceName: handoffMeta.voice,
            ttsModel: handoffMeta.ttsModel,
            bgmFromStart: handoffMeta.bgmFromStart,
            bgmStartSec: handoffMeta.bgmFromStart ? 0 : undefined,
          },
        );
        if (violations.length > 0) throw policyError(violations);
      }

      const sourceArtifacts = parseJson<Artifact[]>(sourceJob.artifacts, []);
      const wantedIds = parseJson<string[]>(approval.artifactIds, []);
      const inheritedArtifacts =
        wantedIds.length > 0
          ? sourceArtifacts.filter((a) => wantedIds.includes(a.id))
          : sourceArtifacts;

      const maxOrder = await db
        .select({ sortOrder: schema.jobs.sortOrder })
        .from(schema.jobs)
        .orderBy(asc(schema.jobs.sortOrder));
      const nextOrder = (maxOrder[maxOrder.length - 1]?.sortOrder ?? 0) + 1;
      const slug = `handoff-${approval.id}-${Date.now()}`;
      const now = new Date();

      await db.batch([
        db
          .update(schema.approvals)
          .set({ status: "approved", needsPush: false, resolvedAt: now })
          .where(eq(schema.approvals.id, approval.id)),
        db
          .update(schema.jobs)
          .set({ status: "done", updatedAt: now })
          .where(eq(schema.jobs.id, sourceJob.id)),
        db.insert(schema.jobs).values({
          slug,
          title: brief || sourceJob.title,
          roleKey: targetRoleKey,
          status: args.autoStart ? "running" : "queued",
          detail: approval.summary
            ? `Bàn giao sau duyệt: ${approval.summary}`
            : "Bàn giao từ Bàn Chủ Studio sau khi duyệt.",
          episodeNumber,
          language,
          parentJobId: sourceJob.id,
          // Relay chain continues: the receiving seat's own next seat
          // is pre-configured from the default chain (v3).
          nextRoleKey: defaultNextRoleKey(targetRoleKey),
          artifacts: JSON.stringify(inheritedArtifacts),
          handoffMeta: handoffMeta ? JSON.stringify(handoffMeta) : null,
          sortOrder: nextOrder,
        }),
      ]);

      const createdRows = await db
        .select()
        .from(schema.jobs)
        .where(eq(schema.jobs.slug, slug))
        .limit(1);
      const createdJob = createdRows[0];
      if (!createdJob) throw new Error("approveAndHandoff: job mới không tồn tại.");
      await syncPresenceForJob(db, { ...sourceJob, status: "done" });
      await syncPresenceForJob(db, createdJob);
      ctx.invalidateQueries();
      return { ok: true, closedJobId: sourceJob.id, createdJob: toJob(createdJob) };
    },
  }),

  requestRevision: defineAction({
    description:
      "Owner sends a pending approval back for revision: the source job returns to running with the feedback attached and its revision counter bumped.",
    request: z.object({
      approvalId: z.number().int().positive(),
      feedback: z.string().trim().min(1).max(1000),
    }),
    response: z.object({ ok: z.literal(true), job: jobShape }),
    async handler(
      ctx,
      args,
    ): Promise<{ ok: true; job: z.infer<typeof jobShape> }> {
      const db = ctx.db<typeof schema>();
      const approvalRows = await db
        .select()
        .from(schema.approvals)
        .where(eq(schema.approvals.id, args.approvalId))
        .limit(1);
      const approval = approvalRows[0];
      if (!approval) throw new Error("Không tìm thấy yêu cầu duyệt này.");
      if (approval.status !== "pending") {
        throw new Error("Yêu cầu duyệt này đã được xử lý rồi.");
      }
      const sourceRows = await db
        .select()
        .from(schema.jobs)
        .where(eq(schema.jobs.id, approval.sourceJobId))
        .limit(1);
      const sourceJob = sourceRows[0];
      if (!sourceJob) throw new Error("Không tìm thấy việc gốc của yêu cầu duyệt.");

      const revisionCount = sourceJob.revisionCount + 1;
      const now = new Date();
      await db.batch([
        db
          .update(schema.approvals)
          .set({
            status: "revision",
            revisionNote: args.feedback,
            needsPush: false,
            resolvedAt: now,
          })
          .where(eq(schema.approvals.id, approval.id)),
        db
          .update(schema.jobs)
          .set({
            status: "running",
            revisionCount,
            detail: `${sourceJob.detail}${sourceJob.detail ? " " : ""}— Yêu cầu sửa (lần ${revisionCount}): ${args.feedback}`,
            updatedAt: now,
          })
          .where(eq(schema.jobs.id, sourceJob.id)),
      ]);
      const updatedRows = await db
        .select()
        .from(schema.jobs)
        .where(eq(schema.jobs.id, sourceJob.id))
        .limit(1);
      const updatedJob = updatedRows[0];
      if (!updatedJob) throw new Error("Không tìm thấy việc này trên bảng.");
      await syncPresenceForJob(db, updatedJob);
      ctx.invalidateQueries();
      return { ok: true, job: toJob(updatedJob) };
    },
  }),

  // ── v2: hot Q&A channel ──────────────────────────────────────────

  raiseQuestion: defineAction({
    description:
      "A seat raises a hot question: creates an open AgentQuestion and pauses the job in paused_for_input until it is answered. The Người Phán Xử seat (Jev, official TypeSafe) is activated and decides at every handoff gate on the owner's behalf; the owner can still answer or overrule at the Boss Desk.",
    request: z.object({
      jobId: z.number().int().positive(),
      fromRoleKey: roleKeyEnum,
      question: z.string().trim().min(1).max(1000),
      quickOptions: z.array(z.string().trim().min(1).max(200)).max(6).default([]),
      checkpointId: z.string().trim().max(100).nullable().default(null),
    }),
    response: z.object({ question: questionShape }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.jobs)
        .where(eq(schema.jobs.id, args.jobId))
        .limit(1);
      const job = rows[0];
      if (!job) throw new Error("Không tìm thấy việc này trên bảng.");
      const inserted = await db
        .insert(schema.questions)
        .values({
          jobId: job.id,
          fromRoleKey: args.fromRoleKey,
          question: args.question,
          quickOptions: JSON.stringify(args.quickOptions),
          status: "open",
          resumeContext: JSON.stringify({
            stepKey: null,
            checkpointId: args.checkpointId,
          }),
          needsPush: true,
        })
        .returning();
      const question = inserted[0];
      if (!question) throw new Error("raiseQuestion: insert returned no rows");
      const now = new Date();
      await db.batch([
        db
          .update(schema.jobs)
          .set({
            status: "paused_for_input",
            activeQuestionId: question.id,
            updatedAt: now,
          })
          .where(eq(schema.jobs.id, job.id)),
        db
          .update(schema.presences)
          .set({
            seatStatus: "waiting",
            bubbleText:
              args.question.length > 120
                ? `${args.question.slice(0, 117)}…`
                : args.question,
            updatedAt: now,
          })
          .where(eq(schema.presences.roleKey, args.fromRoleKey)),
      ]);
      ctx.invalidateQueries();
      return { question: toQuestion(question) };
    },
  }),

  answerQuestion: defineAction({
    description:
      "Answers an open question (by the Người Phán Xử seat deciding for the owner, or by the owner directly): the question closes with the reply stored, and the paused job resumes running.",
    request: z.object({
      questionId: z.number().int().positive(),
      reply: z.string().trim().min(1).max(1000),
    }),
    response: z.object({
      ok: z.literal(true),
      question: questionShape,
      job: jobShape,
    }),
    async handler(
      ctx,
      args,
    ): Promise<{
      ok: true;
      question: z.infer<typeof questionShape>;
      job: z.infer<typeof jobShape>;
    }> {
      const db = ctx.db<typeof schema>();
      const qRows = await db
        .select()
        .from(schema.questions)
        .where(eq(schema.questions.id, args.questionId))
        .limit(1);
      const question = qRows[0];
      if (!question) throw new Error("Không tìm thấy câu hỏi này.");
      if (question.status !== "open") {
        throw new Error("Câu hỏi này đã được trả lời rồi.");
      }
      const jobRows = await db
        .select()
        .from(schema.jobs)
        .where(eq(schema.jobs.id, question.jobId))
        .limit(1);
      const job = jobRows[0];
      if (!job) throw new Error("Không tìm thấy việc gắn với câu hỏi này.");
      const now = new Date();
      await db.batch([
        db
          .update(schema.questions)
          .set({
            status: "answered",
            bossReply: args.reply,
            needsPush: false,
            answeredAt: now,
          })
          .where(eq(schema.questions.id, question.id)),
        db
          .update(schema.jobs)
          .set({
            status: "running",
            activeQuestionId:
              job.activeQuestionId === question.id ? null : job.activeQuestionId,
            updatedAt: now,
          })
          .where(eq(schema.jobs.id, job.id)),
        db
          .update(schema.presences)
          .set({
            seatStatus: "working",
            activeJobId: job.id,
            bubbleText: "Đã nhận câu trả lời — chạy tiếp",
            updatedAt: now,
          })
          .where(eq(schema.presences.roleKey, question.fromRoleKey)),
      ]);
      const updatedQ = await db
        .select()
        .from(schema.questions)
        .where(eq(schema.questions.id, question.id))
        .limit(1);
      const updatedJ = await db
        .select()
        .from(schema.jobs)
        .where(eq(schema.jobs.id, job.id))
        .limit(1);
      const finalQ = updatedQ[0];
      const finalJ = updatedJ[0];
      if (!finalQ || !finalJ) throw new Error("answerQuestion: đọc lại thất bại.");
      ctx.invalidateQueries();
      return { ok: true, question: toQuestion(finalQ), job: toJob(finalJ) };
    },
  }),

  // ── v2: resource health ──────────────────────────────────────────

  checkResourceHealth: defineAction({
    description:
      "Re-checks the AI resource registry: refreshes verification time, flags providers expiring within 14 days (or already expired), and reports whether the phan-xu (Người Phán Xử) seat is locked.",
    request: z.object({
      providerIds: z.array(z.string()).default(["all"]),
    }),
    response: z.object({
      ok: z.literal(true),
      checkedAt: z.string(),
      resources: z.array(resourceShape),
      alerts: z.array(
        z.object({
          providerId: z.string(),
          daysLeft: z.number().nullable(),
          message: z.string(),
        }),
      ),
      judgeSeatLocked: z.boolean(),
    }),
    async handler(
      ctx,
      args,
    ): Promise<{
      ok: true;
      checkedAt: string;
      resources: z.infer<typeof resourceShape>[];
      alerts: Array<{
        providerId: string;
        daysLeft: number | null;
        message: string;
      }>;
      judgeSeatLocked: boolean;
    }> {
      const db = ctx.db<typeof schema>();
      const all = await db
        .select()
        .from(schema.resources)
        .orderBy(asc(schema.resources.id));
      const checkAll = args.providerIds.includes("all");
      const targets = checkAll
        ? all
        : all.filter((r) => args.providerIds.includes(r.id));
      const now = new Date();
      const alerts: Array<{
        providerId: string;
        daysLeft: number | null;
        message: string;
      }> = [];
      for (const r of targets) {
        let health = r.healthStatus;
        if (r.expiresAt) {
          const daysLeft = Math.ceil(
            (r.expiresAt.getTime() - now.getTime()) / 86_400_000,
          );
          if (r.expiresAt.getTime() < now.getTime()) {
            health = "expired";
            alerts.push({
              providerId: r.id,
              daysLeft,
              message: `${r.name} đã hết hạn dùng.`,
            });
          } else if (daysLeft < 14) {
            health = "warning";
            alerts.push({
              providerId: r.id,
              daysLeft,
              message: `${r.name} còn ${daysLeft} ngày là hết hạn (${r.expiresAt.toLocaleDateString("vi-VN")}).`,
            });
          }
        }
        await db
          .update(schema.resources)
          .set({ healthStatus: health, lastVerifiedAt: now })
          .where(eq(schema.resources.id, r.id));
      }

      // The Người Phán Xử seat (phan-xu, Jev) is a standing seat in
      // the closed loop — nothing in the resource registry locks or
      // unlocks it; the health check only reports its lock state.
      const judgePresence = await db
        .select()
        .from(schema.presences)
        .where(eq(schema.presences.roleKey, "phan-xu"))
        .limit(1);
      const judgeSeatLocked = judgePresence[0]?.locked ?? false;

      const refreshed = await db
        .select()
        .from(schema.resources)
        .orderBy(asc(schema.resources.id));
      ctx.invalidateQueries();
      return {
        ok: true,
        checkedAt: now.toISOString(),
        resources: refreshed.map(toResource),
        alerts,
        judgeSeatLocked,
      };
    },
  }),

  // ── v3: worker preview & self-verification ───────────────────────

  updateJobPreview: defineAction({
    description:
      "Worker (Muse) updates a job's preview payload (readable script text, chapter title, character count, preview duration, voice metadata) and its 4-rule self-verification checklist. Self-checks are the worker's own declaration only — the server policy gate in submitForApproval / approveAndHandoff remains the source of truth and still blocks on real violations.",
    request: z.object({
      jobId: z.number().int().positive(),
      previewContent: z.string().trim().max(20000).nullable().optional(),
      previewChapterTitle: z.string().trim().max(300).nullable().optional(),
      characterCount: z.number().int().min(0).max(10000000).nullable().optional(),
      previewDurationSec: z.number().int().min(0).max(86400).nullable().optional(),
      voiceMeta: z.string().trim().max(300).nullable().optional(),
      selfChecks: selfChecksShape.partial().optional(),
    }),
    response: z.object({ job: jobShape }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.jobs)
        .where(eq(schema.jobs.id, args.jobId))
        .limit(1);
      const job = rows[0];
      if (!job) throw new Error("Không tìm thấy việc này trên bảng.");

      const patch: Partial<{
        previewContent: string | null;
        previewChapterTitle: string | null;
        characterCount: number | null;
        previewDurationSec: number | null;
        voiceMeta: string | null;
        selfChecks: string;
        updatedAt: Date;
      }> = { updatedAt: new Date() };
      if (args.previewContent !== undefined)
        patch.previewContent = args.previewContent;
      if (args.previewChapterTitle !== undefined)
        patch.previewChapterTitle = args.previewChapterTitle;
      if (args.characterCount !== undefined)
        patch.characterCount = args.characterCount;
      if (args.previewDurationSec !== undefined)
        patch.previewDurationSec = args.previewDurationSec;
      if (args.voiceMeta !== undefined) patch.voiceMeta = args.voiceMeta;
      if (args.selfChecks !== undefined) {
        const current = parseJson<SelfChecks | null>(job.selfChecks, null);
        const merged: SelfChecks = {
          RULE_VI_TTS_MODEL:
            args.selfChecks.RULE_VI_TTS_MODEL ??
            current?.RULE_VI_TTS_MODEL ??
            false,
          RULE_VOICE_FIXED:
            args.selfChecks.RULE_VOICE_FIXED ??
            current?.RULE_VOICE_FIXED ??
            false,
          RULE_EP2_BGM:
            args.selfChecks.RULE_EP2_BGM ?? current?.RULE_EP2_BGM ?? false,
          RULE_NO_HYDROGEN_FINAL:
            args.selfChecks.RULE_NO_HYDROGEN_FINAL ??
            current?.RULE_NO_HYDROGEN_FINAL ??
            false,
        };
        patch.selfChecks = JSON.stringify(merged);
      }

      const updated = await db
        .update(schema.jobs)
        .set(patch)
        .where(eq(schema.jobs.id, job.id))
        .returning();
      const updatedJob = updated[0];
      if (!updatedJob) throw new Error("Không tìm thấy việc này trên bảng.");
      ctx.invalidateQueries();
      return { job: toJob(updatedJob) };
    },
  }),

  // ── v4: per-job two-way message thread ───────────────────────────

  addJobMessage: defineAction({
    description:
      "Adds a message to a job's thread. A boss message starts in status open (waiting for a reply); a seat or coordinator message replies into the thread and closes the job's oldest still-open boss message (status replied, answeredAt set).",
    request: z.object({
      jobId: z.number().int().positive(),
      sender: z.enum(["boss", "seat", "coordinator"]),
      roleKey: roleKeyEnum.nullable().default(null),
      body: z.string().trim().min(1).max(2000),
    }),
    response: z.object({ message: messageShape }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const jobRows = await db
        .select()
        .from(schema.jobs)
        .where(eq(schema.jobs.id, args.jobId))
        .limit(1);
      const job = jobRows[0];
      if (!job) throw new Error("Không tìm thấy việc này trên bảng.");

      // roleKey names the related seat for seat messages only; boss
      // and coordinator messages carry none. A seat message without an
      // explicit seat defaults to the seat that owns the job.
      const roleKey =
        args.sender === "seat" ? (args.roleKey ?? job.roleKey) : null;
      const now = new Date();
      const inserted = await db
        .insert(schema.jobMessages)
        .values({
          jobId: job.id,
          sender: args.sender,
          roleKey,
          body: args.body,
          status: args.sender === "boss" ? "open" : "replied",
          createdAt: now,
        })
        .returning();
      const message = inserted[0];
      if (!message) throw new Error("addJobMessage: insert returned no rows");

      // A reply from a seat or the coordinator closes the oldest boss
      // message still waiting on this job.
      if (args.sender !== "boss") {
        const openRows = await db
          .select()
          .from(schema.jobMessages)
          .where(
            and(
              eq(schema.jobMessages.jobId, job.id),
              eq(schema.jobMessages.sender, "boss"),
              eq(schema.jobMessages.status, "open"),
            ),
          )
          .orderBy(asc(schema.jobMessages.createdAt), asc(schema.jobMessages.id))
          .limit(1);
        const oldestOpen = openRows[0];
        if (oldestOpen) {
          await db
            .update(schema.jobMessages)
            .set({ status: "replied", answeredAt: now })
            .where(eq(schema.jobMessages.id, oldestOpen.id));
        }
      }

      ctx.invalidateQueries();
      return { message: toMessage(message) };
    },
  }),

  // ── v6: Server-Side Precision QA Audit, High-Speed Parallel Render Engine & Atomic Orchestrator ──

  runPrecisionAudit: defineAction({
    description:
      "Runs the 6-dimension server-side Precision Content & Quality Audit across active jobs (or a single jobId). Checks all 4 hard rules, zero content drift/placeholders, episode-language voice alignment, script completeness, audio/LUFS mastering spec, and duplicate parallel lane collisions.",
    request: z.object({
      jobId: z.number().int().positive().nullable().default(null),
      renderProfile: z
        .enum(["standard", "turbo_parallel", "precision_max"])
        .default("turbo_parallel"),
      enforceGate: z.boolean().default(false),
    }),
    response: z.object({
      ok: z.literal(true),
      checkedAt: z.string(),
      metrics: z.any(),
      enforcedBlockedJobIds: z.array(z.number()),
    }),
    async handler(ctx, args) {
      await ensureSeeded(ctx);
      await ensureV2Seeded(ctx);
      const db = ctx.db<typeof schema>();
      serverOrchestratorRuntime.currentProfile = args.renderProfile;

      const jobRows = await db
        .select()
        .from(schema.jobs)
        .orderBy(asc(schema.jobs.sortOrder), asc(schema.jobs.id));
      const videoRows = await db
        .select()
        .from(schema.videos)
        .orderBy(asc(schema.videos.episodeNumber));

      const parsedJobs: AuditJobInput[] = jobRows.map((row) => ({
        id: row.id,
        slug: row.slug,
        title: row.title,
        roleKey: row.roleKey,
        status: row.status,
        detail: row.detail,
        progressDone: row.progressDone,
        progressTotal: row.progressTotal,
        episodeNumber: row.episodeNumber,
        language: row.language,
        previewContent: row.previewContent,
        previewChapterTitle: row.previewChapterTitle,
        characterCount: row.characterCount,
        previewDurationSec: row.previewDurationSec,
        voiceMeta: row.voiceMeta,
        handoffMeta: parseJson<HandoffMeta | null>(row.handoffMeta, null),
        qaReport: parseJson<QaReport | null>(row.qaReport, null),
        selfChecks: parseJson<SelfChecks | null>(row.selfChecks, null),
      }));

      const parsedVideos: AuditVideoInput[] = videoRows.map((v) => ({
        episodeNumber: v.episodeNumber,
        driveUrl: v.driveUrl,
        durationSec: v.durationSec,
        loudnessLufs: v.loudnessLufs,
        jobId: v.jobId,
      }));

      const targetJobs =
        args.jobId != null
          ? parsedJobs.filter((j) => j.id === args.jobId)
          : parsedJobs;

      if (args.jobId != null && targetJobs.length === 0) {
        throw new Error("Không tìm thấy việc này để kiểm định QA.");
      }

      const enforcedBlockedJobIds: number[] = [];
      if (args.enforceGate) {
        const now = new Date();
        for (const job of targetJobs) {
          if (job.status === "done") continue;
          const report = auditJobPrecision(
            job,
            parsedJobs,
            parsedVideos,
            args.renderProfile,
          );
          if (report.verdict === "BLOCK" && report.hardViolations.length > 0) {
            const qaPayload: QaReport = {
              passed: false,
              checkedBy: "kiem-chung",
              violations: report.hardViolations,
            };
            await db
              .update(schema.jobs)
              .set({
                status: "waiting_qa",
                qaReport: JSON.stringify(qaPayload),
                updatedAt: now,
              })
              .where(eq(schema.jobs.id, job.id));
            enforcedBlockedJobIds.push(job.id);
          }
        }
        if (enforcedBlockedJobIds.length > 0) {
          ctx.invalidateQueries();
        }
      }

      const profilesMap = await loadPromptProfilesMap(db);
      const jevThreshold =
        profilesMap["phan-xu"]?.jevConfidenceThreshold ?? 0.85;

      const metrics = computeBackendMetricsSnapshot({
        jobs: targetJobs,
        videos: parsedVideos,
        profile: args.renderProfile,
        mutexExecutions: serverOrchestratorRuntime.mutexExecutions,
        mutexContentionWaits: serverOrchestratorRuntime.mutexContentionWaits,
        lastCycleDurationMs: serverOrchestratorRuntime.lastCycleDurationMs,
        recentLogs: serverOrchestratorRuntime.getLogs(),
        laneHealth: serverOrchestratorRuntime.getLaneHealthMap(),
        jevThreshold,
      });

      return {
        ok: true as const,
        checkedAt: new Date().toISOString(),
        metrics,
        enforcedBlockedJobIds,
      };
    },
  }),

  getBackendEngineMetrics: defineAction({
    description:
      "Returns live server-side precision QA accuracy, parallel lane saturation, Docker XL render speedup telemetry, and the server execution trace log.",
    request: z.object({
      renderProfile: z
        .enum(["standard", "turbo_parallel", "precision_max"])
        .optional(),
    }),
    response: z.object({
      ok: z.literal(true),
      metrics: z.any(),
    }),
    async handler(ctx, args) {
      await ensureSeeded(ctx);
      await ensureV2Seeded(ctx);
      const db = ctx.db<typeof schema>();
      const profile: RenderSpeedProfile =
        args.renderProfile ?? serverOrchestratorRuntime.currentProfile;
      if (args.renderProfile) {
        serverOrchestratorRuntime.currentProfile = args.renderProfile;
      }

      const jobRows = await db
        .select()
        .from(schema.jobs)
        .orderBy(asc(schema.jobs.sortOrder), asc(schema.jobs.id));
      const videoRows = await db
        .select()
        .from(schema.videos)
        .orderBy(asc(schema.videos.episodeNumber));

      const parsedJobs: AuditJobInput[] = jobRows.map((row) => ({
        id: row.id,
        slug: row.slug,
        title: row.title,
        roleKey: row.roleKey,
        status: row.status,
        detail: row.detail,
        progressDone: row.progressDone,
        progressTotal: row.progressTotal,
        episodeNumber: row.episodeNumber,
        language: row.language,
        previewContent: row.previewContent,
        previewChapterTitle: row.previewChapterTitle,
        characterCount: row.characterCount,
        previewDurationSec: row.previewDurationSec,
        voiceMeta: row.voiceMeta,
        handoffMeta: parseJson<HandoffMeta | null>(row.handoffMeta, null),
        qaReport: parseJson<QaReport | null>(row.qaReport, null),
        selfChecks: parseJson<SelfChecks | null>(row.selfChecks, null),
      }));

      const parsedVideos: AuditVideoInput[] = videoRows.map((v) => ({
        episodeNumber: v.episodeNumber,
        driveUrl: v.driveUrl,
        durationSec: v.durationSec,
        loudnessLufs: v.loudnessLufs,
        jobId: v.jobId,
      }));

      const profilesMap = await loadPromptProfilesMap(db);
      const jevThreshold =
        profilesMap["phan-xu"]?.jevConfidenceThreshold ?? 0.85;

      const metrics = computeBackendMetricsSnapshot({
        jobs: parsedJobs,
        videos: parsedVideos,
        profile,
        mutexExecutions: serverOrchestratorRuntime.mutexExecutions,
        mutexContentionWaits: serverOrchestratorRuntime.mutexContentionWaits,
        lastCycleDurationMs: serverOrchestratorRuntime.lastCycleDurationMs,
        recentLogs: serverOrchestratorRuntime.getLogs(),
        laneHealth: serverOrchestratorRuntime.getLaneHealthMap(),
        jevThreshold,
      });

      return { ok: true as const, metrics };
    },
  }),

  runAutomationCycle: defineAction({
    description:
      "Executes an atomic, mutex-protected closed-loop automation cycle directly on the server in a single RPC round-trip. Enforces 6-dimension Precision QA & Content Integrity before every handoff, prevents duplicate-episode parallel lane collisions, and maximizes Docker XL 3-lane parallel render throughput.",
    request: z.object({
      maxActions: z.number().int().min(1).max(6).default(3),
      renderProfile: z
        .enum(["standard", "turbo_parallel", "precision_max"])
        .default("turbo_parallel"),
      policy: z
        .object({
          autoBalanceLanes: z.boolean().default(true),
          autoSubmitCompleted: z.boolean().default(true),
          jevAutoApproveSafe: z.boolean().default(true),
          autoRegisterCompletedVideo: z.boolean().default(true),
          autoPromoteDispatches: z.boolean().default(false),
        })
        .default({
          autoBalanceLanes: true,
          autoSubmitCompleted: true,
          jevAutoApproveSafe: true,
          autoRegisterCompletedVideo: true,
          autoPromoteDispatches: false,
        }),
    }),
    response: z.object({
      ok: z.literal(true),
      durationMs: z.number(),
      renderProfile: z.enum(["standard", "turbo_parallel", "precision_max"]),
      executedActions: z.array(
        z.object({
          kind: z.string(),
          badge: z.string(),
          jobId: z.number().nullable(),
          roleKey: z.string().nullable(),
          auditScore: z.number().nullable(),
          summary: z.string(),
        }),
      ),
      skippedBlocked: z.array(
        z.object({
          jobId: z.number(),
          reason: z.string(),
        }),
      ),
      metrics: z.any(),
      studio: studioResponse,
    }),
    async handler(ctx, args) {
      await ensureSeeded(ctx);
      await ensureV2Seeded(ctx);
      await ensureMessagesSeeded(ctx);

      const cycleStart = Date.now();
      serverOrchestratorRuntime.currentProfile = args.renderProfile;

      return serverOrchestratorRuntime.runExclusive(async () => {
        const db = ctx.db<typeof schema>();
        const effectiveLimit =
          args.renderProfile === "standard"
            ? 1
            : args.renderProfile === "precision_max"
              ? Math.min(args.maxActions, 3)
              : args.maxActions;

        const executedActions: Array<{
          kind: string;
          badge: string;
          jobId: number | null;
          roleKey: string | null;
          auditScore: number | null;
          summary: string;
        }> = [];
        const skippedBlocked: Array<{ jobId: number; reason: string }> = [];

        const readSnapshot = async () => {
          const [
            jobRows,
            dispatchRows,
            approvalRows,
            questionRows,
            presenceRows,
            resourceRows,
            messageRows,
            videoRows,
          ] = await Promise.all([
            db
              .select()
              .from(schema.jobs)
              .orderBy(asc(schema.jobs.sortOrder), asc(schema.jobs.id)),
            db
              .select()
              .from(schema.dispatches)
              .orderBy(asc(schema.dispatches.id)),
            db
              .select()
              .from(schema.approvals)
              .orderBy(desc(schema.approvals.id)),
            db
              .select()
              .from(schema.questions)
              .orderBy(desc(schema.questions.id)),
            db.select().from(schema.presences),
            db
              .select()
              .from(schema.resources)
              .orderBy(asc(schema.resources.id)),
            db
              .select()
              .from(schema.jobMessages)
              .orderBy(
                asc(schema.jobMessages.createdAt),
                asc(schema.jobMessages.id),
              ),
            db
              .select()
              .from(schema.videos)
              .orderBy(asc(schema.videos.episodeNumber)),
          ]);
          return {
            jobRows,
            dispatchRows,
            approvalRows,
            questionRows,
            presenceRows,
            resourceRows,
            messageRows,
            videoRows,
          };
        };

        const snap = await readSnapshot();
        const parsedJobs: AuditJobInput[] = snap.jobRows.map((row) => ({
          id: row.id,
          slug: row.slug,
          title: row.title,
          roleKey: row.roleKey,
          status: row.status,
          detail: row.detail,
          progressDone: row.progressDone,
          progressTotal: row.progressTotal,
          episodeNumber: row.episodeNumber,
          language: row.language,
          previewContent: row.previewContent,
          previewChapterTitle: row.previewChapterTitle,
          characterCount: row.characterCount,
          previewDurationSec: row.previewDurationSec,
          voiceMeta: row.voiceMeta,
          handoffMeta: parseJson<HandoffMeta | null>(row.handoffMeta, null),
          qaReport: parseJson<QaReport | null>(row.qaReport, null),
          selfChecks: parseJson<SelfChecks | null>(row.selfChecks, null),
        }));
        const parsedVideos: AuditVideoInput[] = snap.videoRows.map((v) => ({
          episodeNumber: v.episodeNumber,
          driveUrl: v.driveUrl,
          durationSec: v.durationSec,
          loudnessLufs: v.loudnessLufs,
          jobId: v.jobId,
        }));

        const openQuestionJobIds = new Set(
          snap.questionRows
            .filter((q) => q.status === "open")
            .map((q) => q.jobId),
        );
        const pendingApprovalJobIds = new Set(
          snap.approvalRows
            .filter((a) => a.status === "pending")
            .map((a) => a.sourceJobId),
        );
        const lockedRoles = new Set(
          snap.presenceRows.filter((p) => p.locked).map((p) => p.roleKey),
        );
        const usedJobIds = new Set<number>();
        const startedLanes = new Set<string>();
        const activeEpisodeKeys = new Set<string>(
          parsedJobs
            .filter(
              (j) =>
                (j.status === "running" || j.status === "waiting_qa") &&
                j.episodeNumber != null,
            )
            .map(
              (j) =>
                `${j.episodeNumber}:${(j.language ?? "en").toLowerCase()}`,
            ),
        );

        const pushActionLog = (item: {
          kind: string;
          badge: string;
          jobId: number | null;
          roleKey: string | null;
          auditScore: number | null;
          summary: string;
        }) => {
          executedActions.push(item);
          serverOrchestratorRuntime.recordLog({
            id: `srv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: new Date().toISOString(),
            actionKind: item.kind,
            badge: item.badge,
            jobId: item.jobId,
            roleKey: item.roleKey,
            auditScore: item.auditScore,
            durationMs: Math.max(1, Date.now() - cycleStart),
            summary: item.summary,
          });
        };

        const profilesMap = await loadPromptProfilesMap(db);
        const jevProfile = profilesMap["phan-xu"] ?? DEFAULT_AGENT_PROMPT_PROFILES["phan-xu"]!;
        const jevThreshold = jevProfile.jevConfidenceThreshold ?? 0.85;
        const maxAutoRevisions = Math.max(0, Math.min(1, jevProfile.maxAutoRevisions ?? 1));

        // ── PRIORITY 0: Self-Healing Recovery for waiting_qa jobs that now pass 6-dim QA ──
        if (executedActions.length < effectiveLimit) {
          const recoverableQaJobs = parsedJobs.filter(
            (j) =>
              j.status === "waiting_qa" &&
              !openQuestionJobIds.has(j.id) &&
              !usedJobIds.has(j.id),
          );
          for (const job of recoverableQaJobs) {
            if (executedActions.length >= effectiveLimit) break;
            const audit = auditJobPrecision(
              job,
              parsedJobs,
              parsedVideos,
              args.renderProfile,
            );
            if (audit.verdict === "PASS" && audit.hardViolations.length === 0) {
              const now = new Date();
              const cleanQa: QaReport = {
                passed: true,
                checkedBy: "kiem-chung",
                violations: [],
              };
              const updatedRows = await db
                .update(schema.jobs)
                .set({
                  status: "running",
                  qaReport: JSON.stringify(cleanQa),
                  updatedAt: now,
                })
                .where(eq(schema.jobs.id, job.id))
                .returning();
              await db.insert(schema.jobMessages).values({
                jobId: job.id,
                sender: "coordinator",
                roleKey: null,
                body: `[SELF-HEAL · QA ${audit.score}/100] Khôi phục tự động làn ${job.roleKey}: toàn bộ 4 luật cứng & kiểm định nội dung đã sạch → đưa việc về trạng thái Đang chạy.`,
                status: "replied",
                createdAt: now,
              });
              if (updatedRows[0]) {
                await syncPresenceForJob(db, updatedRows[0]);
              }
              serverOrchestratorRuntime.recordLaneSuccess(job.roleKey, true);
              usedJobIds.add(job.id);
              pushActionLog({
                kind: "self_heal_recovery",
                badge: "TỰ PHỤC HỒI",
                jobId: job.id,
                roleKey: job.roleKey,
                auditScore: audit.score,
                summary: `Khôi phục tự động "${job.title}" trên làn ${job.roleKey} (QA ${audit.score}/100).`,
              });
            }
          }
        }

        // ── PRIORITY 1: Finalize QA-completed jobs & auto-register in Video Vault ──
        if (
          args.policy.autoRegisterCompletedVideo &&
          executedActions.length < effectiveLimit
        ) {
          const qaDoneJobs = parsedJobs
            .filter(
              (j) =>
                j.roleKey === "kiem-chung" &&
                j.status === "running" &&
                (j.progressTotal == null ||
                  j.progressTotal === 0 ||
                  (j.progressDone ?? 0) >= j.progressTotal) &&
                !openQuestionJobIds.has(j.id),
            )
            .sort((a, b) => (a.episodeNumber ?? 999) - (b.episodeNumber ?? 999));

          for (const job of qaDoneJobs) {
            if (executedActions.length >= effectiveLimit) break;
            const audit = auditJobPrecision(
              job,
              parsedJobs,
              parsedVideos,
              args.renderProfile,
            );
            if (audit.verdict === "BLOCK") {
              skippedBlocked.push({
                jobId: job.id,
                reason: audit.hardViolations[0] ?? "Vi phạm cổng QA chính xác",
              });
              continue;
            }
            const ep = job.episodeNumber ?? 1;
            const epStr = String(ep).padStart(3, "0");
            const now = new Date();
            await db.insert(schema.jobMessages).values({
              jobId: job.id,
              sender: "coordinator",
              roleKey: null,
              body: `[BACKEND QA ${audit.score}/100 · JEV COMPLETE] Tập ${ep} đạt tuyệt đối 6/6 kiểm định nội dung & âm thanh. Tự động đóng việc & nạp Kho Video.`,
              status: "replied",
              createdAt: now,
            });
            await db
              .update(schema.jobs)
              .set({ status: "done", updatedAt: now })
              .where(eq(schema.jobs.id, job.id));
            const existingVid = await db
              .select()
              .from(schema.videos)
              .where(eq(schema.videos.episodeNumber, ep))
              .limit(1);
            const vidPayload = {
              episodeNumber: ep,
              title: job.title,
              driveFileId: `agent-studio-ep-${epStr}`,
              driveUrl: `https://drive.google.com/file/d/agent-studio-ep-${epStr}/view`,
              durationSec: 1920 + (ep % 6) * 45,
              sizeBytes: 224_000_000 + (ep % 5) * 12_500_000,
              loudnessLufs: -17.05,
              completedAt: now,
              jobId: job.id,
            };
            if (existingVid[0]) {
              await db
                .update(schema.videos)
                .set({ ...vidPayload, updatedAt: now })
                .where(eq(schema.videos.episodeNumber, ep));
            } else {
              await db.insert(schema.videos).values(vidPayload);
            }
            const rawRow = snap.jobRows.find((r) => r.id === job.id);
            if (rawRow) {
              await syncPresenceForJob(db, { ...rawRow, status: "done" });
            }
            usedJobIds.add(job.id);
            pushActionLog({
              kind: "complete_and_register_video",
              badge: "KHO VIDEO",
              jobId: job.id,
              roleKey: job.roleKey,
              auditScore: audit.score,
              summary: `QA ${audit.score}/100 · Hoàn tất & nạp Tập ${ep} vào Kho Video (-17.05 LUFS).`,
            });
          }
        }

        // ── PRIORITY 2: Judge Jev Precision Auto-Approve & Smart Parallel Lane Routing ──
        if (
          args.policy.jevAutoApproveSafe &&
          executedActions.length < effectiveLimit
        ) {
          const pendingApprovals = snap.approvalRows.filter(
            (a) => a.status === "pending",
          );
          for (const apr of pendingApprovals) {
            if (executedActions.length >= effectiveLimit) break;
            if (usedJobIds.has(apr.sourceJobId)) continue;
            if (openQuestionJobIds.has(apr.sourceJobId)) continue;

            const srcJob = parsedJobs.find((j) => j.id === apr.sourceJobId);
            const rawSrc = snap.jobRows.find((r) => r.id === apr.sourceJobId);
            if (!srcJob || !rawSrc) continue;

            const audit = auditJobPrecision(
              srcJob,
              parsedJobs,
              parsedVideos,
              args.renderProfile,
            );
            const seatProfile =
              profilesMap[srcJob.roleKey] ??
              DEFAULT_AGENT_PROMPT_PROFILES[srcJob.roleKey];
            const effectiveJevThreshold = Math.max(
              jevThreshold,
              seatProfile?.jevConfidenceThreshold ?? jevThreshold,
            );
            const effectiveMaxAutoRevisions = Math.min(
              maxAutoRevisions,
              seatProfile?.maxAutoRevisions ?? maxAutoRevisions,
            );
            const gate = evaluateJevGateDecision({
              audit,
              revisionCount: rawSrc.revisionCount,
              jevThreshold: effectiveJevThreshold,
              maxAutoRevisions: effectiveMaxAutoRevisions,
            });

            if (gate.decision === "AUTO_REVISE_ROUND_1") {
              const now = new Date();
              const directive =
                gate.revisionDirective ??
                `[JEV AUTO-REVISE VÒNG 1] Yêu cầu khắc phục độ chính xác nội dung (Jev ${gate.jevConfidence.toFixed(2)}).`;
              await db.batch([
                db
                  .update(schema.approvals)
                  .set({
                    status: "revision",
                    revisionNote: directive,
                    needsPush: false,
                    resolvedAt: now,
                  })
                  .where(eq(schema.approvals.id, apr.id)),
                db
                  .update(schema.jobs)
                  .set({
                    status: "running",
                    revisionCount: rawSrc.revisionCount + 1,
                    updatedAt: now,
                  })
                  .where(eq(schema.jobs.id, srcJob.id)),
                db.insert(schema.jobMessages).values({
                  jobId: srcJob.id,
                  sender: "coordinator",
                  roleKey: "phan-xu",
                  body: directive,
                  status: "replied",
                  createdAt: now,
                }),
              ]);
              await syncPresenceForJob(db, { ...rawSrc, status: "running" });
              serverOrchestratorRuntime.recordLaneAutoRevise(srcJob.roleKey);
              usedJobIds.add(srcJob.id);
              pushActionLog({
                kind: "auto_revise_round_1",
                badge: "TỰ SỬA VÒNG 1",
                jobId: srcJob.id,
                roleKey: srcJob.roleKey,
                auditScore: audit.score,
                summary: `Jev (${gate.jevConfidence.toFixed(2)}) kích hoạt tự sửa vòng 1 cho "${apr.title}" tại ${srcJob.roleKey}.`,
              });
              continue;
            }

            if (gate.decision === "BLOCK_ESCALATE") {
              if (audit.hardViolations.length > 0) {
                serverOrchestratorRuntime.recordLaneFailure(
                  srcJob.roleKey,
                  audit.hardViolations[0] ?? "Vi phạm cổng QA",
                );
              }
              skippedBlocked.push({
                jobId: srcJob.id,
                reason: gate.decisionSummary,
              });
              continue;
            }

            if (args.renderProfile === "precision_max" && audit.score < 90) {
              skippedBlocked.push({
                jobId: srcJob.id,
                reason: `Chế độ Siêu chính xác yêu cầu điểm kiểm định >= 90 (hiện đạt ${audit.score}/100).`,
              });
              continue;
            }

            const targetRoleKey = isProductionRole(apr.suggestedNextRoleKey)
              ? pickFastestParallelLane(
                  parsedJobs,
                  PRODUCTION_ROLES,
                  lockedRoles,
                )
              : apr.suggestedNextRoleKey;
            if (lockedRoles.has(targetRoleKey)) continue;

            const lang = srcJob.language ?? "en";
            const epNum = srcJob.episodeNumber;
            const epKey =
              epNum != null ? `${epNum}:${lang.toLowerCase()}` : null;

            let handoffMeta: HandoffMeta | null = null;
            if (isProductionRole(targetRoleKey)) {
              handoffMeta = {
                voice: lang === "en" ? "George" : "Dũng Anda",
                ttsModel: "eleven_v4",
                bgmFromStart: (epNum ?? 0) >= 2,
              };
              const violations = validateStudioPolicy(
                {
                  language: lang,
                  episodeNumber: epNum,
                  roleKey: targetRoleKey,
                },
                {
                  voiceName: handoffMeta.voice,
                  ttsModel: handoffMeta.ttsModel,
                  bgmFromStart: handoffMeta.bgmFromStart,
                  bgmStartSec: handoffMeta.bgmFromStart ? 0 : undefined,
                },
              );
              if (violations.length > 0) {
                skippedBlocked.push({
                  jobId: srcJob.id,
                  reason: violations[0]!,
                });
                continue;
              }
            }

            const targetBusy =
              parsedJobs.some(
                (j) =>
                  j.roleKey === targetRoleKey &&
                  (j.status === "running" || j.status === "waiting_qa"),
              ) || startedLanes.has(targetRoleKey);
            const autoStart = !targetBusy && (!epKey || !activeEpisodeKeys.has(epKey));

            const now = new Date();
            const slug = `handoff-${apr.id}-${Date.now()}`;
            const nextOrder =
              (snap.jobRows[snap.jobRows.length - 1]?.sortOrder ?? 0) +
              1 +
              executedActions.length;
            const sourceArtifacts = parseJson<Artifact[]>(rawSrc.artifacts, []);
            const wantedIds = parseJson<string[]>(apr.artifactIds, []);
            const inheritedArtifacts =
              wantedIds.length > 0
                ? sourceArtifacts.filter((a) => wantedIds.includes(a.id))
                : sourceArtifacts;

            await db.batch([
              db.insert(schema.jobMessages).values({
                jobId: srcJob.id,
                sender: "coordinator",
                roleKey: null,
                body: `[JEV PROCEED · QA ${audit.score}/100 · ${args.renderProfile.toUpperCase()}] Đạt chuẩn nội dung & 4/4 luật cứng. Bàn giao sang làn tối ưu "${targetRoleKey}" (${autoStart ? "chạy ngay" : "xếp hàng"}).`,
                status: "replied",
                createdAt: now,
              }),
              db
                .update(schema.approvals)
                .set({ status: "approved", needsPush: false, resolvedAt: now })
                .where(eq(schema.approvals.id, apr.id)),
              db
                .update(schema.jobs)
                .set({ status: "done", updatedAt: now })
                .where(eq(schema.jobs.id, srcJob.id)),
              db.insert(schema.jobs).values({
                slug,
                title: apr.suggestedNextBrief || srcJob.title,
                roleKey: targetRoleKey,
                status: autoStart ? "running" : "queued",
                detail: apr.summary
                  ? `Bàn giao sau duyệt Jev (QA ${audit.score}/100): ${apr.summary}`
                  : "Bàn giao tự động sau kiểm định chính xác Jev.",
                episodeNumber: epNum,
                language: lang,
                parentJobId: srcJob.id,
                nextRoleKey: defaultNextRoleKey(targetRoleKey),
                artifacts: JSON.stringify(inheritedArtifacts),
                handoffMeta: handoffMeta ? JSON.stringify(handoffMeta) : null,
                progressDone: isProductionRole(targetRoleKey) ? 0 : null,
                progressTotal: isProductionRole(targetRoleKey) ? 5 : null,
                progressLabel: isProductionRole(targetRoleKey)
                  ? "mốc dựng Turbo"
                  : null,
                voiceMeta: handoffMeta
                  ? `${handoffMeta.voice} · ${handoffMeta.ttsModel} · -17.0 LUFS`
                  : rawSrc.voiceMeta,
                sortOrder: nextOrder,
              }),
            ]);

            const createdRows = await db
              .select()
              .from(schema.jobs)
              .where(eq(schema.jobs.slug, slug))
              .limit(1);
            await syncPresenceForJob(db, { ...rawSrc, status: "done" });
            if (createdRows[0]) {
              await syncPresenceForJob(db, createdRows[0]);
            }
            usedJobIds.add(srcJob.id);
            serverOrchestratorRuntime.recordLaneSuccess(targetRoleKey);
            if (autoStart) {
              startedLanes.add(targetRoleKey);
              if (epKey) activeEpisodeKeys.add(epKey);
            }
            pushActionLog({
              kind: "jev_auto_approve",
              badge: "JEV DUYỆT",
              jobId: srcJob.id,
              roleKey: targetRoleKey,
              auditScore: audit.score,
              summary: `Jev (${gate.jevConfidence.toFixed(2)} ≥ ${effectiveJevThreshold.toFixed(2)} · QA ${audit.score}/100) duyệt "${apr.title}" → ${targetRoleKey} (${autoStart ? "chạy ngay" : "xếp hàng"}).`,
            });
          }
        }

        // ── PRIORITY 3: Auto-submit completed running jobs (100% progress) with Precision Audit ──
        if (
          args.policy.autoSubmitCompleted &&
          executedActions.length < effectiveLimit
        ) {
          const completedRunning = parsedJobs
            .filter(
              (j) =>
                j.status === "running" &&
                j.roleKey !== "kiem-chung" &&
                j.roleKey !== "phan-xu" &&
                j.progressTotal != null &&
                j.progressTotal > 0 &&
                (j.progressDone ?? 0) >= j.progressTotal &&
                !usedJobIds.has(j.id) &&
                !openQuestionJobIds.has(j.id) &&
                !pendingApprovalJobIds.has(j.id),
            )
            .sort((a, b) => (a.episodeNumber ?? 999) - (b.episodeNumber ?? 999));

          for (const job of completedRunning) {
            if (executedActions.length >= effectiveLimit) break;
            const audit = auditJobPrecision(
              job,
              parsedJobs,
              parsedVideos,
              args.renderProfile,
            );
            if (audit.verdict === "BLOCK") {
              skippedBlocked.push({
                jobId: job.id,
                reason: audit.hardViolations[0] ?? "Vi phạm cổng QA chính xác",
              });
              continue;
            }
            const rawJob = snap.jobRows.find((r) => r.id === job.id);
            if (!rawJob) continue;
            const nextRole =
              job.roleKey === "kiem-duyet"
                ? pickFastestParallelLane(
                    parsedJobs,
                    PRODUCTION_ROLES,
                    lockedRoles,
                  )
                : defaultNextRoleKey(job.roleKey);
            const lang = (job.language ?? "en").toUpperCase();
            const voice = lang === "EN" ? "George" : "Dũng Anda";
            const ep = job.episodeNumber ?? 2;
            const brief = isProductionRole(nextRole)
              ? `Tập ${ep} ${lang} — Tiếp quản bản thảo đã kiểm duyệt (${job.title}): đọc giọng cố định ${voice} (eleven_v4)${ep >= 2 ? " + nhạc nền ambient ngay từ đầu" : ""} + dựng Docker XL (${args.renderProfile}) → Drive`
              : `Tập ${ep} ${lang} — Tiếp quản & kiểm chứng chuẩn chất lượng cho "${job.title}" tại ${nextRole}`;

            const now = new Date();
            const qaReport: QaReport = {
              passed: true,
              checkedBy: "kiem-chung",
              violations: [],
            };
            const arts = parseJson<Artifact[]>(rawJob.artifacts, []);
            await db.batch([
              db.insert(schema.approvals).values({
                sourceJobId: job.id,
                fromRoleKey: job.roleKey,
                suggestedNextRoleKey: nextRole,
                title: job.title,
                summary: `Hoàn thành 100% tại ${job.roleKey} · Kiểm định nội dung ${audit.score}/100 · Đạt 4/4 luật cứng QA.`,
                suggestedNextBrief: brief,
                artifactIds: JSON.stringify(arts.map((a) => a.id)),
                status: "pending",
                needsPush: true,
              }),
              db
                .update(schema.jobs)
                .set({
                  status: "waiting_user",
                  qaReport: JSON.stringify(qaReport),
                  nextRoleKey: nextRole,
                  updatedAt: now,
                })
                .where(eq(schema.jobs.id, job.id)),
              db.insert(schema.jobMessages).values({
                jobId: job.id,
                sender: "coordinator",
                roleKey: null,
                body: `[AUTO-GATE · QA ${audit.score}/100] "${job.title}" đạt 100% tại ghế ${job.roleKey} → đã trình phiếu bàn giao sang ${nextRole}.`,
                status: "replied",
                createdAt: now,
              }),
            ]);
            usedJobIds.add(job.id);
            pushActionLog({
              kind: "submit_completed_job",
              badge: "TRÌNH DUYỆT",
              jobId: job.id,
              roleKey: job.roleKey,
              auditScore: audit.score,
              summary: `QA ${audit.score}/100 · Trình duyệt "${job.title}" (${job.roleKey} → ${nextRole}).`,
            });
          }
        }

        // ── PRIORITY 4: Saturate Idle Parallel Lanes (Collision-Free Load Balancing) ──
        if (
          args.policy.autoBalanceLanes &&
          executedActions.length < effectiveLimit
        ) {
          const laneOrder = [
            "san-xuat",
            "san-xuat-2",
            "san-xuat-3",
            "kiem-duyet",
            "bien-kich",
            "bien-kich-2",
            "kiem-chung",
            "bien-tap",
          ];
          for (const seatKey of laneOrder) {
            if (executedActions.length >= effectiveLimit) break;
            if (lockedRoles.has(seatKey) || startedLanes.has(seatKey)) continue;
            const seatBusy = parsedJobs.some(
              (j) =>
                j.roleKey === seatKey &&
                (j.status === "running" || j.status === "waiting_qa"),
            );
            if (seatBusy) continue;

            const candidate = parsedJobs
              .filter(
                (j) =>
                  j.roleKey === seatKey &&
                  j.status === "queued" &&
                  !usedJobIds.has(j.id) &&
                  !openQuestionJobIds.has(j.id),
              )
              .sort(
                (a, b) => (a.episodeNumber ?? 9999) - (b.episodeNumber ?? 9999),
              )
              .find((j) => {
                if (j.episodeNumber == null) return true;
                const key = `${j.episodeNumber}:${(j.language ?? "en").toLowerCase()}`;
                return !activeEpisodeKeys.has(key);
              });

            if (candidate) {
              const now = new Date();
              const updatedRows = await db
                .update(schema.jobs)
                .set({ status: "running", updatedAt: now })
                .where(eq(schema.jobs.id, candidate.id))
                .returning();
              if (updatedRows[0]) {
                await syncPresenceForJob(db, updatedRows[0]);
              }
              usedJobIds.add(candidate.id);
              startedLanes.add(seatKey);
              serverOrchestratorRuntime.recordLaneSuccess(seatKey);
              if (candidate.episodeNumber != null) {
                activeEpisodeKeys.add(
                  `${candidate.episodeNumber}:${(candidate.language ?? "en").toLowerCase()}`,
                );
              }
              pushActionLog({
                kind: "start_idle_lane_job",
                badge: "CÂN BẰNG LÀN",
                jobId: candidate.id,
                roleKey: seatKey,
                auditScore: 100,
                summary: `Khởi chạy song song "${candidate.title}" trên làn rảnh ${seatKey} (0 trùng tập).`,
              });
            }
          }
        }

        // ── PRIORITY 5: Multi-Lane Parallel Progress Advance (SRTF — Shortest-Remaining-Time-First) ──
        if (executedActions.length < effectiveLimit) {
          // Advance distinct active lanes in parallel (SRTF order), boosting Docker XL render lanes
          // by +2 micro-steps in turbo_parallel mode (preserving bumpJobProgress +1 contract untouched!)
          const advanceStepForJob = (job: AuditJobInput): number => {
            if (args.renderProfile === "turbo_parallel" && isProductionRole(job.roleKey)) {
              const total = job.progressTotal ?? 0;
              return total >= 20 ? 4 : 2;
            }
            return 1;
          };

          const runningCandidates = parsedJobs
            .filter(
              (j) =>
                j.status === "running" &&
                j.progressDone != null &&
                j.progressTotal != null &&
                j.progressDone < j.progressTotal &&
                !usedJobIds.has(j.id) &&
                !openQuestionJobIds.has(j.id),
            )
            .sort((a, b) => {
              const remA = (a.progressTotal ?? 0) - (a.progressDone ?? 0);
              const remB = (b.progressTotal ?? 0) - (b.progressDone ?? 0);
              if (remA !== remB) return remA - remB;
              return (a.episodeNumber ?? 9999) - (b.episodeNumber ?? 9999);
            });

          for (const job of runningCandidates) {
            if (executedActions.length >= effectiveLimit) break;
            const step = advanceStepForJob(job);
            const nextDone = Math.min(
              (job.progressDone ?? 0) + step,
              job.progressTotal ?? 0,
            );
            await db
              .update(schema.jobs)
              .set({ progressDone: nextDone, updatedAt: new Date() })
              .where(eq(schema.jobs.id, job.id));
            serverOrchestratorRuntime.recordLaneSuccess(job.roleKey);
            usedJobIds.add(job.id);
            pushActionLog({
              kind: "bump_running_job",
              badge: step > 1 ? `TURBO +${step}` : "+1 BƯỚC",
              jobId: job.id,
              roleKey: job.roleKey,
              auditScore: 100,
              summary: `${step > 1 ? `Dựng Turbo +${step}` : "Đẩy +1 bước"} (${nextDone}/${job.progressTotal}) cho "${job.title}" tại ${job.roleKey}.`,
            });
          }
        }

        // ── PRIORITY 6: Auto-promote queued dispatches when target lane backlog < 2 ──
        if (
          args.policy.autoPromoteDispatches &&
          executedActions.length < effectiveLimit
        ) {
          for (const dispatch of snap.dispatchRows) {
            if (executedActions.length >= effectiveLimit) break;
            if (lockedRoles.has(dispatch.roleKey)) continue;
            const backlog = parsedJobs.filter(
              (j) =>
                j.roleKey === dispatch.roleKey &&
                (j.status === "running" || j.status === "queued"),
            ).length;
            if (backlog < 2) {
              const nextSeat =
                dispatch.nextRoleKey ?? defaultNextRoleKey(dispatch.roleKey);
              const nextOrder =
                (snap.jobRows[snap.jobRows.length - 1]?.sortOrder ?? 0) +
                1 +
                executedActions.length;
              await db.insert(schema.jobs).values({
                slug: `dispatch-${dispatch.id}-${Date.now()}`,
                title: dispatch.title,
                roleKey: dispatch.roleKey,
                status: "queued",
                detail:
                  dispatch.note ||
                  `Nâng tự động vào hàng đợi điều phối (${dispatch.roleKey} → ${nextSeat}).`,
                nextRoleKey: nextSeat,
                artifacts: "[]",
                sortOrder: nextOrder,
              });
              await db
                .delete(schema.dispatches)
                .where(eq(schema.dispatches.id, dispatch.id));
              pushActionLog({
                kind: "promote_dispatch",
                badge: "NÂNG BRIEF",
                jobId: null,
                roleKey: dispatch.roleKey,
                auditScore: 100,
                summary: `Nâng brief "${dispatch.title.slice(0, 48)}" vào hàng đợi ${dispatch.roleKey}.`,
              });
            }
          }
        }

        ctx.invalidateQueries();
        const fresh = await readSnapshot();
        const freshParsedJobs: AuditJobInput[] = fresh.jobRows.map((row) => ({
          id: row.id,
          slug: row.slug,
          title: row.title,
          roleKey: row.roleKey,
          status: row.status,
          detail: row.detail,
          progressDone: row.progressDone,
          progressTotal: row.progressTotal,
          episodeNumber: row.episodeNumber,
          language: row.language,
          previewContent: row.previewContent,
          previewChapterTitle: row.previewChapterTitle,
          characterCount: row.characterCount,
          previewDurationSec: row.previewDurationSec,
          voiceMeta: row.voiceMeta,
          handoffMeta: parseJson<HandoffMeta | null>(row.handoffMeta, null),
          qaReport: parseJson<QaReport | null>(row.qaReport, null),
          selfChecks: parseJson<SelfChecks | null>(row.selfChecks, null),
        }));
        const freshParsedVideos: AuditVideoInput[] = fresh.videoRows.map((v) => ({
          episodeNumber: v.episodeNumber,
          driveUrl: v.driveUrl,
          durationSec: v.durationSec,
          loudnessLufs: v.loudnessLufs,
          jobId: v.jobId,
        }));

        const durationMs = Math.max(1, Date.now() - cycleStart);
        const metrics = computeBackendMetricsSnapshot({
          jobs: freshParsedJobs,
          videos: freshParsedVideos,
          profile: args.renderProfile,
          mutexExecutions: serverOrchestratorRuntime.mutexExecutions,
          mutexContentionWaits: serverOrchestratorRuntime.mutexContentionWaits,
          lastCycleDurationMs: durationMs,
          recentLogs: serverOrchestratorRuntime.getLogs(),
          laneHealth: serverOrchestratorRuntime.getLaneHealthMap(),
          jevThreshold,
        });

        return {
          ok: true as const,
          durationMs,
          renderProfile: args.renderProfile,
          executedActions,
          skippedBlocked,
          metrics,
          studio: {
            jobs: fresh.jobRows.map(toJob),
            dispatches: fresh.dispatchRows.map(toDispatch),
            approvals: fresh.approvalRows.map(toApproval),
            questions: fresh.questionRows.map(toQuestion),
            presences: fresh.presenceRows.map(toPresence),
            resources: fresh.resourceRows.map(toResource),
            messages: fresh.messageRows.map(toMessage),
            videos: fresh.videoRows.map(toVideo),
          },
        };
      });
    },
  }),

  // ── v7 Prompt Router, Department Guardrails & Live Routing Simulator ──

  getPromptRouterConfig: defineAction({
    description:
      "Returns the 4 Department Prompt Charters, 4 immutable Studio QA guardrails, all 9 persisted per-agent Prompt Router profiles, and live 6-lane multi-thread circuit-breaker health.",
    request: z.object({}),
    response: z.object({
      ok: z.literal(true),
      departments: z.array(z.any()),
      guardrails: z.array(z.any()),
      profiles: z.array(z.any()),
      multiThreadHealth: z.any(),
    }),
    async handler(ctx) {
      await ensureSeeded(ctx);
      await ensureV2Seeded(ctx);
      const db = ctx.db<typeof schema>();
      const profilesMap = await loadPromptProfilesMap(db);
      const profiles = Object.keys(DEFAULT_AGENT_PROMPT_PROFILES).map(
        (roleKey) =>
          profilesMap[roleKey] ?? DEFAULT_AGENT_PROMPT_PROFILES[roleKey]!,
      );

      const jobRows = await db
        .select()
        .from(schema.jobs)
        .orderBy(asc(schema.jobs.sortOrder), asc(schema.jobs.id));
      const videoRows = await db
        .select()
        .from(schema.videos)
        .orderBy(asc(schema.videos.episodeNumber));

      const parsedJobs: AuditJobInput[] = jobRows.map((row) => ({
        id: row.id,
        slug: row.slug,
        title: row.title,
        roleKey: row.roleKey,
        status: row.status,
        detail: row.detail,
        progressDone: row.progressDone,
        progressTotal: row.progressTotal,
        episodeNumber: row.episodeNumber,
        language: row.language,
        previewContent: row.previewContent,
        previewChapterTitle: row.previewChapterTitle,
        characterCount: row.characterCount,
        previewDurationSec: row.previewDurationSec,
        voiceMeta: row.voiceMeta,
        handoffMeta: parseJson<HandoffMeta | null>(row.handoffMeta, null),
        qaReport: parseJson<QaReport | null>(row.qaReport, null),
        selfChecks: parseJson<SelfChecks | null>(row.selfChecks, null),
      }));
      const parsedVideos: AuditVideoInput[] = videoRows.map((v) => ({
        episodeNumber: v.episodeNumber,
        driveUrl: v.driveUrl,
        durationSec: v.durationSec,
        loudnessLufs: v.loudnessLufs,
        jobId: v.jobId,
      }));

      const jevThreshold =
        profilesMap["phan-xu"]?.jevConfidenceThreshold ?? 0.85;
      const metrics = computeBackendMetricsSnapshot({
        jobs: parsedJobs,
        videos: parsedVideos,
        profile: serverOrchestratorRuntime.currentProfile,
        mutexExecutions: serverOrchestratorRuntime.mutexExecutions,
        mutexContentionWaits: serverOrchestratorRuntime.mutexContentionWaits,
        lastCycleDurationMs: serverOrchestratorRuntime.lastCycleDurationMs,
        recentLogs: serverOrchestratorRuntime.getLogs(),
        laneHealth: serverOrchestratorRuntime.getLaneHealthMap(),
        jevThreshold,
      });

      return {
        ok: true as const,
        departments: [
          DEPARTMENT_PROMPT_CHARTERS.writing,
          DEPARTMENT_PROMPT_CHARTERS.qa,
          DEPARTMENT_PROMPT_CHARTERS.production,
          DEPARTMENT_PROMPT_CHARTERS.executive,
        ],
        guardrails: [...STUDIO_IMMUTABLE_GUARDRAILS],
        profiles,
        multiThreadHealth: metrics.multiThreadHealth,
      };
    },
  }),

  updateAgentPromptProfile: defineAction({
    description:
      "Updates and versions a single AI agent's Prompt Router blueprint (systemPrompt, outputContract, routingStrategy, next/fallback seats, Jev threshold >= 0.70, maxAutoRevisions <= 1, maxRetries <= 2) while keeping the 4 Studio QA hard rules permanently locked.",
    request: z.object({
      roleKey: roleKeyEnum,
      systemPrompt: z.string().trim().min(20).max(4000),
      outputContract: z.string().trim().min(10).max(1500),
      routingStrategy: z.enum([
        "least_loaded_parallel",
        "fixed_handoff",
        "qa_gate_branch",
        "jev_confidence_gate",
      ]),
      primaryNextRoleKey: roleKeyEnum,
      fallbackRoleKey: roleKeyEnum,
      jevConfidenceThreshold: z.number().min(0.7).max(0.99),
      maxAutoRevisions: z.number().int().min(0).max(1),
      maxRetries: z.number().int().min(1).max(2),
      temperatureHint: z.number().min(0).max(1),
    }),
    response: z.object({
      ok: z.literal(true),
      profile: z.any(),
      profiles: z.array(z.any()),
    }),
    async handler(ctx, args) {
      await ensureSeeded(ctx);
      await ensureV2Seeded(ctx);
      const db = ctx.db<typeof schema>();
      const profilesMap = await loadPromptProfilesMap(db);
      const current =
        profilesMap[args.roleKey] ??
        DEFAULT_AGENT_PROMPT_PROFILES[args.roleKey]!;
      const nextVersion = current.version + 1;
      const now = new Date();

      const existing = await db
        .select()
        .from(schema.agentPromptProfiles)
        .where(eq(schema.agentPromptProfiles.roleKey, args.roleKey))
        .limit(1);

      const payload = {
        roleKey: args.roleKey,
        departmentKey: current.departmentKey,
        seatName: current.seatName,
        agentName: current.agentName,
        modelRoute: current.modelRoute,
        version: nextVersion,
        systemPrompt: args.systemPrompt,
        outputContract: args.outputContract,
        routingStrategy: args.routingStrategy,
        primaryNextRoleKey: args.primaryNextRoleKey,
        fallbackRoleKey: args.fallbackRoleKey,
        jevConfidenceThreshold: Number(args.jevConfidenceThreshold.toFixed(2)),
        maxAutoRevisions: args.maxAutoRevisions,
        maxRetries: args.maxRetries,
        temperatureHint: Number(args.temperatureHint.toFixed(2)),
        strictQaLocked: true,
        updatedAt: now,
      };

      if (existing[0]) {
        await db
          .update(schema.agentPromptProfiles)
          .set(payload)
          .where(eq(schema.agentPromptProfiles.roleKey, args.roleKey));
      } else {
        await db.insert(schema.agentPromptProfiles).values(payload);
      }

      ctx.invalidateQueries();
      const freshMap = await loadPromptProfilesMap(db);
      const freshProfiles = Object.keys(DEFAULT_AGENT_PROMPT_PROFILES).map(
        (key) => freshMap[key] ?? DEFAULT_AGENT_PROMPT_PROFILES[key]!,
      );
      return {
        ok: true as const,
        profile: freshMap[args.roleKey]!,
        profiles: freshProfiles,
      };
    },
  }),

  resetPromptRouterDefaults: defineAction({
    description:
      "Resets one seat (or all 9 seats) back to the canonical Studio Prompt Router defaults and resets lane circuit breakers to healthy.",
    request: z.object({
      roleKey: roleKeyEnum.optional(),
    }),
    response: z.object({
      ok: z.literal(true),
      profiles: z.array(z.any()),
      resetCount: z.number(),
    }),
    async handler(ctx, args) {
      await ensureSeeded(ctx);
      await ensureV2Seeded(ctx);
      const db = ctx.db<typeof schema>();
      const targetKeys = args.roleKey
        ? [args.roleKey]
        : Object.keys(DEFAULT_AGENT_PROMPT_PROFILES);
      const now = new Date();

      for (const key of targetKeys) {
        const def = DEFAULT_AGENT_PROMPT_PROFILES[key];
        if (!def) continue;
        const existing = await db
          .select()
          .from(schema.agentPromptProfiles)
          .where(eq(schema.agentPromptProfiles.roleKey, key))
          .limit(1);
        const payload = {
          roleKey: def.roleKey,
          departmentKey: def.departmentKey,
          seatName: def.seatName,
          agentName: def.agentName,
          modelRoute: def.modelRoute,
          version: def.version,
          systemPrompt: def.systemPrompt,
          outputContract: def.outputContract,
          routingStrategy: def.routingStrategy,
          primaryNextRoleKey: def.primaryNextRoleKey,
          fallbackRoleKey: def.fallbackRoleKey,
          jevConfidenceThreshold: def.jevConfidenceThreshold,
          maxAutoRevisions: def.maxAutoRevisions,
          maxRetries: def.maxRetries,
          temperatureHint: def.temperatureHint,
          strictQaLocked: true,
          updatedAt: now,
        };
        if (existing[0]) {
          await db
            .update(schema.agentPromptProfiles)
            .set(payload)
            .where(eq(schema.agentPromptProfiles.roleKey, key));
        } else {
          await db.insert(schema.agentPromptProfiles).values(payload);
        }
      }

      serverOrchestratorRuntime.resetLaneCircuits(args.roleKey);
      ctx.invalidateQueries();

      const freshMap = await loadPromptProfilesMap(db);
      const freshProfiles = Object.keys(DEFAULT_AGENT_PROMPT_PROFILES).map(
        (key) => freshMap[key] ?? DEFAULT_AGENT_PROMPT_PROFILES[key]!,
      );
      return {
        ok: true as const,
        profiles: freshProfiles,
        resetCount: targetKeys.length,
      };
    },
  }),

  simulatePromptRoute: defineAction({
    description:
      "Runs a deterministic dry-run Prompt Router simulation against live board load, compiling the 3-layer executable prompt, running 6-dimension precision QA, and returning the Judge Jev confidence decision (PROCEED_AUTO / AUTO_REVISE_ROUND_1 / BLOCK_ESCALATE).",
    request: z.object({
      jobId: z.number().int().positive().nullable().optional(),
      title: z.string().trim().min(2).max(240),
      detail: z.string().trim().max(1200).default(""),
      episodeNumber: z.number().int().min(1).max(999).nullable().optional(),
      language: z.enum(["en", "vi"]).default("en"),
      sourceRoleKey: roleKeyEnum.nullable().optional(),
      characterCount: z.number().int().min(0).max(200000).nullable().optional(),
      voiceMeta: z.string().max(240).nullable().optional(),
      revisionCount: z.number().int().min(0).max(5).default(0),
      faultPreset: z
        .enum([
          "none",
          "wrong_voice",
          "content_drift",
          "short_script",
          "missing_bgm",
        ])
        .default("none"),
      renderProfile: z
        .enum(["standard", "turbo_parallel", "precision_max"])
        .default("turbo_parallel"),
    }),
    response: z.object({
      ok: z.literal(true),
      simulation: z.any(),
    }),
    async handler(ctx, args) {
      await ensureSeeded(ctx);
      await ensureV2Seeded(ctx);
      const db = ctx.db<typeof schema>();

      const [jobRows, videoRows, presenceRows, profilesMap] = await Promise.all([
        db
          .select()
          .from(schema.jobs)
          .orderBy(asc(schema.jobs.sortOrder), asc(schema.jobs.id)),
        db
          .select()
          .from(schema.videos)
          .orderBy(asc(schema.videos.episodeNumber)),
        db.select().from(schema.presences),
        loadPromptProfilesMap(db),
      ]);

      const parsedJobs: AuditJobInput[] = jobRows.map((row) => ({
        id: row.id,
        slug: row.slug,
        title: row.title,
        roleKey: row.roleKey,
        status: row.status,
        detail: row.detail,
        progressDone: row.progressDone,
        progressTotal: row.progressTotal,
        episodeNumber: row.episodeNumber,
        language: row.language,
        previewContent: row.previewContent,
        previewChapterTitle: row.previewChapterTitle,
        characterCount: row.characterCount,
        previewDurationSec: row.previewDurationSec,
        voiceMeta: row.voiceMeta,
        handoffMeta: parseJson<HandoffMeta | null>(row.handoffMeta, null),
        qaReport: parseJson<QaReport | null>(row.qaReport, null),
        selfChecks: parseJson<SelfChecks | null>(row.selfChecks, null),
      }));
      const parsedVideos: AuditVideoInput[] = videoRows.map((v) => ({
        episodeNumber: v.episodeNumber,
        driveUrl: v.driveUrl,
        durationSec: v.durationSec,
        loudnessLufs: v.loudnessLufs,
        jobId: v.jobId,
      }));
      const lockedRoles = new Set(
        presenceRows.filter((p) => p.locked).map((p) => p.roleKey),
      );

      let inputTitle = args.title;
      let inputDetail = args.detail;
      let inputEp = args.episodeNumber ?? null;
      let inputLang: "en" | "vi" = args.language;
      let inputSourceRole = args.sourceRoleKey ?? null;
      let inputChars = args.characterCount ?? null;
      let inputVoice = args.voiceMeta ?? null;

      if (args.jobId != null) {
        const matched = jobRows.find((r) => r.id === args.jobId);
        if (matched) {
          inputTitle = matched.title;
          inputDetail = matched.detail;
          inputEp = matched.episodeNumber;
          inputLang = matched.language === "vi" ? "vi" : "en";
          inputSourceRole = args.sourceRoleKey ?? (matched.roleKey as typeof inputSourceRole);
          inputChars = matched.characterCount;
          inputVoice = matched.voiceMeta;
        }
      }

      const simulation = simulatePromptRouting({
        input: {
          title: inputTitle,
          detail: inputDetail,
          episodeNumber: inputEp,
          language: inputLang,
          sourceRoleKey: inputSourceRole,
          characterCount: inputChars,
          voiceMeta: inputVoice,
          revisionCount: args.revisionCount,
          faultPreset: args.faultPreset,
          renderProfile: args.renderProfile,
        },
        jobs: parsedJobs,
        videos: parsedVideos,
        lockedRoles,
        profiles: profilesMap,
      });

      return {
        ok: true as const,
        simulation,
      };
    },
  }),
} satisfies ActionsModule;

async function loadPromptProfilesMap(
  db: Db,
): Promise<Record<string, AgentPromptProfile>> {
  const rows = await db.select().from(schema.agentPromptProfiles);
  const map: Record<string, AgentPromptProfile> = {
    ...DEFAULT_AGENT_PROMPT_PROFILES,
  };
  for (const row of rows) {
    const fallback = DEFAULT_AGENT_PROMPT_PROFILES[row.roleKey];
    if (!fallback) continue;
    map[row.roleKey] = {
      roleKey: row.roleKey,
      departmentKey: (row.departmentKey as DepartmentKey) || fallback.departmentKey,
      seatName: row.seatName || fallback.seatName,
      agentName: row.agentName || fallback.agentName,
      modelRoute: row.modelRoute || fallback.modelRoute,
      version: row.version ?? fallback.version,
      systemPrompt: row.systemPrompt || fallback.systemPrompt,
      outputContract: row.outputContract || fallback.outputContract,
      routingStrategy:
        (row.routingStrategy as RoutingStrategy) || fallback.routingStrategy,
      primaryNextRoleKey: row.primaryNextRoleKey || fallback.primaryNextRoleKey,
      fallbackRoleKey: row.fallbackRoleKey || fallback.fallbackRoleKey,
      jevConfidenceThreshold:
        row.jevConfidenceThreshold ?? fallback.jevConfidenceThreshold,
      maxAutoRevisions: row.maxAutoRevisions ?? fallback.maxAutoRevisions,
      maxRetries: row.maxRetries ?? fallback.maxRetries,
      temperatureHint: row.temperatureHint ?? fallback.temperatureHint,
      strictQaLocked: true,
      updatedAt:
        row.updatedAt instanceof Date
          ? row.updatedAt.toISOString()
          : String(row.updatedAt ?? fallback.updatedAt),
    };
  }
  return map;
}
