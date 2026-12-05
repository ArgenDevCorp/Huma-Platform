/**
 * Saves a blob generated in the browser (CSV/XLSX exports, record sheets) as a download.
 * Uploaded files are never handled here: they live in private Storage and are downloaded
 * through short-lived signed URLs on the Supabase origin (B3).
 */
export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
