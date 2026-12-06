/**
 * Sign-in methods enabled per environment (B21 decision 3), from the Worker variable
 * `AUTH_METHODS=password,passkey,google,microsoft,email_code`.
 *
 * Without the variable only `password` is on, so a deploy never turns anything on by itself.
 * `password` is always included: it is the owner's break-glass and the recovery path.
 *
 * This is UX, not a security control: what really enables a method is turning it on in
 * Supabase Auth (anyone can call Supabase directly with the publishable key).
 */
export const LOGIN_METHODS = ["password", "passkey", "google", "microsoft", "email_code"] as const;
export type LoginMethod = (typeof LOGIN_METHODS)[number];

export function parseAuthMethods(raw: string | undefined | null): LoginMethod[] {
  const wanted = new Set(
    (raw ?? "")
      .split(",")
      .map((entry) => entry.trim().toLowerCase())
      .filter((entry) => entry.length > 0),
  );
  wanted.add("password");
  // Stable order, unknown values ignored.
  return LOGIN_METHODS.filter((method) => wanted.has(method));
}

export function isMethodEnabled(methods: readonly LoginMethod[], method: LoginMethod): boolean {
  return methods.includes(method);
}
