import { createFileRoute } from "@tanstack/react-router";
import { useState, type DragEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { CheckCircle2, FileText, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { HumaLogo } from "@/components/huma-logo";
import { DOC_CATEGORIES } from "@/lib/doc-categories";

export const Route = createFileRoute("/preboarding/$token")({
  component: PreboardingUpload,
  head: () => ({
    meta: [
      { title: "Pre-boarding · Subí tu documentación — HUMA" },
      {
        name: "description",
        content: "Subí tu documentación de ingreso de forma simple y segura antes de tu primer día.",
      },
    ],
  }),
});

type PreboardingUploadRecord = {
  token: string;
  personId: string;
  name: string;
  category: string;
  size: number;
  uploadedAt: string;
};

const STORAGE_KEY = "huma-preboarding-uploads";

type PendingFile = {
  id: string;
  file: File;
  name: string;
  category: string;
};

function PreboardingUpload() {
  const { token } = Route.useParams();
  const personId = token.split("-")[0] || token;

  const [files, setFiles] = useState<PendingFile[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    const pdfs = Array.from(list).filter((f) => f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf"));
    if (pdfs.length === 0) {
      toast.error("Solo se admiten archivos PDF");
      return;
    }
    setFiles((prev) => [
      ...prev,
      ...pdfs.map((file) => ({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        name: file.name.replace(/\.pdf$/i, ""),
        category: DOC_CATEGORIES[0] as string,
      })),
    ]);
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    addFiles(e.dataTransfer.files);
  };

  const updateFile = (id: string, patch: Partial<PendingFile>) =>
    setFiles((prev) => prev.map((f) => (f.id === id ? { ...f, ...patch } : f)));

  const removeFile = (id: string) => setFiles((prev) => prev.filter((f) => f.id !== id));

  const handleSubmit = () => {
    if (files.length === 0) {
      toast.error("Agregá al menos un documento antes de enviar");
      return;
    }
    try {
      const existingRaw = window.localStorage.getItem(STORAGE_KEY);
      const existing: PreboardingUploadRecord[] = existingRaw ? JSON.parse(existingRaw) : [];
      const uploadedAt = new Date().toISOString();
      const records: PreboardingUploadRecord[] = files.map((f) => ({
        token,
        personId,
        name: f.name,
        category: f.category,
        size: f.file.size,
        uploadedAt,
      }));
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...existing, ...records]));
      setSubmitted(true);
      toast.success("Documentación enviada correctamente");
    } catch {
      toast.error("No pudimos guardar tus documentos. Intentá nuevamente.");
    }
  };

  return (
    <div className="min-h-screen bg-muted/30 px-4 py-10">
      <div className="mx-auto max-w-2xl">
        <div className="mb-8 flex justify-center">
          <HumaLogo />
        </div>

        {submitted ? (
          <Card className="p-10 text-center">
            <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-300">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <h1 className="mt-4 text-2xl font-black tracking-tight">¡Documentación enviada!</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Gracias por completar tu pre-boarding. El equipo de RRHH revisará tus documentos a la brevedad.
            </p>
          </Card>
        ) : (
          <Card className="p-8">
            <h1 className="text-2xl font-black tracking-tight">¡Bienvenido/a a HUMA!</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Antes de tu primer día necesitamos que nos envíes tu documentación de ingreso.
              Subí tus archivos en formato PDF, indicá un nombre y la categoría correspondiente.
            </p>

            <div
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={onDrop}
              className={`mt-6 flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-10 text-center transition-colors ${
                dragOver ? "border-primary bg-primary/5" : "border-border"
              }`}
            >
              <Upload className="h-8 w-8 text-muted-foreground" />
              <p className="text-sm font-medium">Arrastrá tus archivos PDF aquí</p>
              <p className="text-xs text-muted-foreground">o hacé clic para seleccionarlos desde tu equipo</p>
              <label>
                <input
                  type="file"
                  accept="application/pdf"
                  multiple
                  className="hidden"
                  onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }}
                />
                <span className="mt-2 inline-flex cursor-pointer items-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium hover:bg-accent">
                  Elegir archivos
                </span>
              </label>
            </div>

            {files.length > 0 && (
              <ul className="mt-6 space-y-3">
                {files.map((f) => (
                  <li key={f.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border p-3">
                    <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                      <FileText className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1 space-y-2">
                      <Input
                        value={f.name}
                        onChange={(e) => updateFile(f.id, { name: e.target.value })}
                        placeholder="Nombre del documento"
                      />
                      <Select value={f.category} onValueChange={(v) => updateFile(f.id, { category: v })}>
                        <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {DOC_CATEGORIES.map((c) => (
                            <SelectItem key={c} value={c}>{c}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={() => removeFile(f.id)} aria-label="Quitar archivo">
                      <X className="h-4 w-4" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}

            <Button className="mt-6 w-full" size="lg" onClick={handleSubmit}>
              Enviar
            </Button>
          </Card>
        )}
      </div>
    </div>
  );
}
