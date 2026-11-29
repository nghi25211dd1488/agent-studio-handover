import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  Film,
  Globe,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Sparkles,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { getEpisodeContentPillar } from '../data/studioData';
import type { VideoEntry } from '../types/studio';
import {
  buildEpisodeChapterTimeline,
  findActiveChapter,
  formatTimecodeMmSs,
  getPillarCinemaTheme,
  resolveInSpaceVideoSources,
  type VideoPreviewMode,
} from '../utils/videoPreview';

interface InSpaceVideoPlayerProps {
  video: VideoEntry;
  /** Optional sibling episodes for prev/next switching directly inside the theater */
  playlist?: VideoEntry[];
  onSelectVideo?: (video: VideoEntry) => void;
  onClose?: () => void;
  /** Compact variant for embedding inside BossDesk approval review drawer */
  compact?: boolean;
  /** Whether to show an expand/collapse cinema modal button */
  isExpanded?: boolean;
  onToggleExpand?: () => void;
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5] as const;

export function InSpaceVideoPlayer({
  video,
  playlist,
  onSelectVideo,
  onClose,
  compact = false,
  isExpanded = false,
  onToggleExpand,
}: InSpaceVideoPlayerProps) {
  const [localObjectUrl, setLocalObjectUrl] = useState<string | null>(null);
  const [localFileName, setLocalFileName] = useState<string | null>(null);
  const sources = useMemo(
    () =>
      resolveInSpaceVideoSources({
        driveFileId: video.driveFileId,
        driveUrl: video.driveUrl,
        localObjectUrl,
      }),
    [video.driveFileId, video.driveUrl, localObjectUrl]
  );

  const [mode, setMode] = useState<VideoPreviewMode>(sources.defaultMode);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentSec, setCurrentSec] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [volume, setVolume] = useState<number>(0.65);
  const [isMuted, setIsMuted] = useState(false);
  const [isVoicePreviewOn, setIsVoicePreviewOn] = useState(false);
  const [driveIframeLoaded, setDriveIframeLoaded] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);

  const totalSec = Math.max(300, video.durationSec ?? 2000);
  const pillar = useMemo(
    () => getEpisodeContentPillar(video.episodeNumber, video.title),
    [video.episodeNumber, video.title]
  );
  const cinemaTheme = useMemo(
    () => getPillarCinemaTheme(video.episodeNumber, video.title),
    [video.episodeNumber, video.title]
  );
  const chapters = useMemo(
    () => buildEpisodeChapterTimeline(video),
    [video]
  );
  const activeChapter = useMemo(
    () => findActiveChapter(chapters, currentSec),
    [chapters, currentSec]
  );

  const stopWebAudio = useCallback(() => {
    if (audioCtxRef.current) {
      try {
        void audioCtxRef.current.close();
      } catch {
        // Ignore close errors
      }
      audioCtxRef.current = null;
      masterGainRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore speech synthesis errors
      }
    }
  }, []);

  // Reset playback position & audio when switching episodes
  useEffect(() => {
    stopWebAudio();
    setIsPlaying(false);
    setCurrentSec(0);
    setDriveIframeLoaded(false);
    if (!localObjectUrl) {
      setMode(sources.defaultMode);
    }
  }, [video.id, sources.defaultMode, localObjectUrl, stopWebAudio]);

  // Revoke any local uploaded blob URL on unmount or replacement
  useEffect(() => {
    return () => {
      if (localObjectUrl) {
        URL.revokeObjectURL(localObjectUrl);
      }
    };
  }, [localObjectUrl]);

  // Clean up audio on unmount
  useEffect(() => {
    return () => {
      stopWebAudio();
    };
  }, [stopWebAudio]);

  // Keep master gain in sync with volume/mute sliders
  useEffect(() => {
    if (masterGainRef.current && audioCtxRef.current) {
      const target = isMuted ? 0 : Math.max(0, Math.min(1, volume)) * 0.08;
      masterGainRef.current.gain.setTargetAtTime(
        target,
        audioCtxRef.current.currentTime,
        0.05
      );
    }
  }, [volume, isMuted]);

  const startWarmAmbientBed = useCallback(() => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      const master = ctx.createGain();
      master.gain.value = isMuted ? 0 : volume * 0.08;
      master.connect(ctx.destination);

      // Warm low-pass filtered brown noise (gentle hearth/rain sleep bed)
      const bufferSize = ctx.sampleRate * 3;
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i += 1) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.02 * white) / 1.02;
        lastOut = data[i]!;
        data[i] *= 2.4;
      }
      const noiseSource = ctx.createBufferSource();
      noiseSource.buffer = noiseBuffer;
      noiseSource.loop = true;

      const lpFilter = ctx.createBiquadFilter();
      lpFilter.type = 'lowpass';
      lpFilter.frequency.value = 340;

      const noiseGain = ctx.createGain();
      noiseGain.gain.value = 0.45;
      noiseSource.connect(lpFilter);
      lpFilter.connect(noiseGain);
      noiseGain.connect(master);
      noiseSource.start();

      // Gentle ambient drone chord (A2 + E3)
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const droneGain = ctx.createGain();
      osc1.type = 'sine';
      osc1.frequency.value = 110;
      osc2.type = 'triangle';
      osc2.frequency.value = 164.81;
      droneGain.gain.value = 0.22;
      osc1.connect(droneGain);
      osc2.connect(droneGain);
      droneGain.connect(master);
      osc1.start();
      osc2.start();

      audioCtxRef.current = ctx;
      masterGainRef.current = master;
    } catch {
      // Optional in headless browsers
    }
  }, [isMuted, volume]);

  const speakCurrentChapterSample = useCallback(
    (captionText: string) => {
      if (
        !isVoicePreviewOn ||
        isMuted ||
        typeof window === 'undefined' ||
        !('speechSynthesis' in window)
      ) {
        return;
      }
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(captionText);
        utter.lang = 'en-US';
        utter.rate = Math.max(0.75, Math.min(1.15, playbackRate * 0.88));
        utter.pitch = 0.92;
        utter.volume = Math.max(0.15, Math.min(1, volume));
        window.speechSynthesis.speak(utter);
      } catch {
        // Ignore unsupported speech synthesis environments
      }
    },
    [isVoicePreviewOn, isMuted, playbackRate, volume]
  );

  const togglePlayStudioCinema = useCallback(() => {
    if (isPlaying) {
      setIsPlaying(false);
      stopWebAudio();
      return;
    }
    setIsPlaying(true);
    startWarmAmbientBed();
    if (activeChapter) {
      speakCurrentChapterSample(activeChapter.caption);
    }
  }, [
    isPlaying,
    stopWebAudio,
    startWarmAmbientBed,
    activeChapter,
    speakCurrentChapterSample,
  ]);

  // Advance playback timer when Studio Cinema is playing
  useEffect(() => {
    if (!isPlaying || mode !== 'studio_cinema') return;
    const interval = window.setInterval(() => {
      setCurrentSec((prev) => {
        const next = prev + playbackRate;
        return next >= totalSec ? 0 : next;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [isPlaying, mode, playbackRate, totalSec]);

  // Real-time 16:9 Sleep Cinema Canvas renderer (animated historical mood + live LUFS spectrum)
  useEffect(() => {
    if (mode !== 'studio_cinema') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let frame = 0;

    const render = () => {
      frame += isPlaying ? 1 : 0.25;
      const t = frame * 0.025;
      const w = canvas.width;
      const h = canvas.height;

      // 1. Deep atmospheric historical gradient backdrop
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, cinemaTheme.bgTop);
      grad.addColorStop(1, cinemaTheme.bgBottom);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // 2. Soft moving radial light source (candle / hearth / lighthouse / stars)
      const cx = w * (0.5 + Math.sin(t * 0.65) * 0.08);
      const cy = h * (0.44 + Math.cos(t * 0.45) * 0.04);
      const r1 = ctx.createRadialGradient(cx, cy, 12, cx, cy, w * 0.45);
      r1.addColorStop(0, `${cinemaTheme.glowPrimary}40`);
      r1.addColorStop(0.45, `${cinemaTheme.glowSecondary}1c`);
      r1.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = r1;
      ctx.fillRect(0, 0, w, h);

      // 3. Subtle drifting dust motes / embers / stars
      ctx.save();
      for (let i = 0; i < 26; i += 1) {
        const seed = i * 137.5;
        const px = ((seed * 19 + t * (8 + (i % 5) * 4)) % (w + 40)) - 20;
        const py =
          ((seed * 7 - t * (6 + (i % 4) * 3)) % (h + 40) + h + 40) % (h + 40) -
          20;
        const radius = 1.2 + (i % 3) * 0.9;
        const alpha = 0.14 + Math.abs(Math.sin(t * 1.4 + i)) * 0.34;
        ctx.fillStyle = `rgba(255, 245, 220, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(px, py, radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 4. Subtle architectural framing lines
      ctx.strokeStyle = 'rgba(255,255,255,0.07)';
      ctx.lineWidth = 1;
      ctx.strokeRect(20, 20, w - 40, h - 40);

      // 5. Live 36-bar calibrated Sleep Audio LUFS waveform at bottom
      const barCount = 36;
      const barAreaW = w * 0.66;
      const startX = (w - barAreaW) / 2;
      const baseY = h - 34;
      const barW = barAreaW / barCount - 3;

      for (let b = 0; b < barCount; b += 1) {
        const norm = b / barCount;
        const envelope = Math.sin(norm * Math.PI);
        const wave = isPlaying
          ? 0.25 +
            0.75 *
              Math.abs(
                Math.sin(t * 3.1 + b * 0.45) *
                  Math.cos(t * 1.7 - b * 0.22)
              )
          : 0.15 + 0.12 * Math.abs(Math.sin(b * 0.55));
        const bh = Math.max(4, wave * envelope * 42);
        ctx.fillStyle = isPlaying
          ? `${cinemaTheme.accentHex}cc`
          : 'rgba(148, 163, 184, 0.38)';
        ctx.fillRect(startX + b * (barW + 3), baseY - bh, barW, bh);
      }

      if (isPlaying) {
        rafId = requestAnimationFrame(render);
      }
    };

    render();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [mode, isPlaying, cinemaTheme]);

  const handleUploadLocalVideo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stopWebAudio();
    setIsPlaying(false);
    if (localObjectUrl) {
      URL.revokeObjectURL(localObjectUrl);
    }
    const url = URL.createObjectURL(file);
    setLocalObjectUrl(url);
    setLocalFileName(file.name);
    setMode('direct_video');
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(video.driveUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // ignore
    }
  };

  const currentIdx = playlist
    ? playlist.findIndex((item) => item.id === video.id)
    : -1;
  const prevVideo =
    playlist && currentIdx > 0 ? playlist[currentIdx - 1] ?? null : null;
  const nextVideo =
    playlist && currentIdx >= 0 && currentIdx < playlist.length - 1
      ? playlist[currentIdx + 1] ?? null
      : null;

  return (
    <div
      data-testid="in-space-video-player"
      data-preview-mode={mode}
      className="overflow-hidden rounded-xl border border-slate-200 bg-slate-950 text-white shadow-sm dark:border-slate-800"
    >
      {/* Top Cinema Control & Mode Switcher Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/95 px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex shrink-0 items-center rounded-md bg-sky-600 px-2 py-0.5 font-mono text-[11px] font-bold text-white">
            Tập {String(video.episodeNumber).padStart(3, '0')}
          </span>
          <h3 className="truncate text-xs font-bold text-slate-100 sm:text-sm">
            {video.title}
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* 3-Mode In-Space Playback Switcher */}
          <div
            role="tablist"
            aria-label="Chế độ xem video trong không gian"
            className="inline-flex items-center rounded-lg border border-slate-700 bg-slate-950 p-0.5 text-[11px]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'studio_cinema'}
              data-testid="player-mode-studio-cinema"
              onClick={() => {
                setMode('studio_cinema');
              }}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-semibold transition-colors ${
                mode === 'studio_cinema'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              <span>Phòng chiếu Studio</span>
            </button>

            {sources.hasDriveEmbed && (
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'drive_embed'}
                data-testid="player-mode-drive-embed"
                onClick={() => {
                  stopWebAudio();
                  setIsPlaying(false);
                  setMode('drive_embed');
                }}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-semibold transition-colors ${
                  mode === 'drive_embed'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Globe className="h-3 w-3" aria-hidden="true" />
                <span>Drive nhúng</span>
              </button>
            )}

            <button
              type="button"
              role="tab"
              aria-selected={mode === 'direct_video'}
              data-testid="player-mode-direct-mp4"
              onClick={() => {
                stopWebAudio();
                setIsPlaying(false);
                if (sources.directVideoUrl) {
                  setMode('direct_video');
                } else {
                  fileInputRef.current?.click();
                }
              }}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-semibold transition-colors ${
                mode === 'direct_video'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Upload className="h-3 w-3" aria-hidden="true" />
              <span>{localFileName ? 'MP4 cục bộ' : 'Mở MP4'}</span>
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="video/mp4,video/webm,video/quicktime"
            onChange={handleUploadLocalVideo}
            className="hidden"
          />

          {onToggleExpand && (
            <button
              type="button"
              onClick={onToggleExpand}
              data-testid="btn-toggle-cinema-expand"
              aria-label={isExpanded ? 'Thu gọn khung chiếu' : 'Mở rộng khung chiếu'}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white"
            >
              {isExpanded ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
            </button>
          )}

          {onClose && (
            <button
              type="button"
              onClick={() => {
                stopWebAudio();
                onClose();
              }}
              data-testid="btn-close-inline-player"
              aria-label="Đóng khung xem video"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Main 16:9 Viewport */}
      <div
        className={`relative w-full bg-black ${
          compact ? 'aspect-video max-h-[300px]' : 'aspect-video max-h-[460px]'
        }`}
      >
        {mode === 'drive_embed' && sources.driveEmbedUrl ? (
          <div className="relative h-full w-full">
            {!driveIframeLoaded && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/90 text-xs text-slate-300">
                <Film className="h-6 w-6 animate-pulse text-sky-400" />
                <span>Đang tải luồng nhúng Google Drive ngay trong không gian...</span>
              </div>
            )}
            <iframe
              key={sources.driveEmbedUrl}
              src={sources.driveEmbedUrl}
              title={`Trình phát Google Drive nhúng — ${video.title}`}
              data-testid="drive-embed-iframe"
              onLoad={() => setDriveIframeLoaded(true)}
              allow="autoplay; fullscreen"
              referrerPolicy="strict-origin-when-cross-origin"
              className="h-full w-full border-0"
            />
            <div className="absolute right-3 bottom-3 flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-950/85 px-2.5 py-1 text-[11px] text-slate-200">
              <span>Drive yêu cầu quyền truy cập?</span>
              <button
                type="button"
                onClick={() => setMode('studio_cinema')}
                className="font-semibold text-sky-400 underline hover:text-sky-300"
              >
                Chuyển Phòng chiếu Studio
              </button>
            </div>
          </div>
        ) : mode === 'direct_video' && sources.directVideoUrl ? (
          <div className="relative flex h-full w-full items-center justify-center bg-black">
            <video
              key={sources.directVideoUrl}
              src={sources.directVideoUrl}
              controls
              playsInline
              data-testid="native-html5-video"
              className="h-full w-full object-contain"
            />
            {localFileName && (
              <span className="pointer-events-none absolute top-3 left-3 rounded-md bg-slate-950/80 px-2.5 py-1 font-mono text-[10px] text-emerald-300">
                Tệp cục bộ: {localFileName}
              </span>
            )}
          </div>
        ) : (
          /* Mode: Studio Cinema Interactive 16:9 Preview Canvas */
          <div className="relative h-full w-full overflow-hidden">
            <canvas
              ref={canvasRef}
              width={960}
              height={540}
              data-testid="studio-cinema-canvas"
              className="h-full w-full object-cover"
            />

            {/* Top Overlay Telemetry */}
            <div className="pointer-events-none absolute inset-x-4 top-3 flex items-center justify-between gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-950/70 px-2.5 py-1 font-mono text-sky-200">
                <Film className="h-3 w-3 text-amber-300" />
                <span>{pillar.label}</span>
              </span>
              <span className="rounded-md bg-slate-950/70 px-2.5 py-1 font-mono text-emerald-300 tabular-nums">
                1080p · George (eleven_v4) · {video.loudnessLufs ?? -17.1} LUFS
              </span>
            </div>

            {/* Center Documentary Frame & Synced Caption */}
            <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
              <button
                type="button"
                onClick={togglePlayStudioCinema}
                data-testid="btn-canvas-center-play"
                aria-label={isPlaying ? 'Tạm dừng xem thử' : 'Phát xem thử'}
                className="group mb-3 inline-flex h-14 w-14 items-center justify-center rounded-full border border-white/25 bg-slate-950/65 text-white shadow-lg transition-transform hover:scale-105 hover:bg-sky-600/90"
              >
                {isPlaying ? (
                  <Pause className="h-6 w-6" />
                ) : (
                  <Play className="ml-0.5 h-6 w-6" />
                )}
              </button>

              {activeChapter && (
                <span className="rounded-md bg-slate-950/65 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-amber-200">
                  {activeChapter.label}
                </span>
              )}

              <h4 className="mt-1.5 max-w-xl text-sm font-bold text-white drop-shadow sm:text-base">
                {video.title}
              </h4>

              {activeChapter && (
                <p
                  data-testid="cinema-active-caption"
                  className="mt-2 max-w-lg rounded-lg bg-slate-950/65 px-3.5 py-1.5 text-xs leading-relaxed text-slate-200 italic"
                >
                  “{activeChapter.caption}”
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Studio Cinema Playback Controls & Chapter Scrubber */}
      {mode === 'studio_cinema' && (
        <div className="space-y-2.5 border-t border-slate-800 bg-slate-900/95 px-4 py-3">
          {/* Timeline Scrubber */}
          <div className="flex items-center gap-3">
            <span
              data-testid="cinema-timecode-current"
              className="w-11 font-mono text-[11px] text-slate-300 tabular-nums"
            >
              {formatTimecodeMmSs(currentSec)}
            </span>
            <input
              type="range"
              min={0}
              max={totalSec}
              value={Math.min(totalSec, Math.floor(currentSec))}
              onChange={(e) => setCurrentSec(Number(e.target.value))}
              aria-label="Thanh tua thời gian video"
              data-testid="cinema-scrubber"
              className="h-1.5 flex-1 cursor-pointer accent-sky-400"
            />
            <span className="w-11 text-right font-mono text-[11px] text-slate-400 tabular-nums">
              {formatTimecodeMmSs(totalSec)}
            </span>
          </div>

          {/* Transport Controls Row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={togglePlayStudioCinema}
                data-testid="btn-toggle-preview-playback"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-sky-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-sky-500"
              >
                {isPlaying ? (
                  <>
                    <Pause className="h-3.5 w-3.5" />
                    <span>Tạm dừng</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" />
                    <span>Phát ngay</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setCurrentSec((prev) => Math.max(0, prev - 15))}
                title="Lùi 15 giây"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2 text-[11px] font-medium text-slate-200 hover:bg-slate-700"
              >
                <RotateCcw className="h-3 w-3" />
                <span>-15s</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setCurrentSec((prev) => Math.min(totalSec, prev + 15))
                }
                title="Tua tới 15 giây"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2 text-[11px] font-medium text-slate-200 hover:bg-slate-700"
              >
                <span>+15s</span>
                <RotateCw className="h-3 w-3" />
              </button>

              <button
                type="button"
                onClick={() => setIsMuted((m) => !m)}
                aria-label={isMuted ? 'Bật âm thanh' : 'Tắt âm thanh'}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
              >
                {isMuted ? (
                  <VolumeX className="h-3.5 w-3.5 text-rose-400" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
                )}
              </button>

              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={(e) => {
                  setVolume(Number(e.target.value));
                  if (isMuted) setIsMuted(false);
                }}
                aria-label="Âm lượng xem thử"
                className="hidden h-1 w-16 cursor-pointer accent-emerald-400 sm:block"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {/* Optional Narrator Voice Sample Toggle */}
              <button
                type="button"
                onClick={() => {
                  const next = !isVoicePreviewOn;
                  setIsVoicePreviewOn(next);
                  if (!next && typeof window !== 'undefined' && 'speechSynthesis' in window) {
                    window.speechSynthesis.cancel();
                  } else if (next && isPlaying && activeChapter) {
                    speakCurrentChapterSample(activeChapter.caption);
                  }
                }}
                data-testid="btn-toggle-voice-narration"
                className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-semibold transition-colors ${
                  isVoicePreviewOn
                    ? 'border-emerald-500/70 bg-emerald-950/70 text-emerald-300'
                    : 'border-slate-700 bg-slate-800 text-slate-300 hover:text-white'
                }`}
              >
                <span>Giọng đọc: {isVoicePreviewOn ? 'Bật' : 'Tắt'}</span>
              </button>

              {/* Playback Rate Selector */}
              <div className="inline-flex items-center rounded-md border border-slate-700 bg-slate-950 p-0.5">
                {SPEED_OPTIONS.map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => setPlaybackRate(rate)}
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                      playbackRate === rate
                        ? 'bg-sky-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {rate}×
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 5-Chapter Quick Jump Row */}
          {!compact && (
            <div
              data-testid="cinema-chapter-strip"
              className="flex items-center gap-1.5 overflow-x-auto pt-1"
            >
              {chapters.map((ch) => {
                const isCurrent = activeChapter?.id === ch.id;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    data-testid={`cinema-chapter-${ch.index}`}
                    onClick={() => {
                      setCurrentSec(ch.startSec);
                      if (isPlaying && isVoicePreviewOn) {
                        speakCurrentChapterSample(ch.caption);
                      }
                    }}
                    className={`shrink-0 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                      isCurrent
                        ? 'border-sky-500 bg-sky-950/70 text-sky-200'
                        : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                    }`}
                  >
                    <span>{ch.label}</span>
                    <span className="ml-1.5 font-mono text-[10px] opacity-70">
                      {formatTimecodeMmSs(ch.startSec)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Footer Strip: Playlist Prev/Next + Secondary Drive Action */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-slate-950 px-3.5 py-2 text-[11px] text-slate-400">
        <div className="flex items-center gap-2">
          {playlist && playlist.length > 1 && onSelectVideo ? (
            <>
              <button
                type="button"
                disabled={!prevVideo}
                onClick={() => prevVideo && onSelectVideo(prevVideo)}
                data-testid="btn-player-prev-ep"
                className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-800 bg-slate-900 px-2 text-slate-200 transition-colors hover:bg-slate-800 disabled:opacity-35"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span>Tập trước</span>
              </button>
              <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                {currentIdx + 1}/{playlist.length}
              </span>
              <button
                type="button"
                disabled={!nextVideo}
                onClick={() => nextVideo && onSelectVideo(nextVideo)}
                data-testid="btn-player-next-ep"
                className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-800 bg-slate-900 px-2 text-slate-200 transition-colors hover:bg-slate-800 disabled:opacity-35"
              >
                <span>Tập kế</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </>
          ) : (
            <span className="font-mono text-[10px]">
              Mã Drive: {video.driveFileId}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-800 bg-slate-900 px-2 text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            {copiedLink ? (
              <>
                <Check className="h-3 w-3 text-emerald-400" />
                <span>Đã chép link</span>
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" />
                <span>Chép link</span>
              </>
            )}
          </button>

          <a
            href={video.driveUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-800 bg-slate-900 px-2 text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <ExternalLink className="h-3 w-3" />
            <span>Mở Drive gốc</span>
          </a>
        </div>
      </div>
    </div>
  );
}
