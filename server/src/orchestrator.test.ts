import test from "node:test";
import assert from "node:assert/strict";
import { Actions as actions } from "./actions";
import { appCtx, ensureProductionDatabaseReady } from "./db";
import {
  auditJobPrecision,
  computeRenderLaneOptimization,
  isSafeHttpUrl,
  pickFastestParallelLane,
  ServerOrchestratorRuntime,
  type AuditJobInput,
} from "./orchestrator";

function makeAuditJob(overrides: Partial<AuditJobInput> = {}): AuditJobInput {
  return {
    id: overrides.id ?? 1,
    slug: overrides.slug ?? "ep-010-en",
    title: overrides.title ?? "Ep 010 EN — Ancient Roman Aqueduct Maintenance",
    roleKey: overrides.roleKey ?? "san-xuat",
    status: overrides.status ?? "running",
    detail:
      overrides.detail ??
      "Đọc giọng George (eleven_v4) kèm nhạc nền ambient ngay từ đầu, dựng video 1080p.",
    progressDone: overrides.progressDone ?? 3,
    progressTotal: overrides.progressTotal ?? 5,
    episodeNumber: overrides.episodeNumber ?? 10,
    language: overrides.language ?? "EN",
    previewContent:
      overrides.previewContent ??
      "Chapter 1: As twilight settles over the stone arches outside Rome, the water inspectors measure the slow current through the limestone basin with calm, steady patience.",
    previewChapterTitle: overrides.previewChapterTitle ?? "Chapter 1 — Stone Arches",
    characterCount: overrides.characterCount ?? 29500,
    previewDurationSec: overrides.previewDurationSec ?? 2100,
    voiceMeta: overrides.voiceMeta ?? "George · eleven_v4",
    handoffMeta: overrides.handoffMeta ?? {
      voice: "George",
      ttsModel: "eleven_v4",
      bgmFromStart: true,
    },
    qaReport: overrides.qaReport ?? {
      passed: true,
      checkedBy: "kiem-chung",
      violations: [],
    },
    selfChecks: overrides.selfChecks ?? {
      RULE_VI_TTS_MODEL: true,
      RULE_VOICE_FIXED: true,
      RULE_EP2_BGM: true,
      RULE_NO_HYDROGEN_FINAL: true,
    },
  };
}

test("Pure Precision QA Engine: 6-dimension audit catches content drift, voice mismatch, and duplicate episode collisions", () => {
  const cleanEn = makeAuditJob();
  const cleanAudit = auditJobPrecision(cleanEn, [cleanEn], [], "turbo_parallel");
  assert.equal(cleanAudit.score, 100);
  assert.equal(cleanAudit.verdict, "PASS");
  assert.equal(cleanAudit.checks.length, 6);
  assert.ok(cleanAudit.checks.every((c) => c.passed));

  // Content drift: placeholder & sensationalist clickbait must fail CONTENT_INTEGRITY_ZERO_DRIFT
  const driftedJob = makeAuditJob({
    id: 2,
    previewContent:
      "TODO: insert chapter here — SHOCKING SECRET! Subscribe now to see what happened!",
  });
  const driftedAudit = auditJobPrecision(
    driftedJob,
    [driftedJob],
    [],
    "precision_max"
  );
  const driftCheck = driftedAudit.checks.find(
    (c) => c.code === "CONTENT_INTEGRITY_ZERO_DRIFT"
  );
  assert.equal(driftCheck?.passed, false);
  assert.ok(driftedAudit.score < 100);

  // Language/Voice alignment: EN job using Vietnamese voice Dũng Anda must BLOCK
  const wrongVoiceJob = makeAuditJob({
    id: 3,
    language: "EN",
    voiceMeta: "Dũng Anda · eleven_v4",
    handoffMeta: {
      voice: "Dũng Anda",
      ttsModel: "eleven_v4",
      bgmFromStart: true,
    },
  });
  const wrongVoiceAudit = auditJobPrecision(
    wrongVoiceJob,
    [wrongVoiceJob],
    [],
    "turbo_parallel"
  );
  assert.equal(wrongVoiceAudit.verdict, "BLOCK");
  assert.ok(
    wrongVoiceAudit.hardViolations.some((v) => v.includes("RULE_VOICE_FIXED"))
  );

  // Parallel lane collision guard: same episode actively running in 2 lanes
  const laneA = makeAuditJob({ id: 10, episodeNumber: 42, roleKey: "san-xuat", status: "running" });
  const laneB = makeAuditJob({ id: 11, episodeNumber: 42, roleKey: "san-xuat-2", status: "running" });
  const collisionAudit = auditJobPrecision(
    laneA,
    [laneA, laneB],
    [],
    "turbo_parallel"
  );
  const collisionCheck = collisionAudit.checks.find(
    (c) => c.code === "PARALLEL_LANE_COLLISION_GUARD"
  );
  assert.equal(collisionCheck?.passed, false);
  assert.equal(collisionAudit.verdict, "BLOCK");
});

test("Render Speed Optimizer & URL Safety Validator", () => {
  const standard = computeRenderLaneOptimization("standard", 1);
  const turbo = computeRenderLaneOptimization("turbo_parallel", 3);
  const precision = computeRenderLaneOptimization("precision_max", 3);

  assert.equal(standard.speedupFactor, 1);
  assert.ok(
    turbo.speedupFactor >= 3.0,
    `Expected turbo_parallel speedup >= 3.0x, got ${turbo.speedupFactor}x`
  );
  assert.ok(turbo.estimatedRenderMin < standard.estimatedRenderMin);
  assert.ok(precision.speedupFactor > 1.5);

  // Least-loaded lane picking
  const lane = pickFastestParallelLane(
    [
      makeAuditJob({ id: 1, roleKey: "san-xuat", status: "running", progressDone: 1, progressTotal: 5 }),
      makeAuditJob({ id: 2, roleKey: "san-xuat-2", status: "running", progressDone: 2, progressTotal: 5 }),
      makeAuditJob({ id: 3, roleKey: "san-xuat-3", status: "queued", progressDone: 0, progressTotal: 5 }),
    ],
    ["san-xuat", "san-xuat-2", "san-xuat-3"],
    new Set<string>()
  );
  assert.equal(lane, "san-xuat-3");

  // Strict http/https URL guard
  assert.equal(isSafeHttpUrl("https://drive.google.com/file/d/abc/view"), true);
  assert.equal(isSafeHttpUrl("http://localhost:3000/video.mp4"), true);
  assert.equal(isSafeHttpUrl("javascript:alert(1)"), false);
  assert.equal(isSafeHttpUrl("data:text/html,<script>alert(1)</script>"), false);
  assert.equal(isSafeHttpUrl("ftp://files.example.com/v.mp4"), false);
});

test("ServerOrchestratorRuntime mutex serializes concurrent calls without race conditions", async () => {
  const runtime = new ServerOrchestratorRuntime();
  const order: string[] = [];

  await Promise.all([
    runtime.runExclusive(async () => {
      order.push("start-1");
      await new Promise((r) => setTimeout(r, 25));
      order.push("end-1");
    }),
    runtime.runExclusive(async () => {
      order.push("start-2");
      await new Promise((r) => setTimeout(r, 5));
      order.push("end-2");
    }),
  ]);

  assert.deepEqual(order, ["start-1", "end-1", "start-2", "end-2"]);
  assert.equal(runtime.mutexExecutions, 2);
  assert.ok(runtime.mutexContentionWaits >= 1);
});

test("v6 Backend Actions: runPrecisionAudit, getBackendEngineMetrics, atomic runAutomationCycle & unsafe URL rejection", async (t) => {
  await ensureProductionDatabaseReady(actions as any);

  await t.test("getBackendEngineMetrics returns valid accuracy & render speedup metrics", async () => {
    const res = await actions.getBackendEngineMetrics.handler(
      { renderProfile: "turbo_parallel" },
      appCtx
    );
    assert.equal(res.ok, true);
    assert.equal(res.metrics.renderProfile, "turbo_parallel");
    assert.ok(res.metrics.contentAccuracyPercent >= 0 && res.metrics.contentAccuracyPercent <= 100);
    assert.ok(res.metrics.renderSpeed.speedupFactor >= 2.5);
    assert.ok(res.metrics.auditedJobCount > 0);
  });

  await t.test("runPrecisionAudit inspects active jobs and returns structured 6-dimension checks", async () => {
    const res = await actions.runPrecisionAudit.handler(
      { renderProfile: "precision_max", enforceGate: false },
      appCtx
    );
    assert.equal(res.ok, true);
    assert.ok(res.checkedAt.length > 0);
    assert.ok(res.metrics.jobAudits.length > 0);
    assert.equal(res.metrics.jobAudits[0]!.checks.length, 6);
  });

  await t.test("runAutomationCycle executes atomically under concurrency mutex and returns fresh studio state", async () => {
    const [cycleA, cycleB] = await Promise.all([
      actions.runAutomationCycle.handler(
        {
          maxActions: 3,
          renderProfile: "turbo_parallel",
          policy: {
            autoBalanceLanes: true,
            autoSubmitCompleted: true,
            jevAutoApproveSafe: true,
            autoRegisterCompletedVideo: true,
            autoPromoteDispatches: false,
          },
        },
        appCtx
      ),
      actions.runAutomationCycle.handler(
        {
          maxActions: 2,
          renderProfile: "turbo_parallel",
          policy: {
            autoBalanceLanes: true,
            autoSubmitCompleted: true,
            jevAutoApproveSafe: true,
            autoRegisterCompletedVideo: true,
            autoPromoteDispatches: false,
          },
        },
        appCtx
      ),
    ]);

    assert.equal(cycleA.ok, true);
    assert.equal(cycleB.ok, true);
    assert.ok(cycleA.studio.jobs.length >= 100);
    assert.ok(cycleB.metrics.mutexExecutions >= 2);
    assert.ok(cycleA.executedActions.length + cycleB.executedActions.length >= 1);
  });

  await t.test("registerVideo rejects unsafe non-http(s) driveUrl", async () => {
    await assert.rejects(
      async () => {
        await actions.registerVideo.handler(
          {
            episodeNumber: 98,
            title: "Unsafe URL Test",
            driveFileId: "bad-url",
            driveUrl: "javascript:alert(1)",
            completedAt: "2026-11-28T16:00:00Z",
          },
          appCtx
        );
      },
      /driveUrl phải là đường dẫn http/
    );
  });
});
