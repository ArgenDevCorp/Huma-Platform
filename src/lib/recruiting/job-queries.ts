import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  commandRecruitingJobFn,
  getRecruitingJobFn,
  listRecruitingJobsFn,
} from "@/lib/recruiting-jobs.functions";
import type { JobListInput } from "./contracts";
import { staleQueriesAfterJobCommand } from "./job-actions";
import type { RecruitingJobCommand } from "./job-schemas";

export const recruitingJobKeys = {
  root: (orgId: string) => ["recruiting-jobs", orgId] as const,
  list: (orgId: string, filters: JobListInput) =>
    [...recruitingJobKeys.root(orgId), "list", filters] as const,
  detail: (orgId: string, jobId: string) =>
    [...recruitingJobKeys.root(orgId), "detail", jobId] as const,
};

export const recruitingJobsQuery = (orgId: string, filters: JobListInput = {}) =>
  queryOptions({
    queryKey: recruitingJobKeys.list(orgId, filters),
    queryFn: () => listRecruitingJobsFn({ data: { ...filters, orgId } }),
  });

export const recruitingJobQuery = (orgId: string, jobId: string) =>
  queryOptions({
    queryKey: recruitingJobKeys.detail(orgId, jobId),
    queryFn: () => getRecruitingJobFn({ data: { orgId, jobId } }),
  });

export function useRecruitingJobCommand() {
  const queryClient = useQueryClient();
  return useMutation({
    // Carry the originating organization with each in-flight mutation.
    mutationFn: (data: RecruitingJobCommand) => commandRecruitingJobFn({ data }),
    onSuccess: (_result, input) =>
      Promise.all(
        [recruitingJobKeys.root(input.orgId), ...staleQueriesAfterJobCommand(input)].map(
          (queryKey) => queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}
