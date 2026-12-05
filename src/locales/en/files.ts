// Shared texts of the B3 files layer: error codes (src/lib/files/types.ts), upload hints and
// the download dialog. Append-only keys.
export default {
  errors: {
    unauthenticated: "Your session expired. Please sign in again.",
    forbidden: "You do not have permission to do this.",
    not_found: "We could not find the file or record.",
    invalid: "Please check the data you entered.",
    too_large: "The file exceeds the 10 MB limit.",
    unsupported_type: "That file type is not allowed.",
    type_mismatch: "The file extension does not match its content.",
    file_infected: "The file was blocked by the security scan.",
    file_blocked: "This file is blocked and cannot be downloaded.",
    file_pending_scan:
      "This file is being checked by the antivirus. You will be able to download it in a few minutes.",
    invalid_transition: "The document is no longer pending.",
    duplicate_folder: "A folder with that name already exists.",
    duplicate_document: "We could not save the document number. Check it or contact HR.",
    quota_exceeded: "You reached the maximum number of files for this link.",
    consent_required: "You first need to accept the processing of your data.",
    consent_outdated: "The consent text changed. Please reload the page.",
    link_invalid: "This link is no longer active.",
    rate_limited: "Too many attempts. Please try again in a few minutes.",
    storage_failed: "We could not store the file. Please try again.",
    failed: "Something went wrong. Please try again.",
    encryption_unavailable:
      "We can't save sensitive data right now. Try again later or contact HR.",
  },
  hints: {
    maxSize: "Up to 10 MB per file.",
    recordTypes: "PDF, JPG, PNG, WEBP, DOCX or XLSX",
    documentTypes: "PDF only",
    preboardingTypes: "PDF, JPG, PNG or WEBP (photos of your documents are fine)",
  },
  download: {
    title: "File details",
    fileName: "File",
    size: "Size",
    type: "Type",
    uploadedAt: "Uploaded on",
    button: "Download",
    downloading: "Preparing download…",
    noFile: "This record has no attached file.",
    notScanned:
      "Files are not virus-scanned yet: they are downloaded to your device and never opened in the browser.",
  },
};
