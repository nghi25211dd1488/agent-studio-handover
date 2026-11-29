import { useCallback, useEffect, useState } from 'react';
import {
  Clock,
  Film,
  HardDrive,
  Loader2,
  RefreshCw,
  Search,
  Video,
} from 'lucide-react';
import {
  listGoogleDriveVideos,
  type GoogleDriveVideoFile,
} from '../utils/googleDriveAuth';
import { PopupModal } from './SlideDrawer';

interface DriveVideoBrowserModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetEpisodeLabel?: string;
  onSelectFile: (file: GoogleDriveVideoFile) => Promise<void> | void;
}

function formatFileSize(bytes: number | null): string {
  if (!bytes || bytes <= 0) return '—';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb.toFixed(1)} MB`;
}

function formatDuration(sec: number | null): string {
  if (!sec || sec <= 0) return '—';
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${mins}p ${String(rem).padStart(2, '0')}s`;
}

export function DriveVideoBrowserModal({
  isOpen,
  onClose,
  targetEpisodeLabel,
  onSelectFile,
}: DriveVideoBrowserModalProps) {
  const [query, setQuery] = useState('');
  const [files, setFiles] = useState<GoogleDriveVideoFile[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectingId, setSelectingId] = useState<string | null>(null);

  const loadFiles = useCallback(async (searchText: string) => {
    setLoading(true);
    setError(null);
    try {
      const results = await listGoogleDriveVideos(searchText);
      setFiles(results);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể tải danh sách video từ Google Drive.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      void loadFiles('');
    }
  }, [isOpen, loadFiles]);

  const handleSubmitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    void loadFiles(query);
  };

  const handlePick = async (file: GoogleDriveVideoFile) => {
    setSelectingId(file.id);
    setError(null);
    try {
      await onSelectFile(file);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể gắn tệp video này.'
      );
    } finally {
      setSelectingId(null);
    }
  };

  return (
    <PopupModal
      isOpen={isOpen}
      onClose={onClose}
      title="Chọn video từ Google Drive của bạn"
      subtitle={
        targetEpisodeLabel
          ? `Gắn & phát ngay cho ${targetEpisodeLabel}`
          : 'Danh sách tệp video gần nhất trong Google Drive (chỉ đọc)'
      }
      maxWidthClass="max-w-3xl"
      testId="drive-video-browser-modal"
    >
      <div className="space-y-4">
        <form
          onSubmit={handleSubmitSearch}
          className="flex flex-wrap items-center gap-2"
        >
          <div className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm tên tệp video trên Google Drive (vd: Ep 001, Roman, MP4)..."
              data-testid="input-drive-browser-search"
              className="h-9 w-full rounded-lg border border-slate-200 bg-white pr-3 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A5F] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-3.5 text-xs font-semibold text-white hover:bg-[#162d4b] disabled:opacity-50 dark:bg-sky-600 dark:hover:bg-sky-500"
          >
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Tìm trên Drive</span>
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadFiles(query)}
            aria-label="Làm mới danh sách Drive"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
          </button>
        </form>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-900/70 dark:bg-rose-950/50 dark:text-rose-200"
          >
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex h-48 flex-col items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Loader2 className="h-6 w-6 animate-spin text-[#1E3A5F] dark:text-sky-400" />
            <span>Đang tải danh sách video từ Google Drive...</span>
          </div>
        ) : files.length === 0 ? (
          <div className="flex h-44 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-200 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <Film className="h-6 w-6 text-slate-400" aria-hidden="true" />
            <p>Không tìm thấy tệp video nào khớp trên Google Drive.</p>
          </div>
        ) : (
          <div className="grid max-h-[55vh] grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2">
            {files.map((file) => {
              const isBusy = selectingId === file.id;
              return (
                <button
                  key={file.id}
                  type="button"
                  disabled={Boolean(selectingId)}
                  onClick={() => void handlePick(file)}
                  data-testid={`drive-file-option-${file.id}`}
                  className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left transition-colors hover:border-[#1E3A5F] hover:bg-sky-50/40 disabled:opacity-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-sky-500 dark:hover:bg-sky-950/30"
                >
                  <div className="flex h-14 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-900 text-slate-400">
                    {file.thumbnailLink ? (
                      <img
                        src={file.thumbnailLink}
                        alt=""
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Video className="h-5 w-5" aria-hidden="true" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {file.name}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <HardDrive className="h-3 w-3" aria-hidden="true" />
                        {formatFileSize(file.sizeBytes)}
                      </span>
                      {file.durationSec && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          {formatDuration(file.durationSec)}
                        </span>
                      )}
                    </div>
                    {isBusy && (
                      <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-sky-600 dark:text-sky-400">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        Đang gắn &amp; mở luồng phát...
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </PopupModal>
  );
}
