import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  addRecruitingApplicationFn,
  getRecruitingApplicationFn,
  listRecruitingApplicationsFn,
  listRejectionReasonsFn,
  transitionRecruitingApplicationFn,
} from "@/lib/recruiting-applications.functions";
import type {
  AddRecruitingApplicationInput,
  TransitionRecruitingApplicationInput,
} from "./application-schemas";
import type { ApplicationListInput } from "./contracts";

export const recruitingApplicationKeys = {
  job: (orgId: string, jobId: string) => ["recruiting-applications", orgId, jobId] as const,
  list: (orgId: string, { jobId, ...filters }: ApplicationListInput) =>
    [...recruitingApplicationKeys.job(orgId, jobId), "list", filters] as const,
  detail: (orgId: string, jobId: string, applicationId: string) =>
    [...recruitingApplicationKeys.job(orgId, jobId), "detail", applicationId] as const,
  rejectionReasons: (orgId: string) => ["recruiting-rejection-reasons", orgId] as const,
};

export const rejectionReasonsQuery = (orgId: string) =>
  queryOptions({
    queryKey: recruitingApplicationKeys.rejectionReasons(orgId),
    queryFn: () => listRejectionReasonsFn({ data: { orgId } }),
    staleTime: 5 * 60_000,
  });

export const recruitingApplicationsQuery = (orgId: string, filters: ApplicationListInput) =>
  queryOptions({
    queryKey: recruitingApplicationKeys.list(orgId, filters),
    queryFn: () => listRecruitingApplicationsFn({ data: { ...filters, orgId } }),
  });

export const recruitingApplicationQuery = (orgId: string, jobId: string, applicationId: string) =>
  queryOptions({
    queryKey: recruitingApplicationKeys.detail(orgId, jobId, applicationId),
    queryFn: () => getRecruitingApplicationFn({ data: { orgId, jobId, applicationId } }),
  });

export function useAddRecruitingApplication() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: AddRecruitingApplicationInput) => addRecruitingApplicationFn({ data }),
    onSuccess: (_result, input) =>
      queryClient.invalidateQueries({
        queryKey: recruitingApplicationKeys.job(input.orgId, input.jobId),
      }),
  });
}

export function useTransitionRecruitingApplication() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: TransitionRecruitingApplicationInput) =>
      transitionRecruitingApplicationFn({ data }),
    onSuccess: (_result, input) =>
      queryClient.invalidateQueries({
        queryKey: recruitingApplicationKeys.job(input.orgId, input.jobId),
      }),
  });
}
