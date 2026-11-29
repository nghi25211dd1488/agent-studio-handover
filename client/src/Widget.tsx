import { useQuery } from "@tanstack/react-query";
import { getStudio } from "./api/studioActions";
import { SEAT_BY_KEY, SEATS } from "./data/studioData";
import type { Job } from "./types/studio";

const STATUS_DOT: Record<Job["status"], string> = {
  running: "bg-emerald-500",
  waiting_qa: "bg-purple-500",
  paused_for_input: "bg-orange-500",
  waiting_user: "bg-amber-500",
  queued: "bg-sky-500",
  done: "bg-slate-400",
};

const STATUS_LABEL_VI: Record<Job["status"], string> = {
  running: "Đang chạy",
  waiting_qa: "Kiểm chứng",
  paused_for_input: "Chờ trả lời",
  waiting_user: "Chờ duyệt",
  queued: "Xếp hàng",
  done: "Đã xong",
};

export function Widget() {
  const { data: studio, isLoading } = useQuery({
    queryKey: ["studio"],
    queryFn: getStudio,
  });

  if (isLoading || !studio) {
    return (
      <div className="p-4 text-xs text-slate-500 dark:text-slate-400">
        Đang tải dữ liệu điều phối...
      </div>
    );
  }

  const counts = {
    running: studio.jobs.filter((j) => j.status === "running").length,
    waiting_qa: studio.jobs.filter((j) => j.status === "waiting_qa").length,
    paused_for_input: studio.jobs.filter((j) => j.status === "paused_for_input")
      .length,
    waiting_user: studio.jobs.filter((j) => j.status === "waiting_user").length,
    queued: studio.jobs.filter((j) => j.status === "queued").length,
    done: studio.jobs.filter((j) => j.status === "done").length,
  };

  const pendingApprovals = studio.approvals.filter(
    (a) => a.status === "pending"
  ).length;
  const openQuestions = studio.questions.filter(
    (q) => q.status === "open"
  ).length;
  const attentionTotal = pendingApprovals + openQuestions;

  const vaultVideoCount = studio.videos.length;
  const packDoneCount = Math.max(vaultVideoCount, counts.done);
  const packPct = Math.min(100, Math.round((packDoneCount / 100) * 100));

  const busySeats = SEATS.filter((seat) => {
    const presence = studio.presences.find((p) => p.roleKey === seat.roleKey);
    const hasActiveJob = studio.jobs.some(
      (j) =>
        j.roleKey === seat.roleKey &&
        (j.status === "running" ||
          j.status === "waiting_qa" ||
          j.status === "waiting_user" ||
          j.status === "paused_for_input")
    );
    return presence?.seatStatus === "working" || hasActiveJob;
  });

  const priorityOrder: Record<Job["status"], number> = {
    paused_for_input: 0,
    waiting_user: 1,
    waiting_qa: 2,
    running: 3,
    queued: 4,
    done: 5,
  };
  const topJobs = [...studio.jobs]
    .sort((a, b) => priorityOrder[a.status] - priorityOrder[b.status])
    .slice(0, 4);

  return (
    <div
      data-testid="studio-today-widget"
      className="select-none space-y-3 p-4 text-slate-900 dark:text-slate-100"
    >
      {/* Header row */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          <span className="text-xs font-bold tracking-tight">
            Agent Studio · Hôm nay
          </span>
        </div>
        {attentionTotal > 0 ? (
          <span className="rounded-md bg-amber-100 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-900 dark:bg-amber-950/70 dark:text-amber-200">
            {attentionTotal} cần duyệt / trả lời
          </span>
        ) : (
          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
            {busySeats.length}/9 ghế đang bận
          </span>
        )}
      </div>

      {/* Pack 100 Progress & Video Vault Strip */}
      <div className="rounded-lg border border-slate-200/80 bg-slate-50/90 p-2.5 dark:border-slate-800 dark:bg-slate-900/70">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-semibold text-slate-700 dark:text-slate-200">
            Pack 100 tập EN · Boring History
          </span>
          <span className="font-mono font-bold text-[#1E3A5F] tabular-nums dark:text-sky-400">
            {packDoneCount}/100 xong · {vaultVideoCount} video trong Kho
          </span>
        </div>
        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
          <div
            className="h-full rounded-full bg-emerald-600 transition-all dark:bg-emerald-500"
            style={{ width: `${Math.max(4, packPct)}%` }}
          />
        </div>
      </div>

      {/* Summary counters */}
      <div className="grid grid-cols-4 gap-1.5 text-center">
        <div className="rounded-lg border border-slate-200/80 bg-slate-50/80 px-2 py-1.5 dark:border-slate-800 dark:bg-slate-900/60">
          <div className="font-mono text-sm font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
            {counts.running}
          </div>
          <div className="text-[10px] text-slate-500 dark:text-slate-400">
            Đang chạy
          </div>
        </div>
        <div className="rounded-lg border border-slate-200/80 bg-slate-50/80 px-2 py-1.5 dark:border-slate-800 dark:bg-slate-900/60">
          <div className="font-mono text-sm font-bold text-amber-700 tabular-nums dark:text-amber-400">
            {counts.waiting_user + counts.paused_for_input + counts.waiting_qa}
          </div>
          <div className="text-[10px] text-slate-500 dark:text-slate-400">
            Chờ / QA
          </div>
        </div>
        <div className="rounded-lg border border-slate-200/80 bg-slate-50/80 px-2 py-1.5 dark:border-slate-800 dark:bg-slate-900/60">
          <div className="font-mono text-sm font-bold text-sky-700 tabular-nums dark:text-sky-400">
            {counts.queued}
          </div>
          <div className="text-[10px] text-slate-500 dark:text-slate-400">
            Xếp hàng
          </div>
        </div>
        <div className="rounded-lg border border-slate-200/80 bg-slate-50/80 px-2 py-1.5 dark:border-slate-800 dark:bg-slate-900/60">
          <div className="font-mono text-sm font-bold text-slate-700 tabular-nums dark:text-slate-300">
            {vaultVideoCount}
          </div>
          <div className="text-[10px] text-slate-500 dark:text-slate-400">
            Kho Video
          </div>
        </div>
      </div>

      {/* Active Seats Strip */}
      <div className="flex flex-wrap items-center gap-1">
        <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
          Ghế đang chạy:
        </span>
        {busySeats.length === 0 ? (
          <span className="text-[10px] text-slate-400">Tất cả đang rảnh</span>
        ) : (
          busySeats.map((seat) => (
            <span
              key={seat.roleKey}
              className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50/80 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-300"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              <span>{seat.shortTitle}</span>
            </span>
          ))
        )}
      </div>

      {/* Top jobs list */}
      <ul className="divide-y divide-slate-200/70 rounded-lg border border-slate-200/80 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900/80">
        {topJobs.map((job) => {
          const seat = SEAT_BY_KEY[job.roleKey];
          const stepLabel =
            job.progressTotal > 0
              ? `${job.progressDone}/${job.progressTotal}`
              : STATUS_LABEL_VI[job.status];
          return (
            <li
              key={job.id}
              className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${STATUS_DOT[job.status]}`}
                />
                <span className="truncate font-medium">{job.title}</span>
              </div>
              <div className="flex shrink-0 items-center gap-1.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                <span>{seat?.shortTitle ?? job.roleKey}</span>
                <span>·</span>
                <span className="tabular-nums">{stepLabel}</span>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
