import { describe, expect, it } from "vitest";
import {
  DOCUMENT_FILE_TYPES,
  MAX_FILE_BYTES,
  PREBOARDING_FILE_TYPES,
  RECORD_FILE_TYPES,
  acceptAttr,
  fileExtension,
  precheckFile,
} from "./limits";
import { FILE_ERROR_STATUS, fileErrorCode, isFinalFileError } from "./types";

describe("limits", () => {
  it("bucket allowlist matches the record types", () => {
    expect(RECORD_FILE_TYPES).toEqual(["pdf", "png", "jpeg", "webp", "docx", "xlsx"]);
    expect(DOCUMENT_FILE_TYPES).toEqual(["pdf"]);
    expect(PREBOARDING_FILE_TYPES).toEqual(["pdf", "png", "jpeg", "webp"]);
  });

  it("fileExtension", () => {
    expect(fileExtension("a.PDF")).toBe("pdf");
    expect(fileExtension("dir/x.tar.gz")).toBe("gz");
    expect(fileExtension(".bashrc")).toBe("");
    expect(fileExtension("noext")).toBe("");
  });

  it("acceptAttr lists extensions and MIME types", () => {
    expect(acceptAttr(PREBOARDING_FILE_TYPES)).toBe(
      ".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp",
    );
  });

  it("precheckFile", () => {
    expect(precheckFile({ name: "a.pdf", size: 10 }, DOCUMENT_FILE_TYPES)).toBeNull();
    expect(precheckFile({ name: "a.docx", size: 10 }, DOCUMENT_FILE_TYPES)).toBe(
      "unsupported_type",
    );
    expect(precheckFile({ name: "a.pdf", size: MAX_FILE_BYTES + 1 }, DOCUMENT_FILE_TYPES)).toBe(
      "too_large",
    );
    expect(precheckFile({ name: "a.pdf", size: 0 }, DOCUMENT_FILE_TYPES)).toBe("invalid");
    expect(precheckFile({ name: "foto.JPEG", size: 1 }, PREBOARDING_FILE_TYPES)).toBeNull();
  });
});

describe("fileErrorCode", () => {
  it("reads codes from errors, including auth and people codes", () => {
    expect(fileErrorCode(new Error("unsupported_type"))).toBe("unsupported_type");
    expect(fileErrorCode(new Error("forbidden"))).toBe("forbidden");
    expect(fileErrorCode(new Error("UNAUTHENTICATED"))).toBe("unauthenticated");
    expect(fileErrorCode(new Error("<html>boom"))).toBe("failed");
    expect(fileErrorCode("too_large")).toBe("too_large");
  });

  it("statuses and finality", () => {
    expect(FILE_ERROR_STATUS.too_large).toBe(413);
    expect(FILE_ERROR_STATUS.link_invalid).toBe(410);
    expect(isFinalFileError(new Error("rate_limited"))).toBe(false);
    expect(isFinalFileError(new Error("storage_failed"))).toBe(false);
    expect(isFinalFileError(new Error("type_mismatch"))).toBe(true);
  });
});
