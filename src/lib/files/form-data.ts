/**
 * FormData plumbing for upload server functions (design 3.2). The B2 `validate(zodSchema)`
 * helper expects JSON; uploads arrive as multipart `FormData`, so text fields are read into an
 * object, parsed with zod, and the `file` entry must be a `File`.
 *
 * Server-function validators only (stripped from the client build). Client code builds the
 * FormData with `to-form-data.ts`, which never reaches server modules.
 */
import type { z } from "zod";

type FileRule = "required" | "optional";

export type WithFile<T, R extends FileRule> = T & {
  file: R extends "required" ? File : File | undefined;
};

async function invalid(): Promise<never> {
  const { FileError } = await import("@/server/files/errors");
  throw new FileError("invalid");
}

/** Builds the validator. Unknown text fields are ignored by zod; extra files are rejected. */
export function formDataValidator<S extends z.ZodTypeAny, R extends FileRule>(schema: S, file: R) {
  return async (data: FormData): Promise<WithFile<z.output<S>, R>> => {
    if (!(data instanceof FormData)) return invalid();
    const fields: Record<string, string> = {};
    let upload: File | undefined;
    for (const [key, value] of data.entries()) {
      if (typeof value === "string") {
        if (key !== "file") fields[key] = value;
        continue;
      }
      // One file per call, always under "file".
      if (key !== "file" || upload) return invalid();
      upload = value;
    }
    if (file === "required" && !upload) return invalid();
    const parsed = schema.safeParse(fields);
    if (!parsed.success) return invalid();
    return { ...(parsed.data as object), file: upload } as WithFile<z.output<S>, R>;
  };
}
