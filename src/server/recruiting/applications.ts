import {
  recruitingApplicationDetailSchema,
  recruitingApplicationsPageSchema,
  type AddRecruitingApplicationInput,
  type RecruitingApplicationsInput,
  type TransitionRecruitingApplicationInput,
} from "@/lib/recruiting/application-schemas";
import { rejectionReasonSchema, type RejectionReason } from "@/lib/recruiting/application-schemas";
import { applicationSchema } from "@/lib/recruiting/contracts";
import { z } from "zod";
import { failDb, PeopleError, type PeopleContext } from "@/server/people/context";
import { escapeLike } from "@/server/people/service";

const applicationColumns =
  "id,orgId:organization_id,jobId:job_id,candidateId:candidate_id,stageId:stage_id,status,version,updatedAt:updated_at,stageEnteredAt:stage_entered_at,source";
const applicationWithCandidate = `${applicationColumns},candidate:recruiting_candidates!inner(id,orgId:organization_id,firstName:first_name,lastName:last_name,email)`;
const historyColumns =
  "id,applicationId:application_id,applicationVersion:application_version,type,fromStageId:from_stage_id,toStageId:to_stage_id,reasonCode:reason_code,note,employeeId:employee_id,occurredAt:occurred_at";

function searchPattern(search: string) {
  // Escape both the LIKE pattern and the quoted string in the PostgREST filter.
  return JSON.stringify(`%${escapeLike(search)}%`);
}

export async function listApplications(context: PeopleContext, input: RecruitingApplicationsInput) {
  let query = context.db
    .from("recruiting_applications")
    .select(applicationWithCandidate)
    .eq("organization_id", context.orgId)
    .eq("job_id", input.jobId)
    .order("updated_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(input.limit + 1);
  if (input.stageId) query = query.eq("stage_id", input.stageId);
  if (input.status) query = query.eq("status", input.status);
  if (input.search) {
    const pattern = searchPattern(input.search);
    query = query.or(`first_name.ilike.${pattern},last_name.ilike.${pattern}`, {
      referencedTable: "candidate",
    });
  }
  if (input.cursor) {
    const { updatedAt, id } = input.cursor;
    query = query.or(`updated_at.lt.${updatedAt},and(updated_at.eq.${updatedAt},id.lt.${id})`);
  }

  const { data, error } = await query;
  if (error) failDb(error, "recruiting applications");
  const rows = data ?? [];
  const last = rows[input.limit - 1];
  return recruitingApplicationsPageSchema.parse({
    items: rows.slice(0, input.limit),
    nextCursor:
      rows.length > input.limit && last ? { id: last.id, updatedAt: last.updatedAt } : null,
  });
}

export async function getApplication(context: PeopleContext, jobId: string, applicationId: string) {
  const { data, error } = await context.db
    .from("recruiting_applications")
    .select(`${applicationWithCandidate},history:recruiting_application_history(${historyColumns})`)
    .eq("organization_id", context.orgId)
    .eq("job_id", jobId)
    .eq("id", applicationId)
    .order("application_version", {
      referencedTable: "history",
      ascending: false,
    })
    .limit(50, { referencedTable: "history" })
    .maybeSingle();
  if (error) failDb(error, "recruiting application");
  if (!data) throw new PeopleError("not_found");
  return recruitingApplicationDetailSchema.parse({
    ...data,
    history: data.history.map((entry) =>
      entry.type === "application.created" ? { ...entry, stageId: entry.toStageId } : entry,
    ),
  });
}

export async function addApplication(context: PeopleContext, input: AddRecruitingApplicationInput) {
  const { data, error } = await context.db
    .rpc("recruiting_add_application", {
      p_org: context.orgId,
      p_job: input.jobId,
      p_request_id: input.requestId,
      p_first_name: input.firstName,
      p_last_name: input.lastName,
      p_email: input.email ?? null,
      p_source: input.source ?? null,
    })
    .select(applicationColumns)
    .single();
  if (error?.code === "40001") return { kind: "conflict" } as const;
  if (error?.code === "P0001" && error.message === "capacity_reached") {
    return { kind: "capacity_reached" } as const;
  }
  if (error) failDb(error, "recruiting add application");
  return { kind: "ok", application: applicationSchema.parse(data) } as const;
}

export async function transitionApplication(
  context: PeopleContext,
  input: TransitionRecruitingApplicationInput,
) {
  const { data, error } = await context.db
    .rpc("recruiting_transition_application", {
      p_org: context.orgId,
      p_job: input.jobId,
      p_application: input.applicationId,
      p_expected_version: input.expectedVersion,
      p_action: input.action,
      p_to_stage: input.toStageId ?? null,
      p_reason_code: input.action === "reject" ? input.reasonCode : null,
      p_note: input.note ?? null,
    })
    .select(applicationColumns)
    .single();
  if (error?.code === "40001") return { kind: "conflict" } as const;
  if (error) failDb(error, "recruiting transition application");
  return { kind: "ok", application: applicationSchema.parse(data) } as const;
}

export async function listRejectionReasons(context: PeopleContext): Promise<RejectionReason[]> {
  const { data, error } = await context.db.rpc("recruiting_rejection_reasons_for", {
    p_org: context.orgId,
  });
  if (error) failDb(error, "recruiting rejection reasons");
  return z.array(rejectionReasonSchema).parse(data ?? []);
}

export async function saveRejectionReasons(
  context: PeopleContext,
  reasons: { code: string; label: string | null; active: boolean }[],
) {
  const { error } = await context.db.rpc("recruiting_save_rejection_reasons", {
    p_org: context.orgId,
    p_reasons: reasons,
  });
  if (error) failDb(error, "recruiting save rejection reasons");
  return listRejectionReasons(context);
}
