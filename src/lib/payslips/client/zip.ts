/**
 * ZIP reading in the browser with fflate (decision 13). Sizes are checked while inflating:
 * the declared size can be missing or lie, so an entry that grows past the limit stops there.
 */
import { Unzip, UnzipInflate, type UnzipFile } from "fflate";
import {
  MAX_ITEM_BYTES,
  MAX_ZIP_BYTES,
  MAX_ZIP_ENTRIES,
  MAX_ZIP_UNCOMPRESSED_BYTES,
} from "../limits";
import { PayslipClientError, type ZipResult } from "./types";

export type ZipLimits = {
  maxZipBytes: number;
  maxEntries: number;
  maxEntryBytes: number;
  maxTotalBytes: number;
};

export const DEFAULT_ZIP_LIMITS: ZipLimits = {
  maxZipBytes: MAX_ZIP_BYTES,
  maxEntries: MAX_ZIP_ENTRIES,
  maxEntryBytes: MAX_ITEM_BYTES,
  maxTotalBytes: MAX_ZIP_UNCOMPRESSED_BYTES,
};

/** Entries skipped (and listed): folders, macOS metadata, hidden files, non PDF, nested ZIP. */
export function isSkippedEntry(name: string): boolean {
  const base = name.split("/").pop() ?? "";
  if (!base || name.endsWith("/")) return true;
  if (name.startsWith("__MACOSX/") || name.includes("/__MACOSX/")) return true;
  if (base.startsWith(".")) return true;
  return !/\.pdf$/i.test(base);
}

async function* chunks(source: Blob | Uint8Array): AsyncGenerator<Uint8Array> {
  if (source instanceof Uint8Array) {
    yield source;
    return;
  }
  const reader = source.stream().getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    yield value;
  }
}

export async function readZip(
  source: Blob | Uint8Array,
  limits: ZipLimits = DEFAULT_ZIP_LIMITS,
): Promise<ZipResult> {
  const size = source instanceof Uint8Array ? source.byteLength : source.size;
  if (size > limits.maxZipBytes) throw new PayslipClientError("zip_too_large");
  const entries: ZipResult["entries"] = [];
  const ignored: string[] = [];
  const state: { failure: PayslipClientError | null } = { failure: null };
  let total = 0;
  let seen = 0;
  const open: UnzipFile[] = [];
  const fail = (code: PayslipClientError["code"], file?: UnzipFile) => {
    if (!state.failure) state.failure = new PayslipClientError(code);
    file?.terminate();
  };

  const unzip = new Unzip((file) => {
    if (state.failure) return;
    seen += 1;
    if (seen > limits.maxEntries) return fail("too_many_entries");
    if (isSkippedEntry(file.name)) {
      ignored.push(file.name);
      return;
    }
    const parts: Uint8Array[] = [];
    let entryBytes = 0;
    open.push(file);
    file.ondata = (err, data, final) => {
      if (state.failure) return;
      if (err) return fail("unreadable", file);
      entryBytes += data.byteLength;
      total += data.byteLength;
      if (entryBytes > limits.maxEntryBytes) return fail("entry_too_large", file);
      if (total > limits.maxTotalBytes) return fail("zip_too_large", file);
      parts.push(data);
      if (final) {
        entries.push({
          name: file.name,
          blob: new Blob(parts as BlobPart[], { type: "application/pdf" }),
        });
      }
    };
    file.start();
  });
  unzip.register(UnzipInflate);

  try {
    for await (const chunk of chunks(source)) {
      unzip.push(chunk, false);
      if (state.failure) break;
    }
    if (!state.failure) unzip.push(new Uint8Array(0), true);
  } catch {
    fail("unreadable");
  }
  if (state.failure) {
    for (const f of open) f.terminate();
    throw state.failure;
  }
  return { entries, ignored };
}
