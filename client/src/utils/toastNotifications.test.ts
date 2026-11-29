import assert from 'node:assert/strict';
import test from 'node:test';
import type { BackendEngineMetrics } from '../api/studioActions';
import type { StudioData } from '../types/studio';
import {
  detectStudioTransitionToasts,
  dismissToast,
  enqueueToast,
  pruneExpiredToasts,
  reconcileResolvedToasts,
  type PriorityToast,
} from './toastNotifications';

function makeEmptyStudio(): StudioData {
  return {
    jobs: [],
    dispatches: [],
    approvals: [],
    questions: [],
    presences: [],
    resources: [],
    messages: [],
    videos: [],
  };
}

test('enqueueToast orders strictly by priority (critical > urgent > success > info) and never lets info evict critical/urgent', () => {
  let queue: PriorityToast[] = [];
  queue = enqueueToast(
    queue,
    { id: 'i1', priority: 'info', title: 'Info 1', message: 'Routine' },
    { nowMs: 1000, maxVisible: 4 }
  );
  queue = enqueueToast(
    queue,
    { id: 'c1', priority: 'critical', title: 'Lỗi nghiêm trọng', message: 'API 503' },
    { nowMs: 1100, maxVisible: 4 }
  );
  queue = enqueueToast(
    queue,
    { id: 's1', priority: 'success', title: 'Sóng 6 làn', message: '6 tác vụ xong' },
    { nowMs: 1200, maxVisible: 4 }
  );
  queue = enqueueToast(
    queue,
    { id: 'u1', priority: 'urgent', title: 'Câu hỏi khẩn', message: 'Chờ Chủ chốt' },
    { nowMs: 1300, maxVisible: 4 }
  );

  assert.deepEqual(
    queue.map((t) => t.id),
    ['c1', 'u1', 's1', 'i1']
  );

  // Flood with new info toast -> must evict oldest info (i1), keeping critical/urgent/success intact
  queue = enqueueToast(
    queue,
    { id: 'i2', priority: 'info', title: 'Info 2', message: 'Sync' },
    { nowMs: 1400, maxVisible: 4 }
  );
  assert.deepEqual(
    queue.map((t) => t.id),
    ['c1', 'u1', 's1', 'i2']
  );
});

test('enqueueToast deduplicates by dedupeKey and increments occurrence counter without spamming', () => {
  let queue: PriorityToast[] = [];
  queue = enqueueToast(
    queue,
    {
      id: 'q1',
      priority: 'urgent',
      title: 'Câu hỏi khẩn',
      message: 'Cần chốt giọng đọc',
      dedupeKey: 'urgent-q-42',
    },
    { nowMs: 2000 }
  );
  queue = enqueueToast(
    queue,
    {
      id: 'q2',
      priority: 'urgent',
      title: 'Câu hỏi khẩn',
      message: 'Cần chốt giọng đọc (nhắc lại)',
      dedupeKey: 'urgent-q-42',
    },
    { nowMs: 2500 }
  );

  assert.equal(queue.length, 1);
  assert.equal(queue[0]?.occurrences, 2);
  assert.equal(queue[0]?.createdAt, 2500);
  assert.equal(queue[0]?.message, 'Cần chốt giọng đọc (nhắc lại)');
});

test('pruneExpiredToasts preserves sticky critical toasts while expiring timed info/success toasts', () => {
  let queue: PriorityToast[] = [];
  queue = enqueueToast(
    queue,
    { id: 'crit', priority: 'critical', title: 'Circuit Open', message: 'Lane failed' },
    { nowMs: 1000 }
  );
  queue = enqueueToast(
    queue,
    { id: 'ok', priority: 'success', title: 'Batch 6', message: 'Done' },
    { nowMs: 1000 }
  );
  queue = enqueueToast(
    queue,
    { id: 'inf', priority: 'info', title: 'Sync', message: 'Synced' },
    { nowMs: 1000 }
  );

  // At +4500ms: info (4200ms) expires, success (6000ms) and critical (sticky) remain
  const mid = pruneExpiredToasts(queue, 5500);
  assert.deepEqual(
    mid.map((t) => t.id),
    ['crit', 'ok']
  );

  // At +10000ms: success expires, sticky critical stays until manually dismissed
  const late = pruneExpiredToasts(mid, 11000);
  assert.deepEqual(
    late.map((t) => t.id),
    ['crit']
  );

  const afterDismiss = dismissToast(late, 'crit');
  assert.equal(afterDismiss.length, 0);
});

test('detectStudioTransitionToasts detects new urgent open questions, circuit_open lanes, QA blocks, and newly registered videos', () => {
  const prevStudio = makeEmptyStudio();
  const nextStudio: StudioData = {
    ...makeEmptyStudio(),
    questions: [
      {
        id: '99',
        jobId: '10',
        fromRoleKey: 'bien-kich',
        question: 'Tập 9 nên giữ nhịp mở đầu 25s hay kéo dài 30s?',
        quickOptions: ['Giữ 25s chuẩn', 'Tăng 30s'],
        status: 'open',
        createdAt: new Date().toISOString(),
        needsPush: true,
      },
    ],
    jobs: [
      {
        id: '15',
        slug: 'ep-015',
        title: 'Ep 015 EN — Roman Aqueducts',
        detail: 'Dựng âm thanh',
        roleKey: 'san-xuat-2',
        status: 'waiting_qa',
        progressDone: 2,
        progressTotal: 5,
        progressLabel: 'mốc',
        updatedAt: new Date().toISOString(),
        revisionCount: 0,
        artifacts: [],
        qaReport: {
          passed: false,
          checkedBy: 'kiem-chung',
          violations: [
            {
              code: 'RULE_VOICE_FIXED',
              message: 'Sai giọng cố định cho EN',
            },
          ],
        },
      },
    ],
    videos: [
      {
        id: '55',
        episodeNumber: 7,
        title: 'Ep 007 EN — Ancient Library of Alexandria',
        driveFileId: 'drv-ep007',
        driveUrl: 'https://drive.google.com/file/d/drv-ep007/view',
        durationSec: 2040,
        sizeBytes: 220_000_000,
        loudnessLufs: -17.05,
        completedAt: new Date().toISOString(),
        jobId: '12',
      },
    ],
  };

  const nextMetrics = {
    multiThreadHealth: {
      maxConcurrentWave: 6,
      activePrimaryLanes: 5,
      primaryLaneCapacity: 6,
      healthyLaneCount: 5,
      recoveringLaneCount: 0,
      circuitOpenCount: 1,
      totalAutoRevisions: 0,
      totalRecoveries: 0,
      averageJevConfidence: 0.92,
      jevThreshold: 0.85,
      lanes: [
        {
          roleKey: 'san-xuat-2',
          departmentKey: 'production',
          label: 'Sản xuất 2 — Anda',
          status: 'circuit_open',
          consecutiveFailures: 2,
          retriesUsed: 2,
          maxRetries: 2,
          recoveriesSucceeded: 0,
          autoRevisionsTriggered: 0,
          lastError: 'ElevenLabs timeout 503 vượt quá 2 lần thử lại',
          lastUpdatedAt: new Date().toISOString(),
        },
      ],
    },
  } as unknown as BackendEngineMetrics;

  const detected = detectStudioTransitionToasts({
    prevStudio,
    nextStudio,
    prevMetrics: null,
    nextMetrics,
  });

  const categories = detected.map((d) => d.category);
  assert.ok(categories.includes('urgent_question'));
  assert.ok(categories.includes('qa_block'));
  assert.ok(categories.includes('video_ready'));
  assert.ok(categories.includes('circuit_open'));

  const urgentToast = detected.find((d) => d.category === 'urgent_question');
  assert.equal(urgentToast?.priority, 'urgent');
  assert.equal(urgentToast?.action?.targetTab, 'boss');
  assert.equal(urgentToast?.action?.scrollTargetId, 'khu-f');

  const circuitToast = detected.find((d) => d.category === 'circuit_open');
  assert.equal(circuitToast?.priority, 'critical');
  assert.equal(circuitToast?.action?.targetTab, 'router');
});

test('reconcileResolvedToasts auto-clears answered urgent questions and resolved QA blocks while preserving active toasts', () => {
  let queue: PriorityToast[] = [];
  queue = enqueueToast(
    queue,
    {
      id: 'uq-1',
      priority: 'urgent',
      category: 'urgent_question',
      title: 'Câu hỏi khẩn',
      message: 'Cần chốt giọng đọc',
      dedupeKey: 'urgent-question-99',
      autoDismissMs: null,
    },
    { nowMs: 1000 }
  );
  queue = enqueueToast(
    queue,
    {
      id: 'qa-1',
      priority: 'critical',
      category: 'qa_block',
      title: 'QA block',
      message: 'Vi phạm luật cứng',
      dedupeKey: 'qa-block-job-15',
    },
    { nowMs: 1100 }
  );
  queue = enqueueToast(
    queue,
    {
      id: 'b-1',
      priority: 'success',
      category: 'batch_complete',
      title: 'Batch 6',
      message: 'Done',
    },
    { nowMs: 1200 }
  );

  const resolvedStudio = makeEmptyStudio();
  const after = reconcileResolvedToasts(queue, resolvedStudio);
  assert.deepEqual(
    after.map((t) => t.id),
    ['b-1']
  );
});
