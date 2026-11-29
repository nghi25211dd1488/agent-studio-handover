import { randomBytes } from "node:crypto";
import { Readable } from "node:stream";
import { brotliCompress, constants as zlibConstants, gzip } from "node:zlib";
import type { NextFunction, Request, Response } from "express";

export const DRIVE_STREAM_TICKET_REGEX = /^[a-f0-9]{64}$/;
export const BEARER_TOKEN_REGEX = /^Bearer\s+([A-Za-z0-9._~+/=-]{20,4096})$/;

export const DRIVE_FILE_ID_REGEX = /^[A-Za-z0-9_-]{8,128}$/;
export const BYTE_RANGE_HEADER_REGEX = /^bytes=\d*-\d*(,\s*\d*-\d*)*$/;

const COMPRESSIBLE_CONTENT_TYPE_REGEX =
  /^(text\/|application\/(javascript|json|xml|xhtml\+xml)|image\/svg\+xml)/i;

/**
 * Safely serializes arbitrary JSON data for inline `<script>` injection,
 * escaping characters that could prematurely close a script tag or break JS parsing.
 */
export function safeSerializeForScriptTag(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

/**
 * Injects an inline `window.__AGENT_STUDIO_BOOTSTRAP__` payload into HTML
 * so the browser hydrates live studio data on Frame 1 with zero initial API waterfall.
 */
export function injectBootstrapScript(html: string, payload: unknown): string {
  const serialized = safeSerializeForScriptTag(payload);
  const tag = `<script>window.__AGENT_STUDIO_BOOTSTRAP__=${serialized};</script>`;
  if (html.includes("</head>")) {
    return html.replace("</head>", `${tag}\n  </head>`);
  }
  if (html.includes("</body>")) {
    return html.replace("</body>", `${tag}\n  </body>`);
  }
  return `${html}\n${tag}`;
}

/**
 * Selects the highest-efficiency content encoding supported by the client.
 */
export function selectCompressionEncoding(
  acceptEncodingHeader: string | undefined
): "br" | "gzip" | null {
  if (!acceptEncodingHeader) return null;
  const lower = acceptEncodingHeader.toLowerCase();
  if (/\bbr\b/.test(lower)) return "br";
  if (/\bgzip\b/.test(lower)) return "gzip";
  return null;
}

function compressBuffer(
  buffer: Buffer,
  encoding: "br" | "gzip"
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    if (encoding === "br") {
      brotliCompress(
        buffer,
        {
          params: {
            [zlibConstants.BROTLI_PARAM_QUALITY]: 4,
          },
        },
        (err, out) => (err ? reject(err) : resolve(out))
      );
      return;
    }
    gzip(buffer, { level: 6 }, (err, out) =>
      err ? reject(err) : resolve(out)
    );
  });
}

/**
 * Lightweight zero-dependency Express Brotli/Gzip compression middleware
 * targeting text/HTML/JS/CSS/JSON/SVG payloads >= 512 bytes while leaving
 * binary/video streams untouched.
 */
export function createCompressionMiddleware() {
  return function compressionMiddleware(
    req: Request,
    res: Response,
    next: NextFunction
  ) {
    if (req.method === "HEAD" || req.path.startsWith("/api/drive/stream")) {
      next();
      return;
    }

    const encoding = selectCompressionEncoding(
      req.headers["accept-encoding"] as string | undefined
    );
    if (!encoding) {
      next();
      return;
    }

    const origEnd = res.end.bind(res);
    const origWrite = res.write.bind(res);
    const chunks: Buffer[] = [];
    let bypassed = false;

    const shouldBypass = (): boolean => {
      if (res.headersSent) return true;
      if (res.getHeader("Content-Encoding")) return true;
      const status = res.statusCode;
      if (status < 200 || status === 204 || status === 304) return true;
      const contentType = String(res.getHeader("Content-Type") ?? "");
      if (!contentType || !COMPRESSIBLE_CONTENT_TYPE_REGEX.test(contentType)) {
        return true;
      }
      return false;
    };

    res.write = ((chunk: unknown, ...rest: unknown[]) => {
      if (bypassed || shouldBypass()) {
        bypassed = true;
        return (origWrite as (...a: unknown[]) => boolean)(chunk, ...rest);
      }
      if (chunk != null) {
        const encodingArg =
          typeof rest[0] === "string"
            ? (rest[0] as BufferEncoding)
            : undefined;
        chunks.push(
          Buffer.isBuffer(chunk)
            ? chunk
            : Buffer.from(String(chunk), encodingArg)
        );
      }
      return true;
    }) as Response["write"];

    res.end = ((chunk?: unknown, ...rest: unknown[]) => {
      if (bypassed || shouldBypass()) {
        bypassed = true;
        return (origEnd as (...a: unknown[]) => Response)(chunk, ...rest);
      }

      if (chunk != null && typeof chunk !== "function") {
        const encodingArg =
          typeof rest[0] === "string"
            ? (rest[0] as BufferEncoding)
            : undefined;
        chunks.push(
          Buffer.isBuffer(chunk)
            ? chunk
            : Buffer.from(String(chunk), encodingArg)
        );
      }

      const raw = Buffer.concat(chunks);
      if (raw.length < 512) {
        return origEnd(raw);
      }

      void compressBuffer(raw, encoding)
        .then((compressed) => {
          res.removeHeader("Content-Length");
          res.setHeader("Content-Encoding", encoding);
          res.setHeader("Vary", "Accept-Encoding");
          res.setHeader("Content-Length", String(compressed.length));
          origEnd(compressed);
        })
        .catch(() => {
          origEnd(raw);
        });

      return res;
    }) as Response["end"];

    next();
  };
}

export interface StudioBootstrapSnapshot<TStudio = unknown, TMetrics = unknown> {
  revision: number;
  etag: string;
  generatedAt: string;
  studio: TStudio;
  metrics: TMetrics | null;
}

/**
 * Revision-stamped in-memory snapshot cache with ETag generation and
 * concurrent in-flight deduplication so `GET /`, `/api/bootstrap`, and
 * polling clients never recompute unchanged studio state.
 */
export function createBootstrapCache<TStudio, TMetrics>(
  loader: () => Promise<{ studio: TStudio; metrics: TMetrics | null }>
) {
  let revision = 1;
  let cached: StudioBootstrapSnapshot<TStudio, TMetrics> | null = null;
  let inflight: Promise<StudioBootstrapSnapshot<TStudio, TMetrics>> | null =
    null;

  return {
    invalidate() {
      revision += 1;
      cached = null;
      inflight = null;
    },
    getRevision() {
      return revision;
    },
    async getSnapshot(): Promise<StudioBootstrapSnapshot<TStudio, TMetrics>> {
      if (cached) return cached;
      if (inflight) return inflight;

      const capturedRevision = revision;
      inflight = loader()
        .then(({ studio, metrics }) => {
          const snap: StudioBootstrapSnapshot<TStudio, TMetrics> = {
            revision: capturedRevision,
            etag: `W/"studio-r${capturedRevision}"`,
            generatedAt: new Date().toISOString(),
            studio,
            metrics,
          };
          if (capturedRevision === revision) {
            cached = snap;
          }
          inflight = null;
          return snap;
        })
        .catch((err) => {
          inflight = null;
          throw err;
        });

      return inflight;
    },
  };
}

/**
 * Strictly validates a Google Drive file ID to prevent SSRF or URL injection.
 */
export function isValidDriveFileId(fileId: unknown): fileId is string {
  return typeof fileId === "string" && DRIVE_FILE_ID_REGEX.test(fileId.trim());
}

/**
 * Validates and sanitizes an incoming HTTP Range header for byte-range video streaming.
 */
export function sanitizeByteRangeHeader(rangeHeader: unknown): string | null {
  if (typeof rangeHeader !== "string") return null;
  const trimmed = rangeHeader.trim();
  if (!trimmed || trimmed.length > 64) return null;
  return BYTE_RANGE_HEADER_REGEX.test(trimmed) ? trimmed : null;
}

/**
 * Constructs a strictly allowlisted Google Drive direct-download URL for a validated file ID.
 */
export function buildAllowlistedDriveDownloadUrl(fileId: string): string {
  if (!isValidDriveFileId(fileId)) {
    throw new Error("Mã tệp Google Drive không hợp lệ.");
  }
  const cleanId = encodeURIComponent(fileId.trim());
  return `https://drive.usercontent.google.com/download?id=${cleanId}&export=download&confirm=t`;
}

export interface DriveStreamTicketEntry {
  fileId: string;
  accessToken: string;
  expiresAt: number;
}

export interface DriveStreamTicketStore {
  issue(fileId: string, accessToken: string, now?: number): string;
  resolve(ticket: string, fileId: string, now?: number): string | null;
  revokeAll(): void;
  size(): number;
}

/**
 * Ephemeral in-memory ticket store that binds a short-lived opaque hex ticket
 * to a specific Google Drive fileId so `<video src>` can stream private Drive
 * files with HTTP 206 byte-range seeking without ever putting OAuth tokens in URLs.
 */
export function createDriveStreamTicketStore(options?: {
  ttlMs?: number;
  maxEntries?: number;
}): DriveStreamTicketStore {
  const ttlMs = options?.ttlMs ?? 20 * 60 * 1000;
  const maxEntries = options?.maxEntries ?? 256;
  const map = new Map<string, DriveStreamTicketEntry>();

  const prune = (now: number) => {
    for (const [key, entry] of map.entries()) {
      if (entry.expiresAt <= now) {
        map.delete(key);
      }
    }
    while (map.size >= maxEntries) {
      const oldestKey = map.keys().next().value;
      if (!oldestKey) break;
      map.delete(oldestKey);
    }
  };

  return {
    issue(fileId: string, accessToken: string, now = Date.now()): string {
      if (!isValidDriveFileId(fileId)) {
        throw new Error("Mã tệp Google Drive không hợp lệ.");
      }
      if (!accessToken || accessToken.length < 20 || accessToken.length > 4096) {
        throw new Error("Mã xác thực Google Drive không hợp lệ.");
      }
      prune(now);
      const ticket = randomBytes(32).toString("hex");
      map.set(ticket, {
        fileId: fileId.trim(),
        accessToken,
        expiresAt: now + ttlMs,
      });
      return ticket;
    },
    resolve(ticket: string, fileId: string, now = Date.now()): string | null {
      if (!DRIVE_STREAM_TICKET_REGEX.test(ticket)) return null;
      const entry = map.get(ticket);
      if (!entry) return null;
      if (entry.expiresAt <= now) {
        map.delete(ticket);
        return null;
      }
      if (entry.fileId !== fileId.trim()) return null;
      return entry.accessToken;
    },
    revokeAll() {
      map.clear();
    },
    size() {
      return map.size;
    },
  };
}

export function extractBearerAccessToken(
  authHeader: string | undefined
): string | null {
  if (!authHeader || typeof authHeader !== "string") return null;
  const match = authHeader.trim().match(BEARER_TOKEN_REGEX);
  return match?.[1] ?? null;
}

/**
 * Exchanges a client-provided Google OAuth Bearer token (obtained via Firebase Auth)
 * for a short-lived, file-scoped stream ticket after verifying Drive read access.
 */
export async function handleCreateDriveStreamTicketRequest(
  req: Request,
  res: Response,
  ticketStore: DriveStreamTicketStore
): Promise<void> {
  const accessToken = extractBearerAccessToken(req.headers.authorization);
  if (!accessToken) {
    res.status(401).json({
      error: "Vui lòng đăng nhập Google Drive trước khi phát tệp riêng tư.",
      code: "DRIVE_AUTH_REQUIRED",
    });
    return;
  }

  const rawFileId =
    req.body && typeof req.body.fileId === "string" ? req.body.fileId.trim() : "";
  if (!isValidDriveFileId(rawFileId)) {
    res.status(400).json({
      error: "Mã tệp Google Drive không hợp lệ.",
      code: "INVALID_DRIVE_ID",
    });
    return;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);

  try {
    const metaUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(rawFileId)}?fields=id,name,mimeType,size,videoMediaMetadata&supportsAllDrives=true`;
    const metaRes = await fetch(metaUrl, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
      },
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (metaRes.status === 401 || metaRes.status === 403) {
      res.status(metaRes.status).json({
        error:
          "Phiên đăng nhập Google Drive đã hết hạn hoặc tài khoản không có quyền xem tệp này.",
        code: "DRIVE_PERMISSION_DENIED",
      });
      return;
    }

    if (metaRes.status === 404) {
      res.status(404).json({
        error:
          "Không tìm thấy tệp này trên Google Drive của tài khoản đã đăng nhập.",
        code: "DRIVE_FILE_NOT_FOUND",
      });
      return;
    }

    if (!metaRes.ok) {
      res.status(502).json({
        error: "Không thể xác minh tệp video trên Google Drive.",
        code: "DRIVE_METADATA_FAILED",
      });
      return;
    }

    const meta = (await metaRes.json()) as {
      id?: string;
      name?: string;
      mimeType?: string;
      size?: string;
      videoMediaMetadata?: { durationMillis?: string };
    };

    const ticket = ticketStore.issue(rawFileId, accessToken);
    const durationMs = Number(meta.videoMediaMetadata?.durationMillis ?? 0);
    const sizeBytes = Number(meta.size ?? 0);

    res.setHeader("Cache-Control", "no-store");
    res.json({
      ticket,
      streamUrl: `/api/drive/stream?fileId=${encodeURIComponent(rawFileId)}&ticket=${ticket}`,
      metadata: {
        id: meta.id ?? rawFileId,
        name: meta.name ?? null,
        mimeType: meta.mimeType ?? "video/mp4",
        sizeBytes: Number.isFinite(sizeBytes) && sizeBytes > 0 ? sizeBytes : null,
        durationSec:
          Number.isFinite(durationMs) && durationMs > 0
            ? Math.round(durationMs / 1000)
            : null,
      },
    });
  } catch (err) {
    clearTimeout(timeout);
    res.status(504).json({
      error:
        err instanceof Error && err.name === "AbortError"
          ? "Quá thời gian xác minh tệp Google Drive."
          : "Không thể kết nối tới Google Drive API.",
      code: "DRIVE_VERIFY_ERROR",
    });
  }
}

/**
 * Express route handler that streams Google Drive video files (both authenticated
 * private Drive files via short-lived stream ticket AND public/shared Drive links)
 * with HTTP 206 Partial Content byte-range support for instant `<video controls>` seeking.
 */
export async function handleDriveVideoStreamRequest(
  req: Request,
  res: Response,
  ticketStore?: DriveStreamTicketStore
): Promise<void> {
  const rawId = typeof req.query.fileId === "string" ? req.query.fileId.trim() : "";
  if (!isValidDriveFileId(rawId)) {
    res.status(400).json({
      error: "Mã tệp Google Drive không hợp lệ.",
      code: "INVALID_DRIVE_ID",
    });
    return;
  }

  const rawTicket =
    typeof req.query.ticket === "string" ? req.query.ticket.trim() : "";
  let authToken: string | null = extractBearerAccessToken(
    req.headers.authorization
  );
  if (!authToken && rawTicket && ticketStore) {
    authToken = ticketStore.resolve(rawTicket, rawId);
    if (!authToken) {
      res.status(401).json({
        error: "Phiên phát video đã hết hạn. Vui lòng tải lại luồng.",
        code: "INVALID_STREAM_TICKET",
      });
      return;
    }
  }

  const upstreamUrl = authToken
    ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(rawId)}?alt=media&supportsAllDrives=true`
    : buildAllowlistedDriveDownloadUrl(rawId);
  const rangeHeader = sanitizeByteRangeHeader(req.headers.range);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const upstreamHeaders: Record<string, string> = {
      "User-Agent": "AgentStudioVideoStreamer/1.0",
    };
    if (authToken) {
      upstreamHeaders.Authorization = `Bearer ${authToken}`;
    }
    if (rangeHeader) {
      upstreamHeaders.Range = rangeHeader;
    }

    const upstream = await fetch(upstreamUrl, {
      method: req.method === "HEAD" ? "HEAD" : "GET",
      headers: upstreamHeaders,
      redirect: "follow",
      signal: controller.signal,
    });
    clearTimeout(timeout);

    // Ensure final redirected URL still belongs strictly to Google's trusted download domains
    try {
      const finalHost = new URL(upstream.url).hostname.toLowerCase();
      const allowedHost =
        finalHost === "www.googleapis.com" ||
        finalHost === "drive.google.com" ||
        finalHost === "drive.usercontent.google.com" ||
        finalHost.endsWith(".googleusercontent.com");
      if (!allowedHost) {
        res.status(403).json({
          error: "Nguồn chuyển hướng không thuộc miền Google Drive hợp lệ.",
          code: "UNTRUSTED_REDIRECT",
        });
        return;
      }
    } catch {
      // Ignore URL parse error if upstream.url is absent in mock environments
    }

    const contentType = (upstream.headers.get("content-type") ?? "").toLowerCase();
    // Google Drive returns text/html or application/json when a file is private, deleted, or requires login
    if (
      !upstream.ok ||
      contentType.includes("text/html") ||
      contentType.includes("application/json")
    ) {
      res.status(upstream.status === 404 ? 404 : upstream.status === 401 ? 401 : 422).json({
        error: authToken
          ? "Không thể phát tệp này từ Google Drive. Hãy kiểm tra quyền truy cập tệp hoặc đăng nhập lại."
          : "Google Drive từ chối phát luồng trực tiếp (tệp có thể đang ở chế độ riêng tư). Hãy nhấn 'Sign in with Google' để phát video riêng tư từ tài khoản Drive của bạn.",
        code: "DRIVE_NOT_DIRECT_STREAMABLE",
        upstreamStatus: upstream.status,
      });
      return;
    }

    res.status(upstream.status === 206 ? 206 : 200);
    res.setHeader(
      "Content-Type",
      contentType.startsWith("video/") ? contentType : "video/mp4"
    );
    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Cache-Control", authToken ? "private, no-store" : "private, max-age=300");

    const contentLength = upstream.headers.get("content-length");
    if (contentLength) {
      res.setHeader("Content-Length", contentLength);
    }
    const contentRange = upstream.headers.get("content-range");
    if (contentRange) {
      res.setHeader("Content-Range", contentRange);
    }

    if (req.method === "HEAD" || !upstream.body) {
      res.end();
      return;
    }

    const nodeStream = Readable.fromWeb(upstream.body as any);
    req.on("close", () => {
      nodeStream.destroy();
    });
    nodeStream.on("error", () => {
      if (!res.headersSent) {
        res.status(502).end();
      } else {
        res.end();
      }
    });
    nodeStream.pipe(res);
  } catch (err) {
    clearTimeout(timeout);
    if (!res.headersSent) {
      res.status(504).json({
        error:
          err instanceof Error && err.name === "AbortError"
            ? "Quá thời gian kết nối tới Google Drive."
            : "Không thể kết nối luồng video từ Google Drive.",
        code: "DRIVE_STREAM_ERROR",
      });
    }
  }
}
