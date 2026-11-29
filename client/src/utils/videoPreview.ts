import {
  getEpisodeContentPillar,
  type ContentPillarKey,
} from '../data/studioData';
import type { VideoEntry } from '../types/studio';

export type VideoPreviewMode = 'studio_cinema' | 'drive_embed' | 'direct_video';

export interface EpisodeChapterCue {
  id: string;
  index: number;
  label: string;
  startSec: number;
  endSec: number;
  caption: string;
}

export interface PillarCinemaTheme {
  bgTop: string;
  bgBottom: string;
  glowPrimary: string;
  glowSecondary: string;
  accentHex: string;
  motif: 'hearth' | 'candle' | 'gaslamp' | 'river' | 'lighthouse' | 'silk' | 'workshop' | 'stars';
}

const DRIVE_ID_REGEX = /^[A-Za-z0-9_-]{8,128}$/;

/**
 * Safely extracts a Google Drive file ID from a raw file ID or standard Drive URL.
 * Returns null if the input does not contain a strictly valid alphanumeric/dash/underscore ID.
 */
export function extractGoogleDriveFileId(
  driveFileId?: string | null,
  driveUrl?: string | null
): string | null {
  const trimmedId = (driveFileId ?? '').trim();
  if (trimmedId && DRIVE_ID_REGEX.test(trimmedId)) {
    return trimmedId;
  }

  const rawUrl = (driveUrl ?? '').trim();
  if (!rawUrl) return null;

  try {
    const parsed = new URL(rawUrl);
    if (
      parsed.protocol !== 'https:' &&
      parsed.protocol !== 'http:'
    ) {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    if (!host.endsWith('google.com')) return null;

    // Matches /file/d/<FILE_ID>/view or /file/d/<FILE_ID>/preview
    const pathMatch = parsed.pathname.match(/\/file\/d\/([A-Za-z0-9_-]{8,128})/);
    if (pathMatch?.[1]) return pathMatch[1];

    // Matches ?id=<FILE_ID>
    const queryId = parsed.searchParams.get('id');
    if (queryId && DRIVE_ID_REGEX.test(queryId)) return queryId;
  } catch {
    return null;
  }

  return null;
}

/**
 * Builds a safe, embeddable Google Drive preview iframe URL for a validated file ID.
 */
export function buildDriveEmbedPreviewUrl(
  driveFileId?: string | null,
  driveUrl?: string | null
): string | null {
  const id = extractGoogleDriveFileId(driveFileId, driveUrl);
  if (!id) return null;
  return `https://drive.google.com/file/d/${encodeURIComponent(id)}/preview`;
}

/**
 * Checks whether a URL is a direct browser-playable video source (MP4/WebM/MOV/Ogg or local blob).
 */
export function isDirectPlayableVideoUrl(url?: string | null): boolean {
  const raw = (url ?? '').trim();
  if (!raw) return false;
  if (raw.startsWith('blob:')) return true;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    return /\.(mp4|webm|ogg|mov)(\?.*)?$/i.test(parsed.pathname);
  } catch {
    return false;
  }
}

/**
 * Resolves all available in-space playback sources and picks the safest default mode.
 * - Direct MP4/WebM/Blob URLs default to native HTML5 <video> ('direct_video').
 * - Real Drive files default to 'studio_cinema' (instant zero-latency interactive playback
 *   with chapters + ambient audio, guaranteed never to show Google Drive login errors)
 *   while providing 1-click switch to live embedded Google Drive iframe ('drive_embed').
 */
export function resolveInSpaceVideoSources(params: {
  driveFileId?: string | null;
  driveUrl?: string | null;
  localObjectUrl?: string | null;
}): {
  directVideoUrl: string | null;
  driveEmbedUrl: string | null;
  defaultMode: VideoPreviewMode;
  hasDriveEmbed: boolean;
} {
  const directVideoUrl =
    params.localObjectUrl && isDirectPlayableVideoUrl(params.localObjectUrl)
      ? params.localObjectUrl
      : isDirectPlayableVideoUrl(params.driveUrl)
        ? params.driveUrl!.trim()
        : null;

  const driveEmbedUrl = buildDriveEmbedPreviewUrl(
    params.driveFileId,
    params.driveUrl
  );

  const defaultMode: VideoPreviewMode = directVideoUrl
    ? 'direct_video'
    : 'studio_cinema';

  return {
    directVideoUrl,
    driveEmbedUrl,
    defaultMode,
    hasDriveEmbed: Boolean(driveEmbedUrl),
  };
}

const PILLAR_THEMES: Record<ContentPillarKey, PillarCinemaTheme> = {
  'roman-greece': {
    bgTop: '#111827',
    bgBottom: '#2b1b12',
    glowPrimary: '#f59e0b',
    glowSecondary: '#ea580c',
    accentHex: '#fbbf24',
    motif: 'hearth',
  },
  'medieval-europe': {
    bgTop: '#0f172a',
    bgBottom: '#1e1b2e',
    glowPrimary: '#d97706',
    glowSecondary: '#7c3aed',
    accentHex: '#f59e0b',
    motif: 'candle',
  },
  'victorian-19c': {
    bgTop: '#0c1524',
    bgBottom: '#1a2536',
    glowPrimary: '#fbbf24',
    glowSecondary: '#38bdf8',
    accentHex: '#fcd34d',
    motif: 'gaslamp',
  },
  'egypt-mesopotamia': {
    bgTop: '#121826',
    bgBottom: '#2d2214',
    glowPrimary: '#eab308',
    glowSecondary: '#0ea5e9',
    accentHex: '#facc15',
    motif: 'river',
  },
  'maritime-navigation': {
    bgTop: '#071324',
    bgBottom: '#0f2942',
    glowPrimary: '#38bdf8',
    glowSecondary: '#fde047',
    accentHex: '#7dd3fc',
    motif: 'lighthouse',
  },
  'east-asia-silk-road': {
    bgTop: '#191421',
    bgBottom: '#2e1d24',
    glowPrimary: '#fb7185',
    glowSecondary: '#f59e0b',
    accentHex: '#fda4af',
    motif: 'silk',
  },
  'crafts-artisans': {
    bgTop: '#14171c',
    bgBottom: '#26201a',
    glowPrimary: '#f97316',
    glowSecondary: '#94a3b8',
    accentHex: '#fdba74',
    motif: 'workshop',
  },
  'science-observatories': {
    bgTop: '#060c1d',
    bgBottom: '#172554',
    glowPrimary: '#818cf8',
    glowSecondary: '#38bdf8',
    accentHex: '#a5b4fc',
    motif: 'stars',
  },
};

export function getPillarCinemaTheme(
  episodeNumber: number,
  title: string
): PillarCinemaTheme {
  const pillar = getEpisodeContentPillar(episodeNumber, title);
  return PILLAR_THEMES[pillar.key];
}

/**
 * Generates 5 deterministic documentary chapters synced across the episode duration
 * so the Boss can scrub, jump by chapter, and verify pacing directly inside Agent Studio.
 */
export function buildEpisodeChapterTimeline(
  video: Pick<VideoEntry, 'episodeNumber' | 'title' | 'durationSec'>
): EpisodeChapterCue[] {
  const totalSec = Math.max(300, video.durationSec ?? 2000);
  const pillar = getEpisodeContentPillar(video.episodeNumber, video.title);
  const cleanTitle = video.title.replace(/^Ep\s*\d+\s*(EN|VI)\s*[—-]\s*/i, '').trim();

  const definitions: Array<{ label: string; ratioStart: number; ratioEnd: number; caption: string }> = [
    {
      label: '01 · Mở màn tĩnh lặng',
      ratioStart: 0,
      ratioEnd: 0.18,
      caption: `Settle in as evening falls over ${pillar.shortLabel} — exploring "${cleanTitle}" in a calm, unhurried rhythm.`,
    },
    {
      label: '02 · Nhịp sống thường nhật',
      ratioStart: 0.18,
      ratioEnd: 0.4,
      caption: 'Before sunrise, ordinary routines unfold step by step — measuring, preparing materials, and tending the quiet workspace.',
    },
    {
      label: '03 · Thủ công & Âm thanh nền',
      ratioStart: 0.4,
      ratioEnd: 0.64,
      caption: 'Gentle ambient textures blended at -17 LUFS support the steady voice narration with zero abrupt spikes.',
    },
    {
      label: '04 · Chiều muộn & Chi tiết sử liệu',
      ratioStart: 0.64,
      ratioEnd: 0.84,
      caption: 'Every historical detail follows verified pack outlines, keeping pace slow and predictable for restful listening.',
    },
    {
      label: '05 · Khép màn ru ngủ',
      ratioStart: 0.84,
      ratioEnd: 1,
      caption: 'As lanterns dim and tools rest in place, the narration gradually softens into the closing ambient bed.',
    },
  ];

  return definitions.map((d, idx) => ({
    id: `ch-${video.episodeNumber}-${idx + 1}`,
    index: idx + 1,
    label: d.label,
    startSec: Math.round(totalSec * d.ratioStart),
    endSec: Math.round(totalSec * d.ratioEnd),
    caption: d.caption,
  }));
}

export function findActiveChapter(
  chapters: readonly EpisodeChapterCue[],
  currentSec: number
): EpisodeChapterCue | null {
  if (chapters.length === 0) return null;
  for (const ch of chapters) {
    if (currentSec >= ch.startSec && currentSec < ch.endSec) {
      return ch;
    }
  }
  return chapters[chapters.length - 1] ?? null;
}

export function formatTimecodeMmSs(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
