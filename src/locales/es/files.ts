// Shared texts of the B3 files layer: error codes (src/lib/files/types.ts), upload hints and
// the download dialog. Append-only keys.
export default {
  errors: {
    unauthenticated: "Tu sesión expiró. Volvé a iniciar sesión.",
    forbidden: "No tenés permiso para realizar esta acción.",
    not_found: "No encontramos el archivo o el registro.",
    invalid: "Revisá los datos ingresados.",
    too_large: "El archivo supera el máximo de 10 MB.",
    unsupported_type: "Ese tipo de archivo no está permitido.",
    type_mismatch: "La extensión del archivo no coincide con su contenido.",
    file_infected: "El archivo fue bloqueado por el análisis de seguridad.",
    file_blocked: "Este archivo está bloqueado y no se puede descargar.",
    file_pending_scan:
      "Estamos revisando este archivo con el antivirus. Vas a poder descargarlo en unos minutos.",
    invalid_transition: "El documento ya no está pendiente.",
    duplicate_folder: "Ya existe una carpeta con ese nombre.",
    duplicate_document: "No pudimos guardar el número de documento. Revisalo o consultá con RRHH.",
    quota_exceeded: "Alcanzaste el máximo de archivos para este link.",
    consent_required: "Primero tenés que aceptar el tratamiento de tus datos.",
    consent_outdated: "El texto de consentimiento cambió. Recargá la página.",
    link_invalid: "Este link ya no está activo.",
    rate_limited: "Demasiados intentos. Probá de nuevo en unos minutos.",
    storage_failed: "No pudimos guardar el archivo. Intentá nuevamente.",
    failed: "Ocurrió un error. Intentá nuevamente.",
    encryption_unavailable:
      "No podemos guardar datos sensibles en este momento. Probá más tarde o consultá con RRHH.",
  },
  hints: {
    maxSize: "Máximo 10 MB por archivo.",
    recordTypes: "PDF, JPG, PNG, WEBP, DOCX o XLSX",
    documentTypes: "Solo PDF",
    preboardingTypes: "PDF, JPG, PNG o WEBP (podés subir fotos de tus documentos)",
  },
  download: {
    title: "Detalle del archivo",
    fileName: "Archivo",
    size: "Tamaño",
    type: "Tipo",
    uploadedAt: "Subido el",
    button: "Descargar",
    downloading: "Preparando descarga…",
    noFile: "Este registro no tiene un archivo adjunto.",
    notScanned:
      "Los archivos todavía no se analizan con antivirus: se descargan a tu equipo y no se abren en el navegador.",
  },
};
