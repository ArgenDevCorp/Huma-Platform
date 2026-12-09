import {
  recruitingJobDetailSchema,
  recruitingJobPageSchema,
  recruitingJobSchema,
  type RecruitingJobCommand,
  type RecruitingJobsInput,
} from "@/lib/recruiting/job-schemas";
import { failDb, PeopleError, type PeopleContext } from "@/server/people/context";
import { escapeLike } from "@/server/people/service";

const jobColumns = "id, organization_id, title, status, capacity, updated_at, description, version";

type JobRow = {
  id: string;
  organization_id: string;
  title: string;
  status: string;
  capacity: number;
  updated_at: string;
  description: string | null;
  version: number;
};

function mapJob(row: JobRow) {
  return recruitingJobSchema.parse({
    ...row,
    orgId: row.organization_id,
    updatedAt: row.updated_at,
  });
}

export async function listJobs(context: PeopleContext, input: RecruitingJobsInput) {
  let query = context.db
    .from("recruiting_jobs")
    .select(jobColumns)
    .eq("organization_id", context.orgId)
    .order("updated_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(input.limit + 1);
  if (input.status) query = query.eq("status", input.status);
  if (input.search) query = query.ilike("title", `%${escapeLike(input.search)}%`);
  if (input.cursor) {
    const { updatedAt, id } = input.cursor;
    query = query.or(`updated_at.lt.${updatedAt},and(updated_at.eq.${updatedAt},id.lt.${id})`);
  }

  const { data, error } = await query;
  if (error) failDb(error, "recruiting jobs");
  const rows = data ?? [];
  const items = rows.slice(0, input.limit).map(mapJob);
  const last = items.at(-1);
  return recruitingJobPageSchema.parse({
    items,
    nextCursor:
      rows.length > input.limit && last ? { id: last.id, updatedAt: last.updatedAt } : null,
  });
}

export async function getJob(context: PeopleContext, jobId: string) {
  const { data, error } = await context.db
    .from("recruiting_jobs")
    .select(
      `${jobColumns}, stages:recruiting_stages(id,jobId:job_id,name,type,position), team:recruiting_job_team(userId:user_id,role,access)`,
    )
    .eq("organization_id", context.orgId)
    .eq("id", jobId)
    .maybeSingle();
  if (error) failDb(error, "recruiting job");
  if (!data) throw new PeopleError("not_found");
  const job = recruitingJobDetailSchema.parse({
    ...mapJob(data),
    stages: data.stages,
    team: data.team,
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
  if (error) failDb(error, `recruiting job ${input.action}`);
  return { kind: "ok", job: mapJob(data as JobRow) } as const;
}
