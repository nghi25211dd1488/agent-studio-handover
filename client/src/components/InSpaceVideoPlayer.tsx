import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  Film,
  FolderOpen,
  Globe,
  Link2,
  Loader2,
  Maximize2,
  Minimize2,
  Play,
  RefreshCw,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import type { VideoEntry } from '../types/studio';
import {
  parseUserVideoLink,
  resolveInSpaceVideoSources,
  type VideoPreviewMode,
} from '../utils/videoPreview';
import { GoogleSignInButton } from './GoogleSignInButton';

interface InSpaceVideoPlayerProps {
  video: VideoEntry;
  /** Optional sibling episodes for prev/next switching directly inside the theater */
  playlist?: VideoEntry[];
  onSelectVideo?: (video: VideoEntry) => void;
  /** Persists an updated real Google Drive URL or direct MP4 URL on this episode */
  onUpdateVideoSource?: (
    video: VideoEntry,
    next: {
      driveFileId: string;
      driveUrl: string;
      durationSec?: number | null;
      sizeBytes?: number | null;
    }
  ) => Promise<void> | void;
  onClose?: () => void;
  /** Compact variant for embedding inside BossDesk approval review drawer */
  compact?: boolean;
  /** Whether to show an expand/collapse cinema modal button */
  isExpanded?: boolean;
  onToggleExpand?: () => void;
  /** Optional Google Drive OAuth state controlled by VideoVault */
  driveSignedIn?: boolean;
  driveUserEmail?: string | null;
  isDriveSigningIn?: boolean;
  onGoogleDriveSignIn?: () => Promise<void> | void;
  onOpenDriveBrowser?: () => void;
}

export function InSpaceVideoPlayer({
  video,
  playlist,
  onSelectVideo,
  onUpdateVideoSource,
  onClose,
  compact = false,
  isExpanded = false,
  onToggleExpand,
  driveSignedIn = false,
  driveUserEmail = null,
  isDriveSigningIn = false,
  onGoogleDriveSignIn,
  onOpenDriveBrowser,
}: InSpaceVideoPlayerProps) {
  const [localObjectUrl, setLocalObjectUrl] = useState<string | null>(null);
  const [localFileName, setLocalFileName] = useState<string | null>(null);
  const [overrideSource, setOverrideSource] = useState<{
    driveFileId: string;
    driveUrl: string;
  } | null>(null);

  const effectiveDriveFileId = overrideSource?.driveFileId ?? video.driveFileId;
  const effectiveDriveUrl = overrideSource?.driveUrl ?? video.driveUrl;

  const sources = useMemo(
    () =>
      resolveInSpaceVideoSources({
        driveFileId: effectiveDriveFileId,
        driveUrl: effectiveDriveUrl,
        localObjectUrl,
      }),
    [effectiveDriveFileId, effectiveDriveUrl, localObjectUrl]
  );

  const [mode, setMode] = useState<VideoPreviewMode>(sources.defaultMode);
  const [driveIframeLoaded, setDriveIframeLoaded] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showLinkEditor, setShowLinkEditor] = useState(false);
  const [linkInput, setLinkInput] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const [isSavingLink, setIsSavingLink] = useState(false);

  // Authenticated private Google Drive stream ticket state (loaded dynamically)
  const [authStreamUrl, setAuthStreamUrl] = useState<string | null>(null);
  const [authStreamName, setAuthStreamName] = useState<string | null>(null);
  const [authStreamLoading, setAuthStreamLoading] = useState(false);
  const [localSigningIn, setLocalSigningIn] = useState(false);
  const [standaloneSignedIn, setStandaloneSignedIn] = useState(false);
  const [standaloneEmail, setStandaloneEmail] = useState<string | null>(null);

  const isGoogleConnected = driveSignedIn || standaloneSignedIn;
  const connectedEmail = driveUserEmail ?? standaloneEmail;
  const signingInBusy = isDriveSigningIn || localSigningIn;

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Reset per-episode playback state when switching videos
  useEffect(() => {
    setOverrideSource(null);
    setStreamError(null);
    setDriveIframeLoaded(false);
    setLinkError(null);
    setShowLinkEditor(false);
    setLinkInput('');
    setAuthStreamUrl(null);
    setAuthStreamName(null);
    if (!localObjectUrl) {
      const nextSources = resolveInSpaceVideoSources({
        driveFileId: video.driveFileId,
        driveUrl: video.driveUrl,
      });
      setMode(
        isGoogleConnected && !nextSources.isPlaceholderId && nextSources.driveStreamUrl
          ? 'drive_stream'
          : nextSources.defaultMode
      );
    }
  }, [video.id, video.driveFileId, video.driveUrl, localObjectUrl, isGoogleConnected]);

  // When signed in with Google Drive, exchange in-memory Bearer token for a file-scoped
  // HTTP 206 byte-range stream ticket so private Drive videos play natively in <video controls>
  useEffect(() => {
    if (
      !isGoogleConnected ||
      sources.isPlaceholderId ||
      !sources.driveFileId ||
      mode === 'direct_video'
    ) {
      setAuthStreamUrl(null);
      setAuthStreamName(null);
      setAuthStreamLoading(false);
      return;
    }

    let cancelled = false;
    setAuthStreamLoading(true);
    setStreamError(null);

    void import('../utils/googleDriveAuth')
      .then((mod) => mod.requestAuthenticatedDriveStreamUrl(sources.driveFileId!))
      .then((res) => {
        if (cancelled) return;
        setAuthStreamUrl(res.streamUrl);
        setAuthStreamName(res.metadata.name);
        setMode('drive_stream');
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setAuthStreamUrl(null);
        setStreamError(
          err instanceof Error
            ? err.message
            : 'Không thể mở luồng phát video Google Drive.'
        );
      })
      .finally(() => {
        if (!cancelled) setAuthStreamLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isGoogleConnected, sources.isPlaceholderId, sources.driveFileId, reloadNonce, mode === 'direct_video']);

  const handlePlayerGoogleSignIn = async () => {
    if (onGoogleDriveSignIn) {
      await onGoogleDriveSignIn();
      return;
    }
    setLocalSigningIn(true);
    setStreamError(null);
    try {
      const mod = await import('../utils/googleDriveAuth');
      const result = await mod.googleSignIn();
      setStandaloneSignedIn(true);
      setStandaloneEmail(result.user.email ?? result.user.displayName ?? null);
    } catch (err) {
      setStreamError(
        err instanceof Error
          ? err.message
          : 'Không thể hoàn tất đăng nhập Google Drive.'
      );
    } finally {
      setLocalSigningIn(false);
    }
  };

  // Revoke any uploaded local blob URL on unmount or replacement
  useEffect(() => {
    return () => {
      if (localObjectUrl) {
        URL.revokeObjectURL(localObjectUrl);
      }
    };
  }, [localObjectUrl]);

  const handleUploadLocalVideo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (localObjectUrl) {
      URL.revokeObjectURL(localObjectUrl);
    }
    const url = URL.createObjectURL(file);
    setLocalObjectUrl(url);
    setLocalFileName(file.name);
    setStreamError(null);
    setMode('direct_video');
  };

  const handleSaveCustomLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseUserVideoLink(linkInput);
    if (!parsed) {
      setLinkError(
        'Link chưa hợp lệ. Hãy dán link Google Drive (drive.google.com/file/d/...), mã tệp Drive, hoặc link MP4/WebM trực tiếp.'
      );
      return;
    }

    setLinkError(null);
    setStreamError(null);
    setDriveIframeLoaded(false);
    setOverrideSource({
      driveFileId: parsed.driveFileId,
      driveUrl: parsed.driveUrl,
    });
    setMode(parsed.kind === 'direct_video' ? 'direct_video' : 'drive_embed');

    if (onUpdateVideoSource) {
      setIsSavingLink(true);
      try {
        await onUpdateVideoSource(video, {
          driveFileId: parsed.driveFileId,
          driveUrl: parsed.driveUrl,
        });
        setShowLinkEditor(false);
        setLinkInput('');
      } catch (err) {
        setLinkError(
          err instanceof Error
            ? err.message
            : 'Đã phát tạm trong trình phát, nhưng chưa lưu được vào Kho Video.'
        );
      } finally {
        setIsSavingLink(false);
      }
    } else {
      setShowLinkEditor(false);
      setLinkInput('');
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(effectiveDriveUrl);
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
      {/* Top Real Video Control & Mode Switcher Bar */}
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
          {/* Real Video Playback Mode Switcher */}
          <div
            role="tablist"
            aria-label="Nguồn phát video thực"
            className="inline-flex items-center rounded-lg border border-slate-700 bg-slate-950 p-0.5 text-[11px]"
          >
            {sources.hasDriveEmbed && (
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'drive_embed'}
                data-testid="player-mode-drive-embed"
                onClick={() => {
                  setStreamError(null);
                  setDriveIframeLoaded(false);
                  setMode('drive_embed');
                }}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-semibold whitespace-nowrap transition-colors ${
                  mode === 'drive_embed'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Globe className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>Google Drive</span>
              </button>
            )}

            {sources.driveStreamUrl && !sources.isPlaceholderId && (
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'drive_stream'}
                data-testid="player-mode-drive-stream"
                onClick={() => {
                  setStreamError(null);
                  setMode('drive_stream');
                }}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-semibold whitespace-nowrap transition-colors ${
                  mode === 'drive_stream'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Play className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>Luồng HTML5</span>
              </button>
            )}

            <button
              type="button"
              role="tab"
              aria-selected={mode === 'direct_video'}
              data-testid="player-mode-direct-mp4"
              onClick={() => {
                setStreamError(null);
                if (sources.directVideoUrl) {
                  setMode('direct_video');
                } else {
                  fileInputRef.current?.click();
                }
              }}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-semibold whitespace-nowrap transition-colors ${
                mode === 'direct_video'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Upload className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>{localFileName ? 'MP4 cục bộ' : 'Mở MP4'}</span>
            </button>
          </div>

          {onOpenDriveBrowser && isGoogleConnected && (
            <button
              type="button"
              data-testid="btn-player-browse-drive"
              onClick={onOpenDriveBrowser}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-emerald-500/50 bg-emerald-950/60 px-2 text-[11px] font-medium whitespace-nowrap text-emerald-200 transition-colors hover:bg-emerald-900/70"
            >
              <FolderOpen className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>Chọn từ Drive</span>
            </button>
          )}

          <button
            type="button"
            data-testid="btn-toggle-drive-link-editor"
            onClick={() => {
              setShowLinkEditor((prev) => !prev);
              setLinkError(null);
            }}
            className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-medium whitespace-nowrap transition-colors ${
              showLinkEditor || sources.isPlaceholderId
                ? 'border-amber-500/60 bg-amber-950/60 text-amber-200 hover:bg-amber-900/60'
                : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
            }`}
          >
            <Link2 className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>Gắn link Drive</span>
          </button>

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
              aria-label={
                isExpanded ? 'Thu gọn khung chiếu' : 'Mở rộng khung chiếu'
              }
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
              onClick={onClose}
              data-testid="btn-close-inline-player"
              aria-label="Đóng khung xem video"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Inline Drive / MP4 Link Editor (opens automatically for placeholder IDs or on demand) */}
      {(showLinkEditor || sources.isPlaceholderId) && (
        <form
          onSubmit={(e) => void handleSaveCustomLink(e)}
          data-testid="drive-link-editor-bar"
          className="border-b border-slate-800 bg-slate-900/90 px-3.5 py-2.5"
        >
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <AlertTriangle
                className="h-4 w-4 shrink-0 text-amber-400"
                aria-hidden="true"
              />
              <input
                type="text"
                value={linkInput}
                onChange={(e) => setLinkInput(e.target.value)}
                data-testid="input-custom-drive-link"
                placeholder={
                  sources.isPlaceholderId
                    ? 'Tập này đang dùng mã mẫu — dán link Google Drive thật hoặc link .mp4 để phát ngay...'
                    : 'Dán link Google Drive (chia sẻ công khai) hoặc link MP4 trực tiếp...'
                }
                className="h-8 w-full min-w-0 rounded-md border border-slate-700 bg-slate-950 px-2.5 text-xs text-slate-100 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="submit"
                disabled={isSavingLink}
                data-testid="btn-save-custom-drive-link"
                className="inline-flex h-8 items-center gap-1 rounded-md bg-sky-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-sky-500 disabled:opacity-60"
              >
                {isSavingLink ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
                <span>Lưu &amp; Phát</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Chọn MP4</span>
              </button>
            </div>
          </div>
          {linkError && (
            <p className="mt-1.5 text-[11px] text-rose-400">{linkError}</p>
          )}
        </form>
      )}

      {/* Google Drive Auth Strip: Sign in with Google to stream private Drive files directly */}
      {!isGoogleConnected ? (
        <div
          data-testid="player-google-auth-bar"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/80 px-3.5 py-2 text-[11px] text-slate-300"
        >
          <span className="min-w-0 flex-1">
            Nếu video Google Drive đang để riêng tư hoặc yêu cầu đăng nhập, hãy kết nối tài khoản Google Drive để phát mượt trực tiếp bằng luồng HTML5.
          </span>
          <GoogleSignInButton
            onClick={() => void handlePlayerGoogleSignIn()}
            loading={signingInBusy}
            variant="dark"
            label="Sign in with Google"
            testId="btn-player-google-signin"
          />
        </div>
      ) : (
        <div
          data-testid="player-google-connected-bar"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-emerald-950/35 px-3.5 py-1.5 text-[11px] text-emerald-200"
        >
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
            <span>
              Đã kết nối Google Drive{connectedEmail ? ` (${connectedEmail})` : ''}
              {authStreamName ? ` · Tệp: ${authStreamName}` : ''}
            </span>
          </span>
        </div>
      )}

      {/* Main 16:9 Real Video Viewport */}
      <div
        className={`relative w-full bg-black ${
          compact ? 'aspect-video max-h-[320px]' : 'aspect-video max-h-[520px]'
        }`}
      >
        {sources.isPlaceholderId && mode !== 'direct_video' ? (
          <div
            data-testid="placeholder-drive-notice"
            className="flex h-full w-full flex-col items-center justify-center gap-3 px-6 text-center"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-300">
              <Film className="h-6 w-6" aria-hidden="true" />
            </div>
            <div className="max-w-md space-y-1">
              <h4 className="text-sm font-semibold text-slate-100">
                Tập này chưa gắn tệp Google Drive thật
              </h4>
              <p className="text-xs leading-relaxed text-slate-400">
                Mã hiện tại (<code className="font-mono text-amber-300">{effectiveDriveFileId}</code>) là mã mô phỏng từ quy trình tự động. Hãy dán link Google Drive thật (đã bật chia sẻ{' '}
                <strong className="text-slate-200">Ai có liên kết đều xem được</strong>) vào ô phía trên hoặc chọn tệp MP4 từ máy để phát video trực tiếp.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-sky-600 px-3 text-xs font-semibold text-white hover:bg-sky-500"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Mở tệp MP4 từ máy</span>
              </button>
            </div>
          </div>
        ) : mode === 'direct_video' && sources.directVideoUrl ? (
          <div className="relative flex h-full w-full items-center justify-center bg-black">
            <video
              key={`${sources.directVideoUrl}-${reloadNonce}`}
              src={sources.directVideoUrl}
              controls
              playsInline
              preload="metadata"
              data-testid="native-html5-video"
              className="h-full w-full object-contain"
              onError={() =>
                setStreamError(
                  'Không thể giải mã tệp video này. Kiểm tra định dạng MP4/WebM (H.264/AAC) hoặc thử tải lại.'
                )
              }
            />
            {localFileName && (
              <span className="pointer-events-none absolute top-3 left-3 rounded-md bg-slate-950/80 px-2.5 py-1 font-mono text-[10px] text-emerald-300">
                Tệp cục bộ: {localFileName}
              </span>
            )}
          </div>
        ) : mode === 'drive_stream' && (authStreamUrl || sources.driveStreamUrl) ? (
          <div className="relative flex h-full w-full items-center justify-center bg-black">
            {authStreamLoading ? (
              <div className="flex flex-col items-center justify-center gap-2 text-xs text-slate-300">
                <Loader2 className="h-6 w-6 animate-spin text-sky-400" />
                <span>Đang xác thực &amp; mở luồng phát từ Google Drive...</span>
              </div>
            ) : streamError ? (
              <div
                data-testid="drive-stream-fallback-notice"
                className="flex max-w-md flex-col items-center gap-3 px-6 text-center"
              >
                <AlertTriangle className="h-7 w-7 text-amber-400" />
                <p className="text-xs leading-relaxed text-slate-300">
                  {streamError}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {!isGoogleConnected && (
                    <GoogleSignInButton
                      onClick={() => void handlePlayerGoogleSignIn()}
                      loading={signingInBusy}
                      variant="dark"
                      label="Sign in with Google"
                      testId="btn-fallback-google-signin"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setStreamError(null);
                      setDriveIframeLoaded(false);
                      setMode('drive_embed');
                    }}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-sky-600 px-3 text-xs font-semibold text-white hover:bg-sky-500"
                  >
                    <Globe className="h-3.5 w-3.5" />
                    <span>Chuyển trình phát Google Drive</span>
                  </button>
                  <a
                    href={effectiveDriveUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 text-xs font-medium text-slate-200 hover:bg-slate-700"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Mở trên Drive</span>
                  </a>
                </div>
              </div>
            ) : (
              <video
                key={`${authStreamUrl ?? sources.driveStreamUrl}-${reloadNonce}`}
                src={authStreamUrl ?? sources.driveStreamUrl ?? undefined}
                controls
                playsInline
                preload="metadata"
                data-testid="drive-stream-html5-video"
                className="h-full w-full object-contain"
                onError={() =>
                  setStreamError(
                    isGoogleConnected
                      ? 'Không thể phát tệp này từ Google Drive. Kiểm tra quyền xem của tài khoản Google hoặc thử chọn tệp khác từ Drive.'
                      : 'Google Drive không cho phép tải luồng trực tiếp vì tệp đang ở chế độ riêng tư. Hãy nhấn "Sign in with Google" ở trên để phát trực tiếp từ Google Drive của bạn.'
                  )
                }
              />
            )}
          </div>
        ) : sources.driveEmbedUrl ? (
          <div className="relative h-full w-full">
            {!driveIframeLoaded && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/90 text-xs text-slate-300">
                <Loader2 className="h-6 w-6 animate-spin text-sky-400" />
                <span>Đang tải trình phát Google Drive...</span>
              </div>
            )}
            <iframe
              key={`${sources.driveEmbedUrl}-${reloadNonce}`}
              src={sources.driveEmbedUrl}
              title={`Trình phát Google Drive — ${video.title}`}
              data-testid="drive-embed-iframe"
              onLoad={() => setDriveIframeLoaded(true)}
              allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
              referrerPolicy="no-referrer-when-downgrade"
              className="h-full w-full border-0"
            />
          </div>
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 px-6 text-center text-xs text-slate-400">
            <Film className="h-6 w-6 text-slate-500" />
            <span>Chưa có nguồn video hợp lệ. Hãy dán link Google Drive hoặc chọn tệp MP4.</span>
          </div>
        )}
      </div>

      {/* Footer Strip: Playlist Prev/Next + Reload + External Drive Action */}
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
              Mã Drive: {effectiveDriveFileId}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setStreamError(null);
              setDriveIframeLoaded(false);
              setReloadNonce((n) => n + 1);
            }}
            title="Tải lại luồng phát"
            className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-800 bg-slate-900 px-2 text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <RefreshCw className="h-3 w-3" />
            <span>Tải lại</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-800 bg-slate-900 px-2 text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            {copiedLink ? (
              <>
                <Check className="h-3 w-3 text-emerald-400" />
                <span>Đã chép</span>
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" />
                <span>Chép link</span>
              </>
            )}
          </button>

          <a
            href={effectiveDriveUrl}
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
