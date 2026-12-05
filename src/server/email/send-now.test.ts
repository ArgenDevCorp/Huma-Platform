import { describe, expect, it, vi } from "vitest";

const getRequest = vi.fn();
vi.mock("@tanstack/react-start/server", () => ({ getRequest: () => getRequest() }));
vi.mock("./runtime", () => ({ defaultWorkerDeps: () => ({}) }));

import { sendSoon } from "./send-now";
import type { WorkerDeps } from "./worker";

function deps(claim = vi.fn(async () => null)) {
  return { queue: { claim } } as unknown as WorkerDeps;
}

describe("sendSoon", () => {
  it("does nothing without an outbox id", async () => {
    const make = vi.fn(() => deps());
    await sendSoon(null, make);
    expect(make).not.toHaveBeenCalled();
  });

  it("awaits the claim when there is no request (vite dev, scripts)", async () => {
    getRequest.mockImplementation(() => {
      throw new Error("no request");
    });
    const claim = vi.fn(async () => null);
    await sendSoon("o1", () => deps(claim));
    expect(claim).toHaveBeenCalledWith("o1");
  });

  it("hands the work to waitUntil on workerd and passes the request origin", async () => {
    const waitUntil = vi.fn();
    getRequest.mockReturnValue({ url: "https://huma.sekai.com.ar/_serverFn/x", waitUntil });
    const make = vi.fn(() => deps());
    await sendSoon("o1", make);
    expect(waitUntil).toHaveBeenCalledTimes(1);
    await waitUntil.mock.calls[0][0];
    expect(make).toHaveBeenCalledWith("https://huma.sekai.com.ar");
  });

  it("never throws when the work fails", async () => {
    getRequest.mockReturnValue(undefined);
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const claim = vi.fn(async () => {
      throw new Error("db");
    });
    await expect(sendSoon("o1", () => deps(claim))).resolves.toBeUndefined();
    expect(err).toHaveBeenCalledWith("email.send_soon_error outbox=o1");
    err.mockRestore();
  });
});
