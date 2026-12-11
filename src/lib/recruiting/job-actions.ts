/**
 * Vacancy actions decided by the UI (jobs list "…" menu, editor header, empty pipeline). The
 * database checks the same rules again (recruiting_set_job_status).
 */
import type { RecruitingJob } from "./contracts";

export type JobStatus = RecruitingJob["status"];
/** `discard`: draft -> closed ("Descartar borrador"); a draft never has applications. */
export type JobOperation = "open" | "pause" | "close" | "discard";

/** Status changes offered to who edits the vacancy, in menu order. */
export function jobOperations(status: JobStatus, canEdit: boolean): readonly JobOperation[] {
  if (!canEdit) return [];
  switch (status) {
    case "draft":
      return ["open", "discard"];
    case "open":
      return ["pause", "close"];
    case "paused":
      return ["open", "close"];
    default:
      return [];
  }
}

/** Status the command sends for an operation. */
export function operationStatus(operation: JobOperation): "open" | "paused" | "closed" {
  return operation === "pause" ? "paused" : operation === "open" ? "open" : "closed";
}

/** Editor header: the primary button (Abrir / Pausar) and the secondary menu (Cerrar, Descartar). */
export function editorStatusActions(status: JobStatus, canEdit: boolean) {
  const operations = jobOperations(status, canEdit);
  const primary = operations.find((operation) => operation === "open" || operation === "pause");
  return {
    primary,
    secondary: operations.filter((operation) => operation !== primary),
  };
}

/** "Editar" for who edits the vacancy; "Ver vacante" (read-only editor) for everyone else. */
export function jobLinkAction(canEdit: boolean): "edit" | "view" {
  return canEdit ? "edit" : "view";
}

/**
 * What an empty pipeline says, and its action. Only an open vacancy takes applications (manual or
 * from the portal): a draft must be opened and a paused one resumed first.
 */
export function emptyPipeline(status: JobStatus, editable: boolean) {
  switch (status) {
    case "open":
      return { message: editable ? "open" : "openReadOnly", action: undefined } as const;
    case "draft":
      return { message: "draft", action: editable ? ("open" as const) : undefined } as const;
    case "paused":
      return { message: "paused", action: editable ? ("resume" as const) : undefined } as const;
    default:
      return { message: "closed", action: undefined } as const;
  }
}

/**
 * Query keys (prefixes) besides the jobs cache that a successful command leaves stale. Closing a
 * vacancy (also "Descartar borrador") unpublishes its posting and bumps its version
 * (private.recruiting_unpublish_closed_job): the posting, its form and the list's "Aviso público"
 * column must be read again.
 */
export function staleQueriesAfterJobCommand(command: {
  action: string;
  orgId: string;
  jobId?: string;
  status?: string;
}): readonly (readonly string[])[] {
  const { action, orgId, jobId, status } = command;
  if (action !== "set_status" || status !== "closed" || !jobId) return [];
  return [
    ["recruiting-posting", orgId, jobId],
    ["recruiting-public-form", orgId, jobId],
    ["recruiting-posting-links", orgId],
    ["recruiting-public-links", orgId],
  ];
}
