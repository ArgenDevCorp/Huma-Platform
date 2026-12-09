import { setResponseStatus } from "@tanstack/react-start/server";
import type { z } from "zod";

import { formatFileNumber } from "@/lib/people/mapping";
import {
  recruitingHireRowSchema,
  type recruitingHireInputSchema,
} from "@/lib/recruiting/hire-schemas";
import { meets, PeopleError, type PeopleContext } from "@/server/people/context";
import { mapDbError } from "@/server/people/errors";
import { prepareHireRpcArgs } from "@/server/people/service";

export async function confirmHire(
  ctx: PeopleContext,
  input: z.output<typeof recruitingHireInputSchema>,
) {
  if (
    ctx.orgId !== input.orgId.toLowerCase() ||
    !meets(ctx.access, ["recruiting"], "edit") ||
    !meets(ctx.access, ["payroll", "records"], "edit")
  ) {
    throw new PeopleError("forbidden");
  }

  const args = await prepareHireRpcArgs(ctx, input.hire);
  const { data, error } = await ctx.db.rpc("recruiting_confirm_hire", {
    ...args,
    p_job: input.jobId,
    p_application: input.applicationId,
    p_expected_version: input.expectedVersion,
  });
  if (error) {
    if (
      error.code === "40001" ||
      (error.code === "P0001" && error.message === "capacity_reached")
    ) {
      setResponseStatus(409);
      throw new Error(error.code === "40001" ? "conflict" : "capacity_reached");
    }
    throw new PeopleError(mapDbError(error));
  }

  const parsed = recruitingHireRowSchema.safeParse(Array.isArray(data) ? data[0] : null);
  if (!parsed.success) throw new PeopleError("failed");
  const row = parsed.data;
  return {
    id: row.employee_id,
    fileNumber: formatFileNumber(row.file_number),
    stage: row.employee_stage,
    applicationVersion: row.application_version,
    jobStatus: row.job_status,
  };
}
