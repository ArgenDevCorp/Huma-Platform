/** Query keys (scoped by organization under the `payslips` root) and queryOptions. */
import { queryOptions } from "@tanstack/react-query";
import {
  getMissingPayslipEmployeesFn,
  getPayslipBatchFn,
  getPayslipSettingsFn,
  getPayslipsFeatureFn,
  listEmployeePayslipsFn,
  listPayslipItemsFn,
  listPayslipPeriodsFn,
} from "@/lib/payslips.functions";
import type { PayslipItemFilter } from "./schemas";

export const payslipsKeys = {
  all: (orgId: string) => ["payslips", orgId] as const,
  feature: (orgId: string) => ["payslips", orgId, "feature"] as const,
  settings: (orgId: string) => ["payslips", orgId, "settings"] as const,
  periods: (orgId: string) => ["payslips", orgId, "periods"] as const,
  batch: (orgId: string, batchId: string) => ["payslips", orgId, "batch", batchId] as const,
  items: (orgId: string, batchId: string, filter: PayslipItemFilter, page: number) =>
    ["payslips", orgId, "batch", batchId, "items", filter, page] as const,
  missing: (orgId: string, batchId: string) =>
    ["payslips", orgId, "batch", batchId, "missing"] as const,
  employee: (orgId: string, employeeId: string) =>
    ["payslips", orgId, "employee", employeeId] as const,
};

export const payslipsFeatureQueryOptions = (orgId: string) =>
  queryOptions({
    queryKey: payslipsKeys.feature(orgId),
    queryFn: () => getPayslipsFeatureFn(),
    staleTime: 10 * 60_000,
  });

export const payslipSettingsQueryOptions = (orgId: string) =>
  queryOptions({
    queryKey: payslipsKeys.settings(orgId),
    queryFn: () => getPayslipSettingsFn(),
  });

export const payslipPeriodsQueryOptions = (orgId: string) =>
  queryOptions({
    queryKey: payslipsKeys.periods(orgId),
    queryFn: () => listPayslipPeriodsFn(),
  });

export const payslipBatchQueryOptions = (orgId: string, batchId: string) =>
  queryOptions({
    queryKey: payslipsKeys.batch(orgId, batchId),
    queryFn: () => getPayslipBatchFn({ data: { batchId } }),
  });

export const PAYSLIP_PAGE_SIZE = 50;

export const payslipItemsQueryOptions = (
  orgId: string,
  batchId: string,
  filter: PayslipItemFilter,
  page: number,
) =>
  queryOptions({
    queryKey: payslipsKeys.items(orgId, batchId, filter, page),
    queryFn: () =>
      listPayslipItemsFn({ data: { batchId, filter, page, pageSize: PAYSLIP_PAGE_SIZE } }),
  });

export const missingPayslipEmployeesQueryOptions = (orgId: string, batchId: string) =>
  queryOptions({
    queryKey: payslipsKeys.missing(orgId, batchId),
    queryFn: () => getMissingPayslipEmployeesFn({ data: { batchId } }),
  });

export const employeePayslipsQueryOptions = (orgId: string, employeeId: string) =>
  queryOptions({
    queryKey: payslipsKeys.employee(orgId, employeeId),
    queryFn: () => listEmployeePayslipsFn({ data: { employeeId } }),
  });
