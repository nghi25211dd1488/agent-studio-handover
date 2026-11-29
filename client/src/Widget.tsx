// Widget: glanceable studio status — what's running right now, its
// progress, and what is waiting on the user. Reads the same board the
// app shows. Layout is sized per widget box: small shows counts only,
// medium adds the lead job, large lists both running jobs.
//
// Layout note: content is top-aligned and budgeted to fit the smallest
// box (168px tall) — no h-screen/justify-center, because the widget
// webview's viewport can be taller than the host's widget box, which
// used to push the last lines past the box.

import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import { widgetId, widgetSize } from "./spaceTarget";

export function Widget() {
  const studio = useQuery({
    queryKey: ["studio"],
    queryFn: () => api.getStudio({}),
    // Match the app board's cadence: refresh every 5 seconds.
    refetchInterval: 5000,
  });

  const jobs = studio.data?.jobs ?? [];
  const running = jobs.filter((j) => j.status === "running");
  const waiting = jobs.filter(
    (j) => j.status === "waiting_user" || j.status === "paused_for_input",
  );
  const pendingApprovals = (studio.data?.approvals ?? []).filter(
    (a) => a.status === "pending",
  ).length;
  const openQuestions = (studio.data?.questions ?? []).filter(
    (q) => q.status === "open",
  ).length;
  const queuedCount =
    jobs.filter((j) => j.status === "queued").length +
    (studio.data?.dispatches.length ?? 0);
  const first = running[0];
  const second = running[1];
  const size = widgetSize ?? "small";
  const showTitles = size === "medium" || size === "large";
  // Titles are clipped in JS to a length that fits the box on one line
  // (medium) or two lines (large): CSS line-clamp leaves the element's
  // scroll size overflowing, which the widget host flags as outside.
  const clip = (text: string, max: number) =>
    text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;

  return (
    <div
      className="flex w-full max-w-full flex-col overflow-hidden bg-[var(--bg)] p-3 font-sans text-[var(--text)]"
      data-widget={widgetId ?? "default"}
      data-widget-size={size}
    >
      <p className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase text-[var(--dim)]">
        <span
          aria-hidden
          className="inline-block h-2 w-2 shrink-0 animate-pulse rounded-full bg-[var(--accent)]"
        />
        Văn phòng · đang chạy
      </p>
      <p className="mt-1 text-3xl font-bold leading-none">
        {studio.isPending ? "…" : running.length}
        <span className="ml-2 align-middle font-mono text-sm font-medium text-[var(--dim)]">
          việc
        </span>
      </p>
      {showTitles && first ? (
        <p className="mt-1.5 text-[13px] font-medium leading-snug">
          {clip(first.title, size === "large" ? 110 : 46)}
        </p>
      ) : null}
      {first && first.progressDone != null && first.progressTotal != null ? (
        <p className="mt-1 font-mono text-xs text-[var(--accent-ink)]">
          {first.progressDone}/{first.progressTotal} {first.progressLabel ?? ""}
          {showTitles && second
            ? ` · +1 việc nữa đang chạy`
            : ""}
        </p>
      ) : null}
      {size === "large" && second ? (
        <p className="mt-1.5 border-t border-[var(--border)] pt-1.5 text-sm leading-snug text-[var(--dim)]">
          {clip(second.title, 110)}
        </p>
      ) : null}
      <p className="mt-1.5 font-mono text-[11px] leading-snug text-[var(--dim)]">
        {size === "small" ? (
          <>
            {waiting.length > 0 ? (
              <span style={{ color: "var(--warn)" }}>
                {waiting.length} chờ anh
              </span>
            ) : (
              "0 chờ anh"
            )}
            {" · "}
            {queuedCount} xếp hàng
          </>
        ) : (
          <>
            {waiting.length > 0 ? (
              <span style={{ color: "var(--warn)" }}>
                {waiting.length} chờ anh quyết
              </span>
            ) : (
              "không có việc chờ anh"
            )}
            {" · "}
            {queuedCount} trong hàng chờ
            {pendingApprovals > 0 || openQuestions > 0
              ? ` · ${pendingApprovals} chờ duyệt · ${openQuestions} câu hỏi mở`
              : ""}
          </>
        )}
      </p>
    </div>
  );
}
