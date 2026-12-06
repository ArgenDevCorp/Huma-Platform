/**
 * WebAuthn <-> JSON for the passkey ceremonies (B21 decision 12, no new dependencies).
 * Uses `PublicKeyCredential.parse*OptionsFromJSON` and `credential.toJSON()` when the browser
 * has them, and this base64url fallback otherwise.
 */

type Json = Record<string, unknown>;

export function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(padded + "===".slice((padded.length + 3) % 4));
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

export function bytesToBase64Url(value: ArrayBuffer | ArrayBufferView): string {
  const bytes =
    value instanceof ArrayBuffer
      ? new Uint8Array(value)
      : new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function convertDescriptors(list: unknown): PublicKeyCredentialDescriptor[] | undefined {
  if (!Array.isArray(list)) return undefined;
  return list.map((d: Json) => ({
    ...(d as object),
    type: "public-key",
    id: base64UrlToBytes(String(d.id)),
  })) as PublicKeyCredentialDescriptor[];
}

/** Server JSON (`options` of /passkeys/authentication/options) -> `navigator.credentials.get`. */
export function requestOptionsFromJson(json: Json): PublicKeyCredentialRequestOptions {
  return {
    ...(json as object),
    challenge: base64UrlToBytes(String(json.challenge)),
    allowCredentials: convertDescriptors(json.allowCredentials),
  } as unknown as PublicKeyCredentialRequestOptions;
}

/** Server JSON (`options` of /passkeys/registration/options) -> `navigator.credentials.create`. */
export function creationOptionsFromJson(json: Json): PublicKeyCredentialCreationOptions {
  const user = (json.user ?? {}) as Json;
  return {
    ...(json as object),
    challenge: base64UrlToBytes(String(json.challenge)),
    user: { ...(user as object), id: base64UrlToBytes(String(user.id)) },
    excludeCredentials: convertDescriptors(json.excludeCredentials),
  } as unknown as PublicKeyCredentialCreationOptions;
}

type CredentialLike = {
  id: string;
  rawId: ArrayBuffer;
  type: string;
  authenticatorAttachment?: string | null;
  response: Record<string, unknown>;
  getClientExtensionResults?: () => unknown;
  toJSON?: () => unknown;
};

/** Credential -> JSON for the verify step (RegistrationResponseJSON / AuthenticationResponseJSON). */
export function credentialToJson(credential: CredentialLike): Json {
  if (typeof credential.toJSON === "function") {
    try {
      return credential.toJSON() as Json;
    } catch {
      // Fall through to the manual conversion.
    }
  }
  const response: Json = {};
  const r = credential.response;
  for (const key of [
    "clientDataJSON",
    "attestationObject",
    "authenticatorData",
    "signature",
    "userHandle",
  ]) {
    const value = r[key];
    if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) {
      response[key] = bytesToBase64Url(value as ArrayBuffer);
    }
  }
  if (typeof r.getTransports === "function") {
    response.transports = (r.getTransports as () => string[]).call(r);
  }
  return {
    id: credential.id,
    rawId: bytesToBase64Url(credential.rawId),
    type: credential.type,
    authenticatorAttachment: credential.authenticatorAttachment ?? undefined,
    response,
    clientExtensionResults: credential.getClientExtensionResults?.() ?? {},
  };
}

type PkcStatic = {
  parseRequestOptionsFromJSON?: (json: unknown) => PublicKeyCredentialRequestOptions;
  parseCreationOptionsFromJSON?: (json: unknown) => PublicKeyCredentialCreationOptions;
};

function pkc(): PkcStatic | null {
  return typeof window !== "undefined" && "PublicKeyCredential" in window
    ? (window.PublicKeyCredential as unknown as PkcStatic)
    : null;
}

/** WebAuthn available (in-app browsers of mail clients often lack it: the button hides). */
export function webauthnSupported(): boolean {
  return (
    pkc() !== null &&
    typeof navigator !== "undefined" &&
    typeof navigator.credentials?.get === "function"
  );
}

/** Runs `navigator.credentials.get`. Throws the browser's DOMException (NotAllowedError = cancel). */
export async function getAssertion(options: Json): Promise<Json> {
  const P = pkc();
  const publicKey = P?.parseRequestOptionsFromJSON
    ? P.parseRequestOptionsFromJSON(options)
    : requestOptionsFromJson(options);
  const credential = await navigator.credentials.get({ publicKey });
  if (!credential) throw new DOMException("no credential", "NotAllowedError");
  return credentialToJson(credential as unknown as CredentialLike);
}

export async function createCredential(options: Json): Promise<Json> {
  const P = pkc();
  const publicKey = P?.parseCreationOptionsFromJSON
    ? P.parseCreationOptionsFromJSON(options)
    : creationOptionsFromJson(options);
  const credential = await navigator.credentials.create({ publicKey });
  if (!credential) throw new DOMException("no credential", "NotAllowedError");
  return credentialToJson(credential as unknown as CredentialLike);
}

/** The user closed or cancelled the browser dialog: back to the initial state, no message. */
export function isCancellation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { name?: unknown }).name === "NotAllowedError"
  );
}
