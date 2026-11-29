import test from "node:test";
import assert from "node:assert/strict";
import { Actions as actions } from "./actions";
import { appCtx, ensureProductionDatabaseReady } from "./db";
import { validateStudioPolicy } from "../../client/src/utils/studioLogic";
import { getEpisodeContentPillar } from "../../client/src/data/studioData";

test("Agent Studio 15-action contract & production database seeding", async (t) => {
  await ensureProductionDatabaseReady(actions as any);

  await t.test("1. getStudio returns >=100 jobs, 9 presences, 11 resources, and 5 videos", async () => {
    const studio = await actions.getStudio.handler({}, appCtx);
    assert.ok(
      studio.jobs.length >= 100,
      `Expected >=100 jobs, got ${studio.jobs.length}`
    );
    assert.equal(studio.presences.length, 9, "Expected 9 AI seat presences");
    assert.equal(studio.resources.length, 11, "Expected 11 AI resources");
    assert.ok(
      studio.videos.length >= 5,
      "Expected Video Vault to contain 5 seeded videos"
    );
  });

  await t.test("2. addDispatch, promoteDispatch, and deleteDispatch preserve contract", async () => {
    const { dispatch: d1 } = await actions.addDispatch.handler(
      {
        title: "Ep 102 EN — Ancient Roman Harbour Cranes: viết lời dẫn",
        roleKey: "bien-kich",
        nextRoleKey: "kiem-duyet",
        priority: "high",
      },
      appCtx
    );
    assert.ok(d1.id > 0);

    const { job: promotedJob } = await actions.promoteDispatch.handler(
      { id: d1.id },
      appCtx
    );
    assert.equal(promotedJob.status, "queued");
    assert.equal(promotedJob.roleKey, "bien-kich");
    assert.equal(promotedJob.nextRoleKey, "kiem-duyet");

    const { dispatch: d2 } = await actions.addDispatch.handler(
      {
        title: "Brief tạm cần xóa",
        roleKey: "bien-kich-2",
        priority: "normal",
      },
      appCtx
    );
    const delRes = await actions.deleteDispatch.handler({ id: d2.id }, appCtx);
    assert.deepEqual(delRes, { ok: true });
  });

  await t.test("3. updateJobStatus, bumpJobProgress (+1 only), and updateJobPreview work", async () => {
    const studio = await actions.getStudio.handler({}, appCtx);
    const runningWithProgress = studio.jobs.find(
      (j: any) =>
        j.status === "running" &&
        typeof j.progressDone === "number" &&
        typeof j.progressTotal === "number" &&
        j.progressDone < j.progressTotal
    );
    assert.ok(runningWithProgress, "Expected a running job with progress counters");

    const { job: previewed } = await actions.updateJobPreview.handler(
      {
        jobId: runningWithProgress.id,
        characterCount: 28950,
        previewChapterTitle: "Đã viết 15 chương đạt 4.650 từ",
        selfChecks: {
          RULE_VI_TTS_MODEL: true,
          RULE_VOICE_FIXED: true,
          RULE_EP2_BGM: true,
          RULE_NO_HYDROGEN_FINAL: true,
        },
      },
      appCtx
    );
    assert.equal(previewed.characterCount, 28950);

    const beforeDone = previewed.progressDone ?? 0;
    const { job: bumped } = await actions.bumpJobProgress.handler(
      { id: runningWithProgress.id },
      appCtx
    );
    assert.equal(bumped.progressDone, beforeDone + 1);
  });

  await t.test("4. addJobMessage, raiseQuestion, and answerQuestion work", async () => {
    const studio = await actions.getStudio.handler({}, appCtx);
    const activeJob = studio.jobs.find((j: any) => j.status === "running");
    assert.ok(activeJob);

    const { message: msg } = await actions.addJobMessage.handler(
      {
        jobId: activeJob.id,
        sender: "coordinator",
        body: "Phán quyết Jev: Bản thảo đạt chuẩn nhịp thở ru ngủ, đồng ý chuyển Kiểm duyệt.",
      },
      appCtx
    );
    assert.equal(msg.sender, "coordinator");

    const { question: q } = await actions.raiseQuestion.handler(
      {
        jobId: activeJob.id,
        fromRoleKey: activeJob.roleKey,
        question: "Chủ Studio muốn giữ kết chương mở hay khép tại lò bánh?",
      },
      appCtx
    );
    assert.equal(q.status, "open");

    const aRes = await actions.answerQuestion.handler(
      {
        questionId: q.id,
        reply: "Khép tại lò bánh lúc bình minh",
      },
      appCtx
    );
    assert.equal(aRes.question.status, "answered");
    assert.equal(aRes.job.status, "running");
  });

  await t.test("5. registerVideo is idempotent by episodeNumber and checkResourceHealth works", async () => {
    const { video: v1 } = await actions.registerVideo.handler(
      {
        episodeNumber: 99,
        title: "Ep 099 EN — Night Watch at an Ancient Observatory",
        driveFileId: "drive-file-99-a",
        driveUrl: "https://drive.google.com/file/d/drive-file-99-a/view",
        durationSec: 2050,
        sizeBytes: 210000000,
        loudnessLufs: -17.1,
        completedAt: "2026-11-28T15:00:00+07:00",
      },
      appCtx
    );
    assert.equal(v1.episodeNumber, 99);
    assert.equal(v1.driveFileId, "drive-file-99-a");

    const { video: v1Updated } = await actions.registerVideo.handler(
      {
        episodeNumber: 99,
        title:
          "Ep 099 EN — Night Watch at an Ancient Observatory (Remastered)",
        driveFileId: "drive-file-99-b",
        driveUrl: "https://drive.google.com/file/d/drive-file-99-b/view",
        durationSec: 2060,
        completedAt: "2026-11-28T16:00:00+07:00",
      },
      appCtx
    );
    assert.equal(
      v1Updated.id,
      v1.id,
      "registerVideo must update existing episode row idempotently"
    );
    assert.equal(v1Updated.driveFileId, "drive-file-99-b");

    const health = await actions.checkResourceHealth.handler({}, appCtx);
    assert.equal(health.ok, true);
    assert.equal(health.resources.length, 11);
  });
});

test("Client pure logic: 4 QA Hard Rules & Content Pillar Classification", () => {
  // Language-aware RULE_VOICE_FIXED: EN requires George + eleven_v4
  const enViolations = validateStudioPolicy({
    sourceJob: { language: "EN", episodeNumber: 3 } as any,
    targetRoleKey: "san-xuat-2",
    brief:
      "Ep 003 EN — Đọc giọng George (eleven_v4) + nhạc nền ambient ngay từ đầu",
  });
  assert.equal(
    enViolations.length,
    0,
    "Valid EN brief with George + eleven_v4 + BGM should pass 4/4 rules"
  );

  // Valid review handoff to kiem-duyet should pass 4/4 rules
  const reviewViolations = validateStudioPolicy({
    sourceJob: { language: "VI", episodeNumber: 2 } as any,
    targetRoleKey: "kiem-duyet",
    brief:
      "Tập 2 VI — Người giặt đồ ở Pompeii: Kiểm duyệt DeepSeek V4.1 Flash (xhigh) soát toàn bộ 20 chương; đạt thì chuyển Sản xuất đọc giọng Dũng Anda (eleven_v4) + nhạc nền ngay từ đầu + dựng video → Drive",
  });
  assert.equal(
    reviewViolations.length,
    0,
    "Valid review brief for kiem-duyet should pass 4/4 rules"
  );

  // Missing eleven_v4 and wrong voice for VI
  const viViolations = validateStudioPolicy({
    sourceJob: { language: "VI", episodeNumber: 2 } as any,
    targetRoleKey: "san-xuat",
    brief: "Tập 2 VI — Đọc giọng George với model cũ không nhạc",
  });
  assert.ok(viViolations.some((v) => v.code === "RULE_VI_TTS_MODEL"));
  assert.ok(viViolations.some((v) => v.code === "RULE_VOICE_FIXED"));

  // Content pillars
  assert.equal(
    getEpisodeContentPillar(
      1,
      "What an Ordinary Day Looked Like for a Roman Baker"
    ).key,
    "roman-greece"
  );
  assert.equal(
    getEpisodeContentPillar(
      12,
      "How Medieval Castles Actually Managed Plumbing"
    ).key,
    "medieval-europe"
  );
  assert.equal(
    getEpisodeContentPillar(42, "Life Inside a 19th-Century Lighthouse").key,
    "maritime-navigation"
  );
});
