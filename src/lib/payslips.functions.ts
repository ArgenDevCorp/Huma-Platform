/**
 * Payslip server functions (B15 T4, docs/B15-DESIGN.md). Every write checks the
 * `PAYSLIPS_ENABLED` switch first (decision 56), then `payslips` (403 before anything else).
 * The Documents server functions are not touched: these wrap the B6 services with
 * `["payslips"]`.
 */
import { createServerFn } from "@tanstack/react-start";
import type { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import { formDataValidator } from "@/lib/files/form-data";
import {
  batchInput,
  cancelItemInput,
  createBatchInput,
  downloadInput,
  employeeInput,
  itemInput,
  itemsInput,
  listItemsInput,
  matchInput,
  periodInput,
  reasonInput,
  recipientInput,
  reissueManyInput,
  remindManyInput,
  replaceFields,
  settingsPatch,
  updateBatchInput,
  uploadFields,
} from "@/lib/payslips/schemas";
import type { PeopleContext } from "@/server/people/context";
import type { Session } from "@/server/auth/session";

const service = () => import("@/server/payslips/service");

function validate<S extends z.ZodTypeAny>(schema: S) {
  return async (input: z.input<S>): Promise<z.output<S>> => {
    const parsed = schema.safeParse(input);
    if (parsed.success) return parsed.data;
    const { PayslipError } = await import("@/server/payslips/errors");
    throw new PayslipError("invalid");
  };
}

async function withPayslips<T>(
  session: Session,
  level: "view" | "edit",
  run: (ctx: PeopleContext) => Promise<T>,
  extra?: "records_edit",
): Promise<T> {
  const { requirePayslipsEnabled, PayslipError } = await import("@/server/payslips/errors");
  if (level === "edit") requirePayslipsEnabled();
  const { requireModule } = await import("@/server/people/context");
  const ctx = await requireModule(session, ["payslips"], level);
  if (extra === "records_edit" && ctx.access.records !== "edit") {
    throw new PayslipError("forbidden");
  }
  return run(ctx);
}

/** Whether the module is switched on in this environment (menu, decision 56). */
export const getPayslipsFeatureFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async () => {
    const { serverEnv } = await import("@/server/env");
    return { enabled: serverEnv.payslipsEnabled };
  });

export const getPayslipSettingsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) =>
    withPayslips(context.session, "view", async (ctx) => {
      const s = await service();
      const [{ taxId, settings }, { serverEnv }] = await Promise.all([
        s.getPayslipContext(ctx),
        import("@/server/env"),
      ]);
      return { settings, taxId, enabled: serverEnv.payslipsEnabled };
    }),
  );

export const savePayslipSettingsFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(settingsPatch))
  .handler(({ data, context }) =>
    withPayslips(context.session, "edit", async (ctx) =>
      (await service()).savePayslipSettings(ctx, data),
    ),
  );

export const listPayslipPeriodsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) =>
    withPayslips(context.session, "view", async (ctx) => {
      const { orgToday } = await import("@/lib/org-today");
      return (await service()).listPayslipPeriods(ctx, orgToday(ctx.timezone));
    }),
  );

export const getPayslipBatchFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(batchInput))
  .handler(({ data, context }) =>
    withPayslips(context.session, "view", async (ctx) =>
      (await service()).getPayslipBatch(ctx, data.batchId),
    ),
  );

export const listPayslipItemsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(listItemsInput))
  .handler(({ data, context }) =>
    withPayslips(context.session, "view", async (ctx) =>
      (await service()).listPayslipItems(ctx, data.batchId, data.filter, data.page, data.pageSize),
    ),
  );

/** Every item of a batch: the wizard uses it to resume a draft (decision 24). */
export const listAllPayslipItemsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(batchInput))
  .handler(({ data, context }) =>
    withPayslips(context.session, "edit", async (ctx) =>
      (await service()).listAllPayslipItems(ctx, data.batchId),
    ),
  );

export const getMissingPayslipEmployeesFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(batchInput))
  .handler(({ data, context }) =>
    withPayslips(context.session, "view", async (ctx) =>
      (await service()).getMissingPayslipEmployees(ctx, data.batchId),
    ),
  );

export const listPayslipEmployeesFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(periodInput))
  .handler(({ data, context }) =>
    withPayslips(context.session, "edit", async (ctx) =>
      (await service()).listPayslipEmployees(ctx, data.period),
    ),
  );

export const createPayslipBatchFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(createBatchInput))
  .handler(({ data, context }) =>
    withPayslips(context.session, "edit", async (ctx) => {
      const { safeSourceName } = await import("@/server/payslips/upload");
      return (await service()).createPayslipBatch(ctx, data, safeSourceName);
    }),
  );

export const updatePayslipBatchFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(updateBatchInput))
  .handler(({ data, context }) =>
    withPayslips(context.session, "edit", async (ctx) =>
      (await service()).updatePayslipBatch(ctx, data.batchId, data.patch),
    ),
  );

export const matchPayslipItemsFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(matchInput))
  .handler(({ data, context }) =>
    withPayslips(context.session, "edit", async (ctx) => {
      const { matchIdentifiers } = await import("@/server/payslips/match");
      return matchIdentifiers(ctx, data.period, data.items);
    }),
  );

/** FormData: upload fields + `file` (PDF, required). */
export const uploadPayslipItemFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(formDataValidator(uploadFields, "required"))
  .handler(({ data, context }) =>
    withPayslips(context.session, "edit", async (ctx) => {
      const { uploadPayslipItem } = await import("@/server/payslips/upload");
      return uploadPayslipItem(ctx, {
        batchId: data.batchId,
        employeeId: data.employeeId,
        declared: data,
        file: data.file,
      });
    }),
  );

export const removePayslipItemFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(itemInput))
  .handler(({ data, context }) =>
    withPayslips(context.session, "edit", async (ctx) =>
      (await service()).removePayslipItem(ctx, data.itemId),
    ),
  );

/** FormData: `itemId`, identifier fields and `file`. Dispatches the new item right away. */
export const replacePayslipItemFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(formDataValidator(replaceFields, "required"))
  .handler(({ data, context }) =>
    withPayslips(context.session, "edit", async (ctx) => {
      const { replacePayslipItemFile } = await import("@/server/payslips/upload");
      const res = await replacePayslipItemFile(ctx, {
        itemId: data.itemId,
        declared: data,
        file: data.file,
      });
      const dispatched = await (await service()).dispatchItemNow(ctx, res.batchId, res.itemId);
      return { itemId: res.itemId, dispatched: dispatched.dispatched };
    }),
  );

export const sendPayslipBatchFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(batchInput))
  .handler(({ data, context }) =>
    withPayslips(context.session, "edit", async (ctx) =>
      (await service()).sendPayslipBatch(ctx, data.batchId),
    ),
  );

export const cancelPayslipBatchFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(batchInput))
  .handler(({ data, context }) =>
    withPayslips(context.session, "edit", async (ctx) =>
      (await service()).cancelPayslipBatch(ctx, data.batchId),
    ),
  );

export const retryPayslipItemsFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(itemsInput))
  .handler(({ data, context }) =>
    withPayslips(context.session, "edit", async (ctx) =>
      (await service()).retryPayslipItems(ctx, data.batchId, data.itemIds),
    ),
  );

export const resumePayslipBatchSendFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(batchInput))
  .handler(({ data, context }) =>
    withPayslips(context.session, "edit", async (ctx) =>
      (await service()).resumePayslipBatchSend(ctx, data.batchId),
    ),
  );

export const voidPayslipItemFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(reasonInput))
  .handler(({ data, context }) =>
    withPayslips(
      context.session,
      "edit",
      async (ctx) => (await service()).voidPayslipItem(ctx, data.itemId, data.reason),
      "records_edit",
    ),
  );

export const cancelPayslipFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(cancelItemInput))
  .handler(({ data, context }) =>
    withPayslips(context.session, "edit", async (ctx) =>
      (await service()).cancelPayslipItem(ctx, data.itemId, data.reason),
    ),
  );

export const remindPayslipFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(recipientInput))
  .handler(({ data, context }) =>
    withPayslips(context.session, "edit", async (ctx) =>
      (await service()).remindPayslip(ctx, data.recipientId),
    ),
  );

export const reissuePayslipLinkFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(recipientInput))
  .handler(({ data, context }) =>
    withPayslips(context.session, "edit", async (ctx) =>
      (await service()).reissuePayslipLink(ctx, data.recipientId),
    ),
  );

export const remindPayslipRecipientsFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(remindManyInput))
  .handler(({ data, context }) =>
    withPayslips(context.session, "edit", async (ctx) =>
      (await service()).remindPayslipRecipients(ctx, data.batchId, data.recipientIds),
    ),
  );

export const reissuePayslipLinksFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(reissueManyInput))
  .handler(({ data, context }) =>
    withPayslips(context.session, "edit", async (ctx) =>
      (await service()).reissuePayslipLinks(ctx, data.batchId, data.recipientIds),
    ),
  );

/** FormData: `recipientId`, `file` (scan). Needs payslips:edit and records:edit. */
export const markPayslipSignedOfflineFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(formDataValidator(recipientInput, "required"))
  .handler(({ data, context }) =>
    withPayslips(
      context.session,
      "edit",
      async (ctx) => {
        const { markDocumentSignedOffline } = await import("@/server/signatures/service");
        return markDocumentSignedOffline(ctx, { recipientId: data.recipientId, file: data.file });
      },
      "records_edit",
    ),
  );

export const listPayslipEventsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(recipientInput))
  .handler(({ data, context }) =>
    withPayslips(context.session, "view", async (ctx) =>
      (await service()).listPayslipEvents(ctx, data.recipientId),
    ),
  );

export const downloadPayslipFileFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(downloadInput))
  .handler(({ data, context }) =>
    withPayslips(context.session, "view", async (ctx) =>
      (await service()).downloadPayslipFile(ctx, data.kind, data.recipientId),
    ),
  );

export const exportPayslipBatchCsvFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(batchInput))
  .handler(({ data, context }) =>
    withPayslips(context.session, "view", async (ctx) => {
      const { data: org } = await ctx.db
        .from("organizations")
        .select("default_locale")
        .eq("id", ctx.orgId)
        .maybeSingle<{ default_locale: string }>();
      return (await service()).exportPayslipBatchCsv(
        ctx,
        data.batchId,
        org?.default_locale ?? "es",
      );
    }),
  );

export const listEmployeePayslipsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(employeeInput))
  .handler(({ data, context }) =>
    withPayslips(context.session, "view", async (ctx) =>
      (await service()).listEmployeePayslips(ctx, data.employeeId),
    ),
  );
