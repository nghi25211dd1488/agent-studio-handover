import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../../firebase-applet-config.json';

export const SCOPES = ['https://www.googleapis.com/auth/drive.readonly'] as const;

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({ prompt: 'select_account' });

// Strictly in-memory OAuth access token cache (never written to localStorage/sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;
let cachedUser: User | null = null;

type AuthListener = (state: GoogleDriveAuthState) => void;
const listeners = new Set<AuthListener>();
let authWatcherStarted = false;

export interface GoogleDriveAuthState {
  user: User | null;
  accessToken: string | null;
  isSignedIn: boolean;
}

export interface GoogleDriveVideoFile {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number | null;
  durationSec: number | null;
  modifiedTime: string | null;
  thumbnailLink: string | null;
  webViewLink: string;
}

export interface AuthenticatedDriveStreamResult {
  streamUrl: string;
  metadata: {
    id: string;
    name: string | null;
    mimeType: string;
    sizeBytes: number | null;
    durationSec: number | null;
  };
}

function getCurrentAuthState(): GoogleDriveAuthState {
  return {
    user: cachedUser,
    accessToken: cachedAccessToken,
    isSignedIn: Boolean(cachedUser && cachedAccessToken),
  };
}

function emitAuthState(): void {
  const snapshot = getCurrentAuthState();
  for (const listener of listeners) {
    listener(snapshot);
  }
}

function ensureAuthWatcher(): void {
  if (authWatcherStarted) return;
  authWatcherStarted = true;
  onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      cachedUser = user;
      if (!cachedAccessToken && !isSigningIn) {
        cachedAccessToken = null;
      }
    } else {
      cachedUser = null;
      cachedAccessToken = null;
    }
    emitAuthState();
  });
}

/**
 * Subscribe to Google Drive authentication state changes and immediately receive
 * the current in-memory auth snapshot.
 */
export function subscribeGoogleDriveAuth(listener: AuthListener): () => void {
  ensureAuthWatcher();
  listeners.add(listener);
  listener(getCurrentAuthState());
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Compatibility helper matching the workspace-integration auth pattern.
 */
export function initAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
): () => void {
  return subscribeGoogleDriveAuth((state) => {
    if (state.user && state.accessToken) {
      onAuthSuccess?.(state.user, state.accessToken);
    } else {
      onAuthFailure?.();
    }
  });
}

/**
 * Signs in with Google via Firebase Auth popup (must be invoked from a click handler)
 * and caches the Google Drive readonly OAuth access token strictly in memory.
 */
export async function googleSignIn(): Promise<{
  user: User;
  accessToken: string;
}> {
  ensureAuthWatcher();
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error(
        'Không nhận được mã truy cập Google Drive từ phiên đăng nhập.'
      );
    }
    cachedUser = result.user;
    cachedAccessToken = credential.accessToken;
    emitAuthState();
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export function getAccessToken(): string | null {
  return cachedAccessToken;
}

export function getAuthSnapshot(): GoogleDriveAuthState {
  ensureAuthWatcher();
  return getCurrentAuthState();
}

export async function logoutGoogleDrive(): Promise<void> {
  await auth.signOut();
  cachedUser = null;
  cachedAccessToken = null;
  emitAuthState();
}

/**
 * Lists real video files from the signed-in user's Google Drive using the
 * Drive v3 REST API with the in-memory OAuth access token.
 */
export async function listGoogleDriveVideos(
  searchQuery = ''
): Promise<GoogleDriveVideoFile[]> {
  const token = cachedAccessToken;
  if (!token) {
    throw new Error('Vui lòng đăng nhập Google Drive trước khi duyệt video.');
  }

  const trimmed = searchQuery.trim().replace(/['\\]/g, '');
  const queryParts = ["mimeType contains 'video/'", 'trashed = false'];
  if (trimmed) {
    queryParts.push(`name contains '${trimmed}'`);
  }

  const params = new URLSearchParams({
    q: queryParts.join(' and '),
    fields:
      'files(id,name,mimeType,size,modifiedTime,thumbnailLink,webViewLink,videoMediaMetadata)',
    orderBy: 'modifiedTime desc',
    pageSize: '24',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
    }
  );

  if (res.status === 401) {
    cachedAccessToken = null;
    emitAuthState();
    throw new Error(
      'Phiên đăng nhập Google Drive đã hết hạn. Vui lòng đăng nhập lại.'
    );
  }

  if (!res.ok) {
    throw new Error(`Không thể tải danh sách video từ Google Drive (HTTP ${res.status}).`);
  }

  const json = (await res.json()) as {
    files?: Array<{
      id: string;
      name: string;
      mimeType: string;
      size?: string;
      modifiedTime?: string;
      thumbnailLink?: string;
      webViewLink?: string;
      videoMediaMetadata?: { durationMillis?: string };
    }>;
  };

  return (json.files ?? []).map((f) => {
    const sizeNum = Number(f.size ?? 0);
    const durMs = Number(f.videoMediaMetadata?.durationMillis ?? 0);
    return {
      id: f.id,
      name: f.name,
      mimeType: f.mimeType,
      sizeBytes: Number.isFinite(sizeNum) && sizeNum > 0 ? sizeNum : null,
      durationSec:
        Number.isFinite(durMs) && durMs > 0 ? Math.round(durMs / 1000) : null,
      modifiedTime: f.modifiedTime ?? null,
      thumbnailLink: f.thumbnailLink ?? null,
      webViewLink:
        f.webViewLink || `https://drive.google.com/file/d/${f.id}/view`,
    };
  });
}

/**
 * Exchanges the in-memory Google Drive OAuth token (sent via Authorization Bearer header)
 * for a short-lived, file-scoped stream URL supporting HTTP 206 byte-range seeking
 * inside native HTML5 `<video controls>`.
 */
export async function requestAuthenticatedDriveStreamUrl(
  fileId: string
): Promise<AuthenticatedDriveStreamResult> {
  const token = cachedAccessToken;
  if (!token) {
    throw new Error('Vui lòng đăng nhập Google Drive để phát video riêng tư.');
  }

  const res = await fetch('/api/drive/stream-ticket', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ fileId }),
  });

  const payload = (await res.json().catch(() => ({}))) as {
    streamUrl?: string;
    metadata?: AuthenticatedDriveStreamResult['metadata'];
    error?: string;
  };

  if (res.status === 401) {
    cachedAccessToken = null;
    emitAuthState();
    throw new Error(
      payload.error ||
        'Phiên Google Drive đã hết hạn. Vui lòng đăng nhập lại bằng Google.'
    );
  }

  if (!res.ok || !payload.streamUrl || !payload.metadata) {
    throw new Error(
      payload.error ||
        'Không thể mở luồng phát video từ Google Drive cho tệp này.'
    );
  }

  return {
    streamUrl: payload.streamUrl,
    metadata: payload.metadata,
  };
}
