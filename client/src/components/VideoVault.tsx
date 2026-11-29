import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Film,
  Filter,
  FolderOpen,
  HardDrive,
  LogOut,
  Play,
  Search,
  ShieldCheck,
  Tv2,
  Volume2,
} from 'lucide-react';
import {
  CONTENT_PILLARS,
  getEpisodeContentPillar,
  type ContentPillarKey,
} from '../data/studioData';
import type { VideoEntry } from '../types/studio';
import type { GoogleDriveVideoFile } from '../utils/googleDriveAuth';
import { formatShortDateVi, normalizeSearchVi } from '../utils/studioLogic';
import { GoogleSignInButton } from './GoogleSignInButton';
import { PopupModal } from './SlideDrawer';

const InSpaceVideoPlayer = lazy(() =>
  import('./InSpaceVideoPlayer').then((m) => ({
    default: m.InSpaceVideoPlayer,
  }))
);

const DriveVideoBrowserModal = lazy(() =>
  import('./DriveVideoBrowserModal').then((m) => ({
    default: m.DriveVideoBrowserModal,
  }))
);

interface VideoVaultProps {
  videos: VideoEntry[];
  compact?: boolean;
  onOpenFullVault?: () => void;
  onUpdateVideoSource?: (
    video: VideoEntry,
    next: {
      driveFileId: string;
      driveUrl: string;
      durationSec?: number | null;
      sizeBytes?: number | null;
    }
  ) => Promise<void> | void;
}

function formatDurationVi(seconds?: number | null): string {
  if (!seconds || seconds <= 0) return '—';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}p ${String(secs).padStart(2, '0')}s`;
}

function formatTotalDurationVi(totalSeconds: number): string {
  if (totalSeconds <= 0) return '0p';
  const hours = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  if (hours > 0) {
    return `${hours}h ${mins}p`;
  }
  return `${mins} phút`;
}

function formatSizeMb(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '—';
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}

function formatTotalStorage(totalBytes: number): string {
  if (totalBytes <= 0) return '0 MB';
  const gb = totalBytes / (1024 * 1024 * 1024);
  if (gb >= 1) {
    return `${gb.toFixed(2)} GB`;
  }
  const mb = totalBytes / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}

type VideoSortKey = 'episode-asc' | 'newest' | 'duration-desc';

export function VideoVault({
  videos,
  compact = false,
  onOpenFullVault,
  onUpdateVideoSource,
}: VideoVaultProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [selectedPillar, setSelectedPillar] = useState<ContentPillarKey | 'all'>(
    'all'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<VideoSortKey>('episode-asc');
  const [activeVideoId, setActiveVideoId] = useState<string | null>(() =>
    !compact && videos.length > 0 ? videos[0]!.id : null
  );
  const [isCinemaModalOpen, setIsCinemaModalOpen] = useState(false);

  // Google Drive OAuth state (loaded lazily on user click or full vault view so initial load stays <0.5s)
  const [driveSignedIn, setDriveSignedIn] = useState(false);
  const [driveUserEmail, setDriveUserEmail] = useState<string | null>(null);
  const [isDriveSigningIn, setIsDriveSigningIn] = useState(false);
  const [driveAuthError, setDriveAuthError] = useState<string | null>(null);
  const [isDriveBrowserOpen, setIsDriveBrowserOpen] = useState(false);

  useEffect(() => {
    if (compact) return;
    let unsubscribe: (() => void) | undefined;
    let cancelled = false;
    void import('../utils/googleDriveAuth').then((mod) => {
      if (cancelled) return;
      unsubscribe = mod.subscribeGoogleDriveAuth((state) => {
        setDriveSignedIn(state.isSignedIn);
        setDriveUserEmail(state.user?.email ?? state.user?.displayName ?? null);
      });
    });
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [compact]);

  const handleGoogleDriveSignIn = async () => {
    setIsDriveSigningIn(true);
    setDriveAuthError(null);
    try {
      const mod = await import('../utils/googleDriveAuth');
      const result = await mod.googleSignIn();
      setDriveSignedIn(true);
      setDriveUserEmail(result.user.email ?? result.user.displayName ?? null);
    } catch (err) {
      setDriveAuthError(
        err instanceof Error
          ? err.message
          : 'Không thể đăng nhập Google Drive. Vui lòng thử lại.'
      );
    } finally {
      setIsDriveSigningIn(false);
    }
  };

  const handleGoogleDriveLogout = async () => {
    try {
      const mod = await import('../utils/googleDriveAuth');
      await mod.logoutGoogleDrive();
    } finally {
      setDriveSignedIn(false);
      setDriveUserEmail(null);
      setIsDriveBrowserOpen(false);
    }
  };

  const handleAttachDriveBrowserFile = async (file: GoogleDriveVideoFile) => {
    const targetVideo = activeVideo ?? videos[0];
    if (!targetVideo || !onUpdateVideoSource) return;
    await onUpdateVideoSource(targetVideo, {
      driveFileId: file.id,
      driveUrl: file.webViewLink,
      durationSec: file.durationSec,
      sizeBytes: file.sizeBytes,
    });
    setActiveVideoId(targetVideo.id);
  };

  const aggregateStats = useMemo(() => {
    let totalDurationSec = 0;
    let totalSizeBytes = 0;
    let lufsSum = 0;
    let lufsCount = 0;

    for (const v of videos) {
      if (typeof v.durationSec === 'number' && v.durationSec > 0) {
        totalDurationSec += v.durationSec;
      }
      if (typeof v.sizeBytes === 'number' && v.sizeBytes > 0) {
        totalSizeBytes += v.sizeBytes;
      }
      if (typeof v.loudnessLufs === 'number') {
        lufsSum += v.loudnessLufs;
        lufsCount += 1;
      }
    }

    const avgLufs = lufsCount > 0 ? lufsSum / lufsCount : null;
    return {
      totalCount: videos.length,
      packPct: Math.min(100, Math.round((videos.length / 100) * 100)),
      totalDurationSec,
      totalSizeBytes,
      avgLufs,
    };
  }, [videos]);

  const pillarCounts = useMemo(() => {
    const counts: Record<string, number> = { all: videos.length };
    for (const pillar of CONTENT_PILLARS) {
      counts[pillar.key] = 0;
    }
    for (const v of videos) {
      const pillar = getEpisodeContentPillar(v.episodeNumber, v.title);
      counts[pillar.key] = (counts[pillar.key] ?? 0) + 1;
    }
    return counts;
  }, [videos]);

  const filteredVideos = useMemo(() => {
    const q = normalizeSearchVi(searchQuery);
    const matches = videos.filter((v) => {
      const pillar = getEpisodeContentPillar(v.episodeNumber, v.title);
      if (selectedPillar !== 'all' && pillar.key !== selectedPillar) {
        return false;
      }
      if (!q) return true;
      const epStr = `ep ${v.episodeNumber} tap ${v.episodeNumber} ${String(
        v.episodeNumber
      ).padStart(3, '0')}`;
      return normalizeSearchVi(
        `${epStr} ${v.title} ${pillar.label} ${v.driveFileId}`
      ).includes(q);
    });

    return matches.sort((a, b) => {
      if (sortBy === 'newest') {
        return (
          new Date(b.completedAt ?? 0).getTime() -
          new Date(a.completedAt ?? 0).getTime()
        );
      }
      if (sortBy === 'duration-desc') {
        return (b.durationSec ?? 0) - (a.durationSec ?? 0);
      }
      return a.episodeNumber - b.episodeNumber;
    });
  }, [videos, selectedPillar, searchQuery, sortBy]);

  const visibleVideos = compact ? filteredVideos.slice(0, 4) : filteredVideos;

  // Auto-select first video in full-page Video Vault mode for immediate in-space viewing
  useEffect(() => {
    if (!compact && !activeVideoId && videos.length > 0) {
      setActiveVideoId(videos[0]!.id);
    }
  }, [compact, activeVideoId, videos]);

  const activeVideo = useMemo(
    () => videos.find((v) => v.id === activeVideoId) ?? null,
    [videos, activeVideoId]
  );

  const handleOpenInSpacePreview = (video: VideoEntry) => {
    setActiveVideoId(video.id);
    setIsCinemaModalOpen(false);
  };

  const handleCopyLink = async (video: VideoEntry) => {
    try {
      await navigator.clipboard.writeText(video.driveUrl);
      setCopiedId(video.id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === video.id ? null : prev));
      }, 2000);
    } catch {
      // Ignore clipboard restrictions
    }
  };

  return (
    <section
      id="khu-videos"
      aria-labelledby="heading-khu-videos"
      data-testid="video-vault-section"
      className="space-y-4"
    >
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1E3A5F] text-white dark:bg-sky-600">
            <Film className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1
              id="heading-khu-videos"
              className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-50"
            >
              Kho Video &amp; Phòng chiếu nội bộ
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Phát trực tiếp video Google Drive, luồng HTML5 hoặc tệp MP4 cục bộ, lọc theo trụ cột &amp; kiểm tra LUFS
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {driveSignedIn ? (
            <>
              <span
                data-testid="vault-drive-connected-pill"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-2.5 text-xs font-medium text-sky-900 dark:border-sky-800/70 dark:bg-sky-950/50 dark:text-sky-200"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span className="max-w-[160px] truncate">
                  {driveUserEmail ?? 'Google Drive'}
                </span>
              </span>
              <button
                type="button"
                onClick={() => setIsDriveBrowserOpen(true)}
                data-testid="btn-open-drive-browser"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
              >
                <FolderOpen className="h-3.5 w-3.5 text-[#1E3A5F] dark:text-sky-400" aria-hidden="true" />
                <span>Chọn từ Google Drive</span>
              </button>
              <button
                type="button"
                onClick={() => void handleGoogleDriveLogout()}
                data-testid="btn-drive-logout"
                aria-label="Đăng xuất Google Drive"
                title="Đăng xuất Google Drive"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </>
          ) : (
            <GoogleSignInButton
              onClick={() => void handleGoogleDriveSignIn()}
              loading={isDriveSigningIn}
              label="Sign in with Google"
              testId="btn-vault-google-signin"
            />
          )}

          <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 font-mono text-xs font-bold text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-300">
            <HardDrive className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{videos.length} / 100 video thành phẩm</span>
          </span>

          {compact && onOpenFullVault && (
            <button
              type="button"
              onClick={onOpenFullVault}
              data-testid="btn-open-full-vault"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#162d4b] dark:bg-sky-600 dark:hover:bg-sky-500"
            >
              <span>Mở toàn bộ Kho Video</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {driveAuthError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-200"
        >
          {driveAuthError}
        </div>
      )}

      {/* Aggregate Vault Statistics Banner */}
      <div
        data-testid="video-vault-stats"
        className="grid grid-cols-2 gap-3 sm:grid-cols-4"
      >
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Tiến độ Pack 100</span>
            <Film className="h-3.5 w-3.5 text-[#1E3A5F] dark:text-sky-400" />
          </div>
          <div className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums dark:text-slate-50">
            {aggregateStats.totalCount}/100{' '}
            <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
              ({aggregateStats.packPct}%)
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500"
              style={{ width: `${Math.max(4, aggregateStats.packPct)}%` }}
            />
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Tổng thời lượng</span>
            <Clock className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div
            data-testid="vault-stat-total-duration"
            className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums dark:text-slate-50"
          >
            {formatTotalDurationVi(aggregateStats.totalDurationSec)}
          </div>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            ~{Math.round(aggregateStats.totalDurationSec / 60)} phút phát liên tục
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Tổng dung lượng Drive</span>
            <HardDrive className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
          </div>
          <div
            data-testid="vault-stat-total-size"
            className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums dark:text-slate-50"
          >
            {formatTotalStorage(aggregateStats.totalSizeBytes)}
          </div>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            MP4 1080p · AAC 320kbps
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Độ ồn chuẩn trung bình</span>
            <Volume2 className="h-3.5 w-3.5 text-purple-600 dark:text-purple-400" />
          </div>
          <div
            data-testid="vault-stat-avg-lufs"
            className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums dark:text-slate-50"
          >
            {aggregateStats.avgLufs !== null
              ? `${aggregateStats.avgLufs.toFixed(2)} LUFS`
              : '—'}
          </div>
          <p className="mt-1 text-[11px] text-emerald-700 dark:text-emerald-400">
            Đạt chuẩn Sleep Audio (-17 LUFS)
          </p>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div
        data-testid="video-vault-filters"
        className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              data-testid="video-vault-search"
              placeholder="Tìm theo số tập (vd: 1, 12, 42), tiêu đề hoặc mã Drive..."
              className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50/70 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A5F] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="vault-sort-select"
              className="text-xs font-medium text-slate-500 whitespace-nowrap dark:text-slate-400"
            >
              Sắp xếp:
            </label>
            <select
              id="vault-sort-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as VideoSortKey)}
              data-testid="video-vault-sort"
              className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-800 focus:border-[#1E3A5F] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="episode-asc">Số tập (tăng dần)</option>
              <option value="newest">Mới hoàn thành</option>
              <option value="duration-desc">Thời lượng dài nhất</option>
            </select>
          </div>
        </div>

        {/* Content Pillar Filter Chips */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            <Filter className="h-3 w-3" aria-hidden="true" />
            <span>Trụ cột nội dung:</span>
          </span>
          <button
            type="button"
            data-testid="vault-pillar-all"
            onClick={() => setSelectedPillar('all')}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
              selectedPillar === 'all'
                ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white dark:border-sky-500 dark:bg-sky-600'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300'
            }`}
          >
            <span>Tất cả</span>
            <span className="font-mono text-[10px] opacity-80">
              ({videos.length})
            </span>
          </button>

          {CONTENT_PILLARS.map((pillar) => {
            const count = pillarCounts[pillar.key] ?? 0;
            const isSelected = selectedPillar === pillar.key;
            return (
              <button
                key={pillar.key}
                type="button"
                data-testid={`vault-pillar-${pillar.key}`}
                onClick={() =>
                  setSelectedPillar((prev) =>
                    prev === pillar.key ? 'all' : pillar.key
                  )
                }
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                  isSelected
                    ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white dark:border-sky-500 dark:bg-sky-600'
                    : count > 0
                      ? 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200'
                      : 'border-slate-200/60 bg-slate-50/50 text-slate-400 hover:bg-slate-100 dark:border-slate-800/50 dark:bg-slate-950/40 dark:text-slate-500'
                }`}
              >
                <span>{pillar.shortLabel}</span>
                <span className="font-mono text-[10px] opacity-75">
                  ({count})
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {videos.length === 0 ? (
        <div
          data-testid="video-vault-empty"
          className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center dark:border-slate-800 dark:bg-slate-900"
        >
          <Film
            className="h-8 w-8 text-slate-400 dark:text-slate-500"
            aria-hidden="true"
          />
          <p className="mt-3 text-sm font-semibold text-slate-700 dark:text-slate-200">
            Chưa có video nào trong kho
          </p>
          <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
            Khi dây chuyền Sản xuất dựng xong và tải lên Google Drive, worker sẽ tự động gọi{' '}
            <code className="font-mono font-semibold">registerVideo</code> để hiển thị tại đây.
          </p>
        </div>
      ) : filteredVideos.length === 0 ? (
        <div
          data-testid="video-vault-no-match"
          className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center dark:border-slate-800 dark:bg-slate-900"
        >
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            Không tìm thấy video khớp bộ lọc hiện tại
          </p>
          <button
            type="button"
            onClick={() => {
              setSelectedPillar('all');
              setSearchQuery('');
            }}
            className="mt-2.5 rounded-lg bg-[#1E3A5F] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#162d4b] dark:bg-sky-600"
          >
            Xóa bộ lọc
          </button>
        </div>
      ) : (
        <>
          {/* Inline In-Space Real Video Player (opens right inside the page when any video is previewed) */}
          {activeVideo && !isCinemaModalOpen && (
            <div data-testid="inline-video-theater" className="space-y-2">
              <Suspense
                fallback={
                  <div className="flex aspect-video max-h-[420px] items-center justify-center rounded-xl border border-slate-200 bg-slate-950 text-xs text-slate-400 dark:border-slate-800">
                    Đang tải trình phát video...
                  </div>
                }
              >
                <InSpaceVideoPlayer
                  video={activeVideo}
                  playlist={filteredVideos.length > 0 ? filteredVideos : videos}
                  onSelectVideo={(next) => setActiveVideoId(next.id)}
                  onUpdateVideoSource={onUpdateVideoSource}
                  onClose={() => setActiveVideoId(null)}
                  isExpanded={false}
                  onToggleExpand={() => setIsCinemaModalOpen(true)}
                  driveSignedIn={driveSignedIn}
                  driveUserEmail={driveUserEmail}
                  isDriveSigningIn={isDriveSigningIn}
                  onGoogleDriveSignIn={handleGoogleDriveSignIn}
                  onOpenDriveBrowser={() => setIsDriveBrowserOpen(true)}
                />
              </Suspense>
            </div>
          )}

          <div
            data-testid="video-vault-grid"
            className="grid grid-cols-1 gap-4 md:grid-cols-2"
          >
            {visibleVideos.map((video) => {
              const isCopied = copiedId === video.id;
              const isActiveInTheater = activeVideo?.id === video.id;
              const pillar = getEpisodeContentPillar(
                video.episodeNumber,
                video.title
              );
              return (
                <article
                  key={video.id}
                  data-testid={`video-card-${video.episodeNumber}`}
                  className={`flex flex-col justify-between rounded-xl border bg-white p-5 shadow-2xs transition-all hover:shadow-md dark:bg-slate-900 ${
                    isActiveInTheater
                      ? 'border-sky-500 ring-2 ring-sky-500/20 dark:border-sky-400'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center rounded-md bg-[#1E3A5F] px-2.5 py-0.5 font-mono text-xs font-bold text-white dark:bg-sky-600">
                          Tập {String(video.episodeNumber).padStart(3, '0')}
                        </span>
                        <span
                          className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${pillar.badgeClass}`}
                        >
                          {pillar.shortLabel}
                        </span>
                      </div>
                      {video.completedAt && (
                        <span className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
                          Hoàn thành {formatShortDateVi(video.completedAt)}
                        </span>
                      )}
                    </div>

                    <h2 className="text-sm font-bold leading-snug text-slate-900 sm:text-base dark:text-slate-50">
                      {video.title}
                    </h2>

                    <div className="grid grid-cols-3 gap-2 rounded-lg border border-slate-200/80 bg-slate-50/70 p-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/60">
                      <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                        <Clock
                          className="h-3.5 w-3.5 shrink-0 text-slate-400"
                          aria-hidden="true"
                        />
                        <div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400">
                            Thời lượng
                          </div>
                          <div className="font-mono font-semibold tabular-nums">
                            {formatDurationVi(video.durationSec)}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                        <HardDrive
                          className="h-3.5 w-3.5 shrink-0 text-slate-400"
                          aria-hidden="true"
                        />
                        <div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400">
                            Dung lượng
                          </div>
                          <div className="font-mono font-semibold tabular-nums">
                            {formatSizeMb(video.sizeBytes)}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                        <Volume2
                          className="h-3.5 w-3.5 shrink-0 text-slate-400"
                          aria-hidden="true"
                        />
                        <div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400">
                            Độ ồn chuẩn
                          </div>
                          <div className="font-mono font-semibold tabular-nums">
                            {typeof video.loudnessLufs === 'number'
                              ? `${video.loudnessLufs} LUFS`
                              : '—'}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-100/80 px-3 py-1.5 text-[11px] text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
                      <span className="font-medium text-slate-500 dark:text-slate-400">
                        Mã tệp Drive:
                      </span>
                      <code className="truncate font-mono text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                        {video.driveFileId}
                      </code>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3.5 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => handleOpenInSpacePreview(video)}
                      data-testid={`video-preview-btn-${video.episodeNumber}`}
                      className={`inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors ${
                        isActiveInTheater
                          ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                          : 'bg-[#1E3A5F] text-white hover:bg-[#162d4b] dark:bg-sky-600 dark:hover:bg-sky-500'
                      }`}
                    >
                      {isActiveInTheater ? (
                        <>
                          <Tv2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Đang mở trong phòng chiếu</span>
                        </>
                      ) : (
                        <>
                          <Play className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Xem ngay trong không gian</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleCopyLink(video)}
                      data-testid={`video-copy-link-${video.episodeNumber}`}
                      className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      {isCopied ? (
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
                      href={video.driveUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid={`video-drive-link-${video.episodeNumber}`}
                      title="Mở tệp gốc trên Google Drive (tùy chọn)"
                      className="inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Drive</span>
                    </a>
                  </div>
                </article>
              );
            })}
          </div>

          {!compact && (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-bold text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                <span>
                  Bảng tra cứu nhanh Kho Video ({filteredVideos.length} tập)
                </span>
                <span className="font-mono text-[11px] font-normal text-slate-500">
                  Chuẩn âm thanh: George (eleven_v4) · -17 LUFS
                </span>
              </div>
              <div className="overflow-x-auto">
                <table
                  data-testid="video-vault-table"
                  className="min-w-full divide-y divide-slate-200 text-left text-xs dark:divide-slate-800"
                >
                  <thead className="bg-slate-50/60 text-slate-500 dark:bg-slate-950/60 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Tập</th>
                      <th className="px-4 py-2.5 font-semibold">Tiêu đề</th>
                      <th className="px-4 py-2.5 font-semibold">Trụ cột</th>
                      <th className="px-4 py-2.5 font-semibold">Thời lượng</th>
                      <th className="px-4 py-2.5 font-semibold">Dung lượng</th>
                      <th className="px-4 py-2.5 font-semibold">LUFS</th>
                      <th className="px-4 py-2.5 font-semibold">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white text-slate-700 dark:divide-slate-800 dark:bg-slate-900 dark:text-slate-300">
                    {filteredVideos.map((video) => {
                      const pillar = getEpisodeContentPillar(
                        video.episodeNumber,
                        video.title
                      );
                      return (
                        <tr
                          key={video.id}
                          data-testid={`video-row-${video.episodeNumber}`}
                        >
                          <td className="px-4 py-2.5 font-mono font-bold text-[#1E3A5F] whitespace-nowrap dark:text-sky-400">
                            #{String(video.episodeNumber).padStart(3, '0')}
                          </td>
                          <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                            {video.title}
                          </td>
                          <td className="px-4 py-2.5 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center rounded border px-2 py-0.5 text-[10px] font-semibold ${pillar.badgeClass}`}
                            >
                              {pillar.shortLabel}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 font-mono whitespace-nowrap tabular-nums">
                            {formatDurationVi(video.durationSec)}
                          </td>
                          <td className="px-4 py-2.5 font-mono whitespace-nowrap tabular-nums">
                            {formatSizeMb(video.sizeBytes)}
                          </td>
                          <td className="px-4 py-2.5 font-mono whitespace-nowrap tabular-nums">
                            {typeof video.loudnessLufs === 'number'
                              ? `${video.loudnessLufs} LUFS`
                              : '—'}
                          </td>
                          <td className="px-4 py-2.5 whitespace-nowrap">
                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => handleOpenInSpacePreview(video)}
                                className="inline-flex items-center gap-1 font-semibold text-[#1E3A5F] hover:underline dark:text-sky-400"
                              >
                                <Play className="h-3 w-3" aria-hidden="true" />
                                <span>Xem ngay</span>
                              </button>
                              <a
                                href={video.driveUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                data-testid={`video-table-drive-link-${video.episodeNumber}`}
                                className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                              >
                                <span>Drive</span>
                                <ExternalLink
                                  className="h-3 w-3"
                                  aria-hidden="true"
                                />
                              </a>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* Expanded Widescreen Cinema Modal (when user clicks Maximize on the inline player) */}
      <PopupModal
        isOpen={Boolean(activeVideo && isCinemaModalOpen)}
        onClose={() => setIsCinemaModalOpen(false)}
        title={
          activeVideo
            ? `Phòng chiếu Tập #${String(activeVideo.episodeNumber).padStart(3, '0')} — ${activeVideo.title}`
            : 'Phòng chiếu Video'
        }
        subtitle="Phát trực tiếp từ Google Drive, luồng HTML5 hoặc tệp MP4 cục bộ"
        maxWidthClass="max-w-4xl"
        testId="video-preview-modal"
      >
        {activeVideo && (
          <Suspense
            fallback={
              <div className="flex aspect-video items-center justify-center rounded-xl bg-slate-950 text-xs text-slate-400">
                Đang tải trình phát video...
              </div>
            }
          >
            <InSpaceVideoPlayer
              video={activeVideo}
              playlist={filteredVideos.length > 0 ? filteredVideos : videos}
              onSelectVideo={(next) => setActiveVideoId(next.id)}
              onUpdateVideoSource={onUpdateVideoSource}
              isExpanded
              onToggleExpand={() => setIsCinemaModalOpen(false)}
              driveSignedIn={driveSignedIn}
              driveUserEmail={driveUserEmail}
              isDriveSigningIn={isDriveSigningIn}
              onGoogleDriveSignIn={handleGoogleDriveSignIn}
              onOpenDriveBrowser={() => setIsDriveBrowserOpen(true)}
            />
          </Suspense>
        )}
      </PopupModal>

      {/* Lazy Google Drive Video Browser Modal */}
      {isDriveBrowserOpen && (
        <Suspense fallback={null}>
          <DriveVideoBrowserModal
            isOpen={isDriveBrowserOpen}
            onClose={() => setIsDriveBrowserOpen(false)}
            targetEpisodeLabel={
              activeVideo
                ? `Tập #${String(activeVideo.episodeNumber).padStart(3, '0')} — ${activeVideo.title}`
                : videos[0]
                ? `Tập #${String(videos[0].episodeNumber).padStart(3, '0')} — ${videos[0].title}`
                : undefined
            }
            onSelectFile={handleAttachDriveBrowserFile}
          />
        </Suspense>
      )}
    </section>
  );
}
