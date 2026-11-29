import test from "node:test";
import assert from "node:assert/strict";
import {
  buildAllowlistedDriveDownloadUrl,
  createBootstrapCache,
  createDriveStreamTicketStore,
  extractBearerAccessToken,
  injectBootstrapScript,
  isValidDriveFileId,
  safeSerializeForScriptTag,
  sanitizeByteRangeHeader,
  selectCompressionEncoding,
} from "./infra";

test("safeSerializeForScriptTag escapes script-breaking characters to prevent XSS", () => {
  const payload = {
    title: "</script><script>alert(1)</script>&test",
    sep: "a\u2028b\u2029c",
  };
  const serialized = safeSerializeForScriptTag(payload);
  assert.equal(serialized.includes("</script>"), false);
  assert.equal(serialized.includes("<"), false);
  assert.equal(serialized.includes(">"), false);
  assert.equal(serialized.includes("&"), false);
  assert.equal(serialized.includes("\u2028"), false);
  assert.equal(serialized.includes("\u2029"), false);
  // Still valid JSON when parsed back
  const parsed = JSON.parse(serialized);
  assert.deepEqual(parsed, payload);
});

test("injectBootstrapScript injects payload cleanly before </head>", () => {
  const html = "<html><head><title>App</title></head><body><div>hi</div></body></html>";
  const injected = injectBootstrapScript(html, { revision: 3, ok: true });
  assert.ok(injected.includes("window.__AGENT_STUDIO_BOOTSTRAP__="));
  assert.ok(
    injected.indexOf("window.__AGENT_STUDIO_BOOTSTRAP__") <
      injected.indexOf("</head>")
  );
});

test("selectCompressionEncoding prefers brotli over gzip and returns null otherwise", () => {
  assert.equal(selectCompressionEncoding("gzip, deflate, br"), "br");
  assert.equal(selectCompressionEncoding("gzip, deflate"), "gzip");
  assert.equal(selectCompressionEncoding("identity"), null);
  assert.equal(selectCompressionEncoding(undefined), null);
});

test("createBootstrapCache deduplicates reads, assigns ETag, and invalidates on write", async () => {
  let loadCalls = 0;
  const cache = createBootstrapCache(async () => {
    loadCalls += 1;
    return {
      studio: { count: loadCalls },
      metrics: { ok: true },
    };
  });

  const [first, second] = await Promise.all([
    cache.getSnapshot(),
    cache.getSnapshot(),
  ]);
  assert.equal(loadCalls, 1);
  assert.equal(first.etag, 'W/"studio-r1"');
  assert.equal(second.etag, first.etag);

  const third = await cache.getSnapshot();
  assert.equal(loadCalls, 1);
  assert.equal(third.revision, 1);

  cache.invalidate();
  const fourth = await cache.getSnapshot();
  assert.equal(loadCalls, 2);
  assert.equal(fourth.revision, 2);
  assert.equal(fourth.etag, 'W/"studio-r2"');
});

test("Drive stream validator blocks SSRF / invalid IDs and enforces valid byte ranges", () => {
  assert.equal(isValidDriveFileId("15ds-FDfQlFN7-yzidgbiWHulIdaNoZ0V"), true);
  assert.equal(isValidDriveFileId("short"), false);
  assert.equal(isValidDriveFileId("../etc/passwd"), false);
  assert.equal(isValidDriveFileId("https://evil.com/x"), false);
  assert.equal(isValidDriveFileId("12345678?foo=bar"), false);

  assert.equal(
    buildAllowlistedDriveDownloadUrl("15ds-FDfQlFN7-yzidgbiWHulIdaNoZ0V"),
    "https://drive.usercontent.google.com/download?id=15ds-FDfQlFN7-yzidgbiWHulIdaNoZ0V&export=download&confirm=t"
  );
  assert.throws(() => buildAllowlistedDriveDownloadUrl("http://127.0.0.1/a"));

  assert.equal(sanitizeByteRangeHeader("bytes=0-1048575"), "bytes=0-1048575");
  assert.equal(sanitizeByteRangeHeader("bytes=1024-"), "bytes=1024-");
  assert.equal(sanitizeByteRangeHeader("items=0-10"), null);
  assert.equal(sanitizeByteRangeHeader("bytes=0-1; injected"), null);
});

test("createDriveStreamTicketStore scopes tickets to fileId, enforces TTL, and validates Bearer headers", () => {
  const store = createDriveStreamTicketStore({ ttlMs: 5000, maxEntries: 4 });
  const token = "ya29.a0AfB_byC1234567890abcdefghijklmnop";
  const fileId = "15ds-FDfQlFN7-yzidgbiWHulIdaNoZ0V";

  const ticket = store.issue(fileId, token, 1000);
  assert.match(ticket, /^[a-f0-9]{64}$/);
  assert.equal(store.resolve(ticket, fileId, 2000), token);
  // Bound strictly to original fileId
  assert.equal(store.resolve(ticket, "otherValidDriveId12345", 2000), null);
  // Rejects expired tickets
  assert.equal(store.resolve(ticket, fileId, 7000), null);
  assert.equal(store.size(), 0);

  // Rejects malformed Bearer headers
  assert.equal(extractBearerAccessToken(`Bearer ${token}`), token);
  assert.equal(extractBearerAccessToken("Basic abcdef"), null);
  assert.equal(extractBearerAccessToken("Bearer short"), null);
  assert.equal(extractBearerAccessToken(undefined), null);
});
