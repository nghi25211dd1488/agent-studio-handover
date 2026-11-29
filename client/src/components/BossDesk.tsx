import { lazy, Suspense, useEffect, useState } from 'react';
import { actionFields } from "@hatch/space-sdk/fields";
import type { Actions } from "../../../server/src/actions";
import {
  AlertOctagon,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  FileText,
  HelpCircle,
  MessageSquareReply,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { SEAT_BY_KEY, SEATS } from '../data/studioData';
import {
  isProductionRoleKey,
  isScriptwriterRoleKey,
  type AgentQuestion,
  type ApprovalRequest,
  type Job,
  type PolicyViolation,
  type RoleKey,
} from '../types/studio';
import { formatShortDateVi, validateStudioPolicy } from '../utils/studioLogic';
import { extractGoogleDriveFileId } from '../utils/videoPreview';
import { SlideDrawer, PopupModal } from './SlideDrawer';

const InSpaceVideoPlayer = lazy(() =>
  import('./InSpaceVideoPlayer').then((m) => ({
    default: m.InSpaceVideoPlayer,
  }))
);

const FIELDS = actionFields<typeof Actions>();

interface BossDeskProps {
  jobs: Job[];
  approvals: ApprovalRequest[];
  questions: AgentQuestion[];
  onApproveAndHandoff: (params: {
    approvalId: string;
    targetRoleKey: RoleKey;
    overrideBrief?: string;
    autoStart: boolean;
  }) => Promise<void>;
  onRequestRevision: (params: {
    approvalId: string;
    feedback: string;
  }) => Promise<void>;
  onAnswerQuestion: (params: {
    questionId: string;
    reply: string;
  }) => Promise<void>;
  onTogglePolicyViolationPreview: (
    jobId: string,
    violations: PolicyViolation[]
  ) => Promise<void>;
}

const REVISION_QUICK_PRESETS: Record<RoleKey, string[]> = {
  'bien-kich': [
    'Giãn nhịp câu chậm hơn 15% ở Chương 1–3 để vào giấc ngủ êm hơn',
    'Bổ sung thêm chi tiết âm thanh môi trường (tiếng nước chảy, gió đêm)',
    'Lược bỏ các từ ngữ kịch tính, giữ giọng kể đều và thư giãn',
  ],
  'bien-kich-2': [
    'Giãn nhịp câu chậm hơn 15% ở Chương 1–3 để vào giấc ngủ êm hơn',
    'Bổ sung thêm chi tiết âm thanh môi trường (tiếng nước chảy, gió đêm)',
    'Lược bỏ các từ ngữ kịch tính, giữ giọng kể đều và thư giãn',
  ],
  'kiem-duyet': [
    'Soát lại kỹ các chương bị gắn cờ: đối chiếu sử liệu trong JSON của pack',
    'Kiểm tra lại nhịp ru ngủ và độ dài từng chương trước khi cho qua',
  ],
  'san-xuat': [
    'Hạ nhạc nền ambient xuống -22 LUFS để giọng Dũng Anda rõ và ấm hơn',
    'Kiểm tra lại model eleven_v4 ở các câu chuyển chương tránh hụt hơi',
    'Đồng bộ lại ánh sáng cảnh dựng tối dịu phù hợp xem ban đêm',
  ],
  'san-xuat-2': [
    'Hạ nhạc nền ambient xuống -22 LUFS để giọng đọc rõ và ấm hơn',
    'Kiểm tra lại model eleven_v4 ở các câu chuyển chương tránh hụt hơi',
    'Đồng bộ lại ánh sáng cảnh dựng tối dịu phù hợp xem ban đêm',
  ],
  'san-xuat-3': [
    'Hạ nhạc nền ambient xuống -22 LUFS để giọng đọc rõ và ấm hơn',
    'Kiểm tra lại model eleven_v4 ở các câu chuyển chương tránh hụt hơi',
    'Đồng bộ lại ánh sáng cảnh dựng tối dịu phù hợp xem ban đêm',
  ],
  'kiem-chung': [
    'Rà soát lại 4 luật cứng Studio và kiểm tra đủ link thư mục Drive',
  ],
  'phan-xu': [
    'Phán Xử Jev đang phán quyết tại cổng này — khi trả về cần ghi rõ căn cứ và độ tin cậy',
  ],
  'bien-tap': [
    'Gói phát hành cần đủ tiêu đề, mô tả, tags và tóm tắt series; kiểm tra trùng lặp với các tập đã phát hành',
  ],
};

function ApprovalSummaryCard({
  approval,
  sourceJob,
  onQuickApprove,
  onOpenInspect,
  onOpenRevision,
}: {
  approval: ApprovalRequest;
  sourceJob: Job | null;
  onQuickApprove: (approval: ApprovalRequest) => Promise<void>;
  onOpenInspect: (approval: ApprovalRequest) => void;
  onOpenRevision: (approval: ApprovalRequest) => void;
}) {
  const [submitting, setSubmitting] = useState(false);

  const fromSeat = SEAT_BY_KEY[approval.fromRoleKey];
  const targetSeat = SEAT_BY_KEY[approval.suggestedNextRoleKey];
  const allJobArtifacts = sourceJob?.artifacts ?? [];
  const matchedArtifacts = allJobArtifacts.filter((art) =>
    approval.artifactIds.includes(art.id)
  );
  const artifacts =
    matchedArtifacts.length > 0 ? matchedArtifacts : allJobArtifacts;

  const liveViolations = validateStudioPolicy({
    sourceJob,
    targetRoleKey: approval.suggestedNextRoleKey,
    brief: approval.suggestedNextBrief,
  });
  const hasViolation = liveViolations.length > 0;
  const hasAudio = artifacts.some((a) => a.type === 'audio_preview');

  const handleOneTapApprove = async () => {
    if (hasViolation) return;
    setSubmitting(true);
    try {
      await onQuickApprove(approval);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <article
      data-testid={`approval-card-${approval.id}`}
      className="flex h-full flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-2xs transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
    >
      <div className="space-y-3">
        {/* Clean Single-Line Meta Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 font-medium text-slate-600 dark:text-slate-300">
            <span className="h-2 w-2 rounded-full bg-amber-500" />
            <span className="text-slate-900 dark:text-slate-100">
              {fromSeat?.shortTitle ?? approval.fromRoleKey}
            </span>
            <ArrowRight className="h-3 w-3 text-slate-400" aria-hidden="true" />
            <span className="font-semibold text-[#1E3A5F] dark:text-sky-400">
              {targetSeat?.shortTitle ?? approval.suggestedNextRoleKey}
            </span>
            <span className="text-slate-400 tabular-nums">
              · {formatShortDateVi(approval.createdAt)}
            </span>
          </div>

          <span
            className={`inline-flex items-center gap-1 text-xs font-semibold ${
              hasViolation
                ? 'text-red-700 dark:text-red-400'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {hasViolation ? (
              <>
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Vi phạm QA</span>
              </>
            ) : (
              <>
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Đạt 4/4 QA</span>
              </>
            )}
          </span>
        </div>

        {/* Title & Concise 2-Line Summary */}
        <div>
          <h3 className="text-base font-bold leading-snug text-slate-900 dark:text-slate-50">
            {approval.title}
          </h3>
          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600 sm:text-sm dark:text-slate-300">
            {approval.summary}
          </p>
        </div>

        {/* Policy Violation Red Alert (Only shown when violated) */}
        {hasViolation && (
          <div
            role="alert"
            data-testid={`policy-violation-banner-${approval.id}`}
            className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-200"
          >
            <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
            <div className="space-y-0.5">
              <p className="font-semibold">Cổng QA tạm khóa duyệt</p>
              <p className="opacity-90">
                {liveViolations.map((v) => v.code).join(', ')} — mở ngăn xem chi
                tiết để kiểm tra.
              </p>
            </div>
          </div>
        )}

        {/* Quiet Artifact Summary Line */}
        {artifacts.length > 0 && (
          <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1">
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{artifacts.length} hiện vật đính kèm</span>
            </span>
            {hasAudio && (
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Có bản nghe thử</span>
              </span>
            )}
          </div>
        )}
      </div>

      {/* Crisp 3-Action Bar */}
      <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
        <button
          type="button"
          disabled={hasViolation || submitting}
          data-action="approveAndHandoff"
          data-testid={`btn-approve-${approval.id}`}
          onClick={() => void handleOneTapApprove()}
          className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#1E3A5F] px-4 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-[#162d4b] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 sm:text-sm dark:bg-sky-600 dark:hover:bg-sky-500 dark:disabled:bg-slate-800 dark:disabled:text-slate-500"
        >
          <span>Duyệt &amp; Chuyển ngay</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => onOpenInspect(approval)}
          data-testid={`btn-inspect-approval-${approval.id}`}
          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 whitespace-nowrap transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Xem &amp; Nghe thử</span>
        </button>

        <button
          type="button"
          onClick={() => onOpenRevision(approval)}
          data-action="requestRevision"
          data-testid={`btn-revision-${approval.id}`}
          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600 whitespace-nowrap transition-colors hover:border-amber-300 hover:bg-amber-50/70 hover:text-amber-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-amber-700 dark:hover:text-amber-200"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Sửa</span>
        </button>
      </div>
    </article>
  );
}

function QuestionCard({
  question,
  relatedJob,
  onAnswerQuestion,
}: {
  question: AgentQuestion;
  relatedJob: Job | null;
  onAnswerQuestion: BossDeskProps['onAnswerQuestion'];
}) {
  const [freeReply, setFreeReply] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const askingSeat = SEAT_BY_KEY[question.fromRoleKey];

  const handleReply = async (replyText: string) => {
    const trimmed = replyText.trim();
    if (!trimmed) return;
    setSubmitting(true);
    try {
      await onAnswerQuestion({
        questionId: question.id,
        reply: trimmed,
      });
      setFreeReply('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <article
      data-testid={`question-card-${question.id}`}
      className="flex flex-col justify-between rounded-xl border border-orange-200/90 bg-white p-5 shadow-2xs dark:border-orange-900/60 dark:bg-slate-900"
    >
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-orange-700 dark:text-orange-400">
            <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{askingSeat?.name ?? question.fromRoleKey} hỏi ý kiến</span>
          </span>
          <span className="text-slate-400 tabular-nums">
            {formatShortDateVi(question.createdAt)}
          </span>
        </div>

        {relatedJob && (
          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
            {relatedJob.title}
          </p>
        )}

        <h3 className="text-sm font-bold leading-snug text-slate-900 sm:text-base dark:text-slate-50">
          {question.question}
        </h3>

        {/* Clean 1-Tap Quick Reply Options */}
        <div className="space-y-1.5 pt-1">
          {question.quickOptions.map((option) => (
            <button
              key={option}
              type="button"
              disabled={submitting}
              data-action="answerQuestion"
              onClick={() => void handleReply(option)}
              className="flex min-h-[38px] w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-left text-xs font-medium text-slate-800 transition-colors hover:border-orange-300 hover:bg-orange-50/60 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100 dark:hover:border-orange-500 dark:hover:bg-orange-950/30"
            >
              <span>{option}</span>
              <MessageSquareReply
                className="h-3.5 w-3.5 shrink-0 text-orange-600 dark:text-orange-400"
                aria-hidden="true"
              />
            </button>
          ))}
        </div>
      </div>

      {/* Compact Custom Reply Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleReply(freeReply);
        }}
        className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-3.5 dark:border-slate-800"
      >
        <input
          type="text"
          {...FIELDS.answerQuestion.reply}
          value={freeReply}
          onChange={(e) => setFreeReply(e.target.value)}
          placeholder="Hoặc nhập chỉ đạo khác..."
          aria-label="Nhập câu trả lời tự do"
          className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A5F] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
        />
        <button
          type="submit"
          disabled={submitting || !freeReply.trim()}
          data-action="answerQuestion"
          className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-orange-600 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-orange-700 disabled:opacity-45"
        >
          <Send className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Gửi</span>
        </button>
      </form>
    </article>
  );
}

export function BossDesk({
  jobs,
  approvals,
  questions,
  onApproveAndHandoff,
  onRequestRevision,
  onAnswerQuestion,
  onTogglePolicyViolationPreview,
}: BossDeskProps) {
  const pendingApprovals = approvals.filter((a) => a.status === 'pending');
  const openQuestions = questions.filter((q) => q.status === 'open');

  // Drawer state for detailed Inspect / Preview & Custom Handoff
  const [inspectingApprovalId, setInspectingApprovalId] = useState<
    string | null
  >(null);
  const [drawerTargetRole, setDrawerTargetRole] = useState<RoleKey>('san-xuat');
  const [drawerBrief, setDrawerBrief] = useState('');
  const [drawerAutoStart, setDrawerAutoStart] = useState(true);
  const [drawerSubmitting, setDrawerSubmitting] = useState(false);
  const [drawerError, setDrawerError] = useState<string | null>(null);

  // Modal state for Revision Feedback
  const [revisingApprovalId, setRevisingApprovalId] = useState<string | null>(
    null
  );
  const [revisionFeedback, setRevisionFeedback] = useState('');
  const [revisionSubmitting, setRevisionSubmitting] = useState(false);
  const [revisionError, setRevisionError] = useState<string | null>(null);

  const inspectingApproval =
    pendingApprovals.find((a) => a.id === inspectingApprovalId) ?? null;
  const inspectingJob = inspectingApproval
    ? jobs.find((j) => j.id === inspectingApproval.sourceJobId) ?? null
    : null;

  const revisingApproval =
    pendingApprovals.find((a) => a.id === revisingApprovalId) ?? null;

  useEffect(() => {
    if (inspectingApproval) {
      setDrawerTargetRole(inspectingApproval.suggestedNextRoleKey);
      setDrawerBrief(inspectingApproval.suggestedNextBrief);
      setDrawerAutoStart(true);
      setDrawerError(null);
    }
  }, [inspectingApprovalId]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSelectRelayTarget = (nextRole: RoleKey) => {
    if (!inspectingApproval) return;
    setDrawerTargetRole(nextRole);
    const epNum = inspectingJob?.episodeNumber ?? 2;
    const lang = inspectingJob?.language ?? 'VI';
    if (isProductionRoleKey(nextRole)) {
      setDrawerBrief(
        `Tập ${epNum} ${lang} — Tiếp quản từ ${inspectingApproval.fromRoleKey} ("${inspectingApproval.title}"): đọc giọng Dũng Anda (eleven_v4) + nhạc nền ngay từ đầu + dựng video → Drive`
      );
    } else if (nextRole === 'kiem-chung') {
      setDrawerBrief(
        `Tập ${epNum} ${lang} — Nghiệm thu cổng chất lượng Muse QA (4 luật cứng) & kiểm tra bản xuất Drive cho "${inspectingApproval.title}"`
      );
    } else if (isScriptwriterRoleKey(nextRole)) {
      setDrawerBrief(
        `Tập ${epNum} ${lang} — Viết/chỉnh sửa kịch bản chi tiết từ hồ sơ "${inspectingApproval.title}"`
      );
    } else if (nextRole === 'kiem-duyet') {
      setDrawerBrief(
        `Tập ${epNum} ${lang} — Kiểm duyệt DeepSeek V4.1 Flash (xhigh) soát bản thảo "${inspectingApproval.title}": gắn cờ chương lỗi → trả Sol sửa tối đa 1 vòng → đạt thì chuyển Sản xuất`
      );
    }
  };

  const drawerViolations = inspectingApproval
    ? validateStudioPolicy({
        sourceJob: inspectingJob,
        targetRoleKey: drawerTargetRole,
        brief: drawerBrief,
      })
    : [];
  const drawerHasViolation = drawerViolations.length > 0;
  const inspectingHasJobViolation =
    (inspectingJob?.qaReport.violations.length ?? 0) > 0;

  const drawerArtifacts = inspectingApproval
    ? (() => {
        const all = inspectingJob?.artifacts ?? [];
        const matched = all.filter((a) =>
          inspectingApproval.artifactIds.includes(a.id)
        );
        return matched.length > 0 ? matched : all;
      })()
    : [];

  const handleDrawerApprove = async () => {
    if (!inspectingApproval || drawerHasViolation) return;
    setDrawerSubmitting(true);
    setDrawerError(null);
    try {
      await onApproveAndHandoff({
        approvalId: inspectingApproval.id,
        targetRoleKey: drawerTargetRole,
        overrideBrief: drawerBrief,
        autoStart: drawerAutoStart,
      });
      setInspectingApprovalId(null);
    } catch (err) {
      setDrawerError(
        err instanceof Error ? err.message : 'Không thể duyệt bàn giao.'
      );
    } finally {
      setDrawerSubmitting(false);
    }
  };

  const handleSubmitRevision = async () => {
    if (!revisingApproval) return;
    const trimmed = revisionFeedback.trim();
    if (!trimmed) {
      setRevisionError('Vui lòng nhập góp ý chỉnh sửa.');
      return;
    }
    setRevisionSubmitting(true);
    setRevisionError(null);
    try {
      await onRequestRevision({
        approvalId: revisingApproval.id,
        feedback: trimmed,
      });
      setRevisingApprovalId(null);
      setRevisionFeedback('');
    } catch (err) {
      setRevisionError(
        err instanceof Error ? err.message : 'Không thể gửi yêu cầu sửa.'
      );
    } finally {
      setRevisionSubmitting(false);
    }
  };

  const totalPending = pendingApprovals.length + openQuestions.length;

  return (
    <>
      <section
        id="khu-f"
        aria-labelledby="heading-khu-f"
        className="space-y-3"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <h1
              id="heading-khu-f"
              className="text-base font-bold tracking-tight text-slate-900 sm:text-lg dark:text-slate-50"
            >
              Cần Chủ Studio quyết định
            </h1>
            <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
              {pendingApprovals.length} chờ duyệt · {openQuestions.length} câu
              hỏi mở
            </span>
          </div>
        </div>

        <p className="max-w-3xl text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          Vòng khép kín tự chạy: Biên kịch → Kiểm duyệt → Sản xuất → Kiểm
          chứng. Ghế{' '}
          <span className="font-semibold text-slate-700 dark:text-slate-200">
            Người Phán Xử — Jev
          </span>{' '}
          (TypeSafe chính thức) đã kích hoạt: phán quyết tại mọi cổng chuyển
          giao giữa các ghế và chốt thay anh khi có thắc mắc — anh vẫn xem
          lại và can thiệp được tại đây, lệnh của anh luôn thắng phán quyết.
        </p>

        {totalPending === 0 ? (
          <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-5 py-6 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
            <CheckCircle2
              className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400"
              aria-hidden="true"
            />
            <span>
              Tất cả thẻ duyệt và câu hỏi nóng đã được xử lý gọn gàng.
            </span>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {pendingApprovals.length > 0 && (
              <div
                className={`flex flex-col gap-4 ${
                  openQuestions.length > 0 ? 'lg:col-span-7' : 'lg:col-span-12'
                }`}
              >
                {pendingApprovals.map((approval) => {
                  const sourceJob =
                    jobs.find((j) => j.id === approval.sourceJobId) ?? null;
                  return (
                    <ApprovalSummaryCard
                      key={approval.id}
                      approval={approval}
                      sourceJob={sourceJob}
                      onQuickApprove={async (apr) => {
                        await onApproveAndHandoff({
                          approvalId: apr.id,
                          targetRoleKey: apr.suggestedNextRoleKey,
                          overrideBrief: apr.suggestedNextBrief,
                          autoStart: true,
                        });
                      }}
                      onOpenInspect={(apr) => setInspectingApprovalId(apr.id)}
                      onOpenRevision={(apr) => {
                        setRevisingApprovalId(apr.id);
                        setRevisionFeedback('');
                        setRevisionError(null);
                      }}
                    />
                  );
                })}
              </div>
            )}

            {openQuestions.length > 0 && (
              <div
                className={`space-y-4 ${
                  pendingApprovals.length > 0
                    ? 'lg:col-span-5'
                    : 'lg:col-span-12'
                }`}
              >
                {openQuestions.map((q) => {
                  const relatedJob =
                    jobs.find((j) => j.id === q.jobId) ?? null;
                  return (
                    <QuestionCard
                      key={q.id}
                      question={q}
                      relatedJob={relatedJob}
                      onAnswerQuestion={onAnswerQuestion}
                    />
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Boss Review & Handoff Slide-Over Drawer */}
      <SlideDrawer
        isOpen={Boolean(inspectingApproval)}
        onClose={() => setInspectingApprovalId(null)}
        title={inspectingApproval?.title ?? 'Xem & Nghe thử trước khi duyệt'}
        subtitle={
          inspectingApproval
            ? `Từ ${SEAT_BY_KEY[inspectingApproval.fromRoleKey]?.name ?? inspectingApproval.fromRoleKey}`
            : undefined
        }
        widthClass="max-w-2xl"
        testId="boss-review-drawer"
        footer={
          inspectingApproval && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={drawerHasViolation || drawerSubmitting}
                data-action="approveAndHandoff"
                data-testid="btn-drawer-confirm-approve"
                onClick={() => void handleDrawerApprove()}
                className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#1E3A5F] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#162d4b] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 sm:text-sm dark:bg-sky-600 dark:hover:bg-sky-500 dark:disabled:bg-slate-800"
              >
                <span>Duyệt &amp; Chuyển đội thi công</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => {
                  const id = inspectingApproval.id;
                  setInspectingApprovalId(null);
                  setRevisingApprovalId(id);
                  setRevisionFeedback('');
                  setRevisionError(null);
                }}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Yêu cầu sửa</span>
              </button>
            </div>
          )
        }
      >
        {inspectingApproval && (
          <div className="space-y-5">
            {/* QA Status & Violation Simulator Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/60">
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                  drawerHasViolation
                    ? 'text-red-700 dark:text-red-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {drawerHasViolation ? (
                  <>
                    <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                    <span>Cổng QA chặn: {drawerViolations.length} lỗi</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    <span>Cổng Muse QA: Đạt đủ 4/4 luật cứng</span>
                  </>
                )}
              </span>

              {inspectingJob && (
                <button
                  type="button"
                  onClick={() =>
                    void onTogglePolicyViolationPreview(
                      inspectingJob.id,
                      inspectingHasJobViolation
                        ? []
                        : [
                            {
                              code: 'RULE_EP2_BGM',
                              message:
                                'Tập 2 VI chưa đính kèm track nhạc nền ambient từ đầu.',
                            },
                          ]
                    )
                  }
                  className="text-xs font-medium text-[#1E3A5F] hover:underline dark:text-sky-400"
                >
                  {inspectingHasJobViolation
                    ? 'Khôi phục đạt QA'
                    : 'Thử chặn lỗi QA'}
                </button>
              )}
            </div>

            {drawerHasViolation && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-900 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-200"
              >
                <p className="font-semibold">
                  POLICY_VIOLATION — Không thể chuyển bàn giao
                </p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4">
                  {drawerViolations.map((v) => (
                    <li key={v.code}>
                      <code className="font-mono font-bold">{v.code}</code>:{' '}
                      {v.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Artifacts: Audio Player + Script Reader + Drive Links */}
            <div className="space-y-3">
              <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide dark:text-slate-400">
                Hiện vật xem &amp; nghe thử ({drawerArtifacts.length})
              </h3>
              {drawerArtifacts.map((art) => (
                <div
                  key={art.id}
                  className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950/50"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900/70">
                    <div className="flex min-w-0 items-center gap-2">
                      {art.type === 'audio_preview' ? (
                        <Volume2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                      ) : (
                        <FileText className="h-4 w-4 shrink-0 text-[#1E3A5F] dark:text-sky-400" aria-hidden="true" />
                      )}
                      <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
                        {art.label}
                      </span>
                    </div>
                    {art.type !== 'audio_preview' && (
                      <a
                        href={art.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex shrink-0 items-center gap-1 font-medium text-[#1E3A5F] hover:underline dark:text-sky-400"
                      >
                        <span>Mở Drive</span>
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    )}
                  </div>

                  <div className="space-y-2.5 p-3.5">
                    {art.type === 'video' && (
                      <Suspense
                        fallback={
                          <div className="flex aspect-video items-center justify-center rounded-xl bg-slate-950 text-xs text-slate-300">
                            Đang nạp trình phát video...
                          </div>
                        }
                      >
                        <InSpaceVideoPlayer
                          compact
                          video={{
                            id: `art-${art.id}`,
                            episodeNumber: inspectingJob?.episodeNumber ?? 1,
                            title: art.label,
                            driveFileId:
                              extractGoogleDriveFileId(null, art.url) ?? art.id,
                            driveUrl: art.url,
                            durationSec: art.previewDurationSec ?? 2000,
                            loudnessLufs: -17.1,
                          }}
                        />
                      </Suspense>
                    )}
                    {art.type === 'audio_preview' && (
                      <audio
                        controls
                        preload="metadata"
                        src={art.url}
                        aria-label={`Nghe thử ${art.label}`}
                        className="h-9 w-full"
                      />
                    )}
                    {art.voiceMeta && (
                      <p className="font-mono text-[11px] text-emerald-800 dark:text-emerald-300">
                        {art.voiceMeta}
                      </p>
                    )}
                    {art.previewContent && (
                      <pre className="max-h-56 overflow-y-auto rounded-lg bg-slate-50 p-3 font-sans text-xs leading-relaxed whitespace-pre-wrap text-slate-700 dark:bg-slate-900 dark:text-slate-300">
                        {art.previewContent}
                      </pre>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Target Agent B Handoff Configuration */}
            <div className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <label
                  htmlFor="drawer-target-role"
                  className="text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  Chuyển giao sang ghế
                </label>
                <select
                  id="drawer-target-role"
                  value={drawerTargetRole}
                  onChange={(e) =>
                    handleSelectRelayTarget(e.target.value as RoleKey)
                  }
                  className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 focus:border-[#1E3A5F] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {SEATS.map((seat) => (
                    <option key={seat.roleKey} value={seat.roleKey}>
                      {seat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="drawer-override-brief"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Chỉ đạo bàn giao cho ghế tiếp nhận
                </label>
                <textarea
                  id="drawer-override-brief"
                  {...FIELDS.approveAndHandoff.overrideBrief}
                  rows={3}
                  value={drawerBrief}
                  onChange={(e) => setDrawerBrief(e.target.value)}
                  className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#1E3A5F] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={drawerAutoStart}
                  onChange={(e) => setDrawerAutoStart(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-[#1E3A5F]"
                />
                <span>Chạy ngay sau khi duyệt bàn giao</span>
              </label>

              {drawerError && (
                <p role="alert" className="text-xs font-medium text-red-600">
                  {drawerError}
                </p>
              )}
            </div>
          </div>
        )}
      </SlideDrawer>

      {/* Clean Revision Feedback Popup Modal */}
      <PopupModal
        isOpen={Boolean(revisingApproval)}
        onClose={() => setRevisingApprovalId(null)}
        title="Gửi yêu cầu chỉnh sửa"
        subtitle={
          revisingApproval
            ? `Trả về ${SEAT_BY_KEY[revisingApproval.fromRoleKey]?.name ?? revisingApproval.fromRoleKey}`
            : undefined
        }
        maxWidthClass="max-w-lg"
        testId="boss-revision-modal"
      >
        {revisingApproval && (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Gợi ý nhanh
              </p>
              <div className="flex flex-wrap gap-1.5">
                {(
                  REVISION_QUICK_PRESETS[revisingApproval.fromRoleKey] ??
                  REVISION_QUICK_PRESETS['bien-kich']
                ).map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() =>
                      setRevisionFeedback((prev) =>
                        prev.trim() ? `${prev.trim()}; ${chip}` : chip
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-left text-xs text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <Sparkles className="h-3 w-3 shrink-0 text-amber-600" aria-hidden="true" />
                    <span>{chip}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="modal-revision-input"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                Nội dung cần chỉnh sửa
              </label>
              <textarea
                id="modal-revision-input"
                {...FIELDS.requestRevision.feedback}
                rows={3}
                value={revisionFeedback}
                onChange={(e) => setRevisionFeedback(e.target.value)}
                placeholder="Nhập điểm cần điều chỉnh..."
                className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#1E3A5F] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              {revisionError && (
                <p role="alert" className="mt-1 text-xs text-red-600">
                  {revisionError}
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRevisingApprovalId(null)}
                className="h-9 rounded-lg px-3.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={revisionSubmitting}
                data-action="requestRevision"
                onClick={() => void handleSubmitRevision()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-amber-600 px-4 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Gửi yêu cầu sửa</span>
              </button>
            </div>
          </div>
        )}
      </PopupModal>
    </>
  );
}
