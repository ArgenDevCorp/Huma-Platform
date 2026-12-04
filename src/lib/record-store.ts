import { saveFile } from "@/lib/file-store";

// Shared store for employee record documents (useSyncExternalStore + localStorage)
const STORAGE_KEY = "huma-legajo-docs";
const PREBOARDING_KEY = "huma-preboarding-uploads";

export type RecordDoc = {
  id: string;
  personId: string;
  personName: string;
  name: string;
  category: string;
  uploadedAt: string;
  source: "record" | "signature" | "preboarding" | string;
  /** Original file name, with extension; the content lives in file-store under the same id. */
  fileName?: string;
  /** If the file already exists in file-store under another id (e.g. a signed document), it is reused. */
  fileId?: string;
};

type Listener = () => void;

let listeners: Listener[] = [];
let cache: RecordDoc[] | null = null;
const serverDocs: RecordDoc[] = [];

function readRaw(key: string): RecordDoc[] {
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

function normalizePreboarding(entries: RawPreboardingEntry[]): RecordDoc[] {
  return entries.map((e, idx) => ({
    id: e.id ?? `preboarding-${idx}-${e.name ?? ""}`,
    personId: e.personId ?? e.employeeId ?? "unknown-id",
    personName: e.personName ?? e.employeeName ?? "Sin nombre",
    name: e.name ?? e.fileName ?? "Documento",
    category: e.category ?? "Otros",
    uploadedAt: e.uploadedAt ?? e.date ?? new Date().toISOString(),
    source: "preboarding" as const,
    fileName: e.fileName,
  }));
}

/** Migration: older saved docs used the Spanish source values "legajo" and "firma". */
const LEGACY_SOURCES: Record<string, string> = { legajo: "record", firma: "signature" };

function migrateSource(doc: RecordDoc): RecordDoc {
  const source = LEGACY_SOURCES[doc.source];
  return source ? { ...doc, source } : doc;
}

function computeAll(): RecordDoc[] {
  const records = readRaw(STORAGE_KEY).map(migrateSource);
  const preboarding = normalizePreboarding(readRaw(PREBOARDING_KEY));
  return [...records, ...preboarding];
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

export function getSnapshot(): RecordDoc[] {
  if (!cache) cache = computeAll();
  return cache;
}

export function getServerSnapshot(): RecordDoc[] {
  return serverDocs;
}

export function addRecordDoc(
  doc: Omit<RecordDoc, "id" | "uploadedAt" | "source"> & { source?: string },
) {
  const current = readRaw(STORAGE_KEY);
  const newDoc: RecordDoc = {
    ...doc,
    id: `record-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    uploadedAt: new Date().toISOString(),
    source: doc.source ?? "record",
  };
  const next = [...current, newDoc];
  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }
  emitChange();
  return newDoc;
}

/** Saves what the person uploads from their pre-boarding link and notifies open views. */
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

export function docsForPerson(personId: string): RecordDoc[] {
  return getSnapshot().filter((d) => d.personId === personId);
}

import { useSyncExternalStore } from "react";

export function useRecordDocs(): RecordDoc[] {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
