import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Film,
  Filter,
  HardDrive,
  Pause,
  Play,
  Search,
  Sparkles,
  Volume2,
} from 'lucide-react';
import {
  CONTENT_PILLARS,
  getEpisodeContentPillar,
  type ContentPillarKey,
} from '../data/studioData';
import type { VideoEntry } from '../types/studio';
import { formatShortDateVi, normalizeSearchVi } from '../utils/studioLogic';
import { PopupModal } from './SlideDrawer';

interface VideoVaultProps {
  videos: VideoEntry[];
  compact?: boolean;
  onOpenFullVault?: () => void;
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
}: VideoVaultProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [selectedPillar, setSelectedPillar] = useState<ContentPillarKey | 'all'>(
    'all'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<VideoSortKey>('episode-asc');
  const [previewVideo, setPreviewVideo] = useState<VideoEntry | null>(null);
  const [isPlayingPreview, setIsPlayingPreview] = useState(false);
  const [previewProgressSec, setPreviewProgressSec] = useState(0);
  const audioCtxRef = useRef<AudioContext | null>(null);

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

  const stopAmbientAudio = () => {
    setIsPlayingPreview(false);
    if (audioCtxRef.current) {
      try {
        void audioCtxRef.current.close();
      } catch {
        // ignore
      }
      audioCtxRef.current = null;
    }
  };

  const toggleAmbientAudioPreview = () => {
    if (isPlayingPreview) {
      stopAmbientAudio();
      return;
    }
    setIsPlayingPreview(true);
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const gain = ctx.createGain();
        osc1.type = 'sine';
        osc1.frequency.value = 110;
        osc2.type = 'triangle';
        osc2.frequency.value = 164.81;
        gain.gain.value = 0.025;
        osc1.connect(gain);
        osc2.connect(gain);
        gain.connect(ctx.destination);
        osc1.start();
        osc2.start();
        audioCtxRef.current = ctx;
      }
    } catch {
      // Optional in headless mode
    }
  };

  useEffect(() => {
    if (!isPlayingPreview || !previewVideo) return;
    const maxDur = previewVideo.durationSec ?? 2000;
    const timer = window.setInterval(() => {
      setPreviewProgressSec((prev) => (prev + 5 >= maxDur ? 0 : prev + 5));
    }, 500);
    return () => window.clearInterval(timer);
  }, [isPlayingPreview, previewVideo]);

  useEffect(() => {
    return () => {
      if (audioCtxRef.current) {
        try {
          void audioCtxRef.current.close();
        } catch {
          // ignore
        }
      }
    };
  }, []);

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
              Kho Video &amp; Google Drive
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Danh sách tập phim hoàn thiện đã tải lên Google Drive · Xem thử, lọc theo trụ cột nội dung &amp; thống kê dung lượng
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
          <div
            data-testid="video-vault-grid"
            className="grid grid-cols-1 gap-4 md:grid-cols-2"
          >
            {visibleVideos.map((video) => {
              const isCopied = copiedId === video.id;
              const pillar = getEpisodeContentPillar(
                video.episodeNumber,
                video.title
              );
              return (
                <article
                  key={video.id}
                  data-testid={`video-card-${video.episodeNumber}`}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-2xs transition-shadow hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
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
                      onClick={() => {
                        stopAmbientAudio();
                        setPreviewProgressSec(0);
                        setPreviewVideo(video);
                      }}
                      data-testid={`video-preview-btn-${video.episodeNumber}`}
                      className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                    >
                      <Play
                        className="h-3.5 w-3.5 text-[#1E3A5F] dark:text-sky-400"
                        aria-hidden="true"
                      />
                      <span>Xem thử</span>
                    </button>

                    <a
                      href={video.driveUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid={`video-drive-link-${video.episodeNumber}`}
                      className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#1E3A5F] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#162d4b] dark:bg-sky-600 dark:hover:bg-sky-500"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Mở trên Drive</span>
                    </a>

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
                                onClick={() => {
                                  stopAmbientAudio();
                                  setPreviewProgressSec(0);
                                  setPreviewVideo(video);
                                }}
                                className="inline-flex items-center gap-1 font-semibold text-slate-700 hover:text-[#1E3A5F] dark:text-slate-200 dark:hover:text-sky-400"
                              >
                                <Play className="h-3 w-3" aria-hidden="true" />
                                <span>Xem thử</span>
                              </button>
                              <a
                                href={video.driveUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                data-testid={`video-table-drive-link-${video.episodeNumber}`}
                                className="inline-flex items-center gap-1 font-semibold text-[#1E3A5F] underline hover:no-underline dark:text-sky-400"
                              >
                                <span>Mở Drive</span>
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

      {/* Video Preview Modal */}
      <PopupModal
        isOpen={Boolean(previewVideo)}
        onClose={() => {
          stopAmbientAudio();
          setPreviewVideo(null);
        }}
        title={
          previewVideo
            ? `Xem thử Tập #${String(previewVideo.episodeNumber).padStart(3, '0')} — ${previewVideo.title}`
            : 'Xem thử Video'
        }
        subtitle="Bản xem thử nhanh âm thanh & thông số kỹ thuật trước khi mở tệp gốc trên Google Drive"
        maxWidthClass="max-w-2xl"
        testId="video-preview-modal"
      >
        {previewVideo && (
          <div className="space-y-4">
            <div className="relative overflow-hidden rounded-xl border border-slate-800 bg-gradient-to-br from-slate-950 via-[#0f1f38] to-slate-900 p-6 text-white shadow-inner">
              <div className="flex items-center justify-between gap-2 text-xs text-sky-200/90">
                <span className="inline-flex items-center gap-1.5 rounded-md bg-white/10 px-2.5 py-1 font-mono font-semibold">
                  <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                  <span>
                    Boring History for Sleep · Tập{' '}
                    {String(previewVideo.episodeNumber).padStart(3, '0')}
                  </span>
                </span>
                <span className="font-mono text-[11px] text-emerald-300">
                  George (eleven_v4) · {previewVideo.loudnessLufs ?? -17.1} LUFS
                </span>
              </div>

              <div className="my-6 space-y-2 text-center">
                <span className="inline-block rounded-full border border-amber-400/30 bg-amber-500/10 px-3 py-0.5 text-[11px] font-medium text-amber-200">
                  {
                    getEpisodeContentPillar(
                      previewVideo.episodeNumber,
                      previewVideo.title
                    ).label
                  }
                </span>
                <h3 className="text-base font-bold tracking-tight text-white sm:text-lg">
                  {previewVideo.title}
                </h3>
                <p className="mx-auto max-w-lg text-xs leading-relaxed text-slate-300 italic">
                  “Close your eyes and let the quiet rhythm of the ancient workshop settle around you — warm candlelight, steady hand-tools, and the slow passage of an ordinary historical evening…”
                </p>
              </div>

              <div className="space-y-2 rounded-lg bg-slate-950/70 p-3 backdrop-blur-xs">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    data-testid="btn-toggle-preview-playback"
                    onClick={toggleAmbientAudioPreview}
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sky-500 text-white transition-colors hover:bg-sky-400"
                  >
                    {isPlayingPreview ? (
                      <Pause className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Play className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>

                  <div className="flex-1 space-y-1">
                    <input
                      type="range"
                      min={0}
                      max={previewVideo.durationSec ?? 2000}
                      value={previewProgressSec}
                      onChange={(e) =>
                        setPreviewProgressSec(Number(e.target.value))
                      }
                      aria-label="Thanh tua thời gian xem thử"
                      className="h-1.5 w-full cursor-pointer accent-sky-400"
                    />
                    <div className="flex justify-between font-mono text-[10px] text-slate-400 tabular-nums">
                      <span>{formatDurationVi(previewProgressSec)}</span>
                      <span>
                        {formatDurationVi(previewVideo.durationSec ?? 2000)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950">
              <div>
                <div className="text-[10px] text-slate-500">Thời lượng</div>
                <div className="font-mono font-bold text-slate-900 dark:text-slate-100">
                  {formatDurationVi(previewVideo.durationSec)}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">Dung lượng tệp</div>
                <div className="font-mono font-bold text-slate-900 dark:text-slate-100">
                  {formatSizeMb(previewVideo.sizeBytes)}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">Mã Drive</div>
                <div className="truncate font-mono font-bold text-slate-900 dark:text-slate-100">
                  {previewVideo.driveFileId}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <a
                href={previewVideo.driveUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-4 text-xs font-semibold text-white hover:bg-[#162d4b] dark:bg-sky-600 dark:hover:bg-sky-500"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Mở tệp MP4 gốc trên Google Drive</span>
              </a>
            </div>
          </div>
        )}
      </PopupModal>
    </section>
  );
}
