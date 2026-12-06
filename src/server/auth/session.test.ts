import { beforeEach, describe, expect, it, vi } from "vitest";

let request: Request | null = new Request("https://x.test/dashboard");
const writeTokens = vi.fn();
const clearAuthCookies = vi.fn();

function jwt(expSecondsFromNow: number): string {
  const payload = btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + expSecondsFromNow }));
  return `h.${payload}.s`;
}

const refreshSession = vi.fn(async () => {
  await new Promise((r) => setTimeout(r, 5));
  return {
    data: { session: { access_token: jwt(3600), refresh_token: "rt-new" } },
    error: null,
  };
});
const getUser = vi.fn(async () => ({
  data: { user: { id: "u1", email: "a@x.test" } },
  error: null,
}));

vi.mock("@tanstack/react-start/server", () => ({
  getRequest: () => {
    if (!request) throw new Error("no request context");
    return request;
  },
  setResponseStatus: vi.fn(),
}));
vi.mock("./cookies", () => ({
  readTokens: () => ({ accessToken: jwt(-60), refreshToken: "rt-old" }),
  readActiveOrg: () => "o1",
  writeActiveOrg: vi.fn(),
  writeTokens,
  clearAuthCookies,
}));
vi.mock("./clients", () => {
  const query = {
    select: () => query,
    eq: () => query,
    order: async () => ({
      data: [
        {
          id: "m1",
          organization_id: "o1",
          role: "owner",
          organizations: { name: "Org", slug: "org", timezone: "UTC" },
        },
      ],
      error: null,
    }),
    maybeSingle: async () => ({ data: null, error: null }),
  };
  return {
    createAuthClient: () => ({ auth: { refreshSession, getUser } }),
    createUserClient: () => ({
      from: () => query,
      rpc: async () => ({
        data: [
          {
            account_id: "a1",
            organization_id: "o2",
            organization_name: "Otra",
            organization_timezone: null,
            employee_id: "e1",
          },
        ],
        error: null,
      }),
    }),
  };
});

describe("getSession per-request memo", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    request = new Request("https://x.test/dashboard");
  });

  it("refreshes an expired token once for three concurrent reads in the same request", async () => {
    const { getSession } = await import("./session");
    const [a, b, c] = await Promise.all([getSession(), getSession(), getSession()]);
    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(writeTokens).toHaveBeenCalledTimes(1);
    expect(a?.activeOrganizationId).toBe("o1");
    expect(b).toBe(a);
    expect(c).toBe(a);
  });

  it("reads the portal accounts apart from the memberships (B14)", async () => {
    const { getSession } = await import("./session");
    const session = await getSession();
    expect(session?.employeeAccounts).toEqual([
      {
        id: "a1",
        organizationId: "o2",
        organizationName: "Otra",
        organizationTimezone: "America/Argentina/Buenos_Aires",
        employeeId: "e1",
      },
    ]);
    expect(session?.activeOrganizationId).toBe("o1");
  });

  it("does not share the session across requests", async () => {
    const { getSession } = await import("./session");
    await getSession();
    request = new Request("https://x.test/dashboard");
    await getSession();
    expect(refreshSession).toHaveBeenCalledTimes(2);
  });

  it("does not memoize outside a request context", async () => {
    const { getSession } = await import("./session");
    request = null;
    await Promise.all([getSession(), getSession()]);
    expect(refreshSession).toHaveBeenCalledTimes(2);
  });

  it("bypasses the memo when fresh tokens are passed (just signed in)", async () => {
    const { getSession } = await import("./session");
    await getSession();
    await getSession({ accessToken: jwt(3600), refreshToken: "rt-fresh" });
    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(getUser).toHaveBeenCalledTimes(2);
  });

  it("drops a failed read so a later call in the same request can retry", async () => {
    const { getSession } = await import("./session");
    refreshSession.mockRejectedValueOnce(new Error("network"));
    await expect(getSession()).rejects.toThrow("network");
    await expect(getSession()).resolves.not.toBeNull();
    expect(refreshSession).toHaveBeenCalledTimes(2);
  });
});

describe("loadSessionReadOnly (B21)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("never refreshes nor touches cookies, even when the token does not validate", async () => {
    const { loadSessionReadOnly } = await import("./session");
    const cookies = await import("./cookies");
    getUser.mockResolvedValueOnce({ data: { user: null }, error: { message: "bad" } } as never);
    expect(await loadSessionReadOnly({ accessToken: jwt(3600) })).toBeNull();
    const ok = await loadSessionReadOnly({ accessToken: jwt(3600) });
    expect(ok?.user.id).toBe("u1");
    expect(refreshSession).not.toHaveBeenCalled();
    expect(writeTokens).not.toHaveBeenCalled();
    expect(clearAuthCookies).not.toHaveBeenCalled();
    expect(cookies.writeActiveOrg).not.toHaveBeenCalled();
  });
});
