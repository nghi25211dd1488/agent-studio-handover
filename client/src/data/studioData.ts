// Static studio reference data ported from the UI team's repo
// (~/workspace/agent-studio-ui-ref/src/data/studioData.ts, commit 91c0976):
// seat configs, the 4 hard-rule definitions, the workflow steps and the
// 12-action mapping table. The repo's INITIAL_* seed rows are NOT ported —
// all live data comes from the Space backend through api/studioActions.ts.
// Portraits are the repo's own images, imported as owned assets.

import type {
  ActionMapping,
  PolicyRuleCode,
  RoleKey,
  SeatConfig,
} from '../types/studio';
import {
  andaPortrait as portraitAnda,
  hydroPortrait as portraitReview,
  lunaPortrait as portraitLuna,
  musePortrait as portraitMuseQa,
  neonPortrait as portraitJudge,
  prod2Portrait as portraitAnda2,
  prod3Portrait as portraitAnda3,
  sol2Portrait as portraitSol2,
  solPortrait as portraitSol,
} from '../assets/seatPortraits';

export const SEATS: SeatConfig[] = [
  {
    roleKey: 'bien-kich',
    name: 'Biên kịch — Sol',
    shortTitle: 'Biên kịch',
    agentName: 'Sol',
    model: 'xc/gpt-6.1-sol (xhigh) qua Codex',
    portraitUrl: portraitSol,
  },
  {
    // Second scriptwriter seat: configuration is IDENTICAL to the
    // original seat by the owner's standing order — Sol 6.1 Xhigh
    // (xc/gpt-6.1-sol, reasoning xhigh) via Codex, nothing else.
    roleKey: 'bien-kich-2',
    name: 'Biên kịch 2 — Sol',
    shortTitle: 'Biên kịch 2',
    agentName: 'Sol 2',
    model: 'xc/gpt-6.1-sol (xhigh) qua Codex',
    portraitUrl: portraitSol2,
  },
  {
    roleKey: 'kiem-duyet',
    name: 'Kiểm duyệt — DeepSeek',
    shortTitle: 'Kiểm duyệt',
    agentName: 'DeepSeek',
    model: 'DeepSeek V4.1 Flash (xhigh) — Experiential Labs',
    portraitUrl: portraitReview,
  },
  {
    roleKey: 'san-xuat',
    name: 'Sản xuất 1 — Anda',
    shortTitle: 'Sản xuất 1',
    agentName: 'Anda',
    model: 'ElevenLabs eleven_v4 (George EN / Dũng Anda VI) · làn 1 — sandbox Docker XL riêng',
    portraitUrl: portraitAnda,
  },
  {
    roleKey: 'san-xuat-2',
    name: 'Sản xuất 2 — Anda',
    shortTitle: 'Sản xuất 2',
    agentName: 'Anda 2',
    model: 'ElevenLabs eleven_v4 (George EN / Dũng Anda VI) · làn 2 — sandbox Docker XL riêng',
    portraitUrl: portraitAnda2,
  },
  {
    roleKey: 'san-xuat-3',
    name: 'Sản xuất 3 — Anda',
    shortTitle: 'Sản xuất 3',
    agentName: 'Anda 3',
    model: 'ElevenLabs eleven_v4 (George EN / Dũng Anda VI) · làn 3 — sandbox Docker XL riêng',
    portraitUrl: portraitAnda3,
  },
  {
    roleKey: 'bien-tap',
    name: 'Biên tập — Luna',
    shortTitle: 'Biên tập',
    agentName: 'Luna',
    model: 'GPT-6 Luna — Experiential Labs',
    portraitUrl: portraitLuna,
  },
  {
    roleKey: 'kiem-chung',
    name: 'Kiểm chứng — Muse QA',
    shortTitle: 'Kiểm chứng',
    agentName: 'Muse QA',
    model: 'Muse (điều phối + cổng chất lượng)',
    portraitUrl: portraitMuseQa,
  },
  {
    roleKey: 'phan-xu',
    name: 'Người Phán Xử — Jev',
    shortTitle: 'Phán Xử',
    agentName: 'Jev',
    model: 'Jev (jev-latest) — TypeSafe',
    portraitUrl: portraitJudge,
  },
];

export const SEAT_BY_KEY: Record<RoleKey, SeatConfig> = SEATS.reduce(
  (acc, seat) => {
    acc[seat.roleKey] = seat;
    return acc;
  },
  {} as Record<RoleKey, SeatConfig>
);

export const POLICY_RULE_DEFINITIONS: Record<
  PolicyRuleCode,
  { code: PolicyRuleCode; title: string; description: string }
> = {
  RULE_VI_TTS_MODEL: {
    code: 'RULE_VI_TTS_MODEL',
    title: 'Mọi bản đọc chỉ dùng ElevenLabs eleven_v4',
    description:
      'Mọi bản thu (VI và EN) bắt buộc dùng model eleven_v4 của ElevenLabs.',
  },
  RULE_VOICE_FIXED: {
    code: 'RULE_VOICE_FIXED',
    title: 'Giọng đọc cố định theo ngôn ngữ',
    description:
      'Tiếng Việt: Dũng Anda (1spX5aWUTJxCVTQHaBi1). Tiếng Anh: George (JBFqnCBsd6RMkjVDRZzb). Cả hai trên eleven_v4.',
  },
  RULE_EP2_BGM: {
    code: 'RULE_EP2_BGM',
    title: 'Từ tập 2 phải có nhạc nền ngay từ đầu',
    description:
      'Mọi tập từ tập 2 trở đi bắt buộc trộn nhạc nền ambient ngay từ bản dựng đầu tiên.',
  },
  RULE_NO_HYDROGEN_FINAL: {
    code: 'RULE_NO_HYDROGEN_FINAL',
    title: 'Kiểm duyệt chỉ soát — không xuất sản phẩm cuối',
    description:
      'Ghế Kiểm duyệt (DeepSeek V4.1 Flash) chỉ soát nội dung sau khi Biên kịch viết xong; sản phẩm cuối do Biên kịch viết và Sản xuất dựng, không xuất thẳng từ ghế kiểm duyệt.',
  },
};

export const STUDIO_WORKFLOW_STEPS: string[] = [
  'Nhận brief',
  'Biên kịch Sol 1 & 2 viết song song (cùng cấu hình Sol 6.1 Xhigh)',
  'Kiểm duyệt DeepSeek soát (lỗi → trả Sol sửa, tối đa 1 vòng)',
  'Sản xuất 1/2/3 đọc/dựng song song — 3 làn, mỗi làn một sandbox Docker XL riêng',
  'Kiểm chứng Muse QA nghiệm thu',
  'Lên Drive — tập kế tiếp tự bắt đầu',
];

export const STUDIO_HARD_RULES: {
  code: PolicyRuleCode;
  text: string;
}[] = [
  {
    code: 'RULE_VI_TTS_MODEL',
    text: 'Mọi bản đọc chỉ dùng ElevenLabs eleven_v4.',
  },
  {
    code: 'RULE_VOICE_FIXED',
    text: 'Giọng cố định theo ngôn ngữ: VI — Dũng Anda, EN — George.',
  },
  {
    code: 'RULE_EP2_BGM',
    text: 'Mọi tập từ tập 2 phải có nhạc nền ngay từ đầu.',
  },
  {
    code: 'RULE_NO_HYDROGEN_FINAL',
    text: 'Ghế Kiểm duyệt chỉ soát nội dung — không xuất sản phẩm cuối.',
  },
];

export const ACTION_MAPPINGS: ActionMapping[] = [
  {
    action: 'getStudio',
    group: 'v1',
    area: 'Toàn trang / Header',
    trigger: 'Tải ban đầu & nút "Làm mới"',
    params: '—',
    purpose:
      'Tải toàn bộ dữ liệu: jobs[], dispatches[], approvals[], questions[], presences[], resources[]',
  },
  {
    action: 'addDispatch',
    group: 'v1',
    area: 'Khu D — Quầy tiếp nhận brief',
    trigger: 'Nút "Gửi vào hàng chờ"',
    params: '{ brief, roleKey }',
    purpose: 'Thêm brief mới vào quầy tiếp nhận',
  },
  {
    action: 'deleteDispatch',
    group: 'v1',
    area: 'Khu D — Quầy tiếp nhận brief',
    trigger: 'Nút "Xóa" trên thẻ brief chờ',
    params: '{ id }',
    purpose: 'Xóa brief khỏi hàng chờ',
  },
  {
    action: 'promoteDispatch',
    group: 'v1',
    area: 'Khu D — Quầy tiếp nhận brief',
    trigger: 'Nút "Nâng thành việc"',
    params: '{ id }',
    purpose: 'Nâng brief thành việc mới ở trạng thái queued',
  },
  {
    action: 'updateJobStatus',
    group: 'v1',
    area: 'Khu C — Phòng điều phối',
    trigger: 'Bộ chọn/nút đổi trạng thái 6 mức',
    params: '{ id, status }',
    purpose: 'Đổi trạng thái việc thủ công trên bảng điều phối',
  },
  {
    action: 'bumpJobProgress',
    group: 'v1',
    area: 'Khu C — Phòng điều phối',
    trigger: 'Nút "+1" trên từng việc',
    params: '{ id }',
    purpose: 'Tăng tiến độ +1 (tối đa = progressTotal)',
  },
  {
    action: 'submitForApproval',
    group: 'v2',
    area: 'Worker / Muse tự gọi khi xong trạm',
    trigger: 'Hệ thống tự động (UI chỉ hiển thị kết quả ở Khu F)',
    params:
      '{ jobId, fromRoleKey, suggestedNextRoleKey, summary, suggestedNextBrief, artifactIds }',
    purpose: 'Đẩy kết quả trạm qua cổng QA và tạo thẻ ApprovalRequest ở Khu F',
  },
  {
    action: 'approveAndHandoff',
    group: 'v2',
    area: 'Khu F — Bàn Chủ Studio',
    trigger: 'Nút "Duyệt & Chuyển đội thi công"',
    params: '{ approvalId, targetRoleKey, overrideBrief?, autoStart }',
    purpose:
      'Chủ studio duyệt thẻ chờ và tự động tạo/chuyển việc sang ghế kế tiếp',
  },
  {
    action: 'requestRevision',
    group: 'v2',
    area: 'Khu F — Bàn Chủ Studio',
    trigger: 'Nút "Yêu cầu sửa" + ô nhập phản hồi',
    params: '{ approvalId, feedback }',
    purpose:
      'Chủ studio trả việc về trạng thái running kèm ghi chú yêu cầu chỉnh sửa',
  },
  {
    action: 'raiseQuestion',
    group: 'v2',
    area: 'Worker tự gọi khi gặp vướng mắc',
    trigger: 'Hệ thống tự động (UI hiển thị thẻ câu hỏi ở Khu F & dấu ? ở Khu B)',
    params: '{ jobId, fromRoleKey, question, quickOptions, checkpointId }',
    purpose: 'Tạo AgentQuestion mở và tạm dừng việc sang paused_for_input',
  },
  {
    action: 'answerQuestion',
    group: 'v2',
    area: 'Khu F — Bàn Chủ Studio',
    trigger: 'Các nút trả lời nhanh (quickOptions) hoặc ô trả lời tự do',
    params: '{ questionId, reply }',
    purpose:
      'Chốt câu trả lời (Chủ Studio, hoặc Người Phán Xử — Jev khi anh bật ghế), đóng câu hỏi và đưa việc về running',
  },
  {
    action: 'checkResourceHealth',
    group: 'v2',
    area: 'Khu E — Phòng tài nguyên',
    trigger: 'Nút "Kiểm tra nguồn AI"',
    params: '{ providerIds: ["all"] }',
    purpose: 'Kiểm tra tình trạng sức khỏe và hạn dùng của toàn bộ nguồn AI',
  },
  {
    action: 'updateJobPreview',
    group: 'v2',
    area: 'Worker / Muse tự gọi khi xong trạm',
    trigger: 'Hệ thống tự động (UI hiển thị bản xem trước ở Khu C & Khu F)',
    params: '{ jobId, preview fields, selfChecks }',
    purpose:
      'Ghi bản xem trước và bản đồ tự kiểm 4 luật QA của ghế lên thẻ việc',
  },
  {
    action: 'addJobMessage',
    group: 'v2',
    area: 'Khu C — Ngăn chi tiết việc (SlideDrawer)',
    trigger: 'Ô soạn tin trong mục Tin nhắn của thẻ việc',
    params: '{ jobId, sender, roleKey?, body }',
    purpose:
      'Chủ studio nhắn vào luồng của việc; ghế/điều phối trả lời đóng tin chờ cũ nhất',
  },
  {
    action: 'registerVideo',
    group: 'v2',
    area: 'Kho Video & Google Drive',
    trigger: 'Worker gọi ngay sau khi upload Drive xong',
    params:
      '{ episodeNumber, title, driveFileId, driveUrl, durationSec, sizeBytes, loudnessLufs, completedAt, jobId }',
    purpose:
      'Đăng ký video đã hoàn thiện vào Kho video (idempotent theo số tập — đăng ký lại thì cập nhật, không tạo trùng)',
  },
];

export type ContentPillarKey =
  | 'roman-greece'
  | 'medieval-europe'
  | 'victorian-19c'
  | 'egypt-mesopotamia'
  | 'maritime-navigation'
  | 'east-asia-silk-road'
  | 'crafts-artisans'
  | 'science-observatories';

export interface ContentPillarMeta {
  key: ContentPillarKey;
  label: string;
  shortLabel: string;
  badgeClass: string;
}

export const CONTENT_PILLARS: ContentPillarMeta[] = [
  {
    key: 'roman-greece',
    label: 'La Mã & Hy Lạp cổ đại',
    shortLabel: 'La Mã & Hy Lạp',
    badgeClass:
      'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-300',
  },
  {
    key: 'medieval-europe',
    label: 'Châu Âu Trung cổ',
    shortLabel: 'Trung cổ',
    badgeClass:
      'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-300',
  },
  {
    key: 'victorian-19c',
    label: 'Thời kỳ Victoria & Thế kỷ 19',
    shortLabel: 'Victoria & TK 19',
    badgeClass:
      'border-purple-200 bg-purple-50 text-purple-800 dark:border-purple-800/70 dark:bg-purple-950/40 dark:text-purple-300',
  },
  {
    key: 'egypt-mesopotamia',
    label: 'Ai Cập & Lưỡng Hà cổ đại',
    shortLabel: 'Ai Cập & Lưỡng Hà',
    badgeClass:
      'border-yellow-200 bg-yellow-50 text-yellow-800 dark:border-yellow-800/70 dark:bg-yellow-950/40 dark:text-yellow-300',
  },
  {
    key: 'maritime-navigation',
    label: 'Hàng hải & Hải đăng cổ',
    shortLabel: 'Hàng hải',
    badgeClass:
      'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800/70 dark:bg-sky-950/40 dark:text-sky-300',
  },
  {
    key: 'east-asia-silk-road',
    label: 'Con đường Tơ lụa & Á Đông',
    shortLabel: 'Tơ lụa & Á Đông',
    badgeClass:
      'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-300',
  },
  {
    key: 'crafts-artisans',
    label: 'Thủ công & Xưởng nghề cổ',
    shortLabel: 'Xưởng nghề cổ',
    badgeClass:
      'border-orange-200 bg-orange-50 text-orange-800 dark:border-orange-800/70 dark:bg-orange-950/40 dark:text-orange-300',
  },
  {
    key: 'science-observatories',
    label: 'Thiên văn, Thư viện & Tri thức cổ',
    shortLabel: 'Tri thức & Thiên văn',
    badgeClass:
      'border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-800/70 dark:bg-indigo-950/40 dark:text-indigo-300',
  },
];

export const CONTENT_PILLAR_BY_KEY: Record<ContentPillarKey, ContentPillarMeta> =
  CONTENT_PILLARS.reduce(
    (acc, item) => {
      acc[item.key] = item;
      return acc;
    },
    {} as Record<ContentPillarKey, ContentPillarMeta>
  );

export function getEpisodeContentPillar(
  episodeNumber?: number,
  title = ''
): ContentPillarMeta {
  const lower = title.toLowerCase();
  if (
    lower.includes('roman') ||
    lower.includes('rome') ||
    lower.includes('pompeii') ||
    lower.includes('greek') ||
    lower.includes('athens')
  ) {
    return CONTENT_PILLAR_BY_KEY['roman-greece'];
  }
  if (
    lower.includes('medieval') ||
    lower.includes('monk') ||
    lower.includes('monastery') ||
    lower.includes('castle')
  ) {
    return CONTENT_PILLAR_BY_KEY['medieval-europe'];
  }
  if (
    lower.includes('lighthouse') ||
    lower.includes('sailor') ||
    lower.includes('navigator') ||
    lower.includes('ship') ||
    lower.includes('harbor') ||
    lower.includes('canal') ||
    lower.includes('sea chart')
  ) {
    return CONTENT_PILLAR_BY_KEY['maritime-navigation'];
  }
  if (
    lower.includes('egypt') ||
    lower.includes('nile') ||
    lower.includes('mesopotamia') ||
    lower.includes('babylon') ||
    lower.includes('papyrus')
  ) {
    return CONTENT_PILLAR_BY_KEY['egypt-mesopotamia'];
  }
  if (
    lower.includes('silk road') ||
    lower.includes('china') ||
    lower.includes('japan') ||
    lower.includes('edo') ||
    lower.includes('tea') ||
    lower.includes('porcelain')
  ) {
    return CONTENT_PILLAR_BY_KEY['east-asia-silk-road'];
  }
  if (
    lower.includes('victorian') ||
    lower.includes('19th-century') ||
    lower.includes('1880s') ||
    lower.includes('sleeper train') ||
    lower.includes('lamplighter')
  ) {
    return CONTENT_PILLAR_BY_KEY['victorian-19c'];
  }
  if (typeof episodeNumber === 'number') {
    if (episodeNumber >= 1 && episodeNumber <= 11)
      return CONTENT_PILLAR_BY_KEY['roman-greece'];
    if (episodeNumber >= 12 && episodeNumber <= 21)
      return CONTENT_PILLAR_BY_KEY['medieval-europe'];
    if (episodeNumber >= 22 && episodeNumber <= 31)
      return CONTENT_PILLAR_BY_KEY['victorian-19c'];
    if (episodeNumber >= 32 && episodeNumber <= 41)
      return CONTENT_PILLAR_BY_KEY['egypt-mesopotamia'];
    if (episodeNumber >= 42 && episodeNumber <= 51)
      return CONTENT_PILLAR_BY_KEY['maritime-navigation'];
    if (episodeNumber >= 52 && episodeNumber <= 65)
      return CONTENT_PILLAR_BY_KEY['east-asia-silk-road'];
    if (episodeNumber >= 66 && episodeNumber <= 82)
      return CONTENT_PILLAR_BY_KEY['crafts-artisans'];
  }
  return CONTENT_PILLAR_BY_KEY['science-observatories'];
}

