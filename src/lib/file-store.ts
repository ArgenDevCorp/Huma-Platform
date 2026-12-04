// Archivos reales subidos a legajos, documentos y pre-boarding.
// Se guardan en IndexedDB (localStorage no admite archivos ni tamaños grandes),
// así "Ver" y "Descargar" abren exactamente lo que se subió. Siguen siendo locales a este navegador.
const DB = "huma-files";
const STORE = "files";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(
  mode: IDBTransactionMode,
  run: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const req = run(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveFile(id: string, file: Blob): Promise<void> {
  try {
    await tx("readwrite", (s) => s.put(file, id));
  } catch {
    /* sin IndexedDB: el documento queda sin archivo */
  }
}

export async function getFile(id: string): Promise<Blob | undefined> {
  try {
    return await tx("readonly", (s) => s.get(id));
  } catch {
    return undefined;
  }
}

export async function hasFile(id: string): Promise<boolean> {
  return !!(await getFile(id));
}

/** Abre el archivo en una pestaña nueva. Devuelve false si no hay archivo guardado. */
export async function viewFile(id: string): Promise<boolean> {
  const blob = await getFile(id);
  if (!blob) return false;
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank", "noopener");
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}

/** Descarga el archivo con su nombre. Devuelve false si no hay archivo guardado. */
export async function downloadFile(id: string, name: string): Promise<boolean> {
  const blob = await getFile(id);
  if (!blob) return false;
  downloadBlob(blob, name);
  return true;
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
