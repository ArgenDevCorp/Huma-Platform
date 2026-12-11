/**
 * PL-10: what the "Generar documentos" dialog shows instead of the form. A failed template
 * query is an error with a retry, never "no templates"; an empty list points to where
 * templates are created, or to an administrator when the caller cannot create them.
 */
export type TemplatesListState = "loading" | "error" | "empty-create" | "empty-ask" | "ready";

export function templatesListState(input: {
  isLoading: boolean;
  isError: boolean;
  /** Published, non-archived templates. */
  published: number;
  canEditTemplates: boolean;
}): TemplatesListState {
  if (input.published > 0) return "ready";
  if (input.isError) return "error";
  if (input.isLoading) return "loading";
  return input.canEditTemplates ? "empty-create" : "empty-ask";
}
