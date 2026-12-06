/** Labor agreements query keys and queryOptions (B17 T6), under the people root. */
import { queryOptions } from "@tanstack/react-query";
import {
  getAgreementDaysFn,
  getEmployeeRegimeFn,
  listAgreementTemplatesFn,
  listLaborAgreementsFn,
} from "@/lib/labor-agreements.functions";

export const agreementKeys = {
  all: (orgId: string) => ["people", orgId, "laborAgreements"] as const,
  list: (orgId: string) => ["people", orgId, "laborAgreements", "list"] as const,
  templates: (orgId: string) => ["people", orgId, "laborAgreements", "templates"] as const,
  days: (orgId: string, agreementId: string, year: number) =>
    ["people", orgId, "laborAgreements", "days", agreementId, year] as const,
  regime: (orgId: string, employeeId: string) =>
    ["people", orgId, "laborAgreements", "regime", employeeId] as const,
};

export const laborAgreementsQueryOptions = (orgId: string) =>
  queryOptions({ queryKey: agreementKeys.list(orgId), queryFn: () => listLaborAgreementsFn() });

export const agreementTemplatesQueryOptions = (orgId: string) =>
  queryOptions({
    queryKey: agreementKeys.templates(orgId),
    queryFn: () => listAgreementTemplatesFn(),
    staleTime: 60 * 60 * 1000,
  });

export const agreementDaysQueryOptions = (orgId: string, agreementId: string, year: number) =>
  queryOptions({
    queryKey: agreementKeys.days(orgId, agreementId, year),
    queryFn: () => getAgreementDaysFn({ data: { agreementId, year } }),
  });

export const employeeRegimeQueryOptions = (orgId: string, employeeId: string) =>
  queryOptions({
    queryKey: agreementKeys.regime(orgId, employeeId),
    queryFn: () => getEmployeeRegimeFn({ data: { employeeId } }),
  });
