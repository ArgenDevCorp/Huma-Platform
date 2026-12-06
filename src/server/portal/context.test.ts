import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start/server", () => ({ setResponseStatus: vi.fn() }));
vi.mock("../auth/clients", () => ({ createUserClient: () => ({}) }));
vi.mock("../auth/cookies", () => ({ readPortalOrg: () => undefined }));
vi.mock("../request-ip", () => ({ clientIp: () => null }));

import type { Session } from "../auth/session";
import { pickPortalAccount, requirePortal } from "./context";

const a1 = {
  id: "a1",
  organizationId: "o1",
  organizationName: "Uno",
  organizationTimezone: "UTC",
  employeeId: "e1",
};
const a2 = { ...a1, id: "a2", organizationId: "o2", employeeId: "e2" };

function session(accounts: Session["employeeAccounts"]): Session {
  return {
    user: { id: "u1", email: "u@x.test" },
    profile: null,
    memberships: [],
    employeeAccounts: accounts,
    activeOrganizationId: null,
    accessToken: "t",
  };
}

describe("requirePortal", () => {
  it("uses the cookie only when there is an account in that org", () => {
    expect(pickPortalAccount([a1, a2], "o2")).toBe(a2);
    expect(pickPortalAccount([a1, a2], "o9")).toBe(a1);
    expect(pickPortalAccount([a1, a2], undefined)).toBe(a1);
  });

  it("builds the context from the account", () => {
    const ctx = requirePortal(session([a1, a2]), "o2");
    expect(ctx).toMatchObject({ userId: "u1", orgId: "o2", employeeId: "e2", timezone: "UTC" });
  });

  it("rejects a session without portal accounts", () => {
    expect(() => requirePortal(session([]), undefined)).toThrow("forbidden");
  });
});
