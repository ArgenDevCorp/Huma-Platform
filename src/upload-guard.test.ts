import { describe, expect, it } from "vitest";
import { MAX_UPLOAD_REQUEST_BYTES } from "./lib/files/limits";
import { uploadSizeRejection } from "./upload-guard";

const MP = "multipart/form-data; boundary=x";

describe("uploadSizeRejection", () => {
  it("ignores non-multipart and non-POST requests", () => {
    expect(uploadSizeRejection("POST", "application/json", null)).toBeNull();
    expect(uploadSizeRejection("GET", MP, null)).toBeNull();
  });

  it("requires Content-Length on multipart", async () => {
    const res = uploadSizeRejection("POST", MP, null);
    expect(res?.status).toBe(411);
    expect(await res?.text()).toBe("too_large");
    expect(uploadSizeRejection("POST", MP, "abc")?.status).toBe(411);
  });

  it("rejects bodies over the limit and passes the rest", () => {
    expect(uploadSizeRejection("POST", MP, String(MAX_UPLOAD_REQUEST_BYTES + 1))?.status).toBe(413);
    expect(uploadSizeRejection("POST", MP, String(MAX_UPLOAD_REQUEST_BYTES))).toBeNull();
  });
});
