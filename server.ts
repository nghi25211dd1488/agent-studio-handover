import fs from "node:fs";
import path from "node:path";
import express from "express";
import { createServer as createViteServer } from "vite";
import { Actions as actions } from "./server/src/actions";
import { appCtx, ensureProductionDatabaseReady } from "./server/src/db";
import {
  createBootstrapCache,
  createCompressionMiddleware,
  createDriveStreamTicketStore,
  handleCreateDriveStreamTicketRequest,
  handleDriveVideoStreamRequest,
  injectBootstrapScript,
} from "./server/src/infra";

const READ_ONLY_ACTIONS = new Set([
  "getStudio",
  "getBackendEngineMetrics",
  "getPromptRouterConfig",
  "simulatePromptRoute",
]);

async function startServer() {
  await ensureProductionDatabaseReady(actions as any);

  const bootstrapCache = createBootstrapCache(async () => {
    const [studio, metricsRes] = await Promise.all([
      (actions as Record<string, any>).getStudio.handler({}, appCtx),
      (actions as Record<string, any>).getBackendEngineMetrics
        .handler({ renderProfile: "turbo_parallel" }, appCtx)
        .catch(() => null),
    ]);
    return {
      studio,
      metrics: metricsRes?.metrics ?? null,
    };
  });

  // Pre-warm snapshot in RAM so the very first HTTP request responds in <5ms
  await bootstrapCache.getSnapshot();

  const app = express();
  app.disable("x-powered-by");
  app.use(createCompressionMiddleware());
  app.use(express.json({ limit: "2mb" }));

  // Fast ETag-enabled bootstrap endpoint (304 Not Modified on unchanged state)
  app.get("/api/bootstrap", async (req, res) => {
    try {
      const snap = await bootstrapCache.getSnapshot();
      res.setHeader("ETag", snap.etag);
      res.setHeader("Cache-Control", "no-cache");
      if (req.headers["if-none-match"] === snap.etag) {
        res.status(304).end();
        return;
      }
      res.json({ data: snap });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Lỗi tải bootstrap Studio.";
      res.status(500).json({ error: message });
    }
  });

  const driveTicketStore = createDriveStreamTicketStore();

  // Authenticated short-lived stream ticket exchange (Bearer token never placed in URLs)
  app.post("/api/drive/stream-ticket", (req, res) => {
    void handleCreateDriveStreamTicketRequest(req, res, driveTicketStore);
  });

  // SSRF-safe HTTP 206 Byte-Range Google Drive Video Stream proxy (authenticated or shared)
  app.get("/api/drive/stream", (req, res) => {
    void handleDriveVideoStreamRequest(req, res, driveTicketStore);
  });
  app.head("/api/drive/stream", (req, res) => {
    void handleDriveVideoStreamRequest(req, res, driveTicketStore);
  });

  // RPC endpoint preserving exact @hatch/space-sdk 15+3 action contract
  app.post("/api/actions/:actionName", async (req, res) => {
    const { actionName } = req.params;
    const isAllowedAction = Object.prototype.hasOwnProperty.call(
      actions,
      actionName
    );
    const actionDef = isAllowedAction
      ? (actions as Record<string, any>)[actionName]
      : undefined;

    if (!actionDef || typeof actionDef.handler !== "function") {
      res.status(404).json({ error: `Action "${actionName}" không tồn tại.` });
      return;
    }

    try {
      const input =
        req.body && typeof req.body === "object" && "input" in req.body
          ? req.body.input
          : req.body ?? {};

      // Fast path for getStudio reads via RAM snapshot cache
      if (actionName === "getStudio") {
        const snap = await bootstrapCache.getSnapshot();
        res.setHeader("ETag", snap.etag);
        res.json({ data: snap.studio });
        return;
      }

      const data = await actionDef.handler(input, appCtx);
      if (!READ_ONLY_ACTIONS.has(actionName)) {
        bootstrapCache.invalidate();
      }
      res.json({ data });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Lỗi thực thi action trên server.";
      res.status(400).json({ error: message });
    }
  });

  const distPath = path.resolve(process.cwd(), "dist");
  const distIndexPath = path.join(distPath, "index.html");
  const useBuiltBundle =
    process.env.USE_VITE_DEV !== "1" && fs.existsSync(distIndexPath);

  if (useBuiltBundle) {
    const rawHtmlTemplate = fs.readFileSync(distIndexPath, "utf-8");

    // Immutable long-term browser caching for content-hashed Vite bundles
    app.use(
      "/assets",
      express.static(path.join(distPath, "assets"), {
        immutable: true,
        maxAge: "365d",
        etag: true,
      })
    );
    app.use(
      express.static(distPath, {
        index: false,
        maxAge: "1h",
        etag: true,
      })
    );

    // SPA entry with inline SSR bootstrap snapshot (zero initial API round-trip)
    app.get("/{*splat}", async (_req, res) => {
      try {
        const snap = await bootstrapCache.getSnapshot();
        const html = injectBootstrapScript(rawHtmlTemplate, snap);
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache");
        res.setHeader("ETag", snap.etag);
        res.send(html);
      } catch {
        res.sendFile(distIndexPath);
      }
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: "custom",
    });
    app.use(vite.middlewares);

    app.get("/{*splat}", async (req, res, next) => {
      try {
        const rawTemplate = fs.readFileSync(
          path.resolve(process.cwd(), "client", "index.html"),
          "utf-8"
        );
        const transformed = await vite.transformIndexHtml(
          req.originalUrl,
          rawTemplate
        );
        const snap = await bootstrapCache.getSnapshot();
        const html = injectBootstrapScript(transformed, snap);
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache");
        res.send(html);
      } catch (err) {
        next(err);
      }
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, "0.0.0.0", () => {
    console.log(
      `Agent Studio server running at http://0.0.0.0:${port} (${useBuiltBundle ? "optimized-dist" : "vite-dev"})`
    );
  });
}

void startServer();
