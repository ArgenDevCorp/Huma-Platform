/**
 * Internal scanning endpoint for HUMA (B10 part C, task C3). Runs next to clamd (same
 * container / VM, see compose.yml) and is the only thing the Worker talks to:
 *
 *   POST /scan   Authorization: Bearer <AV_SCANNER_TOKEN>   body: raw file bytes
 *   -> 200 { "status": "clean" | "infected", "engine": "ClamAV x.y/db" }
 *   -> 401 bad token, 413 too large, 503 clamd unavailable or error (Worker keeps it `pending`)
 *   GET /healthz -> 200 when clamd answers PING
 *
 * Never logs file contents or names; only sizes, verdicts and signature names.
 * Run: bun ops/clamav-scanner/server.ts (env: AV_SCANNER_TOKEN, CLAMD_HOST, CLAMD_PORT, PORT).
 */
import { encodeInstream, parseClamdReply, tokenMatches } from "./clamd";

const TOKEN = process.env.AV_SCANNER_TOKEN ?? "";
const CLAMD_HOST = process.env.CLAMD_HOST ?? "127.0.0.1";
const CLAMD_PORT = Number(process.env.CLAMD_PORT ?? 3310);
const PORT = Number(process.env.PORT ?? 8080);
// Same ceiling as the app (src/server/files/limits.ts, 10 MB) with headroom.
const MAX_BYTES = Number(process.env.MAX_BYTES ?? 26 * 1024 * 1024);
const CLAMD_TIMEOUT_MS = 30_000;

if (TOKEN.length < 32) {
  console.error("AV_SCANNER_TOKEN must be at least 32 characters");
  process.exit(1);
}

function clamd(payload: Uint8Array): Promise<string> {
  return new Promise((resolve, reject) => {
    let reply = "";
    const timer = setTimeout(() => reject(new Error("clamd timeout")), CLAMD_TIMEOUT_MS);
    Bun.connect({
      hostname: CLAMD_HOST,
      port: CLAMD_PORT,
      socket: {
        open(socket) {
          socket.write(payload);
          socket.flush();
        },
        data(_socket, chunk) {
          reply += new TextDecoder().decode(chunk);
        },
        close() {
          clearTimeout(timer);
          resolve(reply);
        },
        error(_socket, err) {
          clearTimeout(timer);
          reject(err);
        },
      },
    }).catch((err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

const enc = new TextEncoder();
let engine = "ClamAV";
async function refreshEngine() {
  try {
    engine =
      (await clamd(enc.encode("zVERSION\0"))).replace(/\0+$/, "").trim().slice(0, 100) || "ClamAV";
  } catch {
    // keep the last known value
  }
}
await refreshEngine();
setInterval(refreshEngine, 60 * 60 * 1000);

Bun.serve({
  port: PORT,
  maxRequestBodySize: MAX_BYTES,
  async fetch(req) {
    const url = new URL(req.url);
    if (req.method === "GET" && url.pathname === "/healthz") {
      try {
        const pong = await clamd(enc.encode("zPING\0"));
        return pong.startsWith("PONG")
          ? new Response("ok")
          : new Response("clamd", { status: 503 });
      } catch {
        return new Response("clamd", { status: 503 });
      }
    }
    if (req.method !== "POST" || url.pathname !== "/scan")
      return new Response(null, { status: 404 });
    if (!tokenMatches(req.headers.get("authorization"), TOKEN))
      return new Response(null, { status: 401 });
    const bytes = new Uint8Array(await req.arrayBuffer());
    if (bytes.length === 0) return new Response(null, { status: 400 });
    if (bytes.length > MAX_BYTES) return new Response(null, { status: 413 });
    try {
      const verdict = parseClamdReply(await clamd(encodeInstream(bytes)));
      if (verdict.status === "error") {
        console.error(`scan error size=${bytes.length} reason=${verdict.reason}`);
        return new Response(null, { status: 503 });
      }
      if (verdict.status === "infected")
        console.warn(`scan infected size=${bytes.length} sig=${verdict.signature}`);
      return Response.json({ status: verdict.status, engine });
    } catch {
      console.error(`scan clamd_unavailable size=${bytes.length}`);
      return new Response(null, { status: 503 });
    }
  },
});
console.info(`clamav-scanner listening on :${PORT} (clamd ${CLAMD_HOST}:${CLAMD_PORT})`);
