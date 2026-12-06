/**
 * Auth server functions. Tokens never leave the server: they live in HttpOnly
 * cookies (huma-at / huma-rt) and responses only carry what the UI needs.
 */
import { createMiddleware, createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import * as actions from "@/server/auth/actions";
import * as mfa from "@/server/auth/mfa";
import {
  getAccessStep,
  getSsoRequirement,
  accessStep,
  type AccessStep,
} from "@/server/auth/sso-policy";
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
    /** B21 part C: SSO required from this date (null = not required). */
    ssoRequiredAt: string | null;
  }[];
  /** Employee portal accounts (B14): organization and record, never tokens. */
  employeeAccounts: {
    organizationId: string;
    organizationName: string;
    organizationTimezone: string;
    employeeId: string;
  }[];
  activeOrganizationId: string | null;
};

export function toClient(session: Session): ClientSession {
  return {
    user: session.user,
    profile: session.profile,
    memberships: session.memberships.map((m) => ({
      organizationId: m.organizationId,
      organizationName: m.organizationName,
      organizationSlug: m.organizationSlug,
      organizationTimezone: m.organizationTimezone,
      role: m.role,
      ssoRequiredAt: m.ssoRequiredAt,
    })),
    employeeAccounts: session.employeeAccounts.map((a) => ({
      organizationId: a.organizationId,
      organizationName: a.organizationName,
      organizationTimezone: a.organizationTimezone,
      employeeId: a.employeeId,
    })),
    activeOrganizationId: session.activeOrganizationId,
  };
}

/**
 * Session only, without the MFA step (B10 A4). For the MFA functions themselves and the
 * organization switch; everything else uses `authMiddleware`.
 */
export const sessionMiddleware = createMiddleware({ type: "function" }).server(async ({ next }) => {
  const session = await getSession();
  if (!session) failAuth("UNAUTHENTICATED");
  return next({ context: { session } });
});

/**
 * Reusable guard for server functions: injects `context.session` or throws. A session that
 * still owes the MFA step (challenge, or an owner/admin who must enroll) gets 403.
 */
export const authMiddleware = createMiddleware({ type: "function" }).server(async ({ next }) => {
  const session = await getSession();
  if (!session) failAuth("UNAUTHENTICATED");
  let step: AccessStep;
  try {
    step = await getAccessStep(session);
  } catch {
    console.error("auth.mfa.state_error");
    failAuth("FORBIDDEN");
  }
  if (step !== "ok") failAuth("FORBIDDEN");
  return next({ context: { session } });
});

const email = z.string().trim().toLowerCase().email().max(255);
const password = z.string().min(8).max(72);
const name = z.string().trim().min(1).max(100);
/** Turnstile widget token (B10 A3); empty when the widget is not shown. */
const captchaToken = z.string().max(2048).optional();

/** Public Turnstile site key for login, forgot password and accept invite (null = off). */
export const getAuthCaptchaConfigFn = createServerFn({ method: "GET" }).handler(async () => ({
  siteKey: actions.authCaptchaSiteKey(),
}));

/** B21 decision 3: sign-in methods to show in this environment (always includes password). */
export const getLoginMethodsFn = createServerFn({ method: "GET" }).handler(async () => {
  const { serverEnv } = await import("@/server/env");
  return { methods: serverEnv.authMethods };
});

export const loginFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        email,
        password: z.string().min(1).max(72),
        redirect: z.string().max(2048).optional(),
        captchaToken,
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const result = await actions.login(data.email, data.password, data.captchaToken);
    // Without an explicit return path, members land in the dashboard and portal-only
    // accounts in the portal (B14).
    return result.ok ? { ok: true as const, to: safeRedirect(data.redirect, result.home) } : result;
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
  .validator((d: unknown) => z.object({ path: z.string().max(2048) }).parse(d))
  .handler(async ({ data }) => {
    const session = await getSession();
    if (session && (session.memberships.length > 0 || session.employeeAccounts.length > 0)) {
      // A pending MFA step goes back to /login, which shows the challenge or the enrollment.
      const step = await getAccessStep(session).catch(() => "challenge" as const);
      if (step === "ok") {
        // B14: a user with portal accounts only belongs in /portal, not in the dashboard.
        const portal = session.memberships.length === 0;
        return { session: toClient(session), redirect: null, portal };
      }
    }
    return { session: null, redirect: safeRedirect(data.path), portal: false };
  });

/**
 * Guard of the employee portal (B14): session, MFA step done and at least one portal account.
 * A member without a linked record gets `session` with `noAccount: true` (the portal shows
 * "no linked record" instead of an error).
 */
export const requirePortalSessionFn = createServerFn({ method: "GET" })
  .validator((d: unknown) => z.object({ path: z.string().max(2048) }).parse(d))
  .handler(async ({ data }) => {
    const session = await getSession();
    if (session) {
      const step = await getAccessStep(session).catch(() => "challenge" as const);
      if (
        step === "ok" &&
        (session.memberships.length > 0 || session.employeeAccounts.length > 0)
      ) {
        const { pickPortalAccount } = await import("@/server/portal/context");
        const { readPortalOrg } = await import("@/server/auth/cookies");
        const account = pickPortalAccount(session.employeeAccounts, readPortalOrg());
        return {
          session: toClient(session),
          redirect: null,
          noAccount: !account,
          portalOrganizationId: account?.organizationId ?? null,
        };
      }
    }
    return {
      session: null,
      redirect: safeRedirect(data.path, "/portal"),
      noAccount: false,
      portalOrganizationId: null,
    };
  });

export const requestPasswordResetFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ email, captchaToken }).parse(d))
  .handler(async ({ data }) => {
    try {
      // Limit and captcha errors do not depend on whether the account exists.
      return await actions.requestPasswordReset(data.email, data.captchaToken);
    } catch {
      console.error("auth.forgot.request_error");
    }
    // Always the same answer, whether or not the account exists.
    return { ok: true as const };
  });

export const resetPasswordFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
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
  .validator((d: unknown) => z.object({ token: z.string().max(256) }).parse(d))
  .handler(async ({ data }) => actions.previewInvitation(data.token));

export const acceptInvitationFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        token: z.string().max(256),
        firstName: name,
        lastName: name,
        password,
        captchaToken,
      })
      .parse(d),
  )
  .handler(async ({ data }) => actions.acceptInvitation(data));

export const switchOrganizationFn = createServerFn({ method: "POST" })
  .middleware([sessionMiddleware])
  .validator((d: unknown) => z.object({ organizationId: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => ({ ok: await actions.switchOrganization(data.organizationId) }));

// ---------------------------------------------------------------------------
// MFA (B10 A4)
// ---------------------------------------------------------------------------

export type ClientMfaStatus =
  | { signedIn: false }
  | {
      signedIn: true;
      step: AccessStep;
      aal: mfa.Aal;
      /** B21 part C: providers that satisfy the organization's SSO requirement. */
      ssoProviders: ("google" | "microsoft")[];
      /** B21 part C: SSO required from this date (grace period when in the future). */
      ssoRequiredAt: string | null;
      factorId: string | null;
      role: MemberRole | null;
      /** ISO date from which MFA is mandatory for owners/admins of the active org. */
      enforcedAt: string | null;
      required: boolean;
      inForce: boolean;
      /** Where this session lands; null = neither an active member nor a portal account. */
      home: "/dashboard" | "/portal" | null;
    };

export const getMfaStatusFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<ClientMfaStatus> => {
    const session = await getSession();
    if (!session) return { signedIn: false };
    const state = await mfa.getMfaState(session, true);
    // B21 decision 29: the SSO step goes before the MFA one.
    const sso = await getSsoRequirement(session).catch(() => null);
    return {
      signedIn: true,
      step: accessStep(state.step, sso),
      ssoProviders: sso?.providers ?? [],
      ssoRequiredAt: sso?.requiredAt ?? null,
      aal: state.aal,
      factorId: state.factorId,
      role: state.requirement?.role ?? null,
      enforcedAt: state.requirement?.enforcedAt ?? null,
      required: state.requirement?.required ?? false,
      inForce: state.requirement?.inForce ?? false,
      home:
        session.memberships.length > 0 || session.employeeAccounts.length > 0
          ? actions.homeFor(session)
          : null,
    };
  },
);

export const mfaEnrollFn = createServerFn({ method: "POST" })
  .middleware([sessionMiddleware])
  .handler(async ({ context }) => mfa.enroll(context.session));

export const mfaVerifyFn = createServerFn({ method: "POST" })
  .middleware([sessionMiddleware])
  .validator((d: unknown) =>
    z
      .object({
        factorId: z.string().uuid(),
        code: z.string().trim().max(6),
        redirect: z.string().max(2048).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const result = await mfa.verify(context.session, data.factorId, data.code);
    return result.ok ? { ok: true as const, to: safeRedirect(data.redirect) } : result;
  });

export const mfaUnenrollFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => z.object({ factorId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => mfa.unenroll(context.session, data.factorId));

export const setMfaEnforcementFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) =>
    z.object({ organizationId: z.string().uuid(), enabled: z.boolean() }).parse(d),
  )
  .handler(async ({ data, context }) =>
    mfa.setEnforcement(context.session, data.organizationId, data.enabled),
  );
