import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCompliantHandoffBrief,
  computeAutoRevisionOutcomeSummary,
  computeDepartmentFlowSummary,
  DEFAULT_AUTOMATION_POLICY,
  pickLeastLoadedLane,
  planNextAutomationActions,
  resolveSmartNextRoleKey,
} from './workflowEngine';
import { validateStudioPolicy } from './studioLogic';
import {
  DEPARTMENT_ORDER,
  DEPARTMENTS,
  WORKSTATION_LAYOUTS,
} from '../scene/officeLayout';
import {
  buildDriveEmbedPreviewUrl,
  buildDriveStreamProxyUrl,
  buildEpisodeChapterTimeline,
  extractGoogleDriveFileId,
  findActiveChapter,
  formatTimecodeMmSs,
  isSyntheticDriveFileId,
  parseUserVideoLink,
  resolveInSpaceVideoSources,
} from './videoPreview';
import type { Job, RoleKey, StudioData } from '../types/studio';

function makeJob(overrides: Partial<Job>): Job {
  return {
    id: overrides.id ?? '1',
    slug: overrides.slug ?? 'ep-1',
    title: overrides.title ?? 'Episode 1',
    detail: overrides.detail ?? '',
    roleKey: overrides.roleKey ?? 'bien-kich',
    status: overrides.status ?? 'queued',
    progressDone: overrides.progressDone ?? 0,
    progressTotal: overrides.progressTotal ?? 5,
    progressLabel: overrides.progressLabel ?? 'bước',
    updatedAt: overrides.updatedAt ?? '2026-11-28T05:00:00Z',
    episodeNumber: overrides.episodeNumber ?? 1,
    language: overrides.language ?? 'EN',
    parentJobId: null,
    nextRoleKey: overrides.nextRoleKey ?? null,
    revisionCount: overrides.revisionCount ?? 0,
    activeQuestionId: null,
    artifacts: overrides.artifacts ?? [],
    qaReport: overrides.qaReport ?? {
      passed: true,
      checkedBy: 'kiem-chung',
      violations: [],
    },
  };
}

function makeStudio(partial: Partial<StudioData> = {}): StudioData {
  return {
    jobs: partial.jobs ?? [],
    dispatches: partial.dispatches ?? [],
    approvals: partial.approvals ?? [],
    questions: partial.questions ?? [],
    presences: partial.presences ?? [],
    resources: partial.resources ?? [],
    messages: partial.messages ?? [],
    videos: partial.videos ?? [],
  };
}

test('3D Department Layout invariants: all 9 seats belong to 1 of 4 rooms, inside bounds, non-overlapping', () => {
  const allRoles = Object.keys(WORKSTATION_LAYOUTS) as RoleKey[];
  assert.equal(allRoles.length, 9);

  // Every seat is listed in exactly one department
  const listed: RoleKey[] = [];
  for (const deptKey of DEPARTMENT_ORDER) {
    const dept = DEPARTMENTS[deptKey];
    for (const member of dept.members) {
      listed.push(member);
      const layout = WORKSTATION_LAYOUTS[member];
      assert.equal(layout.department, deptKey);
      // Desk center must be strictly inside its department bounds with wall margin
      assert.ok(
        layout.deskPos.x > dept.bounds.minX + 0.8 &&
          layout.deskPos.x < dept.bounds.maxX - 0.8,
        `${member} desk X (${layout.deskPos.x}) outside ${deptKey} room bounds`
      );
      assert.ok(
        layout.deskPos.z > dept.bounds.minZ + 0.8 &&
          layout.deskPos.z < dept.bounds.maxZ - 0.8,
        `${member} desk Z (${layout.deskPos.z}) outside ${deptKey} room bounds`
      );
    }
  }
  assert.equal(new Set(listed).size, 9);

  // No two desks overlap (minimum center-to-center distance >= 2.2m)
  for (let i = 0; i < allRoles.length; i += 1) {
    for (let j = i + 1; j < allRoles.length; j += 1) {
      const a = WORKSTATION_LAYOUTS[allRoles[i]!]!.deskPos;
      const b = WORKSTATION_LAYOUTS[allRoles[j]!]!.deskPos;
      const dist = Math.hypot(a.x - b.x, a.z - b.z);
      assert.ok(
        dist >= 2.2,
        `Desks ${allRoles[i]} and ${allRoles[j]} are too close (${dist.toFixed(2)}m)`
      );
    }
  }

  // Every department has a unique exterior doorway nameplate sign (P.01–P.04) within floorplate bounds
  const roomCodes = new Set<string>();
  for (const deptKey of DEPARTMENT_ORDER) {
    const dept = DEPARTMENTS[deptKey];
    assert.match(dept.roomCode, /^P\.0[1-4]$/);
    roomCodes.add(dept.roomCode);
    assert.ok(dept.doorTitle.length >= 6);
    assert.ok(dept.doorSubtitle.length >= 6);
    assert.ok(
      dept.doorSign.overheadX >= -9.5 && dept.doorSign.overheadX <= 9.5,
      `${deptKey} doorSign.overheadX out of floorplate`
    );
    assert.ok(
      dept.doorSign.overheadZ >= -6.5 && dept.doorSign.overheadZ <= 6.5,
      `${deptKey} doorSign.overheadZ out of floorplate`
    );
    assert.ok(
      dept.doorSign.jambX >= -9.5 && dept.doorSign.jambX <= 9.5,
      `${deptKey} doorSign.jambX out of floorplate`
    );
    assert.ok(
      dept.doorSign.jambZ >= -6.5 && dept.doorSign.jambZ <= 6.5,
      `${deptKey} doorSign.jambZ out of floorplate`
    );
  }
  assert.equal(roomCodes.size, 4);
});

test('pickLeastLoadedLane balances across 3 parallel production lanes', () => {
  const jobs = [
    makeJob({ id: '1', roleKey: 'san-xuat', status: 'running' }),
    makeJob({ id: '2', roleKey: 'san-xuat-2', status: 'running' }),
    makeJob({ id: '3', roleKey: 'san-xuat-2', status: 'queued' }),
    makeJob({ id: '4', roleKey: 'san-xuat-3', status: 'queued' }),
  ];
  const chosen = pickLeastLoadedLane(jobs, [
    'san-xuat',
    'san-xuat-2',
    'san-xuat-3',
  ]);
  assert.equal(chosen, 'san-xuat-3');
});

test('buildCompliantHandoffBrief always passes 4-rule QA policy gate for EN and VI episodes', () => {
  const enJob = makeJob({
    roleKey: 'kiem-duyet',
    language: 'EN',
    episodeNumber: 12,
    title: 'Ep 012 EN — Roman Bakers',
  });
  const enBrief = buildCompliantHandoffBrief(enJob, 'san-xuat-2');
  assert.deepEqual(
    validateStudioPolicy({
      sourceJob: enJob,
      targetRoleKey: 'san-xuat-2',
      brief: enBrief,
    }),
    []
  );

  const viJob = makeJob({
    roleKey: 'kiem-duyet',
    language: 'VI',
    episodeNumber: 3,
    title: 'Tập 3 VI — Thợ rèn cổ đại',
  });
  const viBrief = buildCompliantHandoffBrief(viJob, 'san-xuat');
  assert.deepEqual(
    validateStudioPolicy({
      sourceJob: viJob,
      targetRoleKey: 'san-xuat',
      brief: viBrief,
    }),
    []
  );
});

test('planNextAutomationActions enforces strict priority: QA vault -> Jev safe approve -> submit -> balance lanes -> bump', () => {
  const qaFinished = makeJob({
    id: '10',
    roleKey: 'kiem-chung',
    status: 'running',
    progressDone: 4,
    progressTotal: 4,
    episodeNumber: 9,
    title: 'Ep 009 EN',
  });
  const cleanApprovalSource = makeJob({
    id: '11',
    roleKey: 'kiem-duyet',
    status: 'waiting_user',
    episodeNumber: 10,
    language: 'EN',
  });
  const completedScript = makeJob({
    id: '12',
    roleKey: 'bien-kich',
    status: 'running',
    progressDone: 15,
    progressTotal: 15,
    episodeNumber: 11,
  });
  const queuedLane2 = makeJob({
    id: '13',
    roleKey: 'bien-kich-2',
    status: 'queued',
    episodeNumber: 12,
  });

  const studio = makeStudio({
    jobs: [qaFinished, cleanApprovalSource, completedScript, queuedLane2],
    approvals: [
      {
        id: 'apr-1',
        sourceJobId: '11',
        fromRoleKey: 'kiem-duyet',
        suggestedNextRoleKey: 'san-xuat',
        title: 'Ep 010 EN',
        summary: 'Đã soát xong',
        suggestedNextBrief:
          'Tập 10 EN — đọc giọng George (eleven_v4) + nhạc nền ambient ngay từ đầu',
        artifactIds: [],
        status: 'pending',
        createdAt: '2026-11-28T05:00:00Z',
        needsPush: false,
      },
    ],
  });

  const actions = planNextAutomationActions(
    studio,
    DEFAULT_AUTOMATION_POLICY,
    4
  );
  assert.equal(actions.length, 4);
  assert.equal(actions[0]!.kind, 'complete_and_register_video');
  assert.equal(actions[1]!.kind, 'jev_auto_approve');
  assert.equal(actions[2]!.kind, 'submit_completed_job');
  assert.equal(actions[3]!.kind, 'start_idle_lane_job');
});

test('Jev NEVER auto-approves jobs with QA violations or open questions', () => {
  const violatingJob = makeJob({
    id: '20',
    roleKey: 'kiem-duyet',
    status: 'waiting_user',
    qaReport: {
      passed: false,
      checkedBy: 'kiem-chung',
      violations: [
        { code: 'RULE_EP2_BGM', message: 'Thiếu nhạc nền từ Tập 2' },
      ],
    },
  });
  const studio = makeStudio({
    jobs: [violatingJob],
    approvals: [
      {
        id: 'apr-bad',
        sourceJobId: '20',
        fromRoleKey: 'kiem-duyet',
        suggestedNextRoleKey: 'san-xuat',
        title: 'Bad Episode',
        summary: 'Thiếu BGM',
        suggestedNextBrief: 'Đọc giọng George (eleven_v4) không nhạc nền',
        artifactIds: [],
        status: 'pending',
        createdAt: '2026-11-28T05:00:00Z',
        needsPush: false,
      },
    ],
  });

  const actions = planNextAutomationActions(
    studio,
    DEFAULT_AUTOMATION_POLICY,
    3
  );
  assert.equal(
    actions.some((a) => a.kind === 'jev_auto_approve'),
    false
  );
});

test('resolveSmartNextRoleKey routes kiem-duyet to least-loaded production lane and computeDepartmentFlowSummary counts occupancy accurately', () => {
  const studio = makeStudio({
    jobs: [
      makeJob({ id: '1', roleKey: 'bien-kich', status: 'running', episodeNumber: 4 }),
      makeJob({ id: '2', roleKey: 'san-xuat', status: 'running', episodeNumber: 2 }),
      makeJob({ id: '3', roleKey: 'san-xuat-3', status: 'running', episodeNumber: 3 }),
      makeJob({ id: '4', roleKey: 'kiem-duyet', status: 'running', episodeNumber: 5 }),
    ],
    videos: [
      {
        id: 'v1',
        episodeNumber: 1,
        title: 'Ep 1',
        driveFileId: 'f1',
        driveUrl: 'https://drive.google.com/file/d/f1/view',
      },
    ],
  });

  const routed = resolveSmartNextRoleKey(studio.jobs[3]!, studio.jobs);
  assert.equal(routed, 'san-xuat-2');

  const summary = computeDepartmentFlowSummary(studio, DEFAULT_AUTOMATION_POLICY);
  assert.equal(summary.vaultCount, 1);
  assert.equal(summary.parallelProductionBusy, 2);
  assert.equal(summary.parallelWritingBusy, 1);
  assert.equal(summary.stages.length, 4);
});

test('In-Space Video Preview resolver validates Drive IDs safely, detects MP4 streams, and builds 5-chapter timelines', () => {
  // Valid Drive URL extraction & embed builder
  const extracted = extractGoogleDriveFileId(
    null,
    'https://drive.google.com/file/d/15ds-FDfQlFN7-yzidgbiWHulIdaNoZ0V/view'
  );
  assert.equal(extracted, '15ds-FDfQlFN7-yzidgbiWHulIdaNoZ0V');
  assert.equal(
    buildDriveEmbedPreviewUrl(extracted, null),
    'https://drive.google.com/file/d/15ds-FDfQlFN7-yzidgbiWHulIdaNoZ0V/preview'
  );

  // Rejects unsafe protocols and non-Google domains
  assert.equal(extractGoogleDriveFileId(null, 'javascript:alert(1)'), null);
  assert.equal(
    extractGoogleDriveFileId(null, 'https://evil.example.com/file/d/1234567890/view'),
    null
  );

  // Source resolution prefers native direct_video for MP4 URLs and real Google Drive embed otherwise
  const mp4Sources = resolveInSpaceVideoSources({
    driveFileId: '15ds-FDfQlFN7-yzidgbiWHulIdaNoZ0V',
    driveUrl: 'https://cdn.example.com/videos/ep001.mp4',
  });
  assert.equal(mp4Sources.defaultMode, 'direct_video');
  assert.equal(mp4Sources.hasDriveEmbed, true);

  const driveSources = resolveInSpaceVideoSources({
    driveFileId: '15ds-FDfQlFN7-yzidgbiWHulIdaNoZ0V',
    driveUrl: 'https://drive.google.com/file/d/15ds-FDfQlFN7-yzidgbiWHulIdaNoZ0V/view',
  });
  assert.equal(driveSources.defaultMode, 'drive_embed');
  assert.equal(driveSources.hasDriveEmbed, true);
  assert.equal(driveSources.isPlaceholderId, false);
  assert.equal(
    driveSources.driveStreamUrl,
    buildDriveStreamProxyUrl('15ds-FDfQlFN7-yzidgbiWHulIdaNoZ0V')
  );

  // Synthetic placeholder IDs are accurately detected so UI prompts user to paste real Drive link
  assert.equal(isSyntheticDriveFileId('agent-studio-ep-002'), true);
  assert.equal(isSyntheticDriveFileId('15ds-FDfQlFN7-yzidgbiWHulIdaNoZ0V'), false);
  const placeholderSources = resolveInSpaceVideoSources({
    driveFileId: 'agent-studio-ep-012',
    driveUrl: 'https://drive.google.com/file/d/agent-studio-ep-012/view',
  });
  assert.equal(placeholderSources.isPlaceholderId, true);

  // User video link parser accepts raw Drive file IDs, Drive URLs, and direct MP4 URLs while rejecting unsafe URLs
  assert.deepEqual(parseUserVideoLink('15ds-FDfQlFN7-yzidgbiWHulIdaNoZ0V'), {
    driveFileId: '15ds-FDfQlFN7-yzidgbiWHulIdaNoZ0V',
    driveUrl: 'https://drive.google.com/file/d/15ds-FDfQlFN7-yzidgbiWHulIdaNoZ0V/view',
    kind: 'drive',
  });
  assert.equal(parseUserVideoLink('javascript:alert(1)'), null);

  // 5-chapter timeline & active chapter lookup
  const chapters = buildEpisodeChapterTimeline({
    episodeNumber: 1,
    title: 'What an Ordinary Day Looked Like for a Roman Baker',
    durationSec: 2000,
  });
  assert.equal(chapters.length, 5);
  assert.equal(chapters[0]!.startSec, 0);
  assert.equal(chapters[4]!.endSec, 2000);
  assert.equal(findActiveChapter(chapters, 100)?.index, 1);
  assert.equal(findActiveChapter(chapters, 1000)?.index, 3);
  assert.equal(formatTimecodeMmSs(125), '02:05');
});

test('computeAutoRevisionOutcomeSummary accurately classifies 1-round auto-revised vs manual intervention jobs', () => {
  // Empty studio
  const empty = computeAutoRevisionOutcomeSummary(makeStudio());
  assert.equal(empty.autoRevisedSuccessCount, 0);
  assert.equal(empty.manualInterventionCount, 0);
  assert.equal(empty.totalEvaluatedCount, 0);
  assert.equal(empty.ratioLabel, '0:0');
  assert.equal(empty.maxAutoRevisionRounds, 1);

  // Mixed cohort: 3 successful 1-round auto-revisions, 1 exceeded round-1 limit (rev=2), 2 clean first-pass
  const mixedStudio = makeStudio({
    jobs: [
      makeJob({ id: 'j1', status: 'done', revisionCount: 1 }),
      makeJob({ id: 'j2', status: 'done', revisionCount: 1 }),
      makeJob({ id: 'j3', status: 'done', revisionCount: 1 }),
      makeJob({ id: 'j4', status: 'done', revisionCount: 2 }),
      makeJob({ id: 'j5', status: 'done', revisionCount: 0 }),
      makeJob({ id: 'j6', status: 'done', revisionCount: 0 }),
    ],
  });
  const mixed = computeAutoRevisionOutcomeSummary(mixedStudio);
  assert.equal(mixed.autoRevisedSuccessCount, 3);
  assert.equal(mixed.manualInterventionCount, 1);
  assert.equal(mixed.totalEvaluatedCount, 4);
  assert.equal(mixed.autoRevisedPercent, 75);
  assert.equal(mixed.manualInterventionPercent, 25);
  assert.equal(mixed.cleanFirstPassCount, 2);
  assert.equal(mixed.ratioLabel, '3:1');

  // Round-1 job still carrying QA violation or open question counts as manual intervention
  const escalatedStudio = makeStudio({
    jobs: [
      makeJob({ id: 'e1', status: 'done', revisionCount: 1 }),
      makeJob({ id: 'e2', status: 'done', revisionCount: 1 }),
      makeJob({
        id: 'e3',
        status: 'waiting_user',
        revisionCount: 1,
        qaReport: {
          passed: false,
          checkedBy: 'kiem-chung',
          violations: [{ code: 'RULE_VOICE_FIXED', message: 'Sai giọng đọc' }],
        },
      }),
      makeJob({ id: 'e4', status: 'paused_for_input', revisionCount: 1 }),
    ],
    questions: [
      {
        id: 'q1',
        jobId: 'e4',
        fromRoleKey: 'kiem-duyet',
        question: 'Xác nhận tên nhân vật?',
        quickOptions: ['Giữ nguyên', 'Đổi'],
        status: 'open',
        createdAt: '2026-11-28T05:00:00Z',
        needsPush: true,
      },
    ],
  });
  const escalated = computeAutoRevisionOutcomeSummary(escalatedStudio);
  assert.equal(escalated.autoRevisedSuccessCount, 2);
  assert.equal(escalated.manualInterventionCount, 2);
  assert.equal(escalated.autoRevisedPercent, 50);
  assert.equal(escalated.manualInterventionPercent, 50);
  assert.equal(escalated.ratioLabel, '1:1');

  // Reconciles with backendMetrics.multiThreadHealth.totalAutoRevisions when higher
  const flowWithMetrics = computeDepartmentFlowSummary(
    mixedStudio,
    DEFAULT_AUTOMATION_POLICY,
    {
      renderProfile: 'turbo_parallel',
      contentAccuracyPercent: 98,
      qaGatePassRate: 100,
      auditedJobCount: 6,
      passedJobCount: 6,
      blockedJobCount: 0,
      duplicateCollisions: 0,
      activeParallelLanes: {
        writing: 2,
        writingCapacity: 2,
        review: 1,
        reviewCapacity: 1,
        production: 3,
        productionCapacity: 3,
        qa: 1,
        qaCapacity: 1,
      },
      renderSpeed: {
        speedupFactor: 3.45,
        baselineMinPerEp: 18.5,
        optimizedMinPerEp: 5.4,
        minutesSavedPer100Pack: 1310,
        ttsWorkersPerLane: 4,
        ffmpegPipeline: 'stream-copy',
        cacheHitStrategy: 'bgm-cached',
      },
      mutexExecutions: 10,
      mutexContentionWaits: 0,
      lastCycleDurationMs: 4,
      multiThreadHealth: {
        maxConcurrentWave: 6,
        activePrimaryLanes: 5,
        primaryLaneCapacity: 6,
        healthyLaneCount: 6,
        recoveringLaneCount: 0,
        circuitOpenCount: 0,
        totalAutoRevisions: 5,
        totalRecoveries: 1,
        averageJevConfidence: 0.94,
        jevThreshold: 0.85,
        lanes: [],
      },
      recentLogs: [],
      jobAudits: [],
    }
  );
  assert.equal(flowWithMetrics.autoRevisionSummary.autoRevisedSuccessCount, 5);
  assert.equal(flowWithMetrics.autoRevisionSummary.manualInterventionCount, 1);
  assert.equal(flowWithMetrics.autoRevisionSummary.ratioLabel, '5:1');
});
