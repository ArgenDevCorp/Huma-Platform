/**
 * Client-safe FormData builder for the upload server functions (design 3.2): string fields
 * (undefined/null skipped) and an optional file under "file".
 */
export function toFormData(
  fields: Record<string, string | number | undefined | null>,
  file?: File | null,
): FormData {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined && value !== null) form.append(key, String(value));
  }
  if (file) form.append("file", file, file.name);
  return form;
}
