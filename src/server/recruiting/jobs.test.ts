import { describe, expect, it, vi } from "vitest";
import type { PeopleContext } from "@/server/people/context";
import { commandJob, listJobs } from "./jobs";

const orgId = "10000000-0000-4000-8000-000000000001";
const otherOrgId = "10000000-0000-4000-8000-000000000002";
const jobId = "20000000-0000-4000-8000-000000000001";
const cursorJobId = "20000000-0000-4000-8000-000000000002";
const laterJobId = "20000000-0000-4000-8000-000000000000";
const updatedAt = "2030-01-10T12:00:00.000Z";

const job = {
  id: jobId,
  organization_id: orgId,
  title: "Vacante sintética",
  status: "draft",
  capacity: 1,
  updated_at: updatedAt,
  description: null,
  version: 1,
};

describe("recruiting vacancy service", () => {
  it("scopes listing to the session and resumes after the complete descending tuple", async () => {
    const query = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      ilike: vi.fn().mockReturnThis(),
      or: vi.fn().mockResolvedValue({
        data: [job, { ...job, id: laterJobId }],
        error: null,
      }),
    };
    const rpc = vi.fn().mockResolvedValue({
      data: [
        {
          job_id: jobId,
          filled: 0,
          active: 2,
          new_applications: 1,
          unresolved: 0,
          owner_name: "Ana Owner",
          my_access: "edit",
          on_team: false,
        },
      ],
      error: null,
    });
    const db = { from: vi.fn().mockReturnValue(query), rpc };
    const context = { db, orgId } as unknown as PeopleContext;
    const result = await listJobs(context, {
      orgId: otherOrgId,
      limit: 1,
      status: "draft",
      search: "100%_",
      cursor: { updatedAt, id: cursorJobId },
    });

    expect(db.from).toHaveBeenCalledWith("recruiting_jobs");
    expect(query.eq).toHaveBeenCalledWith("organization_id", orgId);
    expect(query.eq).toHaveBeenCalledWith("status", "draft");
    expect(query.order.mock.calls).toEqual([
      ["updated_at", { ascending: false }],
      ["id", { ascending: false }],
    ]);
    expect(query.limit).toHaveBeenCalledWith(2);
    expect(query.ilike).toHaveBeenCalledWith("title", "%100\\%\\_%");
    expect(query.or).toHaveBeenCalledWith(
      `updated_at.lt.${updatedAt},and(updated_at.eq.${updatedAt},id.lt.${cursorJobId})`,
    );
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({ id: jobId, orgId, version: 1 });
    expect(rpc).toHaveBeenCalledWith("recruiting_job_summaries", { p_org: orgId, p_jobs: [jobId] });
    expect(result.items[0].summary).toEqual({
      filled: 0,
      active: 2,
      newApplications: 1,
      unresolved: 0,
      ownerName: "Ana Owner",
      myAccess: "edit",
      onTeam: false,
    });
    expect(result.nextCursor).toEqual({ id: jobId, updatedAt });
  });

  it("keeps only the actor's team vacancies for the assigned scope", async () => {
    const query = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      then: (resolve: (value: unknown) => void) => resolve({ data: [], error: null }),
    };
    const db = { from: vi.fn().mockReturnValue(query), rpc: vi.fn() };
    const context = { db, orgId, userId: laterJobId } as unknown as PeopleContext;
    await listJobs(context, { orgId, limit: 25, scope: "assigned" });
    expect(query.select.mock.calls[0][0]).toContain("recruiting_job_team!inner");
    expect(query.eq).toHaveBeenCalledWith("mine.user_id", laterJobId);
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it("returns a stable version conflict and binds the RPC to the session organization", async () => {
    const single = vi.fn().mockResolvedValue({ data: null, error: { code: "40001" } });
    const db = { rpc: vi.fn().mockReturnValue({ single }) };
    const context = { db, orgId } as unknown as PeopleContext;

    await expect(
      commandJob(context, {
        orgId: otherOrgId,
        jobId,
        action: "set_status",
        status: "open",
        expectedVersion: 1,
      }),
    ).resolves.toEqual({ kind: "conflict" });

    expect(db.rpc).toHaveBeenCalledWith("recruiting_set_job_status", {
      p_org: orgId,
      p_job: jobId,
      p_expected_version: 1,
      p_status: "open",
    });
  });

  it("deletes a stage and reports a stage in use without throwing (ATS-09)", async () => {
    const single = vi
      .fn()
      .mockResolvedValue({ data: null, error: { code: "P0001", message: "stage_in_use" } });
    const db = { rpc: vi.fn().mockReturnValue({ single }) };
    const context = { db, orgId } as unknown as PeopleContext;

    await expect(
      commandJob(context, {
        orgId,
        jobId,
        action: "delete_stage",
        stageId: laterJobId,
        expectedVersion: 3,
      }),
    ).resolves.toEqual({ kind: "stage_in_use" });

    expect(db.rpc).toHaveBeenCalledWith("recruiting_delete_stage", {
      p_org: orgId,
      p_job: jobId,
      p_expected_version: 3,
      p_stage: laterJobId,
    });
  });
});
