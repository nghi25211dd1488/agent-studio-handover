// Agent Studio v7 — Department & Per-Agent Prompt Router,
// Jev Probabilistic Confidence Scorer (>= 0.85), Auto-Revision Round-1 Planner,
// and 6-Lane Self-Healing Multi-Thread Circuit Breaker.
// Pure, deterministic server logic — zero external network calls, 100% unit-testable.

import {
  auditJobPrecision,
  pickFastestParallelLane,
  PRODUCTION_ROLES,
  SCRIPTWRITER_ROLES,
  type AuditJobInput,
  type AuditVideoInput,
  type JobPrecisionAudit,
  type RenderSpeedProfile,
} from "./orchestrator";

export type DepartmentKey = "writing" | "qa" | "production" | "executive";

export type RoutingStrategy =
  | "least_loaded_parallel"
  | "fixed_handoff"
  | "qa_gate_branch"
  | "jev_confidence_gate";

export type RoutingDecision =
  | "PROCEED_AUTO"
  | "AUTO_REVISE_ROUND_1"
  | "BLOCK_ESCALATE";

export type SimulationFaultPreset =
  | "none"
  | "wrong_voice"
  | "content_drift"
  | "short_script"
  | "missing_bgm";

export interface ImmutableGuardrail {
  code:
    | "RULE_VI_TTS_MODEL"
    | "RULE_VOICE_FIXED"
    | "RULE_EP2_BGM"
    | "RULE_NO_HYDROGEN_FINAL";
  title: string;
  directive: string;
}

export interface DepartmentPromptCharter {
  departmentKey: DepartmentKey;
  roomCode: string;
  name: string;
  mission: string;
  departmentGuardrails: string[];
  parallelCapacity: number;
  memberRoleKeys: string[];
}

export interface AgentPromptProfile {
  roleKey: string;
  departmentKey: DepartmentKey;
  seatName: string;
  agentName: string;
  modelRoute: string;
  version: number;
  systemPrompt: string;
  outputContract: string;
  routingStrategy: RoutingStrategy;
  primaryNextRoleKey: string;
  fallbackRoleKey: string;
  jevConfidenceThreshold: number;
  maxAutoRevisions: number;
  maxRetries: number;
  temperatureHint: number;
  strictQaLocked: boolean;
  updatedAt: string;
}

export interface LaneCircuitHealth {
  roleKey: string;
  departmentKey: DepartmentKey;
  label: string;
  status: "healthy" | "recovering" | "circuit_open";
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

export interface PromptRouteSimulationInput {
  title: string;
  detail: string;
  episodeNumber: number | null;
  language: "en" | "vi";
  sourceRoleKey: string | null;
  characterCount: number | null;
  voiceMeta: string | null;
  revisionCount: number;
  faultPreset?: SimulationFaultPreset;
  renderProfile?: RenderSpeedProfile;
}

export interface PromptRouteSimulationResult {
  resolvedDepartmentKey: DepartmentKey;
  resolvedDepartmentName: string;
  assignedRoleKey: string;
  assignedSeatName: string;
  assignedModelRoute: string;
  nextRoleKey: string;
  fallbackRoleKey: string;
  routingReason: string;
  compiledPrompt: string;
  promptProfileVersion: number;
  audit: JobPrecisionAudit;
  jevConfidence: number;
  jevThreshold: number;
  decision: RoutingDecision;
  decisionSummary: string;
  revisionDirective: string | null;
  estimatedRenderMin: number;
  speedupFactor: number;
}

export const PRIMARY_SIX_LANES: readonly string[] = [
  "bien-kich",
  "bien-kich-2",
  "kiem-duyet",
  "san-xuat",
  "san-xuat-2",
  "san-xuat-3",
];

export const STUDIO_IMMUTABLE_GUARDRAILS: readonly ImmutableGuardrail[] = [
  {
    code: "RULE_VI_TTS_MODEL",
    title: "Khóa model TTS eleven_v4",
    directive:
      "Mọi bản thu âm (cả EN lẫn VI) bắt buộc sử dụng model ElevenLabs eleven_v4; tuyệt đối không hạ cấp model khác.",
  },
  {
    code: "RULE_VOICE_FIXED",
    title: "Khóa giọng cố định theo ngôn ngữ",
    directive:
      "Tập EN chỉ dùng giọng George (JBFqnCBsd6RMkjVDRZzb). Tập VI chỉ dùng giọng Dũng Anda (1spX5aWUTJxCVTQHaBi1). Cấm trộn giọng chéo ngôn ngữ.",
  },
  {
    code: "RULE_EP2_BGM",
    title: "Nhạc nền từ giây 0 & chuẩn mở đầu 25s",
    directive:
      "Mọi tập từ tập 2 trở đi bắt buộc có nhạc nền ambient (-34 LUFS) ngay từ giây 0, mở đầu ~25 giây nhạc nhẹ không lời rồi mới vào lời chào và Chương 1.",
  },
  {
    code: "RULE_NO_HYDROGEN_FINAL",
    title: "Tách biệt vai trò Kiểm duyệt & Thành phẩm",
    directive:
      "Ghế Kiểm duyệt (DeepSeek V4.1 Flash) chỉ soát lỗi nội dung; cấm dùng Hydrogen hay ghế Kiểm duyệt xuất trực tiếp sản phẩm cuối.",
  },
];

export const DEPARTMENT_PROMPT_CHARTERS: Record<
  DepartmentKey,
  DepartmentPromptCharter
> = {
  writing: {
    departmentKey: "writing",
    roomCode: "P.01",
    name: "Phòng Kịch bản & Biên tập",
    mission:
      "Viết kịch bản lịch sử ru ngủ sâu lắng ~4.500–4.800 từ (12–15 chương) bám sát sử liệu và biên tập gói phát hành đồng bộ series.",
    departmentGuardrails: [
      "Giữ nhịp kể êm dịu, đều đặn, tuyệt đối không giật gân, không câu kêu gọi đăng ký gây tỉnh giấc.",
      "Mọi chương mới phải nối mượt với 2 câu cuối chương trước; không để sót TODO/TBD/Lorem Ipsum.",
      "Ghi trực tiếp narration_text vào schema JSON của tập (1.0.0), không sinh tệp rời ngoài chuẩn.",
    ],
    parallelCapacity: 3,
    memberRoleKeys: ["bien-kich", "bien-kich-2", "bien-tap"],
  },
  qa: {
    departmentKey: "qa",
    roomCode: "P.02",
    name: "Phòng Kiểm duyệt & QA",
    mission:
      "Soát nội dung lịch sử, kiểm tra độ liền mạch giấc ngủ và nghiệm thu đo kiểm thực tế âm lượng LUFS, giọng đọc, tệp thành phẩm.",
    departmentGuardrails: [
      "Đo kiểm bằng số liệu thật (đếm ký tự, đo LUFS -17±1.5, kiểm tra Drive URL HTTPS hợp lệ).",
      "Lỗi nội dung sửa được chỉ trả về Biên kịch tối đa 1 vòng kèm danh sách chương lỗi chính xác.",
      "Tuyệt đối chặn cổng bàn giao nếu phát hiện bất kỳ vi phạm nào thuộc 4 luật cứng Studio.",
    ],
    parallelCapacity: 2,
    memberRoleKeys: ["kiem-duyet", "kiem-chung"],
  },
  production: {
    departmentKey: "production",
    roomCode: "P.03",
    name: "Xưởng Sản xuất · 3 Làn Docker XL",
    mission:
      "Thu giọng ElevenLabs eleven_v4 song song và dựng video 1080p trên 3 sandbox Docker XL độc lập, tối ưu tốc độ dựng mà không giảm chất lượng.",
    departmentGuardrails: [
      "Mỗi tập chạy trên một sandbox epNNN-render riêng biệt, chống tuyệt đối trùng số tập song song.",
      "Áp dụng 4× luồng đọc TTS song song + FFmpeg stream-copy loop (-tune stillimage) + ambient bed -34 LUFS đã chuẩn hóa.",
      "Đầu ra bắt buộc đạt chuẩn Sleep Audio (-17 LUFS), đuôi ru ngủ 3 phút cuối, tải lên thư mục Drive Agent Studio.",
    ],
    parallelCapacity: 3,
    memberRoleKeys: ["san-xuat", "san-xuat-2", "san-xuat-3"],
  },
  executive: {
    departmentKey: "executive",
    roomCode: "P.04",
    name: "Phòng Phán Xử & Điều hành",
    mission:
      "Người Phán Xử Jev chấm xác suất tin cậy tại mọi cổng chuyển giao, tự duyệt khi đạt ≥ 0,85 & sạch QA, và báo cáo Chủ Studio mọi ngoại lệ cứng.",
    departmentGuardrails: [
      "Chỉ tự động phê duyệt bàn giao (PROCEED_AUTO) khi 0 vi phạm luật cứng và điểm tin cậy Jev ≥ 0,85.",
      "Mọi lệnh trực tiếp của Chủ Studio luôn có quyền ưu tiên cao hơn phán quyết tự động.",
      "Ghi đầy đủ nhật ký phán quyết (điểm QA, độ tin cậy, lý do định tuyến) vào luồng tin nhắn của thẻ việc.",
    ],
    parallelCapacity: 1,
    memberRoleKeys: ["phan-xu"],
  },
};

const DEFAULT_UPDATED_AT = "2026-11-29T00:00:00.000Z";

export const DEFAULT_AGENT_PROMPT_PROFILES: Record<string, AgentPromptProfile> =
  {
    "bien-kich": {
      roleKey: "bien-kich",
      departmentKey: "writing",
      seatName: "Biên kịch 1 — Sol",
      agentName: "Sol",
      modelRoute: "xc/gpt-6.1-sol (xhigh) qua Codex",
      version: 1,
      systemPrompt:
        "Bạn là Biên kịch chính (Làn 1 — Sol 6.1 Xhigh) phụ trách các tập lẻ của chuỗi Boring History for Sleep. Viết lời dẫn lịch sử sâu lắng, giàu chi tiết đời thường (chất liệu, ánh sáng, âm thanh tự nhiên), mỗi tập 12–15 chương (~4.500–4.800 từ), nối mạch tự nhiên từ 2 câu cuối chương trước. Loại bỏ hoàn toàn câu cảm thán, tiêu đề giật gân hay văn bản tạm.",
      outputContract:
        "JSON schema 1.0.0: chapters[].narration_text đủ ≥ 12.000 ký tự · kèm previewChapterTitle, characterCount và báo cáo selfChecks 4/4 luật cứng.",
      routingStrategy: "fixed_handoff",
      primaryNextRoleKey: "kiem-duyet",
      fallbackRoleKey: "bien-kich-2",
      jevConfidenceThreshold: 0.85,
      maxAutoRevisions: 1,
      maxRetries: 2,
      temperatureHint: 0.55,
      strictQaLocked: true,
      updatedAt: DEFAULT_UPDATED_AT,
    },
    "bien-kich-2": {
      roleKey: "bien-kich-2",
      departmentKey: "writing",
      seatName: "Biên kịch 2 — Sol",
      agentName: "Sol 2",
      modelRoute: "xc/gpt-6.1-sol (xhigh) qua Codex",
      version: 1,
      systemPrompt:
        "Bạn là Biên kịch song song (Làn 2 — Sol 6.1 Xhigh) khóa cấu hình đồng nhất với Làn 1, chuyên xử lý các tập chẵn ≥ 6 để nhân đôi tốc độ viết. Giữ chuẩn giọng văn điềm tĩnh, bám sát sử liệu trong JSON blueprint từng chương, đảm bảo nhịp câu đều đặn ru ngủ và không trùng lặp chi tiết với các tập cùng trụ cột.",
      outputContract:
        "JSON schema 1.0.0: chapters[].narration_text đủ ≥ 12.000 ký tự · đồng bộ với series_bible và tự kiểm 4/4 luật cứng trước khi trình Kiểm duyệt.",
      routingStrategy: "fixed_handoff",
      primaryNextRoleKey: "kiem-duyet",
      fallbackRoleKey: "bien-kich",
      jevConfidenceThreshold: 0.85,
      maxAutoRevisions: 1,
      maxRetries: 2,
      temperatureHint: 0.55,
      strictQaLocked: true,
      updatedAt: DEFAULT_UPDATED_AT,
    },
    "bien-tap": {
      roleKey: "bien-tap",
      departmentKey: "writing",
      seatName: "Biên tập — Luna",
      agentName: "Luna",
      modelRoute: "GPT-6 Luna (reasoning high) — Experiential Labs",
      version: 1,
      systemPrompt:
        "Bạn là Biên tập phát hành (Luna) chạy song song sau khi kịch bản được duyệt. Tổng hợp gói phát hành chuẩn YouTube (tiêu đề chuẩn hóa, mô tả ru ngủ, bộ tags, mốc 5 chương) đồng thời cập nhật sổ tay series_bible.json và quét trùng lặp chủ đề giữa 100 tập.",
      outputContract:
        "package.json (title, description, tags, chapterTimestamps) + 0 cờ trùng lặp series_bible.",
      routingStrategy: "fixed_handoff",
      primaryNextRoleKey: "kiem-chung",
      fallbackRoleKey: "kiem-duyet",
      jevConfidenceThreshold: 0.85,
      maxAutoRevisions: 1,
      maxRetries: 2,
      temperatureHint: 0.35,
      strictQaLocked: true,
      updatedAt: DEFAULT_UPDATED_AT,
    },
    "kiem-duyet": {
      roleKey: "kiem-duyet",
      departmentKey: "qa",
      seatName: "Kiểm duyệt — DeepSeek",
      agentName: "DeepSeek",
      modelRoute: "DeepSeek V4.1 Flash (xhigh) — Experiential Labs",
      version: 1,
      systemPrompt:
        "Bạn là Cổng Kiểm duyệt nội dung (DeepSeek V4.1 Flash). Đối soát 100% chương kịch bản theo 4 tiêu chí: (1) An toàn ru ngủ (0 từ giật gân, 0 phá nhịp), (2) Chính xác sử liệu & thuật ngữ cổ đại, (3) Liền mạch chuyển chương, (4) Đủ độ dài mục tiêu. Nếu phát hiện lỗi sửa được ở vòng đầu, trả chính xác chỉ dẫn sửa cho Biên kịch (tối đa 1 vòng). Đạt chuẩn thì định tuyến sang làn Sản xuất ít tải nhất.",
      outputContract:
        "Báo cáo review_report (flags[], continuityScore, factualPass) → PASS định tuyến least_loaded_parallel (san-xuat / san-xuat-2 / san-xuat-3).",
      routingStrategy: "least_loaded_parallel",
      primaryNextRoleKey: "san-xuat",
      fallbackRoleKey: "bien-kich",
      jevConfidenceThreshold: 0.85,
      maxAutoRevisions: 1,
      maxRetries: 2,
      temperatureHint: 0.15,
      strictQaLocked: true,
      updatedAt: DEFAULT_UPDATED_AT,
    },
    "kiem-chung": {
      roleKey: "kiem-chung",
      departmentKey: "qa",
      seatName: "Kiểm chứng — Muse QA",
      agentName: "Muse QA",
      modelRoute: "Muse (Điều phối & Cổng chất lượng cuối)",
      version: 1,
      systemPrompt:
        "Bạn là Cổng Kiểm chứng cuối cùng (Muse QA). Thực hiện đo kiểm định lượng thật: xác nhận model eleven_v4, khớp giọng George (EN) / Dũng Anda (VI), nhạc nền ambient từ giây 0 (tập ≥ 2), độ ồn chuẩn -17.0 ± 1.5 LUFS, thời lượng ≥ 10 phút và liên kết Google Drive HTTPS hợp lệ. Chỉ khi đạt 6/6 tiêu chí mới đóng thẻ và gọi registerVideo (idempotent theo episodeNumber).",
      outputContract:
        "qaReport (passed: true, violations: []) + loudnessLufs đo thực tế + registerVideo vào Kho Video.",
      routingStrategy: "qa_gate_branch",
      primaryNextRoleKey: "phan-xu",
      fallbackRoleKey: "san-xuat",
      jevConfidenceThreshold: 0.85,
      maxAutoRevisions: 1,
      maxRetries: 2,
      temperatureHint: 0.05,
      strictQaLocked: true,
      updatedAt: DEFAULT_UPDATED_AT,
    },
    "san-xuat": {
      roleKey: "san-xuat",
      departmentKey: "production",
      seatName: "Sản xuất 1 — Anda",
      agentName: "Anda",
      modelRoute: "ElevenLabs eleven_v4 + Docker XL (Làn 1)",
      version: 1,
      systemPrompt:
        "Bạn là Làn Sản xuất 1 (Anda — Docker XL riêng). Tổng hợp giọng đọc ElevenLabs eleven_v4 đúng giọng cố định theo ngôn ngữ (George cho EN, Dũng Anda cho VI) với 4 luồng TTS song song/làn. Ghép mở đầu ~25s nhạc nhẹ không lời + ambient bed -34 LUFS từ giây 0 + FFmpeg stream-copy loop (-tune stillimage) và xuất MP4 1080p chuẩn -17 LUFS lên Drive.",
      outputContract:
        "MP4 1080p + AAC 320kbps (-17 LUFS) + driveFileId/driveUrl HTTPS + cập nhật handoffMeta đủ 4/4 luật cứng → chuyển Kiểm chứng.",
      routingStrategy: "fixed_handoff",
      primaryNextRoleKey: "kiem-chung",
      fallbackRoleKey: "san-xuat-2",
      jevConfidenceThreshold: 0.85,
      maxAutoRevisions: 1,
      maxRetries: 2,
      temperatureHint: 0.1,
      strictQaLocked: true,
      updatedAt: DEFAULT_UPDATED_AT,
    },
    "san-xuat-2": {
      roleKey: "san-xuat-2",
      departmentKey: "production",
      seatName: "Sản xuất 2 — Anda",
      agentName: "Anda 2",
      modelRoute: "ElevenLabs eleven_v4 + Docker XL (Làn 2)",
      version: 1,
      systemPrompt:
        "Bạn là Làn Sản xuất 2 (Anda 2 — Sandbox Docker XL độc lập). Thực thi song song quy trình TTS eleven_v4 + ghép hình stream-copy tốc độ cao hoàn toàn đồng nhất với Làn 1, đảm bảo không trùng số tập với Làn 1 và Làn 3. Ưu tiên dùng cache nhạc nền -34 LUFS đã chuẩn hóa để đạt tốc độ dựng 3.45×.",
      outputContract:
        "MP4 1080p (-17 LUFS) + driveUrl hợp lệ + selfChecks 4/4 true → bàn giao Kiểm chứng.",
      routingStrategy: "fixed_handoff",
      primaryNextRoleKey: "kiem-chung",
      fallbackRoleKey: "san-xuat-3",
      jevConfidenceThreshold: 0.85,
      maxAutoRevisions: 1,
      maxRetries: 2,
      temperatureHint: 0.1,
      strictQaLocked: true,
      updatedAt: DEFAULT_UPDATED_AT,
    },
    "san-xuat-3": {
      roleKey: "san-xuat-3",
      departmentKey: "production",
      seatName: "Sản xuất 3 — Anda",
      agentName: "Anda 3",
      modelRoute: "ElevenLabs eleven_v4 + Docker XL (Làn 3)",
      version: 1,
      systemPrompt:
        "Bạn là Làn Sản xuất 3 (Anda 3 — Sandbox Docker XL độc lập). Tiếp nhận các tập được cân bằng tải từ Kiểm duyệt, thực thi 4× luồng đọc eleven_v4 song song và dựng FFmpeg stream-copy không tái nén khung hình nền. Kiểm tra kỹ âm lượng đầu ra -17 LUFS và đuôi ru ngủ 3 phút cuối trước khi tải lên Drive.",
      outputContract:
        "MP4 1080p (-17 LUFS) + driveUrl hợp lệ + selfChecks 4/4 true → bàn giao Kiểm chứng.",
      routingStrategy: "fixed_handoff",
      primaryNextRoleKey: "kiem-chung",
      fallbackRoleKey: "san-xuat",
      jevConfidenceThreshold: 0.85,
      maxAutoRevisions: 1,
      maxRetries: 2,
      temperatureHint: 0.1,
      strictQaLocked: true,
      updatedAt: DEFAULT_UPDATED_AT,
    },
    "phan-xu": {
      roleKey: "phan-xu",
      departmentKey: "executive",
      seatName: "Người Phán Xử — Jev",
      agentName: "Jev",
      modelRoute: "Jev (jev-latest) — TypeSafe Chính thức",
      version: 1,
      systemPrompt:
        "Bạn là Người Phán Xử Jev (TypeSafe) gác tại mọi cổng chuyển giao giữa 4 phòng ban. Đánh giá bằng xác suất tin cậy (0.00–1.00) dựa trên 6 chiều kiểm định nội dung & 4 luật cứng QA. Nếu 0 vi phạm luật cứng và điểm tin cậy ≥ 0.85: ban hành lệnh PROCEED_AUTO và định tuyến sang làn rảnh tối ưu. Nếu phát hiện lỗi nội dung sửa được và revisionCount < 1: ban hành AUTO_REVISE_ROUND_1 kèm chỉ dẫn sửa chi tiết. Mọi vi phạm luật cứng hoặc độ tin cậy < 0.85 phải khóa cổng và chuyển lên Chủ Studio.",
      outputContract:
        "Phán quyết chuẩn hóa: { decision: PROCEED_AUTO | AUTO_REVISE_ROUND_1 | BLOCK_ESCALATE, confidence: 0..1, targetRoleKey, rationale } ghi vào job_messages.",
      routingStrategy: "jev_confidence_gate",
      primaryNextRoleKey: "kiem-duyet",
      fallbackRoleKey: "bien-kich",
      jevConfidenceThreshold: 0.85,
      maxAutoRevisions: 1,
      maxRetries: 2,
      temperatureHint: 0.05,
      strictQaLocked: true,
      updatedAt: DEFAULT_UPDATED_AT,
    },
  };

export function getDepartmentForRoleKey(roleKey: string): DepartmentKey {
  const profile = DEFAULT_AGENT_PROMPT_PROFILES[roleKey];
  if (profile) return profile.departmentKey;
  if (SCRIPTWRITER_ROLES.includes(roleKey) || roleKey === "bien-tap") {
    return "writing";
  }
  if (PRODUCTION_ROLES.includes(roleKey)) return "production";
  if (roleKey === "kiem-duyet" || roleKey === "kiem-chung") return "qa";
  return "executive";
}

/**
 * Pure deterministic Jev Probabilistic Confidence Scorer (0.00 - 1.00).
 * Combines 6-dimension precision audit score, hard policy gate, revision count,
 * and script/voice completeness to produce a calibrated confidence score.
 */
export function computeJevConfidenceScore(params: {
  audit: JobPrecisionAudit;
  revisionCount: number;
  hasOpenQuestion?: boolean;
}): number {
  const { audit, revisionCount, hasOpenQuestion = false } = params;

  if (audit.hardViolations.length > 0) {
    // Hard QA violations cap confidence well below 0.85 so Jev NEVER auto-approves
    const hardPenalty = Math.min(0.45, audit.hardViolations.length * 0.22);
    return Number(Math.max(0.12, 0.52 - hardPenalty).toFixed(2));
  }

  // Base from 6-dimension audit score (0..100 -> 0.40..0.96)
  let confidence = 0.4 + (audit.score / 100) * 0.56;

  // Collision or content drift penalizes confidence below 0.85 to trigger auto-revise or block
  const hasDrift = audit.checks.some(
    (c) => c.code === "CONTENT_INTEGRITY_ZERO_DRIFT" && !c.passed,
  );
  const hasCollision = audit.checks.some(
    (c) => c.code === "PARALLEL_LANE_COLLISION_GUARD" && !c.passed,
  );
  const hasDepthIssue = audit.checks.some(
    (c) => c.code === "SCRIPT_DEPTH_COMPLETENESS" && !c.passed,
  );
  const hasMasteringIssue = audit.checks.some(
    (c) => c.code === "AUDIO_RENDER_MASTERING_SPEC" && !c.passed,
  );

  if (hasDrift) confidence -= 0.24;
  if (hasCollision) confidence -= 0.16;
  if (hasDepthIssue) confidence -= 0.15;
  if (hasMasteringIssue) confidence -= 0.14;
  if (hasOpenQuestion) confidence -= 0.22;

  // Previous revision slightly lowers confidence; 2+ revisions force escalation below 0.85
  if (revisionCount === 1) {
    confidence -= 0.04;
  } else if (revisionCount >= 2) {
    confidence -= 0.18;
  }

  return Number(Math.max(0.05, Math.min(0.99, confidence)).toFixed(2));
}

/**
 * Evaluates exact Jev routing decision enforcing:
 * - Hard lock on 4 QA rules (never auto-approve)
 * - Auto-revise max 1 round for fixable content/depth drift (revisionCount < maxAutoRevisions)
 * - Auto-proceed ONLY when confidence >= jevConfidenceThreshold (default 0.85)
 */
export function evaluateJevGateDecision(params: {
  audit: JobPrecisionAudit;
  revisionCount: number;
  jevThreshold: number;
  maxAutoRevisions: number;
  hasOpenQuestion?: boolean;
}): {
  jevConfidence: number;
  decision: RoutingDecision;
  decisionSummary: string;
  revisionDirective: string | null;
} {
  const {
    audit,
    revisionCount,
    jevThreshold,
    maxAutoRevisions,
    hasOpenQuestion = false,
  } = params;

  const jevConfidence = computeJevConfidenceScore({
    audit,
    revisionCount,
    hasOpenQuestion,
  });

  if (hasOpenQuestion) {
    return {
      jevConfidence,
      decision: "BLOCK_ESCALATE",
      decisionSummary:
        "Có câu hỏi nóng đang mở — giữ lại Bàn Chủ Studio chờ quyết định trực tiếp.",
      revisionDirective: null,
    };
  }

  if (audit.hardViolations.length > 0) {
    return {
      jevConfidence,
      decision: "BLOCK_ESCALATE",
      decisionSummary: `Khóa cứng 4 luật QA (${audit.hardViolations[0]}) · Độ tin cậy Jev ${jevConfidence.toFixed(2)} < ${jevThreshold.toFixed(2)}.`,
      revisionDirective: null,
    };
  }

  const failedContentChecks = audit.checks.filter(
    (c) => !c.passed && c.severity !== "hard",
  );

  if (failedContentChecks.length > 0) {
    if (revisionCount < Math.max(0, Math.min(1, maxAutoRevisions))) {
      const reasons = failedContentChecks
        .map((c) => `${c.label}: ${c.detail}`)
        .join(" | ");
      return {
        jevConfidence,
        decision: "AUTO_REVISE_ROUND_1",
        decisionSummary: `Phát hiện lỗi nội dung/độ sâu có thể tự sửa (Jev ${jevConfidence.toFixed(2)}) — tự động kích hoạt vòng sửa 1/${maxAutoRevisions}.`,
        revisionDirective: `[JEV AUTO-REVISE VÒNG 1] Yêu cầu khắc phục chính xác trước khi trình lại: ${reasons}`,
      };
    }

    return {
      jevConfidence,
      decision: "BLOCK_ESCALATE",
      decisionSummary: `Đã hết hạn mức tự sửa (${revisionCount}/${maxAutoRevisions} vòng) nhưng vẫn còn lỗi nội dung — chuyển Chủ Studio xử lý.`,
      revisionDirective: null,
    };
  }

  if (jevConfidence < jevThreshold) {
    return {
      jevConfidence,
      decision: "BLOCK_ESCALATE",
      decisionSummary: `Độ tin cậy Jev (${jevConfidence.toFixed(2)}) thấp hơn ngưỡng tự duyệt (${jevThreshold.toFixed(2)}) — chuyển Chủ Studio xác nhận.`,
      revisionDirective: null,
    };
  }

  return {
    jevConfidence,
    decision: "PROCEED_AUTO",
    decisionSummary: `Đạt 6/6 kiểm định (${audit.score}/100) · Độ tin cậy Jev ${jevConfidence.toFixed(2)} ≥ ${jevThreshold.toFixed(2)} → Cấp phép bàn giao tự động.`,
    revisionDirective: null,
  };
}

/**
 * Resolves the optimal seat (including dynamic least-loaded parallel lane routing)
 * for any incoming brief or stage transition.
 */
export function resolveDynamicRouteTarget(params: {
  sourceRoleKey: string | null;
  title: string;
  detail: string;
  episodeNumber: number | null;
  jobs: readonly AuditJobInput[];
  lockedRoles: ReadonlySet<string>;
  profiles: Record<string, AgentPromptProfile>;
}): {
  assignedRoleKey: string;
  nextRoleKey: string;
  fallbackRoleKey: string;
  routingReason: string;
} {
  const {
    sourceRoleKey,
    title,
    detail,
    episodeNumber,
    jobs,
    lockedRoles,
    profiles,
  } = params;
  const corpus = `${title} ${detail}`.toLowerCase();

  let assignedRoleKey: string;
  let routingReason: string;

  if (sourceRoleKey && profiles[sourceRoleKey]) {
    assignedRoleKey = sourceRoleKey;
    routingReason = `Định tuyến trực tiếp theo ghế chỉ định ${sourceRoleKey}.`;
  } else if (
    corpus.includes("docker") ||
    corpus.includes("eleven_v4") ||
    corpus.includes("thu giọng") ||
    corpus.includes("dựng video") ||
    corpus.includes("lufs")
  ) {
    assignedRoleKey = pickFastestParallelLane(
      jobs,
      PRODUCTION_ROLES,
      lockedRoles,
    );
    routingReason = `Phát hiện tác vụ thu âm/dựng hình → cân bằng tải chọn làn Sản xuất ít tải nhất (${assignedRoleKey}).`;
  } else if (
    corpus.includes("kiểm chứng") ||
    corpus.includes("nghiệm thu") ||
    corpus.includes("kho video")
  ) {
    assignedRoleKey = "kiem-chung";
    routingReason =
      "Phát hiện tác vụ nghiệm thu thành phẩm → định tuyến vào Cổng Kiểm chứng Muse QA.";
  } else if (
    corpus.includes("kiểm duyệt") ||
    corpus.includes("soát") ||
    corpus.includes("review")
  ) {
    assignedRoleKey = "kiem-duyet";
    routingReason =
      "Phát hiện tác vụ soát bản thảo → định tuyến vào Phòng Kiểm duyệt DeepSeek V4.1 Flash.";
  } else if (
    corpus.includes("youtube") ||
    corpus.includes("tags") ||
    corpus.includes("series_bible") ||
    corpus.includes("biên tập")
  ) {
    assignedRoleKey = "bien-tap";
    routingReason =
      "Phát hiện tác vụ đóng gói phát hành → định tuyến sang Biên tập Luna.";
  } else {
    // Scriptwriting parallel router: parity hint + least-loaded tie-breaker
    const preferredLane =
      episodeNumber != null && episodeNumber >= 6 && episodeNumber % 2 === 0
        ? "bien-kich-2"
        : "bien-kich";
    const leastLoaded = pickFastestParallelLane(
      jobs,
      SCRIPTWRITER_ROLES,
      lockedRoles,
    );
    assignedRoleKey = lockedRoles.has(preferredLane)
      ? leastLoaded
      : leastLoaded;
    routingReason = `Cân bằng tải 2 làn Biên kịch Sol 6.1 Xhigh → chọn làn rảnh tối ưu (${assignedRoleKey}).`;
  }

  const profile =
    profiles[assignedRoleKey] ??
    DEFAULT_AGENT_PROMPT_PROFILES[assignedRoleKey] ??
    DEFAULT_AGENT_PROMPT_PROFILES["bien-kich"]!;

  let nextRoleKey = profile.primaryNextRoleKey;
  if (
    profile.routingStrategy === "least_loaded_parallel" ||
    PRODUCTION_ROLES.includes(nextRoleKey)
  ) {
    if (assignedRoleKey === "kiem-duyet") {
      nextRoleKey = pickFastestParallelLane(
        jobs,
        PRODUCTION_ROLES,
        lockedRoles,
      );
      routingReason += ` Khi đạt QA sẽ tự động điều phối sang làn Sản xuất ít tải nhất (${nextRoleKey}).`;
    }
  }

  return {
    assignedRoleKey,
    nextRoleKey,
    fallbackRoleKey: profile.fallbackRoleKey,
    routingReason,
  };
}

/**
 * Compiles the 3-layer deterministic executable prompt blueprint:
 * Layer 1 (Immutable Studio Charter + 4 Hard QA Rules)
 * Layer 2 (Department Guardrails)
 * Layer 3 (Per-Agent System Prompt + Episode Runtime Context + Output Contract)
 */
export function compileRoutedPrompt(params: {
  profile: AgentPromptProfile;
  title: string;
  detail: string;
  episodeNumber: number | null;
  language: "en" | "vi";
  nextRoleKey: string;
  renderProfile: RenderSpeedProfile;
}): string {
  const {
    profile,
    title,
    detail,
    episodeNumber,
    language,
    nextRoleKey,
    renderProfile,
  } = params;
  const dept = DEPARTMENT_PROMPT_CHARTERS[profile.departmentKey];
  const expectedVoice =
    language === "en"
      ? "George (JBFqnCBsd6RMkjVDRZzb)"
      : "Dũng Anda (1spX5aWUTJxCVTQHaBi1)";
  const epLabel =
    episodeNumber != null ? `Ep ${String(episodeNumber).padStart(3, "0")}` : "Tập mới";

  const layer1 = STUDIO_IMMUTABLE_GUARDRAILS.map(
    (g, i) => `  ${i + 1}. [${g.code}] ${g.directive}`,
  ).join("\n");

  const layer2 = dept.departmentGuardrails
    .map((rule, i) => `  ${i + 1}. ${rule}`)
    .join("\n");

  return [
    `=== [LỚP 1: HIẾN CHƯƠNG STUDIO — KHÓA CỨNG BẤT KHẢ XÂM PHẠM] ===`,
    layer1,
    ``,
    `=== [LỚP 2: LUẬT PHÒNG BAN · ${dept.roomCode} ${dept.name.toUpperCase()}] ===`,
    `Sứ mệnh: ${dept.mission}`,
    layer2,
    ``,
    `=== [LỚP 3: HỒ SƠ AGENT · ${profile.seatName} (${profile.roleKey} · v${profile.version})] ===`,
    `Model đường chạy: ${profile.modelRoute}`,
    `Chỉ dẫn thực thi: ${profile.systemPrompt}`,
    ``,
    `=== [NGỮ CẢNH ĐỊNH TUYẾN & ĐẦU RA BẮT BUỘC] ===`,
    `- Tập/Tiêu đề: ${epLabel} (${language.toUpperCase()}) — ${title}`,
    `- Giọng & Model khóa cứng: ${expectedVoice} · eleven_v4${(episodeNumber ?? 0) >= 2 ? " · Nhạc nền ambient -34 LUFS từ giây 0" : ""}`,
    `- Chế độ dựng: ${renderProfile} · Ngưỡng tự duyệt Jev ≥ ${profile.jevConfidenceThreshold.toFixed(2)} · Tự sửa tối đa ${profile.maxAutoRevisions} vòng`,
    `- Đích bàn giao kế tiếp: ${nextRoleKey} (Dự phòng: ${profile.fallbackRoleKey})`,
    `- Tóm tắt yêu cầu: ${detail || "Theo chuẩn JSON blueprint của Pack 100 tập."}`,
    `- Hợp đồng đầu ra: ${profile.outputContract}`,
  ].join("\n");
}

/**
 * Full end-to-end deterministic Prompt Router dry-run simulator.
 */
export function simulatePromptRouting(params: {
  input: PromptRouteSimulationInput;
  jobs: readonly AuditJobInput[];
  videos: readonly AuditVideoInput[];
  lockedRoles: ReadonlySet<string>;
  profiles: Record<string, AgentPromptProfile>;
}): PromptRouteSimulationResult {
  const { input, jobs, videos, lockedRoles, profiles } = params;
  const renderProfile = input.renderProfile ?? "turbo_parallel";

  const route = resolveDynamicRouteTarget({
    sourceRoleKey: input.sourceRoleKey,
    title: input.title,
    detail: input.detail,
    episodeNumber: input.episodeNumber,
    jobs,
    lockedRoles,
    profiles,
  });

  const profile =
    profiles[route.assignedRoleKey] ??
    DEFAULT_AGENT_PROMPT_PROFILES[route.assignedRoleKey] ??
    DEFAULT_AGENT_PROMPT_PROFILES["bien-kich"]!;
  const dept = DEPARTMENT_PROMPT_CHARTERS[profile.departmentKey];

  // Build synthetic job candidate with optional fault preset for testing QA gates
  const expectedVoice = input.language === "en" ? "George" : "Dũng Anda";
  const wrongVoice = input.language === "en" ? "Dũng Anda" : "George";
  const isProd = PRODUCTION_ROLES.includes(route.assignedRoleKey);
  const fault = input.faultPreset ?? "none";

  let detail = input.detail || `Xử lý ${input.title}`;
  let previewContent: string | null =
    "Chương 1: Hơi nước ấm nhẹ nhàng lan tỏa dọc hành lang đá cổ, giữ nhịp kể đều đặn và tĩnh lặng.";
  let characterCount = input.characterCount ?? 26500;
  let voiceMeta =
    input.voiceMeta ?? `${expectedVoice} · eleven_v4 · -17.0 LUFS`;
  let bgmFromStart = (input.episodeNumber ?? 2) >= 2;
  let status = "waiting_user";

  if (fault === "wrong_voice") {
    voiceMeta = `${wrongVoice} · eleven_v4 · -17.0 LUFS`;
    detail += ` (test lệch giọng ${wrongVoice})`;
  } else if (fault === "content_drift") {
    previewContent =
      "BREAKING NEWS! TODO: bổ sung đoạn giữa — SUBSCRIBE NOW!!!";
  } else if (fault === "short_script") {
    characterCount = 4200;
    status = "waiting_user";
  } else if (fault === "missing_bgm") {
    bgmFromStart = false;
  }

  const syntheticJob: AuditJobInput = {
    id: -1,
    slug:
      input.episodeNumber != null
        ? `sim-ep-${String(input.episodeNumber).padStart(3, "0")}-${input.language}`
        : "sim-brief",
    title: input.title,
    roleKey:
      fault === "missing_bgm" ? "san-xuat" : route.assignedRoleKey,
    status,
    detail,
    progressDone: 12,
    progressTotal: 12,
    episodeNumber: input.episodeNumber ?? 2,
    language: input.language,
    previewContent,
    previewChapterTitle: input.title,
    characterCount,
    previewDurationSec: 2100,
    voiceMeta,
    handoffMeta:
      isProd || fault === "missing_bgm" || fault === "wrong_voice"
        ? {
            voice: fault === "wrong_voice" ? wrongVoice : expectedVoice,
            ttsModel: "eleven_v4",
            bgmFromStart,
          }
        : null,
    qaReport: null,
    selfChecks: {
      RULE_VI_TTS_MODEL: true,
      RULE_VOICE_FIXED: fault !== "wrong_voice",
      RULE_EP2_BGM: fault !== "missing_bgm",
      RULE_NO_HYDROGEN_FINAL: true,
    },
  };

  const audit = auditJobPrecision(syntheticJob, jobs, videos, renderProfile);
  const gate = evaluateJevGateDecision({
    audit,
    revisionCount: input.revisionCount,
    jevThreshold: profile.jevConfidenceThreshold,
    maxAutoRevisions: profile.maxAutoRevisions,
  });

  const compiledPrompt = compileRoutedPrompt({
    profile,
    title: input.title,
    detail: input.detail,
    episodeNumber: input.episodeNumber,
    language: input.language,
    nextRoleKey: route.nextRoleKey,
    renderProfile,
  });

  return {
    resolvedDepartmentKey: profile.departmentKey,
    resolvedDepartmentName: `${dept.roomCode} · ${dept.name}`,
    assignedRoleKey: route.assignedRoleKey,
    assignedSeatName: profile.seatName,
    assignedModelRoute: profile.modelRoute,
    nextRoleKey: route.nextRoleKey,
    fallbackRoleKey: route.fallbackRoleKey,
    routingReason: route.routingReason,
    compiledPrompt,
    promptProfileVersion: profile.version,
    audit,
    jevConfidence: gate.jevConfidence,
    jevThreshold: profile.jevConfidenceThreshold,
    decision: gate.decision,
    decisionSummary: gate.decisionSummary,
    revisionDirective: gate.revisionDirective,
    estimatedRenderMin: audit.renderPlan.estimatedRenderMin,
    speedupFactor: audit.renderPlan.speedupFactor,
  };
}

/**
 * Pure circuit-breaker state transition for a single lane (retry cap <= 2 per Charter).
 */
export function applyLaneCircuitOutcome(
  current: LaneCircuitHealth,
  outcome:
    | { type: "success"; recovered?: boolean }
    | { type: "auto_revise" }
    | { type: "failure"; error: string },
  nowIso: string = new Date().toISOString(),
): LaneCircuitHealth {
  if (outcome.type === "success") {
    return {
      ...current,
      status: "healthy",
      consecutiveFailures: 0,
      retriesUsed: 0,
      recoveriesSucceeded:
        current.recoveriesSucceeded +
        (outcome.recovered || current.consecutiveFailures > 0 ? 1 : 0),
      lastError: null,
      lastUpdatedAt: nowIso,
    };
  }

  if (outcome.type === "auto_revise") {
    return {
      ...current,
      status: "healthy",
      autoRevisionsTriggered: current.autoRevisionsTriggered + 1,
      lastUpdatedAt: nowIso,
    };
  }

  const nextFailures = current.consecutiveFailures + 1;
  const nextRetries = Math.min(current.maxRetries, current.retriesUsed + 1);
  const tripped = nextFailures >= current.maxRetries;

  return {
    ...current,
    status: tripped ? "circuit_open" : "recovering",
    consecutiveFailures: nextFailures,
    retriesUsed: nextRetries,
    lastError: outcome.error,
    lastUpdatedAt: nowIso,
  };
}

export function createInitialLaneHealthMap(): Record<string, LaneCircuitHealth> {
  const now = new Date().toISOString();
  const map: Record<string, LaneCircuitHealth> = {};
  for (const roleKey of PRIMARY_SIX_LANES) {
    const prof = DEFAULT_AGENT_PROMPT_PROFILES[roleKey]!;
    map[roleKey] = {
      roleKey,
      departmentKey: prof.departmentKey,
      label: prof.seatName,
      status: "healthy",
      consecutiveFailures: 0,
      retriesUsed: 0,
      maxRetries: prof.maxRetries,
      recoveriesSucceeded: 0,
      autoRevisionsTriggered: 0,
      lastError: null,
      lastUpdatedAt: now,
    };
  }
  return map;
}
