/**
 * Auth server functions. Tokens never leave the server: they live in HttpOnly
 * cookies (huma-at / huma-rt) and responses only carry what the UI needs.
 */
import { createMiddleware, createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import * as actions from "@/server/auth/actions";
import { safeRedirect } from "@/server/auth/redirect";
import { failAuth, getSession, type MemberRole, type Session } from "@/server/auth/session";

export type ClientSession = {
  user: { id: string; email: string };
  profile: { firstName: string; lastName: string; nickname: string | null; locale: string } | null;
  memberships: {
    organizationId: string;
    organizationName: string;
    organizationSlug: string;
    organizationTimezone: string;
    role: MemberRole;
  }[];
  activeOrganizationId: string | null;
};

function toClient(session: Session): ClientSession {
  return {
    user: session.user,
    profile: session.profile,
    memberships: session.memberships.map((m) => ({
      organizationId: m.organizationId,
      organizationName: m.organizationName,
      organizationSlug: m.organizationSlug,
      organizationTimezone: m.organizationTimezone,
      role: m.role,
    })),
    activeOrganizationId: session.activeOrganizationId,
  };
}

/** Reusable guard for server functions: injects `context.session` or throws. */
export const authMiddleware = createMiddleware({ type: "function" }).server(async ({ next }) => {
  const session = await getSession();
  if (!session) failAuth("UNAUTHENTICATED");
  return next({ context: { session } });
});

const email = z.string().trim().toLowerCase().email().max(255);
const password = z.string().min(8).max(72);
const name = z.string().trim().min(1).max(100);

export const loginFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        email,
        password: z.string().min(1).max(72),
        redirect: z.string().max(2048).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const result = await actions.login(data.email, data.password);
    return result.ok ? { ok: true as const, to: safeRedirect(data.redirect) } : result;
  });

export const logoutFn = createServerFn({ method: "POST" }).handler(async () => {
  await actions.logout();
  return { ok: true as const };
});

export const getCurrentUserFn = createServerFn({ method: "GET" }).handler(async () => {
  const session = await getSession();
  return session ? toClient(session) : null;
});

/**
 * Guard for protected routes (beforeLoad). Returns the session, or tells the
 * caller where to send an anonymous visitor, with a sanitised return path.
 */
export const requireSessionFn = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ path: z.string().max(2048) }).parse(d))
  .handler(async ({ data }) => {
    const session = await getSession();
    if (session && session.memberships.length > 0) {
      return { session: toClient(session), redirect: null };
    }
    return { session: null, redirect: safeRedirect(data.path) };
  });

export const requestPasswordResetFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ email }).parse(d))
  .handler(async ({ data }) => {
    try {
      await actions.requestPasswordReset(data.email);
    } catch (error) {
      console.error("password reset request error", error);
    }
    // Always the same answer, whether or not the account exists.
    return { ok: true as const };
  });

export const resetPasswordFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        password,
        tokenHash: z.string().max(512).optional(),
        accessToken: z.string().max(8192).optional(),
        refreshToken: z.string().max(512).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => actions.resetPassword(data));

export const getInvitationFn = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ token: z.string().max(256) }).parse(d))
  .handler(async ({ data }) => actions.previewInvitation(data.token));

export const acceptInvitationFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z.object({ token: z.string().max(256), firstName: name, lastName: name, password }).parse(d),
  )
  .handler(async ({ data }) => actions.acceptInvitation(data));

export const switchOrganizationFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator((d: unknown) => z.object({ organizationId: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => ({ ok: await actions.switchOrganization(data.organizationId) }));
