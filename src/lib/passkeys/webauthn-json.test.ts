import { describe, expect, it } from "vitest";
import {
  base64UrlToBytes,
  bytesToBase64Url,
  creationOptionsFromJson,
  credentialToJson,
  isCancellation,
  requestOptionsFromJson,
} from "./webauthn-json";

const bytes = (...values: number[]) => new Uint8Array(values);

describe("base64url", () => {
  it("round-trips arbitrary bytes without padding", () => {
    for (const sample of [bytes(), bytes(0), bytes(251, 255), bytes(1, 2, 3, 4, 5, 250, 251)]) {
      const encoded = bytesToBase64Url(sample);
      expect(encoded).not.toMatch(/[+/=]/);
      expect(Array.from(base64UrlToBytes(encoded))).toEqual(Array.from(sample));
    }
  });
});

describe("options conversion", () => {
  it("converts request options", () => {
    const out = requestOptionsFromJson({
      challenge: bytesToBase64Url(bytes(1, 2, 3)),
      rpId: "localhost",
      allowCredentials: [{ id: bytesToBase64Url(bytes(9)), type: "public-key" }],
    });
    expect(Array.from(new Uint8Array(out.challenge as ArrayBuffer))).toEqual([1, 2, 3]);
    expect(out.rpId).toBe("localhost");
    const id = out.allowCredentials![0].id as Uint8Array;
    expect(Array.from(id)).toEqual([9]);
  });

  it("converts creation options", () => {
    const out = creationOptionsFromJson({
      challenge: bytesToBase64Url(bytes(4)),
      rp: { id: "localhost", name: "HUMA" },
      user: { id: bytesToBase64Url(bytes(7, 8)), name: "a@b.com", displayName: "A" },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }],
      excludeCredentials: [{ id: bytesToBase64Url(bytes(5)), type: "public-key" }],
    });
    expect(Array.from(out.user.id as Uint8Array)).toEqual([7, 8]);
    expect(out.user.name).toBe("a@b.com");
    expect(Array.from(out.excludeCredentials![0].id as Uint8Array)).toEqual([5]);
  });
});

describe("credentialToJson", () => {
  it("serializes an assertion manually", () => {
    const json = credentialToJson({
      id: "abc",
      rawId: bytes(1, 2).buffer,
      type: "public-key",
      authenticatorAttachment: "platform",
      response: {
        clientDataJSON: bytes(3).buffer,
        authenticatorData: bytes(4).buffer,
        signature: bytes(5).buffer,
        userHandle: bytes(6).buffer,
      },
      getClientExtensionResults: () => ({}),
    });
    expect(json).toEqual({
      id: "abc",
      rawId: bytesToBase64Url(bytes(1, 2)),
      type: "public-key",
      authenticatorAttachment: "platform",
      response: {
        clientDataJSON: bytesToBase64Url(bytes(3)),
        authenticatorData: bytesToBase64Url(bytes(4)),
        signature: bytesToBase64Url(bytes(5)),
        userHandle: bytesToBase64Url(bytes(6)),
      },
      clientExtensionResults: {},
    });
  });

  it("serializes an attestation with transports", () => {
    const json = credentialToJson({
      id: "x",
      rawId: bytes(1).buffer,
      type: "public-key",
      response: {
        clientDataJSON: bytes(2).buffer,
        attestationObject: bytes(3).buffer,
        getTransports: () => ["internal"],
      },
    });
    expect(json.response).toEqual({
      clientDataJSON: bytesToBase64Url(bytes(2)),
      attestationObject: bytesToBase64Url(bytes(3)),
      transports: ["internal"],
    });
  });

  it("prefers the browser's toJSON", () => {
    const json = credentialToJson({
      id: "x",
      rawId: bytes(1).buffer,
      type: "public-key",
      response: {},
      toJSON: () => ({ native: true }),
    });
    expect(json).toEqual({ native: true });
  });
});

describe("isCancellation", () => {
  it("detects NotAllowedError only", () => {
    expect(isCancellation({ name: "NotAllowedError" })).toBe(true);
    expect(isCancellation(new Error("x"))).toBe(false);
    expect(isCancellation(null)).toBe(false);
  });
});
