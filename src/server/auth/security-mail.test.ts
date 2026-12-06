import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("../supabase", () => ({ createAdminClient: () => ({ rpc }) }));

import { enqueuePasskeyAdded } from "./security-mail";

describe("enqueuePasskeyAdded", () => {
  beforeEach(() => rpc.mockReset());

  it("queues the passkey notice with an idempotency key per passkey", async () => {
    rpc.mockResolvedValue({ error: null });
    await enqueuePasskeyAdded("u1", "pk1", "Notebook");
    expect(rpc).toHaveBeenCalledWith("auth_enqueue_security_mail", {
      p_kind: "security_passkey_added",
      p_user_id: "u1",
      p_params: { passkeyName: "Notebook" },
      p_idempotency_key: "passkey_added:pk1",
    });
  });

  it("never throws when the queue fails", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    rpc.mockResolvedValue({ error: { code: "42501", message: "x" } });
    await expect(enqueuePasskeyAdded("u1", "pk1", null)).resolves.toBeUndefined();
    expect(rpc.mock.calls[0][1].p_params).toEqual({});
    expect(spy).toHaveBeenCalledWith("auth.security_mail.enqueue_failed", "42501");
    spy.mockRestore();
  });
});
