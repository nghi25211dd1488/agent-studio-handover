import fs from "node:fs";
import path from "node:path";
import * as schema from "./schema";
import { DEFAULT_AGENT_PROMPT_PROFILES } from "./promptRouter";

type Row = Record<string, any>;

const tableStores = new Map<any, Row[]>();
const autoIncrements = new Map<any, number>();
const colObjToJsKey = new Map<any, string>();
const tableSqlNameToJsKey = new Map<any, Map<string, string>>();

const TIMESTAMP_KEYS = new Set<string>([
  "createdAt",
  "updatedAt",
  "resolvedAt",
  "answeredAt",
  "completedAt",
  "lastVerifiedAt",
  "expiresAt",
]);

function normalizeRowValues(row: Row): Row {
  const out: Row = { ...row };
  for (const key of TIMESTAMP_KEYS) {
    if (key in out && out[key] !== null && out[key] !== undefined) {
      if (!(out[key] instanceof Date)) {
        const d = new Date(out[key]);
        out[key] = Number.isNaN(d.getTime()) ? new Date() : d;
      }
    }
  }
  return out;
}

const TABLE_DEFAULTS = new Map<any, () => Row>([
  [
    schema.jobs,
    () => ({
      detail: "",
      progressDone: null,
      progressTotal: null,
      progressLabel: null,
      sortOrder: 0,
      episodeNumber: null,
      language: "vi",
      parentJobId: null,
      revisionCount: 0,
      activeQuestionId: null,
      artifacts: "[]",
      qaReport: null,
      handoffMeta: null,
      previewContent: null,
      previewChapterTitle: null,
      characterCount: null,
      previewDurationSec: null,
      voiceMeta: null,
      selfChecks: null,
      nextRoleKey: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    }),
  ],
  [
    schema.dispatches,
    () => ({
      title: "",
      note: "",
      roleKey: "bien-kich",
      nextRoleKey: null,
      priority: "normal",
      createdAt: new Date(),
    }),
  ],
  [
    schema.approvals,
    () => ({
      summary: "",
      suggestedNextBrief: "",
      artifactIds: "[]",
      status: "pending",
      revisionNote: null,
      needsPush: true,
      createdAt: new Date(),
      resolvedAt: null,
    }),
  ],
  [
    schema.questions,
    () => ({
      quickOptions: "[]",
      status: "open",
      bossReply: null,
      resumeContext: null,
      needsPush: true,
      createdAt: new Date(),
      answeredAt: null,
    }),
  ],
  [
    schema.presences,
    () => ({
      seatStatus: "idle",
      locked: false,
      lockReason: null,
      location: "desk",
      activeJobId: null,
      bubbleText: "",
      updatedAt: new Date(),
    }),
  ],
  [
    schema.resources,
    () => ({
      quotaSummary: "",
      healthStatus: "healthy",
      lastVerifiedAt: null,
      expiresAt: null,
      warningNote: null,
      commercialAllowed: false,
      allowedForFinalOutput: false,
      vaultSecretRef: null,
      neonQuota: null,
    }),
  ],
  [
    schema.jobMessages,
    () => ({
      sender: "boss",
      roleKey: null,
      body: "",
      status: "open",
      createdAt: new Date(),
      answeredAt: null,
    }),
  ],
  [
    schema.videos,
    () => ({
      durationSec: null,
      sizeBytes: null,
      loudnessLufs: null,
      completedAt: null,
      jobId: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    }),
  ],
  [
    schema.agentPromptProfiles,
    () => ({
      version: 1,
      routingStrategy: "fixed_handoff",
      jevConfidenceThreshold: 0.85,
      maxAutoRevisions: 1,
      maxRetries: 2,
      temperatureHint: 0.3,
      strictQaLocked: true,
      updatedAt: new Date(),
    }),
  ],
]);

const TABLES_WITH_AUTO_ID = new Set<any>([
  schema.jobs,
  schema.dispatches,
  schema.approvals,
  schema.questions,
  schema.jobMessages,
  schema.videos,
]);

for (const table of Object.values(schema)) {
  if (!table || typeof table !== "object") continue;
  tableStores.set(table, []);
  autoIncrements.set(table, 1);
  const sqlMap = new Map<string, string>();
  for (const [jsKey, col] of Object.entries(table)) {
    if (
      col &&
      typeof col === "object" &&
      "name" in col &&
      typeof (col as any).name === "string"
    ) {
      colObjToJsKey.set(col, jsKey);
      sqlMap.set((col as any).name, jsKey);
    }
  }
  tableSqlNameToJsKey.set(table, sqlMap);
}

function collectChunks(node: any, out: any[] = []): any[] {
  if (node === null || node === undefined) return out;
  if (Array.isArray(node)) {
    for (const item of node) collectChunks(item, out);
    return out;
  }
  if (typeof node === "object" && Array.isArray(node.queryChunks)) {
    for (const item of node.queryChunks) collectChunks(item, out);
    return out;
  }
  out.push(node);
  return out;
}

function resolveJsKey(table: any, colChunk: any): string | null {
  if (!colChunk || typeof colChunk !== "object") return null;
  const direct = colObjToJsKey.get(colChunk);
  if (direct) return direct;
  if (typeof colChunk.name === "string") {
    const sqlMap = tableSqlNameToJsKey.get(table);
    if (sqlMap?.has(colChunk.name)) {
      return sqlMap.get(colChunk.name)!;
    }
  }
  return null;
}

function buildWherePredicate(table: any, cond: any): (row: Row) => boolean {
  if (!cond) return () => true;
  const chunks = collectChunks(cond);
  const pairs: Array<{ key: string; value: any }> = [];
  let currentKey: string | null = null;

  for (const chunk of chunks) {
    const resolvedKey = resolveJsKey(table, chunk);
    if (resolvedKey) {
      currentKey = resolvedKey;
      continue;
    }
    if (!currentKey) continue;

    if (
      chunk &&
      typeof chunk === "object" &&
      "value" in chunk &&
      !Array.isArray(chunk.value)
    ) {
      pairs.push({ key: currentKey, value: chunk.value });
      currentKey = null;
    } else if (
      typeof chunk === "string" ||
      typeof chunk === "number" ||
      typeof chunk === "boolean"
    ) {
      pairs.push({ key: currentKey, value: chunk });
      currentKey = null;
    }
  }

  if (pairs.length === 0) {
    return () => true;
  }
  return (row: Row) => pairs.every((p) => row[p.key] === p.value);
}

function buildOrderComparator(
  table: any,
  orderExprs: any[]
): (a: Row, b: Row) => number {
  const specs: { key: string; dir: "asc" | "desc" }[] = [];
  for (const expr of orderExprs) {
    const chunks = collectChunks(expr);
    let key: string | null = null;
    let dir: "asc" | "desc" = "asc";
    for (const chunk of chunks) {
      if (!key) {
        const k = resolveJsKey(table, chunk);
        if (k) key = k;
      }
      if (chunk && typeof chunk === "object" && Array.isArray(chunk.value)) {
        const joined = chunk.value.join(" ").toLowerCase();
        if (joined.includes("desc")) dir = "desc";
      }
    }
    if (key) specs.push({ key, dir });
  }

  return (a: Row, b: Row) => {
    for (const { key, dir } of specs) {
      const rawA = a[key];
      const rawB = b[key];
      const va = rawA instanceof Date ? rawA.getTime() : rawA;
      const vb = rawB instanceof Date ? rawB.getTime() : rawB;
      if (va === vb) continue;
      if (va === null || va === undefined) return dir === "asc" ? -1 : 1;
      if (vb === null || vb === undefined) return dir === "asc" ? 1 : -1;
      const cmp = va < vb ? -1 : 1;
      return dir === "asc" ? cmp : -cmp;
    }
    return 0;
  };
}

class SelectQueryBuilder implements PromiseLike<Row[]> {
  private table: any = null;
  private whereCond: any = null;
  private orderExprs: any[] = [];
  private limitCount: number | null = null;

  from(table: any): this {
    this.table = table;
    return this;
  }

  where(cond: any): this {
    this.whereCond = cond;
    return this;
  }

  orderBy(...exprs: any[]): this {
    this.orderExprs.push(...exprs);
    return this;
  }

  limit(n: number): this {
    this.limitCount = n;
    return this;
  }

  private execute(): Row[] {
    const rows = tableStores.get(this.table) ?? [];
    const pred = buildWherePredicate(this.table, this.whereCond);
    let result = rows.filter(pred).map((r) => ({ ...r }));
    if (this.orderExprs.length > 0) {
      result.sort(buildOrderComparator(this.table, this.orderExprs));
    }
    if (this.limitCount !== null) {
      result = result.slice(0, this.limitCount);
    }
    return result;
  }

  then<TResult1 = Row[], TResult2 = never>(
    onfulfilled?: ((value: Row[]) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve(this.execute()).then(onfulfilled, onrejected);
  }
}

class InsertQueryBuilder implements PromiseLike<Row[]> {
  private rowsToInsert: Row[] = [];
  private executed = false;
  private insertedRows: Row[] = [];

  constructor(private table: any) {}

  values(valOrVals: Row | Row[]): this {
    this.rowsToInsert = Array.isArray(valOrVals) ? valOrVals : [valOrVals];
    return this;
  }

  returning(): this {
    return this;
  }

  private execute(): Row[] {
    if (this.executed) return this.insertedRows;
    this.executed = true;
    const store = tableStores.get(this.table) ?? [];
    const defaultFn = TABLE_DEFAULTS.get(this.table);
    const hasAutoId = TABLES_WITH_AUTO_ID.has(this.table);

    for (const raw of this.rowsToInsert) {
      const defaults = defaultFn ? defaultFn() : {};
      const cleanRaw: Row = {};
      for (const [k, v] of Object.entries(raw)) {
        if (v !== undefined) cleanRaw[k] = v;
      }
      const record = normalizeRowValues({ ...defaults, ...cleanRaw });
      if (hasAutoId) {
        const nextId = autoIncrements.get(this.table) ?? 1;
        if (typeof record.id === "number") {
          if (record.id >= nextId) {
            autoIncrements.set(this.table, record.id + 1);
          }
        } else {
          record.id = nextId;
          autoIncrements.set(this.table, nextId + 1);
        }
      }
      store.push(record);
      this.insertedRows.push({ ...record });
    }
    tableStores.set(this.table, store);
    return this.insertedRows;
  }

  then<TResult1 = Row[], TResult2 = never>(
    onfulfilled?: ((value: Row[]) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve(this.execute()).then(onfulfilled, onrejected);
  }
}

class UpdateQueryBuilder implements PromiseLike<Row[]> {
  private patchData: Row = {};
  private whereCond: any = null;
  private executed = false;
  private updatedRows: Row[] = [];

  constructor(private table: any) {}

  set(patch: Row): this {
    this.patchData = patch;
    return this;
  }

  where(cond: any): this {
    this.whereCond = cond;
    return this;
  }

  returning(): this {
    return this;
  }

  private execute(): Row[] {
    if (this.executed) return this.updatedRows;
    this.executed = true;
    const store = tableStores.get(this.table) ?? [];
    const pred = buildWherePredicate(this.table, this.whereCond);
    const cleanPatch: Row = {};
    for (const [k, v] of Object.entries(this.patchData)) {
      if (v !== undefined) cleanPatch[k] = v;
    }
    const normalizedPatch = normalizeRowValues(cleanPatch);

    for (const row of store) {
      if (pred(row)) {
        Object.assign(row, normalizedPatch);
        this.updatedRows.push({ ...row });
      }
    }
    return this.updatedRows;
  }

  then<TResult1 = Row[], TResult2 = never>(
    onfulfilled?: ((value: Row[]) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve(this.execute()).then(onfulfilled, onrejected);
  }
}

class DeleteQueryBuilder implements PromiseLike<Row[]> {
  private whereCond: any = null;
  private executed = false;
  private deletedRows: Row[] = [];

  constructor(private table: any) {}

  where(cond: any): this {
    this.whereCond = cond;
    return this;
  }

  private execute(): Row[] {
    if (this.executed) return this.deletedRows;
    this.executed = true;
    const store = tableStores.get(this.table) ?? [];
    const pred = buildWherePredicate(this.table, this.whereCond);
    const remaining: Row[] = [];
    for (const row of store) {
      if (pred(row)) {
        this.deletedRows.push({ ...row });
      } else {
        remaining.push(row);
      }
    }
    tableStores.set(this.table, remaining);
    return this.deletedRows;
  }

  then<TResult1 = Row[], TResult2 = never>(
    onfulfilled?: ((value: Row[]) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve(this.execute()).then(onfulfilled, onrejected);
  }
}

export const studioDb = {
  select(_fields?: any) {
    return new SelectQueryBuilder();
  },
  insert(table: any) {
    return new InsertQueryBuilder(table);
  },
  update(table: any) {
    return new UpdateQueryBuilder(table);
  },
  delete(table: any) {
    return new DeleteQueryBuilder(table);
  },
  async batch(queries: PromiseLike<any>[]) {
    return Promise.all(queries);
  },
};

export const appCtx = {
  db: <TSchema = any>() => studioDb as any,
  invalidateQueries: () => {},
  schema,
  user: { id: "studio-boss", name: "Chủ Studio" },
};

let initialized = false;

/**
 * Seeds the full production state:
 * - Runs actions.getStudio once to seed the initial milestone jobs, 9 seat presences,
 *   pending approval, and 11 AI resources.
 * - Parses drizzle/0012_replace_board_with_100_pack_en_jobs.sql to append the 100 pack EN episodes,
 *   applies migration 0018 (even queued episodes >= 6 assigned to bien-kich-2 + parallel production lanes active),
 *   applies migration 0015 (Video Vault seeded with completed videos),
 *   and seeds Jev coordinator rulings in job_messages.
 */
export async function ensureProductionDatabaseReady(
  actionsModule: Record<string, { handler: (input: any, ctx: any) => Promise<any> }>
): Promise<void> {
  if (initialized) return;
  initialized = true;

  await actionsModule.getStudio.handler({}, appCtx);

  const existingJobs = await studioDb.select().from(schema.jobs);
  const existingSlugs = new Set(existingJobs.map((j) => j.slug));

  const sqlPath = path.resolve(
    process.cwd(),
    "drizzle/0012_replace_board_with_100_pack_en_jobs.sql"
  );

  if (fs.existsSync(sqlPath)) {
    const sqlContent = fs.readFileSync(sqlPath, "utf8");
    const insertRegex =
      /INSERT INTO jobs \(slug, title, role_key, status, detail, episode_number, language, next_role_key, sort_order, artifacts, created_at, updated_at\) VALUES \('([^']+)', '((?:[^']|'')*)', '([^']+)', '([^']+)', '((?:[^']|'')*)', (\d+), '([^']+)', '([^']+)', (\d+), '([^']+)'/g;

    let match: RegExpExecArray | null;
    const baseTs = 1795905000000;
    const packJobs: Row[] = [];

    while ((match = insertRegex.exec(sqlContent)) !== null) {
      const slug = match[1];
      if (existingSlugs.has(slug)) continue;

      const title = match[2].replace(/''/g, "'");
      let roleKey = match[3];
      let status = match[4];
      const detail = match[5].replace(/''/g, "'");
      const episodeNumber = Number(match[6]);
      const language = match[7];
      let nextRoleKey = match[8];
      const sortOrder = Number(match[9]) + 10;
      const artifacts = match[10];

      // Migration 0018: parallel production lanes & second scriptwriter seat
      let progressLabel: string | null = null;
      let progressDone: number | null = null;
      let progressTotal: number | null = null;
      let characterCount: number | null = null;
      let previewChapterTitle: string | null = null;
      let previewContent: string | null = null;
      let voiceMeta: string | null = null;

      if (episodeNumber === 3) {
        roleKey = "san-xuat-2";
        nextRoleKey = "kiem-chung";
        status = "running";
        progressLabel = "đoạn thu âm";
        progressDone = 82;
        progressTotal = 140;
        characterCount = 28400;
        previewChapterTitle = "Ep 003 EN — Roman Public Baths (Làn Sản xuất 2)";
        previewContent =
          "82/140 đoạn voice-over George (eleven_v4) đã khớp nhịp thở ru ngủ, đang ghép ambient nước ấm hệ thống hypocaust.";
        voiceMeta = "George (JBFqnCBsd6RMkjVDRZzb) · eleven_v4 · -17.1 LUFS";
      } else if (episodeNumber === 4) {
        roleKey = "san-xuat-3";
        nextRoleKey = "kiem-chung";
        status = "running";
        progressLabel = "cảnh dựng";
        progressDone = 112;
        progressTotal = 140;
        characterCount = 29100;
        previewChapterTitle = "Ep 004 EN — Roman Olive Oil Press in Campania (Làn Sản xuất 3)";
        previewContent =
          "Đang dựng hình trên Docker XL riêng (làn 3): ghép visual loop Campania Olive Press + nhạc nền ambient ngay từ giây 0.";
        voiceMeta = "George (JBFqnCBsd6RMkjVDRZzb) · eleven_v4 · -17.0 LUFS";
      } else if (episodeNumber === 5) {
        roleKey = "kiem-duyet";
        nextRoleKey = "san-xuat";
        status = "running";
        progressLabel = "chương soát";
        progressDone = 13;
        progressTotal = 15;
        characterCount = 27850;
        previewChapterTitle = "Ep 005 EN — Roman Fullonica (Kiểm duyệt DeepSeek V4.1 Flash)";
        previewContent =
          "DeepSeek V4.1 Flash (xhigh) đã kiểm duyệt 13/15 chương Fullonica — 0 cờ lịch sử, nhịp đọc êm, đủ ~4.650 từ.";
      } else if (episodeNumber === 6) {
        roleKey = "bien-kich-2";
        nextRoleKey = "kiem-duyet";
        status = "running";
        progressLabel = "chương";
        progressDone = 11;
        progressTotal = 15;
        characterCount = 21400;
        previewChapterTitle = "Ep 006 EN — Ancient Greek Potter in Athens (Biên kịch 2 — Sol)";
        previewContent =
          "Biên kịch 2 (Sol 6.1 Xhigh) đang viết chương 11/15: Lò nung gốm Kerameikos tại Athens ban đêm.";
      } else if (episodeNumber > 6 && episodeNumber % 2 === 0) {
        roleKey = "bien-kich-2";
        nextRoleKey = "kiem-duyet";
      }

      packJobs.push({
        slug,
        title,
        roleKey,
        status,
        detail,
        episodeNumber,
        language,
        nextRoleKey,
        sortOrder,
        artifacts,
        progressLabel,
        progressDone,
        progressTotal,
        characterCount,
        previewChapterTitle,
        previewContent,
        voiceMeta,
        createdAt: new Date(baseTs + episodeNumber * 1000),
        updatedAt: new Date(baseTs + episodeNumber * 1000),
      });
    }

    if (packJobs.length > 0) {
      await studioDb.insert(schema.jobs).values(packJobs);
    }
  }

  // Enrich the initial jobs with rich preview text & Jev rulings
  const allJobs = await studioDb.select().from(schema.jobs);
  const doneJobs = allJobs.filter(
    (j) => j.status === "done" && j.slug !== "ep2-vi-script"
  );
  // Seed historical revision outcomes on completed episodes without pending approvals:
  // 3 episodes cleanly resolved within the 1-round auto-revision limit,
  // 1 episode escalated for manual Boss intervention after round 1.
  for (let i = 0; i < Math.min(4, doneJobs.length); i += 1) {
    const doneJob = doneJobs[i]!;
    if ((doneJob.revisionCount ?? 0) === 0) {
      await studioDb
        .update(schema.jobs)
        .set({ revisionCount: i < 3 ? 1 : 2 })
        .where({ queryChunks: [schema.jobs.id, { value: doneJob.id }] });
    }
  }

  const ep2ViJob = allJobs.find((j) => j.slug === "ep2-vi-script");
  const ep1ViJob = allJobs.find((j) => j.slug === "ep1-vi-produce");
  const ep2En = allJobs.find((j) => j.slug === "ep-002-en");
  const ep3 = allJobs.find((j) => j.slug === "ep-003-en");
  const ep4 = allJobs.find((j) => j.slug === "ep-004-en");
  const ep5 = allJobs.find((j) => j.slug === "ep-005-en");
  const ep6 = allJobs.find((j) => j.slug === "ep-006-en");

  if (ep2En) {
    await studioDb
      .update(schema.presences)
      .set({
        seatStatus: "working",
        activeJobId: ep2En.id,
        bubbleText:
          "Sol 6.1 Xhigh đang viết Ep 002 EN — Ancient Roman Road Building (Kịch bản Tập 2 VI chờ duyệt)",
      })
      .where({ queryChunks: [schema.presences.roleKey, { value: "bien-kich" }] });
  }

  if (ep2ViJob) {
    await studioDb
      .update(schema.jobs)
      .set({
        status: "waiting_user",
        nextRoleKey: "kiem-duyet",
        characterCount: 31240,
        previewChapterTitle: "Tập 2 VI — Người giặt đồ ở Pompeii (Chương 1–20 hoàn chỉnh)",
        previewContent:
          "Chương 1: Hơi nước ấm bốc lên từ những bể đá vôi tại xưởng giặt fullonica góc phố Via dell'Abbondanza. Khi thành Pompeii còn chìm trong sương sớm, những người thợ giặt đã bắt đầu nhịp đập chậm rãi, đều đặn...",
        voiceMeta: "Dũng Anda (1spX5aWUTJxCVTQHaBi1) · eleven_v4",
      })
      .where({ queryChunks: [schema.jobs.id, { value: ep2ViJob.id }] });
  }

  if (ep1ViJob) {
    await studioDb
      .update(schema.jobs)
      .set({
        progressDone: 9,
        progressTotal: 12,
        progressLabel: "chương thu & dựng",
        nextRoleKey: "kiem-chung",
        characterCount: 29061,
        previewChapterTitle: "Tập 1 VI — Thợ làm bánh ở Pompeii (Bản dựng eleven_v4)",
        previewContent:
          "Đang kết xuất chương 9/12 với giọng Dũng Anda (eleven_v4) phối nhạc nền ambient nhẹ từ giây đầu tiên.",
        voiceMeta: "Dũng Anda (1spX5aWUTJxCVTQHaBi1) · eleven_v4",
      })
      .where({ queryChunks: [schema.jobs.id, { value: ep1ViJob.id }] });
  }

  if (ep3) {
    await studioDb
      .update(schema.presences)
      .set({
        seatStatus: "working",
        activeJobId: ep3.id,
        bubbleText:
          "Đang thu giọng George (eleven_v4) cho Ep 003 EN — Roman Public Baths (82/140 đoạn)",
      })
      .where({ queryChunks: [schema.presences.roleKey, { value: "san-xuat-2" }] });
  }
  if (ep4) {
    await studioDb
      .update(schema.presences)
      .set({
        seatStatus: "working",
        activeJobId: ep4.id,
        bubbleText:
          "Đang dựng Docker XL cho Ep 004 EN — Roman Olive Oil Press in Campania (112/140 cảnh)",
      })
      .where({ queryChunks: [schema.presences.roleKey, { value: "san-xuat-3" }] });
  }
  if (ep5) {
    await studioDb
      .update(schema.presences)
      .set({
        seatStatus: "working",
        activeJobId: ep5.id,
        bubbleText:
          "DeepSeek V4.1 Flash (xhigh) đang soát chương 13/15 Ep 005 EN — Roman Fullonica",
      })
      .where({ queryChunks: [schema.presences.roleKey, { value: "kiem-duyet" }] });
  }
  if (ep6) {
    await studioDb
      .update(schema.presences)
      .set({
        seatStatus: "working",
        activeJobId: ep6.id,
        bubbleText:
          "Sol 6.1 Xhigh đang viết chương 11/15 Ep 006 EN — Ancient Greek Potter in Athens",
      })
      .where({ queryChunks: [schema.presences.roleKey, { value: "bien-kich-2" }] });
  }

  // Seed Jev rulings & job messages so the Job Detail Drawer shows Jev rulings immediately
  const existingMessages = await studioDb.select().from(schema.jobMessages);
  if (existingMessages.length === 0) {
    const seedMessages: Row[] = [];
    if (ep2ViJob) {
      seedMessages.push(
        {
          jobId: ep2ViJob.id,
          sender: "seat",
          roleKey: "bien-kich",
          body: "Sol 6.1 Xhigh đã hoàn thành 20/20 chương Tập 2 VI (31.240 ký tự), đảm bảo nhịp thở ru ngủ chậm rãi.",
          status: "replied",
          createdAt: new Date(1795905100000),
        },
        {
          jobId: ep2ViJob.id,
          sender: "coordinator",
          roleKey: null,
          body: "Phán quyết Jev (TypeSafe — PROCEED): Kịch bản Tập 2 VI đạt chuẩn 20 chương, không có tình tiết giật gân gây thức giấc. Chấp thuận chuyển Kiểm duyệt DeepSeek V4.1 Flash soát trước khi bàn giao Sản xuất.",
          status: "replied",
          createdAt: new Date(1795905200000),
        }
      );
    }
    if (ep3) {
      seedMessages.push({
        jobId: ep3.id,
        sender: "coordinator",
        roleKey: null,
        body: "Phán quyết Jev (TypeSafe — PROCEED): Bản thảo Ep 003 EN đã qua Kiểm duyệt DeepSeek 15/15 chương (0 lỗi sử liệu). Chuyển làn Sản xuất 2 thu giọng George (eleven_v4) + nhạc nền ngay từ đầu.",
        status: "replied",
        createdAt: new Date(1795905400000),
      });
    }
    if (ep4) {
      seedMessages.push({
        jobId: ep4.id,
        sender: "coordinator",
        roleKey: null,
        body: "Phán quyết Jev (TypeSafe — PROCEED): Ep 004 EN đạt 4/4 luật cứng QA (giọng George, model eleven_v4, music bed từ 0s). Cấp phép dựng hình trên sandbox Docker XL làn 3.",
        status: "replied",
        createdAt: new Date(1795905500000),
      });
    }
    if (seedMessages.length > 0) {
      await studioDb.insert(schema.jobMessages).values(seedMessages);
    }
  }

  // Migration 0015: Seed Video Vault
  const existingVideos = await studioDb.select().from(schema.videos);
  if (existingVideos.length === 0) {
    const ep1Job = allJobs.find((j) => j.slug === "ep1-en-drive-done");
    await studioDb.insert(schema.videos).values([
      {
        episodeNumber: 1,
        title: "What an Ordinary Day Looked Like for a Roman Baker",
        driveFileId: "15ds-FDfQlFN7-yzidgbiWHulIdaNoZ0V",
        driveUrl:
          "https://drive.google.com/file/d/15ds-FDfQlFN7-yzidgbiWHulIdaNoZ0V/view",
        durationSec: 2000,
        sizeBytes: 220250107,
        loudnessLufs: -17.16,
        completedAt: new Date(1795905300000),
        jobId: ep1Job?.id ?? 1,
        createdAt: new Date(1795905300000),
        updatedAt: new Date(1795905300000),
      },
      {
        episodeNumber: 12,
        title:
          "How Medieval Castles Actually Managed Plumbing, Heating, and Laundry",
        driveFileId: "18mK-CastlePlumbing100PackSleepEN12",
        driveUrl:
          "https://drive.google.com/file/d/18mK-CastlePlumbing100PackSleepEN12/view",
        durationSec: 2145,
        sizeBytes: 238410240,
        loudnessLufs: -17.04,
        completedAt: new Date(1795906200000),
        jobId: allJobs.find((j) => j.episodeNumber === 12)?.id ?? null,
        createdAt: new Date(1795906200000),
        updatedAt: new Date(1795906200000),
      },
      {
        episodeNumber: 24,
        title: "A Quiet Evening with a 19th-Century Victorian Lamplighter",
        driveFileId: "19vL-VictorianLamplighterSleepEN024",
        driveUrl:
          "https://drive.google.com/file/d/19vL-VictorianLamplighterSleepEN024/view",
        durationSec: 1980,
        sizeBytes: 215890400,
        loudnessLufs: -17.22,
        completedAt: new Date(1795906800000),
        jobId: allJobs.find((j) => j.episodeNumber === 24)?.id ?? null,
        createdAt: new Date(1795906800000),
        updatedAt: new Date(1795906800000),
      },
      {
        episodeNumber: 33,
        title: "A Quiet Morning Making Papyrus Scrolls Along the Nile River",
        driveFileId: "14nP-EgyptianPapyrusScrollsSleepEN33",
        driveUrl:
          "https://drive.google.com/file/d/14nP-EgyptianPapyrusScrollsSleepEN33/view",
        durationSec: 2090,
        sizeBytes: 229638144,
        loudnessLufs: -16.95,
        completedAt: new Date(1795907400000),
        jobId: allJobs.find((j) => j.episodeNumber === 33)?.id ?? null,
        createdAt: new Date(1795907400000),
        updatedAt: new Date(1795907400000),
      },
      {
        episodeNumber: 42,
        title: "A Quiet Night on Duty: Life Inside a 19th-Century Lighthouse",
        driveFileId: "17lH-LighthouseDutyWatchSleepEN042",
        driveUrl:
          "https://drive.google.com/file/d/17lH-LighthouseDutyWatchSleepEN042/view",
        durationSec: 2210,
        sizeBytes: 244108288,
        loudnessLufs: -17.11,
        completedAt: new Date(1795907900000),
        jobId: allJobs.find((j) => j.episodeNumber === 42)?.id ?? null,
        createdAt: new Date(1795907900000),
        updatedAt: new Date(1795907900000),
      },
    ]);
  }

  // v7: Seed durable per-department & per-agent Prompt Router profiles (9 seats)
  const existingProfiles = await studioDb
    .select()
    .from(schema.agentPromptProfiles);
  if (existingProfiles.length === 0) {
    const seedProfiles = Object.values(DEFAULT_AGENT_PROMPT_PROFILES).map(
      (p) => ({
        roleKey: p.roleKey,
        departmentKey: p.departmentKey,
        seatName: p.seatName,
        agentName: p.agentName,
        modelRoute: p.modelRoute,
        version: p.version,
        systemPrompt: p.systemPrompt,
        outputContract: p.outputContract,
        routingStrategy: p.routingStrategy,
        primaryNextRoleKey: p.primaryNextRoleKey,
        fallbackRoleKey: p.fallbackRoleKey,
        jevConfidenceThreshold: p.jevConfidenceThreshold,
        maxAutoRevisions: p.maxAutoRevisions,
        maxRetries: p.maxRetries,
        temperatureHint: p.temperatureHint,
        strictQaLocked: true,
        updatedAt: new Date(p.updatedAt),
      }),
    );
    await studioDb.insert(schema.agentPromptProfiles).values(seedProfiles);
  }
}
