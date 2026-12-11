import { describe, expect, it } from "vitest";
import {
  applyFieldErrors,
  emptyApplyValue,
  prepareApplySubmission,
  type ApplyDefinition,
} from "@/components/recruiting/careers/apply/apply-model";
import {
  captureFormData,
  captureState,
  publicApplyState,
  readApplyDefinition,
  retainCompatibleAnswers,
  reviewedApplyDefinition,
} from "./public-apply-view";

const raw = {
  questionsVersion: 2,
  privacyVersion: 1,
  privacyNotice: "Aviso",
  questions: [],
  contactFields: { phone: "required", linkedin: "optional", fax: "required" },
};

function definition(contactFields: ApplyDefinition["contactFields"]): ApplyDefinition {
  return {
    questionsVersion: 2,
    privacyVersion: 1,
    privacyText: "Aviso",
    questions: [],
    contactFields,
  };
}

const filled = {
  ...emptyApplyValue,
  firstName: "Ada",
  lastName: "Sintética",
  email: "ada@example.invalid",
  acceptedPrivacy: true,
};

describe("public apply contact fields (P1.6)", () => {
  it("reads the contact fields of the form, ignoring unknown ones", () => {
    expect(readApplyDefinition(raw)?.definition.contactFields).toEqual({
      phone: "required",
      linkedin: "optional",
    });
    expect(
      readApplyDefinition({ ...raw, contactFields: undefined })?.definition.contactFields,
    ).toEqual({});
  });

  it("validates required, phone and URL values like the server", () => {
    const form = definition({ phone: "required", linkedin: "optional", portfolio: "optional" });
    expect(applyFieldErrors(form, filled)).toEqual({ phone: "required" });
    expect(
      applyFieldErrors(form, {
        ...filled,
        phone: "12",
        linkedin: "https://example.com/in/ada",
        portfolio: "http://ada.example.com",
      }),
    ).toEqual({ phone: "invalid", linkedin: "invalid", portfolio: "invalid" });
    expect(
      applyFieldErrors(form, {
        ...filled,
        phone: "341 555-0000",
        linkedin: "https://www.linkedin.com/in/ada",
      }),
    ).toEqual({});
  });

  it("accepts a country outside the list with its typed prefix («Otro»)", () => {
    const form = definition({ phone: "required" });
    const value = { ...filled, phoneCountry: "OTHER", phoneDial: "+33", phone: "6 12 34 56 78" };
    expect(applyFieldErrors(form, value)).toEqual({});
    expect(
      prepareApplySubmission(form, value, undefined, undefined, () => "r1").submission.contact,
    ).toEqual({ phone: "+33 612345678" });
    expect(applyFieldErrors(form, { ...value, phoneDial: "" })).toEqual({ phone: "invalid" });
  });

  it("orders errors as on screen: contact, questions, then privacy", () => {
    const form: ApplyDefinition = {
      ...definition({ phone: "required", linkedin: "required", portfolio: "required" }),
      questions: [{ id: "q1", label: "Pregunta", required: true, type: "yes_no" }],
    };
    const order = [
      "firstName",
      "lastName",
      "email",
      "phone",
      "linkedin",
      "portfolio",
      "question:q1",
      "privacy",
    ];
    expect(Object.keys(applyFieldErrors(form, emptyApplyValue))).toEqual(order);
    const fields = Object.fromEntries([...order].reverse().map((key) => [key, "required"]));
    const state = captureState({ status: "invalid", fields }, form);
    expect(state.kind === "invalid" && Object.keys(state.fields)).toEqual(order);
  });

  it("ignores fields the form does not ask", () => {
    expect(applyFieldErrors(definition({}), { ...filled, phone: "x", portfolio: "y" })).toEqual({});
  });

  it("sends only the asked values, the phone with its prefix, and a new request when they change", () => {
    const form = definition({ phone: "required", linkedin: "optional" });
    const value = { ...filled, phone: "341 555 0000", portfolio: "https://not-asked.example.com" };
    const first = prepareApplySubmission(form, value, undefined, undefined, () => "r1");
    expect(first.submission.contact).toEqual({ phone: "+54 3415550000" });
    const same = prepareApplySubmission(form, value, undefined, first.attempt, () => "r2");
    expect(same.submission.requestId).toBe("r1");
    const changed = prepareApplySubmission(
      form,
      { ...value, phone: "341 555 0001" },
      undefined,
      first.attempt,
      () => "r3",
    );
    expect(changed.submission.requestId).toBe("r3");

    const data = captureFormData("andina", "analista", first.submission, form);
    expect(JSON.parse(String(data.get("contact")))).toEqual({ phone: "+54 3415550000" });
    const none = prepareApplySubmission(definition({}), filled, undefined, undefined, () => "r4");
    expect(
      captureFormData("andina", "analista", none.submission, definition({})).has("contact"),
    ).toBe(false);
  });

  it("maps server field errors for contact fields", () => {
    expect(
      captureState(
        { status: "invalid", fields: { phone: "invalid", linkedin: "required" } },
        definition({ phone: "required", linkedin: "required" }),
      ),
    ).toEqual({ kind: "invalid", fields: { phone: "invalid", linkedin: "required" } });
  });

  it("keeps contact values on a form update only while the field is still asked", () => {
    const value = { ...filled, phone: "3415550000", linkedin: "https://www.linkedin.com/in/ada" };
    const kept = retainCompatibleAnswers(
      value,
      definition({ phone: "required", linkedin: "optional" }),
      definition({ phone: "optional" }),
    );
    expect(kept.phone).toBe("3415550000");
    expect(kept.linkedin).toBe("");
    expect(kept.acceptedPrivacy).toBe(false);
  });
});

describe("publicApplyState", () => {
  it("is open with a valid definition", () => {
    expect(publicApplyState(raw)).toBe("open");
  });
  it("is paused while the abuse protection pauses applications", () => {
    expect(publicApplyState({ paused: true })).toBe("paused");
  });
  it("is closed without a definition or with anything else", () => {
    expect(publicApplyState(null)).toBe("closed");
    expect(publicApplyState({ paused: false })).toBe("closed");
    expect(publicApplyState({ questionsVersion: 1 })).toBe("closed");
  });
});

describe("reviewedApplyDefinition", () => {
  it("returns the updated form", () => {
    const result = reviewedApplyDefinition(raw);
    expect(result.kind).toBe("ok");
    expect(result.kind === "ok" && result.form.definition.questionsVersion).toBe(2);
  });
  it("is job_closed without a definition", () => {
    expect(reviewedApplyDefinition(null)).toEqual({ kind: "job_closed" });
  });
  it("says applications are paused instead of a generic error", () => {
    expect(reviewedApplyDefinition({ paused: true })).toEqual({ kind: "paused" });
  });
  it("fails on anything else", () => {
    expect(reviewedApplyDefinition({ questionsVersion: 1 })).toEqual({ kind: "failed" });
  });
});
