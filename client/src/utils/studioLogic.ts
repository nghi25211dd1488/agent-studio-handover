import {
  isProductionRoleKey,
  isScriptwriterRoleKey,
  type AgentPresence,
  type AgentQuestion,
  type ApprovalRequest,
  type Dispatch,
  type Job,
  type JobStatus,
  type PolicyRuleCode,
  type PolicyViolation,
  type ResourceProvider,
  type RoleKey,
} from '../types/studio';

export interface StudioStats {
  queued: number;
  running: number;
  waitingQa: number;
  pausedForInput: number;
  waitingUser: number;
  done: number;
  total: number;
}

export interface GroupedJobs {
  queued: Job[];
  running: Job[];
  waiting_qa: Job[];
  paused_for_input: Job[];
  waiting_user: Job[];
  done: Job[];
}

export const ALL_JOB_STATUSES: JobStatus[] = [
  'queued',
  'running',
  'waiting_qa',
  'paused_for_input',
  'waiting_user',
  'done',
];

export function computeStudioStats(jobs: readonly Job[]): StudioStats {
  let queued = 0;
  let running = 0;
  let waitingQa = 0;
  let pausedForInput = 0;
  let waitingUser = 0;
  let done = 0;

  for (const job of jobs) {
    if (job.status === 'queued') queued += 1;
    else if (job.status === 'running') running += 1;
    else if (job.status === 'waiting_qa') waitingQa += 1;
    else if (job.status === 'paused_for_input') pausedForInput += 1;
    else if (job.status === 'waiting_user') waitingUser += 1;
    else if (job.status === 'done') done += 1;
  }

  return {
    queued,
    running,
    waitingQa,
    pausedForInput,
    waitingUser,
    done,
    total: jobs.length,
  };
}

export function groupJobsByStatus(jobs: readonly Job[]): GroupedJobs {
  const grouped: GroupedJobs = {
    queued: [],
    running: [],
    waiting_qa: [],
    paused_for_input: [],
    waiting_user: [],
    done: [],
  };

  for (const job of jobs) {
    grouped[job.status].push(job);
  }

  return grouped;
}

export function getDeskCurrentJob(
  jobs: readonly Job[],
  roleKey: RoleKey
): Job | null {
  const activeForSeat = jobs.filter(
    (job) =>
      job.roleKey === roleKey &&
      (job.status === 'running' ||
        job.status === 'waiting_qa' ||
        job.status === 'paused_for_input')
  );
  if (activeForSeat.length === 0) return null;

  return activeForSeat.reduce((latest, current) =>
    current.updatedAt > latest.updatedAt ? current : latest
  );
}

export function getDeskWaitingJob(
  jobs: readonly Job[],
  roleKey: RoleKey
): Job | null {
  const waitingForSeat = jobs.filter(
    (job) =>
      job.roleKey === roleKey &&
      (job.status === 'waiting_user' || job.status === 'queued')
  );
  if (waitingForSeat.length === 0) return null;

  return waitingForSeat.reduce((latest, current) =>
    current.updatedAt > latest.updatedAt ? current : latest
  );
}

export function getDeskCompletedCount(
  jobs: readonly Job[],
  roleKey: RoleKey
): number {
  return jobs.filter(
    (job) => job.roleKey === roleKey && job.status === 'done'
  ).length;
}

export function slugifyVietnamese(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export function getDefaultNextRoleKey(fromRoleKey: RoleKey): RoleKey {
  switch (fromRoleKey) {
    case 'bien-kich':
    case 'bien-kich-2':
      return 'kiem-duyet';
    case 'kiem-duyet':
      return 'san-xuat';
    case 'san-xuat':
    case 'san-xuat-2':
    case 'san-xuat-3':
      return 'kiem-chung';
    case 'kiem-chung':
      return 'san-xuat';
    case 'phan-xu':
      return 'bien-kich';
    case 'bien-tap':
      // Biên tập sits outside the linear chain (parallel to Sản xuất);
      // if a brief is relayed from it, the release package goes to
      // Kiểm chứng for the final check.
      return 'kiem-chung';
  }
}

export function buildRelayHandoffProposal(
  job: Job,
  overrideNextRoleKey?: RoleKey | null
): {
  suggestedNextRoleKey: RoleKey;
  summary: string;
  suggestedNextBrief: string;
} {
  const nextRoleKey =
    overrideNextRoleKey ??
    job.nextRoleKey ??
    getDefaultNextRoleKey(job.roleKey);
  const epNum = job.episodeNumber ?? 2;
  const lang = job.language ?? 'VI';

  if (job.roleKey === 'kiem-duyet') {
    const fixedVoice = lang === 'EN' ? 'George' : 'Dũng Anda';
    return {
      suggestedNextRoleKey: nextRoleKey,
      summary: `Kiểm duyệt — DeepSeek V4.1 Flash (xhigh) đã soát xong nội dung "${job.title}" (an toàn ru ngủ, bám sử liệu trong JSON của pack, liền mạch, đủ độ dài). Đạt chuẩn — sẵn sàng bàn giao sang ghế kế tiếp.`,
      suggestedNextBrief:
        isProductionRoleKey(nextRoleKey)
          ? `Tập ${epNum} ${lang} — Tiếp quản bản thảo đã qua Kiểm duyệt (${job.title}): đọc giọng cố định ${fixedVoice} (eleven_v4) + nhạc nền ngay từ đầu + dựng video → Drive`
          : `Tập ${epNum} ${lang} — Tiếp quản kết quả kiểm duyệt cho "${job.title}" tại ghế ${nextRoleKey}`,
    };
  }

  if (isScriptwriterRoleKey(job.roleKey)) {
    return {
      suggestedNextRoleKey: nextRoleKey,
      summary: `Biên kịch — Sol đã hoàn thiện bản thảo kịch bản "${job.title}". Theo vòng khép kín, bản thảo chuyển Kiểm duyệt (DeepSeek V4.1 Flash) soát nội dung trước khi sang Sản xuất.`,
      suggestedNextBrief:
        nextRoleKey === 'kiem-duyet'
          ? `Tập ${epNum} ${lang} — Kiểm duyệt DeepSeek V4.1 Flash (xhigh) soát bản thảo "${job.title}": gắn cờ chương lỗi (an toàn ru ngủ, bám sử liệu, liền mạch, đủ ~4.500–4.800 từ) → trả Sol sửa tối đa 1 vòng → đạt thì chuyển Sản xuất`
          : `Tập ${epNum} ${lang} — Tiếp quản kịch bản "${job.title}": đọc giọng Dũng Anda (eleven_v4) + nhạc nền ngay từ đầu + dựng video → Drive`,
    };
  }

  if (isProductionRoleKey(job.roleKey)) {
    return {
      suggestedNextRoleKey: nextRoleKey,
      summary: `Sản xuất — Anda đã hoàn tất bản thu giọng Dũng Anda (eleven_v4), trộn nhạc nền ambient và xuất bản dựng cho "${job.title}". Đề xuất chuyển sang cổng nghiệm thu.`,
      suggestedNextBrief:
        isProductionRoleKey(nextRoleKey)
          ? `Tập ${epNum} ${lang} — Xuất bản Master cuối cùng (giọng Dũng Anda, eleven_v4, nhạc nền đầy đủ) → Drive`
          : `Nghiệm thu chất lượng cuối cùng (4 luật cứng QA & đồng bộ Drive) cho "${job.title}"`,
    };
  }

  return {
    suggestedNextRoleKey: nextRoleKey,
    summary: `Trạm ${job.roleKey} đã hoàn thành "${job.title}" và trình Chủ Studio phê duyệt chuyển tiếp sang ghế ${nextRoleKey}.`,
    suggestedNextBrief:
      isProductionRoleKey(nextRoleKey)
        ? `Tập ${epNum} ${lang} — Tiếp quản từ ${job.roleKey} ("${job.title}"): đọc giọng Dũng Anda (eleven_v4) + nhạc nền ngay từ đầu + dựng video → Drive`
        : `Tiếp quản và triển khai bước kế tiếp cho "${job.title}" tại ghế ${nextRoleKey}`,
  };
}

export function createDispatchRecord(
  brief: string,
  roleKey: RoleKey,
  nowIso: string,
  id?: string,
  nextRoleKey?: RoleKey | null
): Dispatch {
  const trimmed = brief.trim();
  if (!trimmed) {
    throw new Error('Nội dung brief không được để trống.');
  }

  return {
    id: id ?? `dispatch-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    brief: trimmed,
    roleKey,
    nextRoleKey: nextRoleKey ?? getDefaultNextRoleKey(roleKey),
    createdAt: nowIso,
  };
}

export function removeDispatchById(
  dispatches: readonly Dispatch[],
  id: string
): Dispatch[] {
  return dispatches.filter((item) => item.id !== id);
}

/**
 * In Backend V2 (Section 5), promoting a brief from Khu D places the new Job into `queued` status
 * and preserves the configured `nextRoleKey` (Agent A -> Agent B relay chain) plus a rich starter preview artifact.
 */
export function promoteDispatchRecord(
  dispatches: readonly Dispatch[],
  jobs: readonly Job[],
  id: string,
  nowIso: string,
  newJobId?: string
): { dispatches: Dispatch[]; jobs: Job[]; promotedJob: Job | null } {
  const target = dispatches.find((item) => item.id === id);
  if (!target) {
    return {
      dispatches: [...dispatches],
      jobs: [...jobs],
      promotedJob: null,
    };
  }

  const jobId =
    newJobId ?? `job-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const nextSeat = target.nextRoleKey ?? getDefaultNextRoleKey(target.roleKey);

  const promotedJob: Job = {
    id: jobId,
    slug: slugifyVietnamese(target.brief) || 'viec-moi',
    title: target.brief,
    detail: `Nâng từ quầy tiếp nhận brief vào hàng đợi điều phối (queued). Chuỗi bàn giao tự động: ${target.roleKey} → ${nextSeat}.`,
    roleKey: target.roleKey,
    nextRoleKey: nextSeat,
    status: 'queued',
    progressDone: 0,
    progressTotal: 4,
    progressLabel: 'bước',
    updatedAt: nowIso,
    episodeNumber: 2,
    language: 'VI',
    revisionCount: 0,
    activeQuestionId: null,
    artifacts: [
      {
        id: `art-draft-${jobId}`,
        type: 'script',
        label: `Bản thảo / Hồ sơ trạm ${target.roleKey}: ${target.brief.slice(0, 42)}`,
        url: 'https://drive.google.com/drive/folders/agent-studio-drafts',
        version: 1,
        createdAt: nowIso,
        previewChapterTitle: `Bản xem trước trạm ${target.roleKey} (Chuẩn bị bàn giao sang ${nextSeat})`,
        characterCount: 14200,
        previewContent: `[BẢN XEM TRƯỚC TRẠM ${target.roleKey.toUpperCase()}]\nBrief gốc: ${target.brief}\nChuỗi phối hợp: Sau khi ${target.roleKey} hoàn tất sẽ trình Chủ Studio xem & nghe thử trước khi bàn giao sang ${nextSeat}.\n\nNội dung trích đoạn mẫu:\nKhông gian kể chuyện chậm rãi, tập trung vào chi tiết đời sống lịch sử chân thực, giữ nhịp thở êm dịu và tuân thủ nghiêm ngặt 4 luật cứng của Agent Studio.`,
      },
    ],
    qaReport: {
      passed: true,
      checkedBy: 'kiem-chung',
      violations: [],
    },
  };

  return {
    dispatches: dispatches.filter((item) => item.id !== id),
    jobs: [promotedJob, ...jobs],
    promotedJob,
  };
}

export function applyJobStatusUpdate(
  jobs: readonly Job[],
  id: string,
  status: JobStatus,
  nowIso: string
): Job[] {
  return jobs.map((job) =>
    job.id === id
      ? {
          ...job,
          status,
          updatedAt: nowIso,
        }
      : job
  );
}

export function applyJobProgressBump(
  jobs: readonly Job[],
  id: string,
  nowIso: string
): Job[] {
  return jobs.map((job) => {
    if (job.id !== id) return job;
    if (job.progressTotal <= 0) return job;

    const nextDone = Math.min(job.progressDone + 1, job.progressTotal);
    if (nextDone === job.progressDone) return job;

    return {
      ...job,
      progressDone: nextDone,
      updatedAt: nowIso,
    };
  });
}

/**
 * Backend V2 4-Rule QA Policy Gate (`validateStudioPolicy` - Section 2.5):
 * - RULE_VI_TTS_MODEL: Mọi bản đọc chỉ dùng ElevenLabs eleven_v4
 * - RULE_VOICE_FIXED: Giọng đọc cố định theo ngôn ngữ (VI: Dũng Anda · EN: George)
 * - RULE_EP2_BGM: Từ tập 2 phải có nhạc nền ngay từ đầu
 * - RULE_NO_HYDROGEN_FINAL: Ghế Kiểm duyệt chỉ soát — không xuất sản phẩm cuối
 */
export function validateStudioPolicy(params: {
  sourceJob?: Job | null;
  targetRoleKey: RoleKey;
  brief: string;
}): PolicyViolation[] {
  const violations: PolicyViolation[] = [];
  const existing = params.sourceJob?.qaReport?.violations ?? [];
  for (const v of existing) {
    violations.push(v);
  }

  const normalized = params.brief.toLowerCase();
  const isVietnamese =
    params.sourceJob?.language === 'VI' ||
    /\bvi\b|tiếng việt|pompeii|thợ làm bánh/i.test(params.brief);
  const episodeNum =
    params.sourceJob?.episodeNumber ??
    (normalized.match(/tập\s*(\d+)/i)
      ? Number(normalized.match(/tập\s*(\d+)/i)?.[1])
      : 1);

  // Rule 4: RULE_NO_HYDROGEN_FINAL — the review seat (kiem-duyet,
  // DeepSeek) only reviews scripts; handing it a final-output brief
  // (voice recording / video build) without a review step breaks the closed loop.
  const isReviewBrief = /(soát|kiểm duyệt|chuyển sản xuất)/i.test(params.brief);
  if (
    (params.targetRoleKey === 'kiem-duyet' &&
      !isReviewBrief &&
      /(đọc giọng|thu âm|dựng video|xuất bản|master)/i.test(params.brief)) ||
    /hydrogen.*(sản phẩm cuối|xuất bản|dựng video|đọc giọng)/i.test(params.brief)
  ) {
    if (!violations.some((v) => v.code === 'RULE_NO_HYDROGEN_FINAL')) {
      violations.push({
        code: 'RULE_NO_HYDROGEN_FINAL',
        message:
          'Vi phạm RULE_NO_HYDROGEN_FINAL: Ghế Kiểm duyệt (DeepSeek) chỉ soát nội dung — không nhận việc xuất sản phẩm cuối (đọc giọng/dựng video).',
      });
    }
  }

  // Checks when handing off to production (`san-xuat`). The fixed
  // voice follows the job's language: EN → George, VI → Dũng Anda,
  // both on eleven_v4 (mirrors the server gate in actions.ts).
  const isEnglish = params.sourceJob?.language === 'EN';
  if (isProductionRoleKey(params.targetRoleKey)) {
    if (
      (isVietnamese || isEnglish) &&
      (!normalized.includes('eleven_v4') ||
        /eleven_v2|eleven_multilingual_v2|openai tts|google tts/i.test(
          normalized
        ))
    ) {
      if (!violations.some((v) => v.code === 'RULE_VI_TTS_MODEL')) {
        violations.push({
          code: 'RULE_VI_TTS_MODEL',
          message:
            'Vi phạm RULE_VI_TTS_MODEL: Mọi bản thu bắt buộc chỉ định rõ model eleven_v4.',
        });
      }
    }

    const hasViVoice =
      normalized.includes('dũng anda') ||
      normalized.includes('dung anda') ||
      normalized.includes('giọng e');
    const hasEnVoice = normalized.includes('george');
    const voiceOk = isEnglish
      ? hasEnVoice
      : isVietnamese || params.sourceJob?.language === 'VI'
        ? hasViVoice
        : hasViVoice || hasEnVoice;
    if (!voiceOk) {
      if (!violations.some((v) => v.code === 'RULE_VOICE_FIXED')) {
        violations.push({
          code: 'RULE_VOICE_FIXED',
          message: isEnglish
            ? 'Vi phạm RULE_VOICE_FIXED: Video tiếng Anh bắt buộc dùng giọng đọc cố định George (eleven_v4).'
            : 'Vi phạm RULE_VOICE_FIXED: Video tiếng Việt bắt buộc dùng giọng đọc cố định Dũng Anda (eleven_v4).',
        });
      }
    }

    if (
      episodeNum >= 2 &&
      (!/nhạc nền|bgm/i.test(normalized) ||
        /không nhạc nền|bỏ nhạc nền/i.test(normalized))
    ) {
      if (!violations.some((v) => v.code === 'RULE_EP2_BGM')) {
        violations.push({
          code: 'RULE_EP2_BGM',
          message:
            'Vi phạm RULE_EP2_BGM: Từ Tập 2 trở đi bắt buộc phải có nhạc nền ngay từ đầu.',
        });
      }
    }
  }

  return violations;
}

export const ALL_POLICY_RULE_CODES: readonly PolicyRuleCode[] = [
  'RULE_VI_TTS_MODEL',
  'RULE_VOICE_FIXED',
  'RULE_EP2_BGM',
  'RULE_NO_HYDROGEN_FINAL',
];

const POLICY_VIOLATION_MESSAGES: Record<PolicyRuleCode, string> = {
  RULE_VI_TTS_MODEL:
    'Vi phạm RULE_VI_TTS_MODEL: Chưa xác nhận model TTS là ElevenLabs eleven_v4.',
  RULE_VOICE_FIXED:
    'Vi phạm RULE_VOICE_FIXED: Chưa xác nhận giọng đọc cố định theo ngôn ngữ (VI: Dũng Anda · EN: George).',
  RULE_EP2_BGM:
    'Vi phạm RULE_EP2_BGM: Chưa xác nhận đính kèm nhạc nền ambient ngay từ đầu (Tập 2+).',
  RULE_NO_HYDROGEN_FINAL:
    'Vi phạm RULE_NO_HYDROGEN_FINAL: Chưa xác nhận ghế Kiểm duyệt chỉ soát nội dung, tách biệt khỏi khâu xuất sản phẩm cuối.',
};

/**
 * Derives the 4-rule boolean self-check map for a job from `job.qaReport.selfChecks`
 * and `job.qaReport.violations`.
 */
export function getJobSelfChecks(
  job: Pick<Job, 'qaReport'>
): Record<PolicyRuleCode, boolean> {
  const violatedCodes = new Set(
    (job.qaReport?.violations ?? []).map((v) => v.code)
  );
  const existing = job.qaReport?.selfChecks;

  return {
    RULE_VI_TTS_MODEL:
      existing?.RULE_VI_TTS_MODEL !== undefined
        ? existing.RULE_VI_TTS_MODEL && !violatedCodes.has('RULE_VI_TTS_MODEL')
        : !violatedCodes.has('RULE_VI_TTS_MODEL'),
    RULE_VOICE_FIXED:
      existing?.RULE_VOICE_FIXED !== undefined
        ? existing.RULE_VOICE_FIXED && !violatedCodes.has('RULE_VOICE_FIXED')
        : !violatedCodes.has('RULE_VOICE_FIXED'),
    RULE_EP2_BGM:
      existing?.RULE_EP2_BGM !== undefined
        ? existing.RULE_EP2_BGM && !violatedCodes.has('RULE_EP2_BGM')
        : !violatedCodes.has('RULE_EP2_BGM'),
    RULE_NO_HYDROGEN_FINAL:
      existing?.RULE_NO_HYDROGEN_FINAL !== undefined
        ? existing.RULE_NO_HYDROGEN_FINAL &&
          !violatedCodes.has('RULE_NO_HYDROGEN_FINAL')
        : !violatedCodes.has('RULE_NO_HYDROGEN_FINAL'),
  };
}

/**
 * Converts a 4-rule boolean self-check map into PolicyViolation[] for any unchecked rules.
 */
export function buildViolationsFromSelfChecks(
  checks: Record<PolicyRuleCode, boolean>
): PolicyViolation[] {
  const violations: PolicyViolation[] = [];
  for (const code of ALL_POLICY_RULE_CODES) {
    if (!checks[code]) {
      violations.push({
        code,
        message: POLICY_VIOLATION_MESSAGES[code],
      });
    }
  }
  return violations;
}

export function applyApproveAndHandoff(params: {
  jobs: readonly Job[];
  approvals: readonly ApprovalRequest[];
  presences: readonly AgentPresence[];
  approvalId: string;
  targetRoleKey: RoleKey;
  overrideBrief?: string;
  autoStart: boolean;
  nowIso: string;
}): {
  jobs: Job[];
  approvals: ApprovalRequest[];
  presences: AgentPresence[];
  createdJob: Job;
} {
  const approval = params.approvals.find((a) => a.id === params.approvalId);
  if (!approval) {
    throw new Error('Không tìm thấy thẻ chờ duyệt.');
  }

  const sourceJob =
    params.jobs.find((j) => j.id === approval.sourceJobId) ?? null;
  const finalBrief = (
    params.overrideBrief ?? approval.suggestedNextBrief
  ).trim();
  if (!finalBrief) {
    throw new Error('Nội dung brief bàn giao không được để trống.');
  }

  const violations = validateStudioPolicy({
    sourceJob,
    targetRoleKey: params.targetRoleKey,
    brief: finalBrief,
  });

  if (violations.length > 0) {
    const codes = violations.map((v) => v.code).join(', ');
    throw new Error(`POLICY_VIOLATION: Chặn bàn giao do vi phạm (${codes}).`);
  }

  const handoffJobId = `job-handoff-${Date.now()}`;
  const defaultNextSeat = getDefaultNextRoleKey(params.targetRoleKey);

  const newJob: Job = {
    id: handoffJobId,
    slug: slugifyVietnamese(finalBrief) || 'viec-ban-giao',
    title: finalBrief,
    detail: `Bàn giao 1 chạm từ ghế ${approval.fromRoleKey} sau khi chủ studio nghiệm thu "${approval.title}". Chuỗi tiếp quản kế tiếp: ${params.targetRoleKey} → ${defaultNextSeat}.`,
    roleKey: params.targetRoleKey,
    nextRoleKey: defaultNextSeat,
    status: params.autoStart ? 'running' : 'queued',
    progressDone: 0,
    progressTotal: 5,
    progressLabel: 'bước',
    updatedAt: params.nowIso,
    episodeNumber: sourceJob?.episodeNumber ?? 2,
    language: sourceJob?.language ?? 'VI',
    parentJobId: sourceJob?.id ?? null,
    revisionCount: 0,
    activeQuestionId: null,
    artifacts: [
      {
        id: `art-handoff-${handoffJobId}`,
        type: 'script',
        label: `Hồ sơ tiếp quản tại ghế ${params.targetRoleKey} (Từ ${approval.fromRoleKey})`,
        url: 'https://drive.google.com/drive/folders/agent-studio-handoff',
        version: 1,
        createdAt: params.nowIso,
        previewChapterTitle: `Bản chỉ đạo bàn giao: ${approval.fromRoleKey} → ${params.targetRoleKey}`,
        characterCount: 16800,
        previewContent: `[BIÊN BẢN BÀN GIAO GIỮA CÁC AGENT]\n• Agent hoàn tất (A): ${approval.fromRoleKey}\n• Agent tiếp quản (B): ${params.targetRoleKey}\n• Brief thực thi: ${finalBrief}\n• Cổng kiểm chứng Muse QA: Đạt 4/4 luật cứng.\n\n[NỘI DUNG KẾ THỪA]\n${
          sourceJob?.artifacts?.[0]?.previewContent ??
          'Toàn bộ kịch bản và hồ sơ từ trạm trước đã được đồng bộ sang bàn làm việc của Agent tiếp quản.'
        }`,
      },
    ],
    qaReport: {
      passed: true,
      checkedBy: 'kiem-chung',
      violations: [],
    },
  };

  const nextApprovals = params.approvals.map((item) =>
    item.id === params.approvalId
      ? {
          ...item,
          status: 'approved' as const,
          suggestedNextRoleKey: params.targetRoleKey,
          suggestedNextBrief: finalBrief,
          resolvedAt: params.nowIso,
          needsPush: false,
        }
      : item
  );

  const nextJobs = [
    newJob,
    ...params.jobs.map((job) =>
      job.id === approval.sourceJobId
        ? { ...job, status: 'done' as const, updatedAt: params.nowIso }
        : job
    ),
  ];

  const nextPresences = params.presences.map((p) => {
    if (p.roleKey === params.targetRoleKey && !p.locked) {
      return {
        ...p,
        seatStatus: params.autoStart ? ('working' as const) : p.seatStatus,
        activeJobId: params.autoStart ? newJob.id : p.activeJobId,
        bubbleText: params.autoStart
          ? `Đã nhận bàn giao: "${finalBrief.slice(0, 48)}..."`
          : `Đã xếp hàng việc mới từ Bàn Chủ Studio.`,
        updatedAt: params.nowIso,
      };
    }
    if (p.roleKey === approval.fromRoleKey && !p.locked) {
      return {
        ...p,
        seatStatus: 'idle' as const,
        bubbleText: 'Đã bàn giao xong trạm kịch bản sang đội thi công!',
        updatedAt: params.nowIso,
      };
    }
    return p;
  });

  return {
    jobs: nextJobs,
    approvals: nextApprovals,
    presences: nextPresences,
    createdJob: newJob,
  };
}

export function applyRequestRevision(params: {
  jobs: readonly Job[];
  approvals: readonly ApprovalRequest[];
  presences: readonly AgentPresence[];
  approvalId: string;
  feedback: string;
  nowIso: string;
}): {
  jobs: Job[];
  approvals: ApprovalRequest[];
  presences: AgentPresence[];
} {
  const trimmed = params.feedback.trim();
  if (!trimmed) {
    throw new Error('Vui lòng nhập nội dung yêu cầu chỉnh sửa.');
  }

  const approval = params.approvals.find((a) => a.id === params.approvalId);
  if (!approval) {
    throw new Error('Không tìm thấy thẻ chờ duyệt.');
  }

  const nextApprovals = params.approvals.map((item) =>
    item.id === params.approvalId
      ? {
          ...item,
          status: 'revision' as const,
          revisionNote: trimmed,
          resolvedAt: params.nowIso,
          needsPush: false,
        }
      : item
  );

  const nextJobs = params.jobs.map((job) =>
    job.id === approval.sourceJobId
      ? {
          ...job,
          status: 'running' as const,
          revisionCount: (job.revisionCount ?? 0) + 1,
          detail: `Yêu cầu sửa từ Chủ Studio: "${trimmed}"`,
          updatedAt: params.nowIso,
        }
      : job
  );

  const nextPresences = params.presences.map((p) =>
    p.roleKey === approval.fromRoleKey && !p.locked
      ? {
          ...p,
          seatStatus: 'working' as const,
          activeJobId: approval.sourceJobId,
          bubbleText: `Đang sửa theo phản hồi của chủ: "${trimmed.slice(0, 44)}..."`,
          updatedAt: params.nowIso,
        }
      : p
  );

  return {
    jobs: nextJobs,
    approvals: nextApprovals,
    presences: nextPresences,
  };
}

export function applyAnswerQuestion(params: {
  jobs: readonly Job[];
  questions: readonly AgentQuestion[];
  presences: readonly AgentPresence[];
  questionId: string;
  reply: string;
  nowIso: string;
}): {
  jobs: Job[];
  questions: AgentQuestion[];
  presences: AgentPresence[];
} {
  const trimmed = params.reply.trim();
  if (!trimmed) {
    throw new Error('Nội dung trả lời không được để trống.');
  }

  const question = params.questions.find((q) => q.id === params.questionId);
  if (!question) {
    throw new Error('Không tìm thấy câu hỏi cần trả lời.');
  }

  const nextQuestions = params.questions.map((q) =>
    q.id === params.questionId
      ? {
          ...q,
          status: 'answered' as const,
          bossReply: trimmed,
          resumeContext: `Chủ studio đã chốt: ${trimmed}`,
          answeredAt: params.nowIso,
          needsPush: false,
        }
      : q
  );

  const nextJobs = params.jobs.map((job) =>
    job.id === question.jobId
      ? {
          ...job,
          status:
            job.status === 'paused_for_input' ? ('running' as const) : job.status,
          activeQuestionId: null,
          updatedAt: params.nowIso,
        }
      : job
  );

  const nextPresences = params.presences.map((p) =>
    p.roleKey === question.fromRoleKey && !p.locked
      ? {
          ...p,
          seatStatus: 'working' as const,
          bubbleText: `Đã nhận chỉ đạo của chủ: "${trimmed.slice(0, 42)}..."`,
          updatedAt: params.nowIso,
        }
      : p
  );

  return {
    jobs: nextJobs,
    questions: nextQuestions,
    presences: nextPresences,
  };
}

/**
 * Computes days remaining until `expiresAt` relative to reference ISO date.
 * Returns null if `expiresAt` is null.
 */
export function computeDaysUntilExpiry(
  expiresAt: string | null,
  referenceIso = '2026-11-28T05:00:00Z'
): number | null {
  if (!expiresAt) return null;
  const expMs = new Date(expiresAt).getTime();
  const refMs = new Date(referenceIso).getTime();
  if (Number.isNaN(expMs) || Number.isNaN(refMs)) return null;
  const diffDays = Math.ceil((expMs - refMs) / (1000 * 60 * 60 * 24));
  return diffDays;
}

export function applyCheckResourceHealth(
  resources: readonly ResourceProvider[],
  providerIds: readonly string[],
  nowIso: string
): ResourceProvider[] {
  const checkAll = providerIds.includes('all');
  return resources.map((res) => {
    if (!checkAll && !providerIds.includes(res.id)) return res;
    const daysLeft = computeDaysUntilExpiry(res.expiresAt, nowIso);
    const nextHealth =
      daysLeft !== null && daysLeft <= 0
        ? 'expired'
        : daysLeft !== null && daysLeft < 14
          ? 'warning'
          : res.healthStatus;
    return {
      ...res,
      healthStatus: nextHealth,
      lastVerifiedAt: nowIso,
    };
  });
}

export function calculateProgressPercent(
  job: Pick<Job, 'progressDone' | 'progressTotal'>
): number | null {
  if (job.progressTotal <= 0) return null;
  const ratio = Math.max(0, Math.min(1, job.progressDone / job.progressTotal));
  return Math.round(ratio * 100);
}

export function canBumpJobProgress(
  job: Pick<Job, 'progressDone' | 'progressTotal'>
): boolean {
  return job.progressTotal > 0 && job.progressDone < job.progressTotal;
}

export function formatShortDateVi(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${day}/${month} · ${hours}:${minutes}`;
}

export function formatDateOnlyVi(isoString: string | null): string {
  if (!isoString) return 'Không giới hạn';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
}

/**
 * Normalizes Vietnamese text (strips diacritics and lowercases) for instant accent-insensitive search.
 */
export function normalizeSearchVi(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .trim();
}

export interface JobSearchCriteria {
  query?: string;
  roleKey?: RoleKey | 'all';
  onlyQaViolations?: boolean;
}

/**
 * Filters jobs by accent-insensitive search query, seat roleKey, and QA violation flag.
 */
export function filterJobsByCriteria(
  jobs: readonly Job[],
  criteria: JobSearchCriteria
): Job[] {
  const normalizedQuery = criteria.query
    ? normalizeSearchVi(criteria.query)
    : '';
  const queryTokens = normalizedQuery
    ? normalizedQuery.split(/\s+/).filter(Boolean)
    : [];
  const roleFilter = criteria.roleKey ?? 'all';
  const onlyViolations = Boolean(criteria.onlyQaViolations);

  return jobs.filter((job) => {
    if (roleFilter !== 'all' && job.roleKey !== roleFilter) {
      return false;
    }
    if (onlyViolations && (job.qaReport?.violations?.length ?? 0) === 0) {
      return false;
    }
    if (queryTokens.length === 0) {
      return true;
    }

    const haystack = normalizeSearchVi(
      `${job.title} ${job.detail} ${job.roleKey} ${job.nextRoleKey ?? ''} ${job.slug} tập ${job.episodeNumber ?? ''} ${job.language ?? ''}`
    );
    return queryTokens.every((token) => haystack.includes(token));
  });
}

export interface SeatWorkloadMetric {
  roleKey: RoleKey;
  activeCount: number;
  queuedCount: number;
  waitingCount: number;
  doneCount: number;
  totalAssigned: number;
  utilizationPercent: number;
}

export interface PipelineAnalytics {
  overallCompletionPercent: number;
  qaCompliancePercent: number;
  totalArtifactsCount: number;
  totalRevisionCount: number;
  estimatedNarrationMinutes: number;
  bottleneckRoleKey: RoleKey | null;
  bottleneckReason: string | null;
  seatWorkloads: Record<RoleKey, SeatWorkloadMetric>;
}

const ALL_ROLE_KEYS: readonly RoleKey[] = [
  'bien-kich',
  'bien-kich-2',
  'kiem-duyet',
  'san-xuat',
  'san-xuat-2',
  'san-xuat-3',
  'kiem-chung',
  'phan-xu',
  'bien-tap',
];

/**
 * Estimates voice narration duration in minutes based on character count (~950 chars/min for slow storytelling).
 */
export function estimateVoiceDurationMinutes(characterCount?: number): number {
  if (!characterCount || characterCount <= 0) return 0;
  return Math.max(1, Math.round(characterCount / 950));
}

/**
 * Computes deep multi-agent pipeline topology analytics, bottleneck detection, QA compliance rate,
 * and seat utilization inspired by LangGraph Studio & CrewAI Enterprise observability.
 */
export function computePipelineAnalytics(
  jobs: readonly Job[],
  questions: readonly AgentQuestion[] = [],
  approvals: readonly ApprovalRequest[] = []
): PipelineAnalytics {
  const seatWorkloads = {} as Record<RoleKey, SeatWorkloadMetric>;
  for (const key of ALL_ROLE_KEYS) {
    seatWorkloads[key] = {
      roleKey: key,
      activeCount: 0,
      queuedCount: 0,
      waitingCount: 0,
      doneCount: 0,
      totalAssigned: 0,
      utilizationPercent: 0,
    };
  }

  let totalProgressRatio = 0;
  let qaPassingJobs = 0;
  let totalArtifactsCount = 0;
  let totalRevisionCount = 0;
  let estimatedNarrationMinutes = 0;

  for (const job of jobs) {
    const bucket = seatWorkloads[job.roleKey];
    if (bucket) {
      bucket.totalAssigned += 1;
      if (job.status === 'running' || job.status === 'waiting_qa') {
        bucket.activeCount += 1;
      } else if (job.status === 'queued') {
        bucket.queuedCount += 1;
      } else if (
        job.status === 'waiting_user' ||
        job.status === 'paused_for_input'
      ) {
        bucket.waitingCount += 1;
      } else if (job.status === 'done') {
        bucket.doneCount += 1;
      }
    }

    if (job.status === 'done') {
      totalProgressRatio += 1;
    } else if (job.progressTotal > 0) {
      totalProgressRatio += Math.min(
        1,
        Math.max(0, job.progressDone / job.progressTotal)
      );
    } else if (job.status === 'waiting_user' || job.status === 'waiting_qa') {
      totalProgressRatio += 0.85;
    } else if (job.status === 'running') {
      totalProgressRatio += 0.5;
    }

    if ((job.qaReport?.violations?.length ?? 0) === 0) {
      qaPassingJobs += 1;
    }

    totalArtifactsCount += job.artifacts?.length ?? 0;
    totalRevisionCount += job.revisionCount ?? 0;

    for (const art of job.artifacts ?? []) {
      if (art.previewDurationSec && art.previewDurationSec > 0) {
        estimatedNarrationMinutes += Math.max(
          1,
          Math.round(art.previewDurationSec / 60)
        );
      } else if (art.characterCount && art.characterCount > 0) {
        estimatedNarrationMinutes += estimateVoiceDurationMinutes(
          art.characterCount
        );
      }
    }
  }

  for (const key of ALL_ROLE_KEYS) {
    const metric = seatWorkloads[key];
    if (key === 'phan-xu') {
      // The judge seat carries no production queue — its load is the
      // questions it waits on, counted through waitingCount already.
      metric.utilizationPercent = Math.min(100, metric.waitingCount * 30);
    } else {
      const activeLoad =
        metric.activeCount * 55 +
        metric.waitingCount * 30 +
        metric.queuedCount * 20;
      metric.utilizationPercent = Math.min(100, activeLoad);
    }
  }

  const overallCompletionPercent =
    jobs.length > 0 ? Math.round((totalProgressRatio / jobs.length) * 100) : 0;
  const qaCompliancePercent =
    jobs.length > 0 ? Math.round((qaPassingJobs / jobs.length) * 100) : 100;

  // Bottleneck detection priority:
  // 1. Open question pausing a job
  // 2. Job with QA policy violation
  // 3. Pending approval waiting on Boss Desk
  // 4. Seat with highest active + queued backlog
  let bottleneckRoleKey: RoleKey | null = null;
  let bottleneckReason: string | null = null;

  const openQ = questions.find((q) => q.status === 'open');
  const violatingJob = jobs.find(
    (j) => (j.qaReport?.violations?.length ?? 0) > 0
  );
  const pendingApr = approvals.find((a) => a.status === 'pending');

  if (openQ) {
    bottleneckRoleKey = openQ.fromRoleKey;
    bottleneckReason = `Đang tạm dừng chờ Chủ Studio chốt câu hỏi mở tại ghế ${openQ.fromRoleKey}`;
  } else if (violatingJob) {
    bottleneckRoleKey = violatingJob.roleKey;
    bottleneckReason = `Cổng QA chặn bàn giao tại ghế ${violatingJob.roleKey} (${violatingJob.qaReport.violations.map((v) => v.code).join(', ')})`;
  } else if (pendingApr) {
    bottleneckRoleKey = pendingApr.fromRoleKey;
    bottleneckReason = `Có thẻ nghiệm thu từ ${pendingApr.fromRoleKey} đang chờ Chủ Studio duyệt chuyển sang ${pendingApr.suggestedNextRoleKey}`;
  } else {
    let maxBacklog = 0;
    for (const key of ALL_ROLE_KEYS) {
      if (key === 'phan-xu') continue;
      const m = seatWorkloads[key];
      const backlog = m.activeCount + m.queuedCount + m.waitingCount;
      if (backlog > maxBacklog) {
        maxBacklog = backlog;
        bottleneckRoleKey = key;
        bottleneckReason = `Ghế ${key} đang gánh ${backlog} đầu việc trong dây chuyền`;
      }
    }
  }

  return {
    overallCompletionPercent,
    qaCompliancePercent,
    totalArtifactsCount,
    totalRevisionCount,
    estimatedNarrationMinutes,
    bottleneckRoleKey,
    bottleneckReason,
    seatWorkloads,
  };
}

export interface AutoPilotStepCandidate {
  type: 'bump_progress' | 'start_queued';
  jobId: string;
  jobTitle: string;
  roleKey: RoleKey;
}

/**
 * Determines the next safe automated pipeline tick action:
 * 1. First running job that still has remaining progress steps (`bump_progress`).
 * 2. Otherwise, first queued job that can be transitioned to `running` (`start_queued`).
 */
export function findNextAutoPilotAction(
  jobs: readonly Job[]
): AutoPilotStepCandidate | null {
  const runningBumpable = jobs.find(
    (j) => j.status === 'running' && canBumpJobProgress(j)
  );
  if (runningBumpable) {
    return {
      type: 'bump_progress',
      jobId: runningBumpable.id,
      jobTitle: runningBumpable.title,
      roleKey: runningBumpable.roleKey,
    };
  }

  const queuedJob = jobs.find((j) => j.status === 'queued');
  if (queuedJob) {
    return {
      type: 'start_queued',
      jobId: queuedJob.id,
      jobTitle: queuedJob.title,
      roleKey: queuedJob.roleKey,
    };
  }

  return null;
}

export interface CompletedVideoEntry {
  jobId: string;
  title: string;
  episodeNumber: number | null;
  language: 'VI' | 'EN';
  status: JobStatus;
  stage: 'completed' | 'rendering';
  roleKey: RoleKey;
  driveUrl: string;
  driveLabel: string;
  hasVideoMaster: boolean;
  audioPreviewUrl: string | null;
  voiceMeta: string;
  durationLabel: string;
  scriptPreview: string | null;
  scriptTitle: string | null;
  qaPassed: boolean;
  updatedAt: string;
  artifactCount: number;
}

/**
 * Extracts completed/published videos and Drive-linked episode productions from Studio jobs
 * so the Boss can open Google Drive folders, copy links, and preview audio/scripts in 1 click.
 */
export function extractCompletedVideos(
  jobs: readonly Job[]
): CompletedVideoEntry[] {
  const entries: CompletedVideoEntry[] = [];

  for (const job of jobs) {
    const artifacts = job.artifacts ?? [];
    const driveArtifact = artifacts.find(
      (a) => a.type === 'drive_link' || a.url.includes('drive.google.com')
    );
    const videoArtifact = artifacts.find((a) => a.type === 'video');
    const audioArtifact = artifacts.find((a) => a.type === 'audio_preview');
    const scriptArtifact = artifacts.find((a) => a.type === 'script');

    // Only include episode productions or jobs with explicit video / Drive folder deliverables
    const isMediaDeliverable =
      Boolean(videoArtifact) ||
      (job.episodeNumber !== undefined && Boolean(driveArtifact));

    if (!isMediaDeliverable) continue;

    const driveUrl =
      driveArtifact?.url ??
      videoArtifact?.url ??
      'https://drive.google.com/drive/folders/agent-studio';

    const stage: 'completed' | 'rendering' =
      job.status === 'done' ? 'completed' : 'rendering';

    const durationSec =
      videoArtifact?.previewDurationSec ?? audioArtifact?.previewDurationSec;
    const durationLabel = durationSec
      ? durationSec >= 600
        ? `${Math.round(durationSec / 60)} phút`
        : `${Math.floor(durationSec / 60)}:${String(durationSec % 60).padStart(2, '0')}`
      : scriptArtifact?.characterCount
        ? `~${estimateVoiceDurationMinutes(scriptArtifact.characterCount)} phút`
        : 'Master Drive';

    const voiceMeta =
      videoArtifact?.voiceMeta ??
      audioArtifact?.voiceMeta ??
      (job.language === 'EN'
        ? 'EN Narration · 1080p'
        : 'Giọng Dũng Anda · eleven_v4');

    entries.push({
      jobId: job.id,
      title: job.title,
      episodeNumber: job.episodeNumber ?? null,
      language: job.language ?? 'VI',
      status: job.status,
      stage,
      roleKey: job.roleKey,
      driveUrl,
      driveLabel:
        driveArtifact?.label ??
        videoArtifact?.label ??
        `Google Drive · Tập ${job.episodeNumber ?? ''}`,
      hasVideoMaster: Boolean(videoArtifact) || isProductionRoleKey(job.roleKey),
      audioPreviewUrl: audioArtifact?.url ?? null,
      voiceMeta,
      durationLabel,
      scriptPreview:
        scriptArtifact?.previewContent ??
        videoArtifact?.previewContent ??
        driveArtifact?.previewContent ??
        null,
      scriptTitle:
        scriptArtifact?.previewChapterTitle ??
        videoArtifact?.label ??
        driveArtifact?.label ??
        null,
      qaPassed: (job.qaReport?.violations?.length ?? 0) === 0,
      updatedAt: job.updatedAt,
      artifactCount: artifacts.length,
    });
  }

  return entries.sort((a, b) => {
    if (a.stage !== b.stage) return a.stage === 'completed' ? -1 : 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}
