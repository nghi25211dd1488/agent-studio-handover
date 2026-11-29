import path from "node:path";
import express from "express";
import { createServer as createViteServer } from "vite";
import { Actions as actions } from "./server/src/actions";
import { appCtx, ensureProductionDatabaseReady } from "./server/src/db";

async function startServer() {
  await ensureProductionDatabaseReady(actions as any);

  const app = express();
  app.use(express.json({ limit: "2mb" }));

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
      const data = await actionDef.handler(input, appCtx);
      res.json({ data });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Lỗi thực thi action trên server.";
      res.status(400).json({ error: message });
    }
  });

  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("/{*splat}", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, "0.0.0.0", () => {
    console.log(`Agent Studio server running at http://0.0.0.0:${port}`);
  });
}

void startServer();
