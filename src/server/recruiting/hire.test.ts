import { beforeEach, describe, expect, it, vi } from "vitest";

import { APP_MODULES, type ModuleAccess } from "@/lib/people/types";
import { recruitingHireInputSchema } from "@/lib/recruiting/hire-schemas";
import type { PeopleContext } from "@/server/people/context";
import { prepareHireRpcArgs } from "@/server/people/service";
import { confirmHire } from "./hire";

vi.mock("@tanstack/react-start/server", () => ({ setResponseStatus: vi.fn() }));
vi.mock("@/server/people/service", () => ({ prepareHireRpcArgs: vi.fn() }));

const orgId = "10000000-0000-4000-8000-000000000001";
const jobId = "20000000-0000-4000-8000-000000000001";
const applicationId = "30000000-0000-4000-8000-000000000001";
const employeeId = "40000000-0000-4000-8000-000000000001";

const input = recruitingHireInputSchema.parse({
  orgId,
  jobId,
  applicationId,
  expectedVersion: 1,
  hire: {
    employee: {
      firstName: "Jamie",
      position: "Analyst",
      departmentName: "Support",
      modality: "remote",
      contractType: "employee",
      workSchedule: "full_time",
      hireDate: "2026-12-15",
    },
    personal: { hasChildren: false, hasUniversity: false },
    sensitive: { documentType: "dni", documentNumber: "12345678" },
    startOnboarding: false,
  },
});

function mockContext(permissions: Partial<ModuleAccess> = { recruiting: "edit", records: "edit" }) {
  const rpc = vi.fn();
  const access = {
    ...(Object.fromEntries(APP_MODULES.map((module) => [module, "none"])) as ModuleAccess),
    ...permissions,
  };
  const ctx = { orgId, access, db: { rpc } } as unknown as PeopleContext;
  return { ctx, rpc };
}

describe("ATS hire adapter", () => {
  beforeEach(() => {
    vi.mocked(prepareHireRpcArgs).mockReset();
    vi.mocked(prepareHireRpcArgs).mockResolvedValue({
      p_org: orgId,
      p_employee: { ...input.hire.employee, id: employeeId },
      p_personal: input.hire.personal,
      p_sensitive: { documentNumber: "synthetic encrypted envelope" },
      p_start_onboarding: false,
      p_draft_id: null,
      p_ip: null,
    });
  });

  it("passes the shared People preparation to the atomic ATS RPC", async () => {
    const { ctx, rpc } = mockContext();
    rpc.mockResolvedValue({
      data: [
        {
          employee_id: employeeId,
          file_number: 4,
          employee_stage: "upcoming_hire",
          application_version: 2,
          job_status: "closed",
        },
      ],
      error: null,
    });

    await expect(confirmHire(ctx, input)).resolves.toEqual({
      id: employeeId,
      fileNumber: "LG-0004",
      stage: "upcoming_hire",
      applicationVersion: 2,
      jobStatus: "closed",
    });
    expect(prepareHireRpcArgs).toHaveBeenCalledWith(ctx, input.hire);
    expect(rpc).toHaveBeenCalledWith(
      "recruiting_confirm_hire",
      expect.objectContaining({
        p_org: orgId,
        p_job: jobId,
        p_application: applicationId,
        p_expected_version: 1,
        p_sensitive: { documentNumber: "synthetic encrypted envelope" },
      }),
    );
    expect(JSON.stringify(rpc.mock.calls)).not.toContain("12345678");
  });

  it("requires both scopes before preparing sensitive data", async () => {
    const { ctx, rpc } = mockContext({ recruiting: "edit" });
    await expect(confirmHire(ctx, input)).rejects.toThrow("forbidden");
    expect(prepareHireRpcArgs).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rejects stale organization context before touching the hire payload", async () => {
    const { ctx, rpc } = mockContext();
    await expect(confirmHire(ctx, { ...input, orgId: employeeId })).rejects.toThrow("forbidden");
    expect(prepareHireRpcArgs).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    { code: "40001", message: "conflict", expected: "conflict" },
    { code: "P0001", message: "capacity_reached", expected: "capacity_reached" },
    { code: "23505", message: "employees_org_work_email_key", expected: "duplicate_email" },
  ])(
    "maps $expected without forwarding the database detail",
    async ({ code, message, expected }) => {
      const { ctx, rpc } = mockContext();
      rpc.mockResolvedValue({ data: null, error: { code, message, details: "internal detail" } });
      await expect(confirmHire(ctx, input)).rejects.toMatchObject({ message: expected });
    },
  );
});
