/**
 * Minimal S3 client (AWS Signature V4 on WebCrypto, path-style URLs) for the Storage → R2 file
 * backup (B10 part C, task C4). Works in the Worker and in bun with no dependency. Used for
 * both ends: Supabase Storage's S3 API (`<SUPABASE_URL>/storage/v1/s3`) and Cloudflare R2
 * (`https://<account>.r2.cloudflarestorage.com`, region `auto`). Never logs keys or bodies.
 */

export type S3Config = {
  /** Base URL without bucket, e.g. `https://acct.r2.cloudflarestorage.com` (may carry a path). */
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
};

export type S3Object = { key: string; size: number; lastModified: Date };

export class S3Error extends Error {
  constructor(
    readonly op: string,
    readonly status: number,
  ) {
    super(`s3 ${op} failed (${status})`);
  }
}

const enc = new TextEncoder();
export const EMPTY_SHA256 = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

function hex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sha256Hex(data: Uint8Array | string): Promise<string> {
  const bytes = typeof data === "string" ? enc.encode(data) : data;
  return hex(await crypto.subtle.digest("SHA-256", bytes as BufferSource));
}

async function hmac(key: ArrayBuffer | Uint8Array, data: string): Promise<ArrayBuffer> {
  const k = await crypto.subtle.importKey(
    "raw",
    key as BufferSource,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return crypto.subtle.sign("HMAC", k, enc.encode(data));
}

/** RFC 3986 encoding as S3 expects (unreserved characters kept). */
export function uriEncode(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

export function amzDate(now: Date): string {
  return now
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
}

export type SignInput = {
  method: string;
  url: URL;
  headers: Record<string, string>;
  payloadHash: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  now: Date;
};

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Returns the request headers plus `x-amz-date`, `x-amz-content-sha256` and `authorization`
 * (without `host`, which fetch sets). `url.pathname` must already be URI-encoded per segment.
 */
export async function signV4(input: SignInput): Promise<Record<string, string>> {
  const date = amzDate(input.now);
  const day = date.slice(0, 8);
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(input.headers)) headers[k.toLowerCase()] = v.trim();
  headers.host = input.url.host;
  headers["x-amz-date"] = date;
  headers["x-amz-content-sha256"] = input.payloadHash;
  const names = Object.keys(headers).sort();
  const query = [...input.url.searchParams.entries()]
    .map(([k, v]) => [uriEncode(k), uriEncode(v)] as const)
    .sort((a, b) => compare(a[0], b[0]) || compare(a[1], b[1]))
    .map(([k, v]) => `${k}=${v}`)
    .join("&");
  const canonical = [
    input.method,
    input.url.pathname || "/",
    query,
    names.map((n) => `${n}:${headers[n]}\n`).join(""),
    names.join(";"),
    input.payloadHash,
  ].join("\n");
  const scope = `${day}/${input.region}/s3/aws4_request`;
  const toSign = ["AWS4-HMAC-SHA256", date, scope, await sha256Hex(canonical)].join("\n");
  let key = await hmac(enc.encode(`AWS4${input.secretAccessKey}`), day);
  key = await hmac(key, input.region);
  key = await hmac(key, "s3");
  key = await hmac(key, "aws4_request");
  const signature = hex(await hmac(key, toSign));
  const out: Record<string, string> = {};
  for (const n of names) if (n !== "host") out[n] = headers[n];
  out.authorization = `AWS4-HMAC-SHA256 Credential=${input.accessKeyId}/${scope}, SignedHeaders=${names.join(";")}, Signature=${signature}`;
  return out;
}

function decodeXml(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, "&");
}

function tag(xml: string, name: string): string | undefined {
  const m = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(xml);
  return m ? decodeXml(m[1]) : undefined;
}

/** Parses a ListObjectsV2 response (regex: the Worker has no DOMParser). */
export function parseListV2(xml: string): { objects: S3Object[]; next?: string } {
  const objects: S3Object[] = [];
  for (const m of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
    const key = tag(m[1], "Key");
    if (key === undefined) continue;
    objects.push({
      key,
      size: Number(tag(m[1], "Size") ?? "0"),
      lastModified: new Date(tag(m[1], "LastModified") ?? 0),
    });
  }
  const truncated = tag(xml, "IsTruncated") === "true";
  return { objects, next: truncated ? tag(xml, "NextContinuationToken") : undefined };
}

export type S3Client = ReturnType<typeof s3Client>;

export function s3Client(
  cfg: S3Config,
  fetchImpl: typeof fetch = fetch,
  clock: () => Date = () => new Date(),
) {
  const base = cfg.endpoint.replace(/\/+$/, "");

  function objectUrl(key = ""): URL {
    const path = key ? `/${key.split("/").map(uriEncode).join("/")}` : "";
    return new URL(`${base}/${uriEncode(cfg.bucket)}${path}`);
  }

  async function send(
    op: string,
    method: string,
    url: URL,
    opts: { headers?: Record<string, string>; body?: Uint8Array } = {},
  ): Promise<Response> {
    const payloadHash = opts.body ? await sha256Hex(opts.body) : EMPTY_SHA256;
    const headers = await signV4({
      method,
      url,
      headers: opts.headers ?? {},
      payloadHash,
      region: cfg.region,
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
      now: clock(),
    });
    const res = await fetchImpl(url, {
      method,
      headers,
      body: opts.body as BodyInit | undefined,
    });
    if (!res.ok && !(method === "HEAD" && res.status === 404)) {
      await res.body?.cancel();
      throw new S3Error(op, res.status);
    }
    return res;
  }

  return {
    bucket: cfg.bucket,
    /** All objects under `prefix`, following continuation tokens. */
    async list(prefix = ""): Promise<S3Object[]> {
      const out: S3Object[] = [];
      let token: string | undefined;
      do {
        const url = objectUrl();
        url.searchParams.set("list-type", "2");
        if (prefix) url.searchParams.set("prefix", prefix);
        if (token) url.searchParams.set("continuation-token", token);
        const res = await send("list", "GET", url);
        const page = parseListV2(await res.text());
        out.push(...page.objects);
        token = page.next;
      } while (token);
      return out;
    },
    async get(
      key: string,
    ): Promise<{ bytes: Uint8Array; contentType?: string; meta: Record<string, string> }> {
      const res = await send("get", "GET", objectUrl(key));
      const meta: Record<string, string> = {};
      res.headers.forEach((v, k) => {
        if (k.startsWith("x-amz-meta-")) meta[k.slice(11)] = v;
      });
      return {
        bytes: new Uint8Array(await res.arrayBuffer()),
        contentType: res.headers.get("content-type") ?? undefined,
        meta,
      };
    },
    async head(key: string): Promise<{ size: number } | null> {
      const res = await send("head", "HEAD", objectUrl(key));
      if (res.status === 404) return null;
      return { size: Number(res.headers.get("content-length") ?? "0") };
    },
    /** Single PUT with a signed payload hash (objects are at most 50 MiB, see storage limits). */
    async put(
      key: string,
      bytes: Uint8Array,
      opts: { contentType?: string; meta?: Record<string, string> } = {},
    ): Promise<void> {
      const headers: Record<string, string> = {
        "content-type": opts.contentType ?? "application/octet-stream",
      };
      for (const [k, v] of Object.entries(opts.meta ?? {})) headers[`x-amz-meta-${k}`] = v;
      const res = await send("put", "PUT", objectUrl(key), { headers, body: bytes });
      await res.body?.cancel();
    },
    async remove(key: string): Promise<void> {
      const res = await send("delete", "DELETE", objectUrl(key));
      await res.body?.cancel();
    },
  };
}
