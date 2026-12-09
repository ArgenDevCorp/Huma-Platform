import {
  interviewEvaluationSchema,
  interviewNoteSchema,
  interviewSchema,
  type AddInterviewNoteInput,
  type InterviewCommand,
  type InterviewEvaluationInput,
} from "@/lib/recruiting/interview-schemas";
import { failDb, PeopleError, type PeopleContext } from "@/server/people/context";
import { interviewCalendar } from "./interview-calendar";

type ApplicationRef = { jobId: string; applicationId: string };

const noteColumns = "id,authorUserId:author_user_id,body,createdAt:created_at";
const interviewColumns =
  "id,interviewerUserId:interviewer_user_id,startsAt:starts_at,durationMinutes:duration_minutes,timezone,canReadPeerEvaluations:can_read_peer_evaluations,version,cancelledAt:cancelled_at";
const evaluationColumns =
  "interviewId:interview_id,authorUserId:author_user_id,score,feedback,submittedAt:submitted_at";

function scope(context: PeopleContext, input: ApplicationRef) {
  return { p_org: context.orgId, p_job: input.jobId, p_application: input.applicationId };
}

export async function listInterviewActivity(context: PeopleContext, input: ApplicationRef) {
  // User-token selects preserve separate RLS rules for notes, assignments and peer evaluations.
  const { orgId, db } = context;
  const [notes, interviews, evaluations] = await Promise.all([
    db
      .from("recruiting_application_notes")
      .select(noteColumns)
      .eq("organization_id", orgId)
      .eq("job_id", input.jobId)
      .eq("application_id", input.applicationId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(100),
    db
      .from("recruiting_interviews")
      .select(interviewColumns)
      .eq("organization_id", orgId)
      .eq("job_id", input.jobId)
      .eq("application_id", input.applicationId)
      .order("starts_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(100),
    db
      .from("recruiting_interview_evaluations")
      .select(evaluationColumns)
      .eq("organization_id", orgId)
      .eq("job_id", input.jobId)
      .eq("application_id", input.applicationId)
      .order("submitted_at", { ascending: false })
      .order("interview_id", { ascending: false })
      .limit(100),
  ]);
  if (notes.error) failDb(notes.error, "recruiting notes");
  if (interviews.error) failDb(interviews.error, "recruiting interviews");
  if (evaluations.error) failDb(evaluations.error, "recruiting evaluations");

  return {
    notes: interviewNoteSchema.array().parse(notes.data ?? []),
    interviews: interviewSchema.array().parse(interviews.data ?? []),
    evaluations: interviewEvaluationSchema.array().parse(evaluations.data ?? []),
  };
}

export async function addInterviewNote(context: PeopleContext, input: AddInterviewNoteInput) {
  const { data, error } = await context.db
    .rpc("recruiting_add_note", { ...scope(context, input), p_body: input.body })
    .select(noteColumns)
    .single();
  if (error) failDb(error, "recruiting add note");
  return interviewNoteSchema.parse(data);
}

export async function commandInterview(context: PeopleContext, input: InterviewCommand) {
  const { data, error } = await context.db
    .rpc("recruiting_schedule_interview", {
      ...scope(context, input),
      p_action: input.action,
      p_interview: input.action === "schedule" ? null : input.interviewId,
      p_expected_version: input.action === "schedule" ? null : input.expectedVersion,
      p_starts_at: input.action === "cancel" ? null : input.startsAt,
      p_duration_minutes: input.action === "cancel" ? null : input.durationMinutes,
      p_timezone: input.action === "cancel" ? null : input.timezone,
      p_interviewer: input.action === "schedule" ? input.interviewerUserId : null,
      p_can_read_peers: input.action === "schedule" && input.canReadPeerEvaluations,
    })
    .select(interviewColumns)
    .single();
  if (error?.code === "40001") return { kind: "conflict" } as const;
  if (error) failDb(error, "recruiting command interview");
  return { kind: "ok", interview: interviewSchema.parse(data) } as const;
}

export async function submitInterviewEvaluation(
  context: PeopleContext,
  input: InterviewEvaluationInput,
) {
  const { data, error } = await context.db
    .rpc("recruiting_submit_interview_evaluation", {
      p_org: context.orgId,
      p_interview: input.interviewId,
      p_score: input.score,
      p_feedback: input.feedback || null,
    })
    .select(evaluationColumns)
    .single();
  if (error?.code === "40001") return { kind: "conflict" } as const;
  if (error) failDb(error, "recruiting submit evaluation");
  return { kind: "ok", evaluation: interviewEvaluationSchema.parse(data) } as const;
}

export async function getInterviewCalendar(
  context: PeopleContext,
  input: ApplicationRef & { interviewId: string },
) {
  const { data, error } = await context.db
    .from("recruiting_interviews")
    .select(interviewColumns)
    .eq("organization_id", context.orgId)
    .eq("job_id", input.jobId)
    .eq("application_id", input.applicationId)
    .eq("id", input.interviewId)
    .maybeSingle();
  if (error) failDb(error, "recruiting calendar");
  if (!data) throw new PeopleError("not_found");
  return interviewCalendar(interviewSchema.parse(data));
}
