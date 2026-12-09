import { describe, expect, it } from "vitest";
import {
  applicationHistorySchema,
  applicationListInputSchema,
  applicationSchema,
  applicationVersionInputSchema,
  candidateSchema,
  jobDetailSchema,
  jobListInputSchema,
  jobSchema,
  recruitingErrorSchema,
} from "./contracts";
import {
  recruitingFixtureApplications,
  recruitingFixtureCandidates,
  recruitingFixtureHistory,
  recruitingFixtureJob,
  recruitingFixtureJobs,
} from "./fixtures";

describe("recruiting contracts", () => {
  it("validates fixtures for two organizations and a candidate in two jobs", () => {
    const job = jobDetailSchema.parse(recruitingFixtureJob);
    const jobs = recruitingFixtureJobs.map((item) => jobSchema.parse(item));
    const applications = recruitingFixtureApplications.map((item) => applicationSchema.parse(item));
    const history = recruitingFixtureHistory.map((item) => applicationHistorySchema.parse(item));
    expect(job.stages.map((stage) => stage.type)).toEqual(["applied", "interview"]);
    expect(new Set(jobs.map((item) => item.orgId)).size).toBe(2);
    expect(applications[0].candidateId).toBe(applications[1].candidateId);
    expect(applications[0].jobId).not.toBe(applications[1].jobId);
    expect(history.map((entry) => entry.type)).toEqual([
      "application.created",
      "application.stage_changed",
    ]);
  });

  it("rejects unknown lifecycle values, invalid capacity and invalid version", () => {
    expect(jobSchema.safeParse({ ...recruitingFixtureJob, status: "published" }).success).toBe(
      false,
    );
    expect(jobSchema.safeParse({ ...recruitingFixtureJob, capacity: 0 }).success).toBe(false);
    expect(
      applicationSchema.safeParse({ ...recruitingFixtureApplications[0], status: "interview" })
        .success,
    ).toBe(false);
    expect(
      applicationVersionInputSchema.safeParse({
        applicationId: recruitingFixtureApplications[0].id,
        expectedVersion: 1.5,
      }).success,
    ).toBe(false);
    expect(recruitingErrorSchema.safeParse({ code: "conflict" }).success).toBe(true);
    expect(recruitingErrorSchema.safeParse({ code: "bad_state" }).success).toBe(false);
  });

  it("rejects invalid filters and cursor tuples and parses valid filters", () => {
    const { id, updatedAt } = recruitingFixtureJob;
    const jobId = id;
    expect(jobListInputSchema.parse({ status: "open", cursor: { id, updatedAt } })).toEqual({
      status: "open",
      cursor: { id, updatedAt },
      limit: 25,
    });
    expect(jobListInputSchema.safeParse({ search: "  " }).success).toBe(false);
    expect(jobListInputSchema.safeParse({ status: "published" }).success).toBe(false);
    expect(jobListInputSchema.safeParse({ cursor: { updatedAt } }).success).toBe(false);
    expect(jobListInputSchema.safeParse({ cursor: { id, updatedAt: "yesterday" } }).success).toBe(
      false,
    );
    expect(applicationListInputSchema.safeParse({ jobId, stageId: "foreign" }).success).toBe(false);
    expect(applicationListInputSchema.safeParse({ jobId, limit: 101 }).success).toBe(false);
  });

  it("accepts absent and null optional fields in older and partial DTOs", () => {
    const job = jobSchema.parse(recruitingFixtureJob);
    const application = applicationSchema.parse(recruitingFixtureApplications[1]);
    const candidate = candidateSchema.parse(recruitingFixtureCandidates[1]);
    expect(job).not.toHaveProperty("description");
    expect(jobSchema.parse({ ...job, description: null }).description).toBeNull();
    expect(application).not.toHaveProperty("source");
    expect(application).not.toHaveProperty("employeeId");
    expect(applicationSchema.parse({ ...application, employeeId: null }).employeeId).toBeNull();
    expect(candidate).not.toHaveProperty("email");
    expect(applicationHistorySchema.parse(recruitingFixtureHistory[1])).not.toHaveProperty(
      "reason",
    );
  });
});
