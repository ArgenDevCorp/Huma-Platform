import {
  recruitingJobDetailSchema,
  recruitingJobPageSchema,
  recruitingJobSchema,
  type RecruitingJobCommand,
  type RecruitingJobsInput,
} from "@/lib/recruiting/job-schemas";
import { failDb, PeopleError, type PeopleContext } from "@/server/people/context";
import { escapeLike } from "@/server/people/service";
import { z } from "zod";

const jobColumns =
  "id, organization_id, title, status, capacity, updated_at, description, version, location_id, department_id, owner_user_id";

type JobRow = {
  id: string;
  organization_id: string;
  title: string;
  status: string;
  capacity: number;
  updated_at: string;
  description: string | null;
  version: number;
  location_id: string | null;
  department_id: string | null;
  owner_user_id: string | null;
};

function mapJob(row: JobRow) {
  return recruitingJobSchema.parse({
    ...row,
    orgId: row.organization_id,
    updatedAt: row.updated_at,
    locationId: row.location_id,
    departmentId: row.department_id,
    ownerUserId: row.owner_user_id,
  });
}

const summaryRowSchema = z.object({
  job_id: z.guid(),
  filled: z.number(),
  active: z.number(),
  new_applications: z.number(),
  unresolved: z.number(),
  owner_name: z.string().nullable(),
  my_access: z.enum(["view", "edit"]),
  on_team: z.boolean(),
});

async function jobSummaries(context: PeopleContext, jobIds: string[]) {
  if (jobIds.length === 0) return new Map<string, z.infer<typeof summaryRowSchema>>();
  const { data, error } = await context.db.rpc("recruiting_job_summaries", {
    p_org: context.orgId,
    p_jobs: jobIds,
  });
  if (error) failDb(error, "recruiting job summaries");
  const rows = z.array(summaryRowSchema).parse(data ?? []);
  return new Map(rows.map((row) => [row.job_id, row]));
}

export async function listJobs(context: PeopleContext, input: RecruitingJobsInput) {
  const assigned = input.scope === "assigned";
  let query = context.db
    .from("recruiting_jobs")
    .select(assigned ? `${jobColumns}, mine:recruiting_job_team!inner(user_id)` : jobColumns)
    .eq("organization_id", context.orgId)
    .order("updated_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(input.limit + 1);
  if (assigned) query = query.eq("mine.user_id", context.userId);
  if (input.status) query = query.eq("status", input.status);
  if (input.search) query = query.ilike("title", `%${escapeLike(input.search)}%`);
  if (input.cursor) {
    const { updatedAt, id } = input.cursor;
    query = query.or(`updated_at.lt.${updatedAt},and(updated_at.eq.${updatedAt},id.lt.${id})`);
  }

  const { data, error } = await query;
  if (error) failDb(error, "recruiting jobs");
  const rows = (data ?? []) as unknown as JobRow[];
  const jobs = rows.slice(0, input.limit).map(mapJob);
  const summaries = await jobSummaries(
    context,
    jobs.map((job) => job.id),
  );
  const items = jobs.map((job) => {
    const summary = summaries.get(job.id);
    return summary
      ? {
          ...job,
          summary: {
            filled: summary.filled,
            active: summary.active,
            newApplications: summary.new_applications,
            unresolved: summary.unresolved,
            ownerName: summary.owner_name,
            myAccess: summary.my_access,
            onTeam: summary.on_team,
          },
        }
      : job;
  });
  const last = items.at(-1);
  return recruitingJobPageSchema.parse({
    items,
    nextCursor:
      rows.length > input.limit && last ? { id: last.id, updatedAt: last.updatedAt } : null,
  });
}

const personRowSchema = z.object({
  user_id: z.guid(),
  display_name: z.string(),
  team_role: z.enum(["recruiter", "hiring_manager"]).nullable(),
  team_access: z.enum(["view", "edit"]).nullable(),
});

export async function getJob(context: PeopleContext, jobId: string) {
  const { data, error } = await context.db
    .from("recruiting_jobs")
    .select(`${jobColumns}, stages:recruiting_stages(id,jobId:job_id,name,type,position)`)
    .eq("organization_id", context.orgId)
    .eq("id", jobId)
    .maybeSingle();
  if (error) failDb(error, "recruiting job");
  if (!data) throw new PeopleError("not_found");
  const [people, summaries] = await Promise.all([
    context.db.rpc("recruiting_job_people", { p_org: context.orgId, p_job: jobId }),
    jobSummaries(context, [jobId]),
  ]);
  if (people.error) failDb(people.error, "recruiting job people");
  const summary = summaries.get(jobId);
  if (!summary) throw new PeopleError("not_found");
  const rows = z.array(personRowSchema).parse(people.data ?? []);
  const job = recruitingJobDetailSchema.parse({
    ...mapJob(data as JobRow),
    stages: data.stages,
    myAccess: summary.my_access,
    ownerName: summary.owner_name,
    team: rows.flatMap((row) =>
      row.team_role && row.team_access
        ? [
            {
              userId: row.user_id,
              role: row.team_role,
              access: row.team_access,
              displayName: row.display_name,
            },
          ]
        : [],
    ),
    candidates: rows
      .filter((row) => !row.team_role)
      .map((row) => ({ userId: row.user_id, displayName: row.display_name })),
  });
  return { ...job, stages: job.stages.sort((a, b) => a.position - b.position) };
}

function jobRpc(context: PeopleContext, input: RecruitingJobCommand) {
  const org = { p_org: context.orgId };
  if (input.action === "create") {
    return context.db.rpc("recruiting_create_job", {
      ...org,
      p_title: input.title,
      p_description: input.description,
      p_capacity: input.capacity,
      p_applied_stage_name: input.appliedStageName,
      p_location: input.locationId ?? null,
      p_department: input.departmentId ?? null,
      p_stages: input.stages ?? null,
    });
  }

  const target = {
    ...org,
    p_job: input.jobId,
    p_expected_version: input.expectedVersion,
  };
  switch (input.action) {
    case "update":
      return context.db.rpc("recruiting_update_job", {
        ...target,
        p_title: input.title,
        p_description: input.description,
        p_capacity: input.capacity,
        p_location: input.locationId ?? null,
        p_department: input.departmentId ?? null,
        p_owner: input.ownerUserId ?? null,
      });
    case "set_status":
      return context.db.rpc("recruiting_set_job_status", {
        ...target,
        p_status: input.status,
      });
    case "set_team_member":
      return context.db.rpc("recruiting_set_job_team_member", {
        ...target,
        p_user: input.userId,
        p_role: input.assignment?.role ?? null,
        p_access: input.assignment?.access ?? null,
      });
    case "save_stage":
      return context.db.rpc("recruiting_save_stage", {
        ...target,
        p_stage: input.stageId,
        p_name: input.name,
        p_type: input.type,
      });
    case "delete_stage":
      return context.db.rpc("recruiting_delete_stage", {
        ...target,
        p_stage: input.stageId,
      });
    case "reorder_stages":
      return context.db.rpc("recruiting_reorder_stages", {
        ...target,
        p_stage_ids: input.stageIds,
      });
  }
}

export async function commandJob(context: PeopleContext, input: RecruitingJobCommand) {
  // PostgREST serializes a composite-returning RPC as a one-row result.
  const { data, error } = await jobRpc(context, input).single();
  if (error?.code === "40001") return { kind: "conflict" } as const;
  // ATS-09: the stage has (or had) applications; the database refuses to delete it.
  if (error?.code === "P0001" && error.message === "stage_in_use")
    return { kind: "stage_in_use" } as const;
  if (error) failDb(error, `recruiting job ${input.action}`);
  return { kind: "ok", job: mapJob(data as JobRow) } as const;
}

const locationRowSchema = z.object({
  id: z.guid(),
  city: z.string(),
  country: z.string(),
  archived: z.boolean(),
});

/** Company locations for the vacancy's "Sede" (recruiters may lack the people module). */
export async function listJobLocations(context: PeopleContext) {
  const { data, error } = await context.db.rpc("recruiting_locations", { p_org: context.orgId });
  if (error) failDb(error, "recruiting locations");
  return z.array(locationRowSchema).parse(data ?? []);
}

const departmentRowSchema = z.object({ id: z.guid(), name: z.string(), archived: z.boolean() });

/** Company areas for the vacancy (recruiters may lack the people module). */
export async function listJobDepartments(context: PeopleContext) {
  const { data, error } = await context.db.rpc("recruiting_departments", { p_org: context.orgId });
  if (error) failDb(error, "recruiting departments");
  return z.array(departmentRowSchema).parse(data ?? []);
}
