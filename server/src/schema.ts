// Agent Studio schema: production jobs on the studio board, and the
// dispatch queue (briefs the user hands to the studio, waiting to be
// promoted into jobs). Roles, model routes and studio rules are static
// reference data from the studio charter and live in the client.
//
// v2 (BACKEND-SPEC-V2.md): jobs gain optional production metadata
// (episode, language, parent link, revision counter, active question,
// artifacts, QA report, handoff policy metadata), the status machine
// covers queued → running → waiting_qa → waiting_user → done plus
// paused_for_input, and four new tables back the approval desk
// (approvals), the hot Q&A channel (questions), seat presence
// (presences) and the AI resource registry (resources — references to
// Vault secrets only, never key values).
//
// v4: job_messages backs the per-job two-way message thread (owner ↔
// seat/coordinator) on each Khu C job card.

import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const jobs = sqliteTable("jobs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  roleKey: text("role_key").notNull(),
  status: text("status", {
    enum: [
      "queued",
      "running",
      "waiting_qa",
      "paused_for_input",
      "waiting_user",
      "done",
    ],
  }).notNull(),
  detail: text("detail").notNull().default(""),
  progressDone: integer("progress_done"),
  progressTotal: integer("progress_total"),
  progressLabel: text("progress_label"),
  sortOrder: integer("sort_order").notNull().default(0),
  // v2 optional fields (JSON columns are stored as serialized text and
  // parsed in actions.ts).
  episodeNumber: integer("episode_number"),
  language: text("language"),
  parentJobId: integer("parent_job_id"),
  revisionCount: integer("revision_count").notNull().default(0),
  activeQuestionId: integer("active_question_id"),
  artifacts: text("artifacts").notNull().default("[]"),
  qaReport: text("qa_report"),
  handoffMeta: text("handoff_meta"),
  // v3 (UI repo relay + self-verification port): job-level preview
  // fields the worker fills via updateJobPreview, the worker's 4-rule
  // self-check map (JSON: PolicyRuleCode -> boolean; null = never
  // self-checked) and the pre-configured relay seat (Agent A -> B).
  previewContent: text("preview_content"),
  previewChapterTitle: text("preview_chapter_title"),
  characterCount: integer("character_count"),
  previewDurationSec: integer("preview_duration_sec"),
  voiceMeta: text("voice_meta"),
  selfChecks: text("self_checks"),
  nextRoleKey: text("next_role_key"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const dispatches = sqliteTable("dispatches", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  note: text("note").notNull().default(""),
  roleKey: text("role_key").notNull(),
  // v3: optional relay seat configured at intake (Agent A -> Agent B).
  nextRoleKey: text("next_role_key"),
  priority: text("priority", { enum: ["normal", "high"] })
    .notNull()
    .default("normal"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// ApprovalRequest: a finished station's report waiting on the studio
// owner to approve-and-handoff or send back for revision.
export const approvals = sqliteTable("approvals", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  sourceJobId: integer("source_job_id").notNull(),
  fromRoleKey: text("from_role_key").notNull(),
  suggestedNextRoleKey: text("suggested_next_role_key").notNull(),
  title: text("title").notNull(),
  summary: text("summary").notNull().default(""),
  suggestedNextBrief: text("suggested_next_brief").notNull().default(""),
  artifactIds: text("artifact_ids").notNull().default("[]"),
  status: text("status", { enum: ["pending", "approved", "revision"] })
    .notNull()
    .default("pending"),
  revisionNote: text("revision_note"),
  // Set while pending so the external push layer (Muse via Telegram)
  // knows this event — and only this kind — is worth notifying about.
  needsPush: integer("needs_push", { mode: "boolean" })
    .notNull()
    .default(true),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  resolvedAt: integer("resolved_at", { mode: "timestamp_ms" }),
});

// AgentQuestion: a hot question from a seat to the studio owner; the
// linked job sits in paused_for_input until it is answered.
export const questions = sqliteTable("questions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  jobId: integer("job_id").notNull(),
  fromRoleKey: text("from_role_key").notNull(),
  question: text("question").notNull(),
  quickOptions: text("quick_options").notNull().default("[]"),
  status: text("status", { enum: ["open", "answered"] })
    .notNull()
    .default("open"),
  bossReply: text("boss_reply"),
  resumeContext: text("resume_context"),
  needsPush: integer("needs_push", { mode: "boolean" })
    .notNull()
    .default(true),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  answeredAt: integer("answered_at", { mode: "timestamp_ms" }),
});

// AgentPresence: live seat state for the office map (one row per role).
export const presences = sqliteTable("presences", {
  roleKey: text("role_key").primaryKey(),
  seatStatus: text("seat_status", {
    enum: ["working", "idle", "waiting", "locked"],
  })
    .notNull()
    .default("idle"),
  locked: integer("locked", { mode: "boolean" }).notNull().default(false),
  lockReason: text("lock_reason"),
  location: text("location").notNull().default("desk"),
  activeJobId: integer("active_job_id"),
  bubbleText: text("bubble_text").notNull().default(""),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// JobMessage: the per-job two-way message thread (v4). The studio
// owner posts directly onto a job card; the responsible seat or the
// coordinator (Muse) replies into the same thread. `status` only has
// meaning for boss messages: "open" = still waiting for a reply; the
// oldest open boss message on a job flips to "replied" (answeredAt set)
// when a seat/coordinator message lands on that job. roleKey names the
// related seat for seat messages and is null for boss/coordinator.
export const jobMessages = sqliteTable("job_messages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  jobId: integer("job_id").notNull(),
  sender: text("sender", { enum: ["boss", "seat", "coordinator"] }).notNull(),
  roleKey: text("role_key"),
  body: text("body").notNull(),
  status: text("status", { enum: ["open", "replied"] })
    .notNull()
    .default("open"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  answeredAt: integer("answered_at", { mode: "timestamp_ms" }),
});

// CompletedVideo: the studio's video vault — one row per finished
// episode that has been uploaded to Google Drive. Written through the
// registerVideo action (idempotent upsert on episodeNumber) by the
// production pipeline right after the Drive upload lands; the vault UI
// reads it through getStudio on the same 5-second refresh as the board.
export const videos = sqliteTable("videos", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  episodeNumber: integer("episode_number").notNull().unique(),
  title: text("title").notNull(),
  driveFileId: text("drive_file_id").notNull(),
  driveUrl: text("drive_url").notNull(),
  durationSec: integer("duration_sec"),
  sizeBytes: integer("size_bytes"),
  loudnessLufs: real("loudness_lufs"),
  completedAt: integer("completed_at", { mode: "timestamp_ms" }),
  jobId: integer("job_id"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// ResourceProvider: the studio's AI sources. Only a Vault reference is
// stored (vaultSecretRef); API key values never live in this table and
// are never returned to the client.
export const resources = sqliteTable("resources", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  category: text("category").notNull(),
  quotaSummary: text("quota_summary").notNull().default(""),
  healthStatus: text("health_status", {
    enum: ["healthy", "warning", "expired"],
  })
    .notNull()
    .default("healthy"),
  lastVerifiedAt: integer("last_verified_at", { mode: "timestamp_ms" }),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
  warningNote: text("warning_note"),
  commercialAllowed: integer("commercial_allowed", { mode: "boolean" })
    .notNull()
    .default(false),
  allowedForFinalOutput: integer("allowed_for_final_output", {
    mode: "boolean",
  })
    .notNull()
    .default(false),
  vaultSecretRef: text("vault_secret_ref"),
  // Legacy column: only meaningful for the Gemini provider row (the
  // last known Neon quota, from when the fifth seat was the locked
  // Neon standby seat). Kept for storage compatibility; since the
  // seat became Người Phán Xử (phan-xu, Jev) nothing reads it.
  neonQuota: integer("neon_quota"),
});

// AgentPromptProfile (v7): durable per-agent Prompt Router blueprints,
// routing strategy, Jev confidence threshold (>= 0.85), max auto-revision
// loop (<= 1), and retry cap (<= 2). Immutable 4 QA hard rules are always locked.
export const agentPromptProfiles = sqliteTable("agent_prompt_profiles", {
  roleKey: text("role_key").primaryKey(),
  departmentKey: text("department_key", {
    enum: ["writing", "qa", "production", "executive"],
  }).notNull(),
  seatName: text("seat_name").notNull(),
  agentName: text("agent_name").notNull(),
  modelRoute: text("model_route").notNull(),
  version: integer("version").notNull().default(1),
  systemPrompt: text("system_prompt").notNull(),
  outputContract: text("output_contract").notNull(),
  routingStrategy: text("routing_strategy", {
    enum: [
      "least_loaded_parallel",
      "fixed_handoff",
      "qa_gate_branch",
      "jev_confidence_gate",
    ],
  })
    .notNull()
    .default("fixed_handoff"),
  primaryNextRoleKey: text("primary_next_role_key").notNull(),
  fallbackRoleKey: text("fallback_role_key").notNull(),
  jevConfidenceThreshold: real("jev_confidence_threshold")
    .notNull()
    .default(0.85),
  maxAutoRevisions: integer("max_auto_revisions").notNull().default(1),
  maxRetries: integer("max_retries").notNull().default(2),
  temperatureHint: real("temperature_hint").notNull().default(0.3),
  strictQaLocked: integer("strict_qa_locked", { mode: "boolean" })
    .notNull()
    .default(true),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});
