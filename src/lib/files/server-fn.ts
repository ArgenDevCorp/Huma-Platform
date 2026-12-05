/**
 * Shared plumbing of the B3 server functions (same shape as `validate` / `withPeople` in
 * `people.functions.ts`). Server modules are imported inside the functions only.
 */
import type { z } from "zod";
import type { AppModule } from "@/lib/people/types";
import type { PeopleContext } from "@/server/people/context";
import type { Session } from "@/server/auth/session";

/** zod validation that answers 400 `invalid`. */
export function validateFiles<S extends z.ZodTypeAny>(schema: S) {
  return async (input: z.input<S>): Promise<z.output<S>> => {
    const parsed = schema.safeParse(input);
    if (parsed.success) return parsed.data;
    const { FileError } = await import("@/server/files/errors");
    throw new FileError("invalid");
  };
}

/** Resolves the caller's context (403 before anything else) and runs the service call. */
export async function withFilesContext<T>(
  session: Session,
  modules: readonly AppModule[] | "member",
  level: "view" | "edit",
  run: (ctx: PeopleContext) => Promise<T>,
): Promise<T> {
  const { requireModule } = await import("@/server/people/context");
  return run(await requireModule(session, modules, level));
}
