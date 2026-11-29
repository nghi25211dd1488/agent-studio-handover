import test from "node:test";
import assert from "node:assert/strict";
import {
  applyLaneCircuitOutcome,
  compileRoutedPrompt,
  computeJevConfidenceScore,
  createInitialLaneHealthMap,
  DEFAULT_AGENT_PROMPT_PROFILES,
  DEPARTMENT_PROMPT_CHARTERS,
  evaluateJevGateDecision,
  PRIMARY_SIX_LANES,
  simulatePromptRouting,
  STUDIO_IMMUTABLE_GUARDRAILS,
} from "./promptRouter";
import { auditJobPrecision, type AuditJobInput } from "./orchestrator";

const BASE_CLEAN_JOB: AuditJobInput = {
  id: 101,
  slug: "ep-010-en",
  title: "Ep 010 EN — The Slow Craft of Roman Glassblowing",
  roleKey: "bien-kich",
  status: "waiting_user",
  detail: "Hoàn thành 15/15 chương kịch bản lịch sử ru ngủ.",
  progressDone: 15,
  progressTotal: 15,
  episodeNumber: 10,
  language: "en",
  previewContent:
    "Chapter 1: Soft amber embers glow quietly inside the limestone furnace near the river bend.",
  previewChapterTitle: "Chapter 1 — Limestone Furnace",
  characterCount: 28500,
  previewDurationSec: 2100,
  voiceMeta: "George (JBFqnCBsd6RMkjVDRZzb) · eleven_v4 · -17.0 LUFS",
  handoffMeta: null,
  qaReport: null,
  selfChecks: {
    RULE_VI_TTS_MODEL: true,
    RULE_VOICE_FIXED: true,
    RULE_EP2_BGM: true,
    RULE_NO_HYDROGEN_FINAL: true,
  },
};

test("Prompt Router charters cover all 4 departments, 9 seats, and 4 immutable QA guardrails", () => {
  assert.equal(Object.keys(DEPARTMENT_PROMPT_CHARTERS).length, 4);
  assert.equal(Object.keys(DEFAULT_AGENT_PROMPT_PROFILES).length, 9);
  assert.equal(STUDIO_IMMUTABLE_GUARDRAILS.length, 4);
  assert.equal(PRIMARY_SIX_LANES.length, 6);

  for (const profile of Object.values(DEFAULT_AGENT_PROMPT_PROFILES)) {
    assert.equal(profile.strictQaLocked, true);
    assert.equal(profile.jevConfidenceThreshold, 0.85);
    assert.equal(profile.maxAutoRevisions, 1);
    assert.equal(profile.maxRetries, 2);
  }
});

test("compileRoutedPrompt always injects Layer 1 immutable guardrails, Layer 2 department rules, and Layer 3 agent profile", () => {
  const compiled = compileRoutedPrompt({
    profile: DEFAULT_AGENT_PROMPT_PROFILES["san-xuat-2"]!,
    title: "Ep 010 EN — Roman Glassblowing",
    detail: "Thu giọng và dựng 1080p",
    episodeNumber: 10,
    language: "en",
    nextRoleKey: "kiem-chung",
    renderProfile: "turbo_parallel",
  });

  assert.match(compiled, /RULE_VI_TTS_MODEL/);
  assert.match(compiled, /RULE_VOICE_FIXED/);
  assert.match(compiled, /RULE_EP2_BGM/);
  assert.match(compiled, /RULE_NO_HYDROGEN_FINAL/);
  assert.match(compiled, /P\.03/);
  assert.match(compiled, /George \(JBFqnCBsd6RMkjVDRZzb\)/);
  assert.match(compiled, /kiem-chung/);
});

test("Jev Confidence Gate: clean job >= 0.85 PROCEEDS, content drift round 0 triggers AUTO_REVISE_ROUND_1, round 1 ESCALATES, hard violation BLOCKS", () => {
  const cleanAudit = auditJobPrecision(BASE_CLEAN_JOB, [BASE_CLEAN_JOB], [], "turbo_parallel");
  const cleanGate = evaluateJevGateDecision({
    audit: cleanAudit,
    revisionCount: 0,
    jevThreshold: 0.85,
    maxAutoRevisions: 1,
  });
  assert.equal(cleanGate.decision, "PROCEED_AUTO");
  assert.ok(cleanGate.jevConfidence >= 0.85, `Expected >= 0.85, got ${cleanGate.jevConfidence}`);

  // Fixable content drift on first pass -> AUTO_REVISE_ROUND_1
  const driftJob: AuditJobInput = {
    ...BASE_CLEAN_JOB,
    previewContent: "BREAKING NEWS! TODO fix ending SUBSCRIBE NOW!!!",
  };
  const driftAudit = auditJobPrecision(driftJob, [driftJob], [], "turbo_parallel");
  const round0Gate = evaluateJevGateDecision({
    audit: driftAudit,
    revisionCount: 0,
    jevThreshold: 0.85,
    maxAutoRevisions: 1,
  });
  assert.equal(round0Gate.decision, "AUTO_REVISE_ROUND_1");
  assert.ok(round0Gate.revisionDirective && round0Gate.revisionDirective.includes("AUTO-REVISE VÒNG 1"));

  // Same content drift AFTER already doing 1 auto-revision -> BLOCK_ESCALATE
  const round1Gate = evaluateJevGateDecision({
    audit: driftAudit,
    revisionCount: 1,
    jevThreshold: 0.85,
    maxAutoRevisions: 1,
  });
  assert.equal(round1Gate.decision, "BLOCK_ESCALATE");

  // Hard voice violation -> BLOCK_ESCALATE immediately with confidence << 0.85
  const wrongVoiceJob: AuditJobInput = {
    ...BASE_CLEAN_JOB,
    roleKey: "san-xuat",
    voiceMeta: "Dũng Anda · eleven_v4",
    handoffMeta: { voice: "Dũng Anda", ttsModel: "eleven_v4", bgmFromStart: true },
  };
  const wrongVoiceAudit = auditJobPrecision(wrongVoiceJob, [wrongVoiceJob], [], "turbo_parallel");
  const hardScore = computeJevConfidenceScore({
    audit: wrongVoiceAudit,
    revisionCount: 0,
  });
  assert.ok(hardScore < 0.6, `Hard violation confidence must be < 0.6, got ${hardScore}`);
  const hardGate = evaluateJevGateDecision({
    audit: wrongVoiceAudit,
    revisionCount: 0,
    jevThreshold: 0.85,
    maxAutoRevisions: 1,
  });
  assert.equal(hardGate.decision, "BLOCK_ESCALATE");
});

test("simulatePromptRouting dynamically picks least-loaded production lane and detects injected faults", () => {
  const busyJobs: AuditJobInput[] = [
    { ...BASE_CLEAN_JOB, id: 1, roleKey: "san-xuat", status: "running", episodeNumber: 1 },
    { ...BASE_CLEAN_JOB, id: 2, roleKey: "san-xuat-2", status: "running", episodeNumber: 2 },
  ];

  const simClean = simulatePromptRouting({
    input: {
      title: "Ep 015 EN — Medieval Apothecary Night Shift",
      detail: "Soát bản thảo kiểm duyệt trước khi bàn giao sản xuất",
      episodeNumber: 15,
      language: "en",
      sourceRoleKey: "kiem-duyet",
      characterCount: 27400,
      voiceMeta: null,
      revisionCount: 0,
      faultPreset: "none",
      renderProfile: "turbo_parallel",
    },
    jobs: busyJobs,
    videos: [],
    lockedRoles: new Set(),
    profiles: DEFAULT_AGENT_PROMPT_PROFILES,
  });

  assert.equal(simClean.assignedRoleKey, "kiem-duyet");
  assert.equal(simClean.nextRoleKey, "san-xuat-3"); // least-loaded production lane!
  assert.equal(simClean.decision, "PROCEED_AUTO");
  assert.ok(simClean.jevConfidence >= 0.85);

  const simWrongVoice = simulatePromptRouting({
    input: {
      title: "Ep 015 EN — Medieval Apothecary Night Shift",
      detail: "Dựng video Docker XL",
      episodeNumber: 15,
      language: "en",
      sourceRoleKey: "san-xuat-3",
      characterCount: 27400,
      voiceMeta: null,
      revisionCount: 0,
      faultPreset: "wrong_voice",
      renderProfile: "turbo_parallel",
    },
    jobs: busyJobs,
    videos: [],
    lockedRoles: new Set(),
    profiles: DEFAULT_AGENT_PROMPT_PROFILES,
  });

  assert.equal(simWrongVoice.decision, "BLOCK_ESCALATE");
  assert.ok(simWrongVoice.jevConfidence < 0.85);
});

test("6-lane self-healing circuit breaker retries max 2 times then trips open, and recovers on success", () => {
  const lanes = createInitialLaneHealthMap();
  let lane = lanes["san-xuat-2"]!;
  assert.equal(lane.status, "healthy");

  lane = applyLaneCircuitOutcome(lane, { type: "failure", error: "Timeout ElevenLabs 503" });
  assert.equal(lane.status, "recovering");
  assert.equal(lane.retriesUsed, 1);

  lane = applyLaneCircuitOutcome(lane, { type: "failure", error: "Timeout ElevenLabs 503" });
  assert.equal(lane.status, "circuit_open");
  assert.equal(lane.retriesUsed, 2);

  lane = applyLaneCircuitOutcome(lane, { type: "success", recovered: true });
  assert.equal(lane.status, "healthy");
  assert.equal(lane.consecutiveFailures, 0);
  assert.equal(lane.recoveriesSucceeded, 1);

  lane = applyLaneCircuitOutcome(lane, { type: "auto_revise" });
  assert.equal(lane.autoRevisionsTriggered, 1);
});
