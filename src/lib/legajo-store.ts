import { saveFile } from "@/lib/file-store";

// Store compartido de documentos de legajo (useSyncExternalStore + localStorage)
const STORAGE_KEY = "huma-legajo-docs";
const PREBOARDING_KEY = "huma-preboarding-uploads";

export type LegajoDoc = {
  id: string;
  personId: string;
  personName: string;
  name: string;
  category: string;
  uploadedAt: string;
  source: "legajo" | "preboarding" | string;
  /** Nombre original del archivo, con extensión; el contenido vive en file-store con el mismo id. */
  fileName?: string;
  /** Si el archivo ya existe en file-store con otro id (ej. un documento firmado), se reutiliza. */
  fileId?: string;
};

type Listener = () => void;

let listeners: Listener[] = [];
let cache: LegajoDoc[] | null = null;
const serverDocs: LegajoDoc[] = [];

function readRaw(key: string): LegajoDoc[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

type RawPreboardingEntry = Partial<
  Record<
    | "id"
    | "personId"
    | "employeeId"
    | "personName"
    | "employeeName"
    | "name"
    | "fileName"
    | "category"
    | "uploadedAt"
    | "date",
    string
  >
>;

function normalizePreboarding(entries: RawPreboardingEntry[]): LegajoDoc[] {
  return entries.map((e, idx) => ({
    id: e.id ?? `preboarding-${idx}-${e.name ?? ""}`,
    personId: e.personId ?? e.employeeId ?? "sin-id",
    personName: e.personName ?? e.employeeName ?? "Sin nombre",
    name: e.name ?? e.fileName ?? "Documento",
    category: e.category ?? "Otros",
    uploadedAt: e.uploadedAt ?? e.date ?? new Date().toISOString(),
    source: "preboarding" as const,
    fileName: e.fileName,
  }));
}

function computeAll(): LegajoDoc[] {
  const legajo = readRaw(STORAGE_KEY);
  const preboarding = normalizePreboarding(readRaw(PREBOARDING_KEY));
  return [...legajo, ...preboarding];
}

function emitChange() {
  cache = null;
  listeners.forEach((l) => l());
}

export function subscribe(listener: Listener): () => void {
  listeners = [...listeners, listener];
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY || e.key === PREBOARDING_KEY) emitChange();
  };
  if (typeof window !== "undefined") window.addEventListener("storage", onStorage);
  return () => {
    listeners = listeners.filter((l) => l !== listener);
    if (typeof window !== "undefined") window.removeEventListener("storage", onStorage);
  };
}

export function getSnapshot(): LegajoDoc[] {
  if (!cache) cache = computeAll();
  return cache;
}

export function getServerSnapshot(): LegajoDoc[] {
  return serverDocs;
}

export function addLegajoDoc(
  doc: Omit<LegajoDoc, "id" | "uploadedAt" | "source"> & { source?: string },
) {
  const current = readRaw(STORAGE_KEY);
  const newDoc: LegajoDoc = {
    ...doc,
    id: `legajo-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    uploadedAt: new Date().toISOString(),
    source: doc.source ?? "legajo",
  };
  const next = [...current, newDoc];
  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }
  emitChange();
  return newDoc;
}

/** Guarda lo que sube la persona desde su link de pre-boarding y avisa a las vistas abiertas. */
export function addPreboardingUploads(
  records: {
    token: string;
    personId: string;
    personName: string;
    name: string;
    category: string;
    size: number;
    file?: File;
  }[],
) {
  const uploadedAt = new Date().toISOString();
  const current = readRaw(PREBOARDING_KEY);
  const stamp = Date.now();
  const next = [
    ...current,
    ...records.map(({ file, ...r }, i) => {
      const id = `preboarding-${stamp}-${i}`;
      if (file) void saveFile(id, file);
      return { ...r, id, uploadedAt, fileName: file?.name };
    }),
  ];
  window.localStorage.setItem(PREBOARDING_KEY, JSON.stringify(next));
  emitChange();
}

export function docsForPerson(personId: string): LegajoDoc[] {
  return getSnapshot().filter((d) => d.personId === personId);
}

import { useSyncExternalStore } from "react";

export function useLegajoDocs(): LegajoDoc[] {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
