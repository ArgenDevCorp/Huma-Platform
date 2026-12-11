/**
 * `usePeopleActions()` (design 3.4): async replacements for `peopleStore.*`. Each action
 * calls its server function, invalidates `['people', orgId]`, pushes the same notification
 * as before and resolves; on failure it rejects with a `PeopleActionError` whose `code`
 * maps to `t('people.errors.<code>')`.
 */
import { useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import {
  cancelExitFn,
  cancelHireFn,
  reopenCancelledHireFn,
  completeOffboardingFn,
  completeOnboardingFn,
  deleteDraftFn,
  getDraftFn,
  hireEmployeeFn,
  issuePreboardingLinkFn,
  preboardingLinkStatusFn,
  previewNextFileNumberFn,
  reactivateEmployeeFn,
  saveDraftFn,
  sendPreboardingLinkFn,
  startOffboardingFn,
  startOnboardingFn,
  updateEmployeeFn,
  updateEmployeePersonalFn,
  updateEmployeeSensitiveFn,
} from "@/lib/people.functions";
import { notify, setNotificationScope } from "@/lib/notification-store";
import { useActiveOrg } from "./hooks";
import { peopleKeys } from "./queries";
import type {
  EmployeePatch,
  HireInput,
  PersonalPatch,
  SensitivePatch,
  StartOffboardingInput,
} from "./schemas";
import { peopleErrorCode, type DraftPayload, type PeopleErrorCode } from "./types";

export class PeopleActionError extends Error {
  constructor(
    public readonly code: PeopleErrorCode,
    options?: { cause?: unknown },
  ) {
    super(code, options);
    this.name = "PeopleActionError";
  }
}

type PersonRef = { id: string; name: string };
export type OffboardingDetails = Omit<StartOffboardingInput, "employeeId">;

export function usePeopleActions() {
  const { orgId } = useActiveOrg();
  const queryClient = useQueryClient();

  return useMemo(() => {
    /** Runs a server call; on success invalidates the org's people data and runs `after`. */
    async function run<T>(call: () => Promise<T>, after?: (result: T) => void): Promise<T> {
      let result: T;
      try {
        result = await call();
      } catch (error) {
        throw new PeopleActionError(peopleErrorCode(error), { cause: error });
      }
      await queryClient.invalidateQueries({ queryKey: peopleKeys.all(orgId) });
      if (after) {
        setNotificationScope(orgId);
        after(result);
      }
      return result;
    }

    const byId = (person: PersonRef) => ({ data: { employeeId: person.id } });

    return {
      startOnboarding: (person: PersonRef) =>
        run(
          () => startOnboardingFn(byId(person)),
          () => notify.onboardingStarted(person.name),
        ),
      completeOnboarding: (person: PersonRef) =>
        run(
          () => completeOnboardingFn(byId(person)),
          () => notify.onboardingCompleted(person.name),
        ),
      /** PL-04: soft cancel of a hire that never happened (kept for audit). */
      cancelHire: (person: PersonRef, reason: string) =>
        run(
          () => cancelHireFn({ data: { employeeId: person.id, reason } }),
          () => notify.hireCancelled(person.name),
        ),
      /** PL-04: undoes a cancelled hire (back to an upcoming hire). */
      reopenHire: (person: PersonRef) =>
        run(
          () => reopenCancelledHireFn(byId(person)),
          () => notify.hireReopened(person.name),
        ),
      startOffboarding: (person: PersonRef, details: OffboardingDetails) =>
        run(
          () => startOffboardingFn({ data: { employeeId: person.id, ...details } }),
          () => notify.exitStarted(person.name, details.exitDate),
        ),
      cancelExit: (person: PersonRef) =>
        run(
          () => cancelExitFn(byId(person)),
          () => notify.exitCancelled(person.name),
        ),
      completeOffboarding: (person: PersonRef) => run(() => completeOffboardingFn(byId(person))),
      reactivateToPayroll: (person: PersonRef) =>
        run(
          () => reactivateEmployeeFn(byId(person)),
          () => notify.reactivated(person.name),
        ),
      /** One call; `startOnboarding` in the input replaces the second call of the old flow. */
      hire: (input: HireInput) =>
        run(
          () => hireEmployeeFn({ data: input }),
          (r) => {
            const name = `${input.employee.firstName} ${input.employee.lastName ?? ""}`.trim();
            notify.newHire(name, r.fileNumber);
            if (input.startOnboarding) notify.onboardingStarted(name);
          },
        ),
      nextFileNumber: async () => (await previewNextFileNumberFn()).fileNumber,
      saveDraft: (payload: DraftPayload, draftId?: string) =>
        run(() => saveDraftFn({ data: { id: draftId, payload } })),
      removeDraft: (id: string) => run(() => deleteDraftFn({ data: { id } })),
      /** Whole draft to resume it (audited decrypt): a read, so nothing is invalidated. */
      loadDraft: async (id: string) => {
        try {
          return await getDraftFn({ data: { id } });
        } catch (error) {
          throw new PeopleActionError(peopleErrorCode(error), { cause: error });
        }
      },
      /**
       * Issues a new preboarding link (older live links keep working, up to 5).
       * `collectSensitive` omitted = the server default (issuer has records:edit); `send` also
       * mails it to the personal address (the result's `mail` says whether it was enqueued).
       */
      preboardingLink: (
        person: { id: string },
        opts?: { collectSensitive?: boolean; send?: boolean },
      ) =>
        run(() =>
          issuePreboardingLinkFn({
            data: {
              employeeId: person.id,
              collectSensitive: opts?.collectSensitive,
              send: opts?.send,
            },
          }),
        ),
      /** Live link to copy again (null if none can be rebuilt) and the mail options. Read only. */
      preboardingLinkStatus: async (person: { id: string }) => {
        try {
          return await preboardingLinkStatusFn({ data: { employeeId: person.id } });
        } catch (error) {
          throw new PeopleActionError(peopleErrorCode(error), { cause: error });
        }
      },
      /** Mails the live link again to the personal address. */
      sendPreboardingLink: (person: { id: string }) =>
        run(() => sendPreboardingLinkFn({ data: { employeeId: person.id } })),
      updateEmployee: (employeeId: string, patch: EmployeePatch) =>
        run(() => updateEmployeeFn({ data: { employeeId, patch } })),
      updatePersonal: (employeeId: string, patch: PersonalPatch) =>
        run(() => updateEmployeePersonalFn({ data: { employeeId, patch } })),
      updateSensitive: (employeeId: string, patch: SensitivePatch) =>
        run(() => updateEmployeeSensitiveFn({ data: { employeeId, patch } })),
    };
  }, [orgId, queryClient]);
}

export type PeopleActions = ReturnType<typeof usePeopleActions>;
