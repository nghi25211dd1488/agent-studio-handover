import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Film,
  FolderOpen,
  Search,
  Volume2,
  X,
} from 'lucide-react';
import type { VideoEntry } from '../types/studio';
import { formatShortDateVi, normalizeSearchVi } from '../utils/studioLogic';
import { PopupModal } from './SlideDrawer';

interface VideoVaultProps {
  /** Completed videos from the server `videos` collection (registerVideo). */
  videos: VideoEntry[];
  compact?: boolean;
  onOpenFullVault?: () => void;
}

/** The current production pack size — the vault summary counts against it. */
const PACK_TOTAL_EPISODES = 100;

function formatDuration(sec?: number | null): string {
  if (sec == null || sec <= 0) return '—';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

function formatSize(bytes?: number | null): string {
  if (bytes == null || bytes <= 0) return '—';
  const fmt = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
  if (bytes >= 1_000_000_000) return `${fmt.format(bytes / 1_000_000_000)} GB`;
  return `${fmt.format(bytes / 1_000_000)} MB`;
}

function formatLoudness(lufs?: number | null): string {
  if (lufs == null) return '—';
  return `${lufs.toFixed(2).replace('.', ',')} LUFS`;
}

export function VideoVault({
  videos,
  compact = false,
  onOpenFullVault,
}: VideoVaultProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [previewEntry, setPreviewEntry] = useState<VideoEntry | null>(null);

  const filteredVideos = useMemo(() => {
    const q = normalizeSearchVi(searchQuery);
    const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
    if (tokens.length === 0) return videos;
    return videos.filter((v) => {
      const hay = normalizeSearchVi(
        `tập ${v.episodeNumber} ${v.episodeNumber} ${v.title} ${v.driveFileId}`
      );
      return tokens.every((t) => hay.includes(t));
    });
  }, [videos, searchQuery]);

  const visibleVideos = compact ? filteredVideos.slice(0, 3) : filteredVideos;

  const handleCopyDriveLink = async (entry: VideoEntry) => {
    try {
      await navigator.clipboard.writeText(entry.driveUrl);
    } catch {
      // Fallback for restricted clipboard contexts
    }
    setCopiedId(entry.id);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === entry.id ? null : prev));
    }, 1800);
  };

  return (
    <section
      id="kho-video"
      aria-labelledby="heading-kho-video"
      data-testid={compact ? 'video-vault-compact' : 'video-vault-full'}
      className="space-y-4"
    >
      {/* Header Bar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id="heading-kho-video"
              className="text-base font-bold tracking-tight text-slate-900 sm:text-lg dark:text-slate-50"
            >
              {compact
                ? 'Video đã tạo & Google Drive'
                : 'Kho Video & Google Drive'}
            </h2>
            <span
              data-testid="video-vault-summary"
              className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400"
            >
              {videos.length}/{PACK_TOTAL_EPISODES} video đã hoàn thành
            </span>
          </div>
          {!compact && (
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Mỗi video hoàn thiện được pipeline đăng ký vào kho ngay sau khi
              lên Drive — mở thẳng Google Drive hoặc chép liên kết tại đây.
            </p>
          )}
        </div>

        {compact && onOpenFullVault ? (
          <button
            type="button"
            onClick={onOpenFullVault}
            data-testid="btn-open-full-video-vault"
            className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[#1E3A5F] hover:underline dark:text-sky-400"
          >
            <span>Xem toàn bộ kho ({videos.length})</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : !compact ? (
          <div className="relative min-w-[180px] shrink-0 sm:w-64">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              data-testid="video-vault-search"
              placeholder="Tìm theo số tập, tiêu đề..."
              aria-label="Tìm video trong kho"
              className="h-9 w-full rounded-lg border border-slate-200 bg-white pr-7 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A5F] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Xóa tìm kiếm video"
                className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        ) : null}
      </div>

      {/* Video Cards Grid */}
      {visibleVideos.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-10 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          {videos.length === 0
            ? 'Chưa có video nào trong kho — video hoàn thiện sẽ xuất hiện tại đây ngay khi pipeline đăng ký sau lúc lên Drive.'
            : 'Không tìm thấy video nào khớp từ khóa tìm kiếm.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {visibleVideos.map((entry) => {
            const isCopied = copiedId === entry.id;
            const cleanDrivePath = entry.driveUrl.replace(
              /^https?:\/\/drive\.google\.com\//i,
              'drive.google.com/'
            );

            return (
              <article
                key={entry.id}
                data-testid={`video-card-ep-${entry.episodeNumber}`}
                className="group flex flex-col justify-between overflow-hidden rounded-xl border border-slate-200 bg-white transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
              >
                <div>
                  <div className="relative flex h-32 flex-col justify-between bg-gradient-to-br from-[#162b46] via-[#1E3A5F] to-slate-900 p-4">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-slate-200">
                      <span className="inline-flex items-center gap-1.5 font-mono">
                        <Film
                          className="h-3.5 w-3.5 text-sky-300"
                          aria-hidden="true"
                        />
                        <span>
                          Tập {String(entry.episodeNumber).padStart(3, '0')}
                        </span>
                      </span>

                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-300">
                        <CheckCircle2
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                        <span>Đã lên Drive</span>
                      </span>
                    </div>

                    <div className="flex items-end justify-between gap-3">
                      <span className="block font-mono text-[11px] text-slate-300/90 tabular-nums">
                        1080p MP4 · {formatDuration(entry.durationSec)} ·{' '}
                        {formatSize(entry.sizeBytes)}
                      </span>

                      <button
                        type="button"
                        onClick={() => setPreviewEntry(entry)}
                        data-testid={`btn-video-details-ep-${entry.episodeNumber}`}
                        aria-label={`Xem chi tiết video tập ${entry.episodeNumber}`}
                        className="inline-flex h-9 shrink-0 items-center justify-center rounded-full bg-white/15 px-3 text-xs font-semibold text-white backdrop-blur-xs transition-colors hover:bg-white/25"
                        title="Xem chi tiết video"
                      >
                        Chi tiết
                      </button>
                    </div>
                  </div>

                  {/* Card Body */}
                  <div className="space-y-2.5 p-4">
                    <h3 className="line-clamp-2 min-h-[2.5rem] text-sm leading-snug font-semibold text-slate-900 dark:text-slate-50">
                      {entry.title}
                    </h3>

                    <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className="tabular-nums">
                          {formatLoudness(entry.loudnessLufs)}
                        </span>
                      </span>
                      <span className="tabular-nums">
                        {entry.completedAt
                          ? `Hoàn thành ${formatShortDateVi(entry.completedAt)}`
                          : ''}
                      </span>
                    </div>

                    {/* Google Drive Path Strip */}
                    <div className="flex items-center gap-2 rounded-lg border border-slate-200/80 bg-slate-50/70 px-2.5 py-1.5 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
                      <FolderOpen
                        className="h-3.5 w-3.5 shrink-0 text-[#1E3A5F] dark:text-sky-400"
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1 truncate font-mono">
                        {cleanDrivePath}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Action Footer */}
                <div className="flex items-center gap-2 border-t border-slate-100 px-4 py-3 dark:border-slate-800">
                  <a
                    href={entry.driveUrl}
                    target="_blank"
                    rel="noreferrer"
                    data-testid={`btn-open-drive-ep-${entry.episodeNumber}`}
                    className="inline-flex min-h-[34px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#1E3A5F] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#162d4b] dark:bg-sky-600 dark:hover:bg-sky-500"
                  >
                    <span>Mở Google Drive</span>
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>

                  <button
                    type="button"
                    onClick={() => void handleCopyDriveLink(entry)}
                    data-testid={`btn-copy-drive-ep-${entry.episodeNumber}`}
                    aria-label={`Sao chép liên kết Drive của tập ${entry.episodeNumber}`}
                    title="Sao chép liên kết Google Drive"
                    className="inline-flex min-h-[34px] items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    {isCopied ? (
                      <>
                        <Check
                          className="h-3.5 w-3.5 text-emerald-600"
                          aria-hidden="true"
                        />
                        <span className="text-emerald-700 dark:text-emerald-300">
                          Đã chép
                        </span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Chép link</span>
                      </>
                    )}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Details Modal */}
      <PopupModal
        isOpen={Boolean(previewEntry)}
        onClose={() => setPreviewEntry(null)}
        title={
          previewEntry
            ? `Tập ${String(previewEntry.episodeNumber).padStart(3, '0')} — ${previewEntry.title}`
            : 'Chi tiết video'
        }
        subtitle={
          previewEntry
            ? `${formatDuration(previewEntry.durationSec)} · ${formatSize(previewEntry.sizeBytes)} · ${formatLoudness(previewEntry.loudnessLufs)}`
            : undefined
        }
        testId="video-preview-modal"
      >
        {previewEntry && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Google Drive — thư mục “Agent Studio”
                </p>
                <p className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  {previewEntry.driveUrl}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyDriveLink(previewEntry)}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  {copiedId === previewEntry.id ? (
                    <>
                      <Check
                        className="h-3.5 w-3.5 text-emerald-600"
                        aria-hidden="true"
                      />
                      <span>Đã chép</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Chép link</span>
                    </>
                  )}
                </button>
                <a
                  href={previewEntry.driveUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-3 py-1 text-xs font-semibold text-white hover:bg-[#162d4b] dark:bg-sky-600 dark:hover:bg-sky-500"
                >
                  <span>Mở Google Drive</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
              {(
                [
                  ['Số tập', String(previewEntry.episodeNumber)],
                  ['Thời lượng', formatDuration(previewEntry.durationSec)],
                  ['Dung lượng', formatSize(previewEntry.sizeBytes)],
                  ['Âm lượng tích hợp', formatLoudness(previewEntry.loudnessLufs)],
                  [
                    'Ngày hoàn thành',
                    previewEntry.completedAt
                      ? formatShortDateVi(previewEntry.completedAt)
                      : '—',
                  ],
                  ['Drive file ID', previewEntry.driveFileId],
                ] as const
              ).map(([label, value]) => (
                <div
                  key={label}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-800 dark:bg-slate-900"
                >
                  <dt className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {label}
                  </dt>
                  <dd className="mt-0.5 truncate font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </PopupModal>
    </section>
  );
}
