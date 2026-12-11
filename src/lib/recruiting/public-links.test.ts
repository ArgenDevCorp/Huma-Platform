import { describe, expect, it } from "vitest";
import {
  applyBlock,
  canSavePublished,
  careersPath,
  isPostingVisible,
  postingFormNotice,
  postingPath,
  postingVisibility,
} from "./public-links";

const on = { publicCareersEnabled: true, publicApplyEnabled: true, publicApplyPausedUntil: null };
const now = Date.parse("2026-12-09T12:00:00Z");

describe("postingVisibility", () => {
  it("is public only when published, open, not expired and the portal is on", () => {
    expect(postingVisibility(on, { published: true, closesAt: null }, "open", now)).toBe("public");
  });
  it("explains why it is not public", () => {
    expect(postingVisibility(on, undefined, "open", now)).toBe("not_published");
    expect(postingVisibility(on, { published: false, closesAt: null }, "open", now)).toBe(
      "not_published",
    );
    expect(postingVisibility(on, { published: true, closesAt: null }, "paused", now)).toBe(
      "not_open",
    );
    expect(
      postingVisibility(on, { published: true, closesAt: "2026-12-01T00:00:00Z" }, "open", now),
    ).toBe("expired");
    expect(
      postingVisibility(
        { ...on, publicCareersEnabled: false },
        { published: true, closesAt: null },
        "open",
        now,
      ),
    ).toBe("portal_off");
  });
  it("is visible without applications when public apply is off or paused", () => {
    const posting = { published: true, closesAt: null };
    expect(postingVisibility({ ...on, publicApplyEnabled: false }, posting, "open", now)).toBe(
      "no_apply",
    );
    const paused = { ...on, publicApplyPausedUntil: "2026-12-09T14:00:00Z" };
    expect(postingVisibility(paused, posting, "open", now)).toBe("no_apply");
    expect(applyBlock(paused, now)).toBe("apply_paused");
    expect(applyBlock({ ...on, publicApplyEnabled: false }, now)).toBe("apply_off");
    // A pause already over no longer blocks.
    const over = { ...on, publicApplyPausedUntil: "2026-12-09T11:00:00Z" };
    expect(postingVisibility(over, posting, "open", now)).toBe("public");
    expect(applyBlock(over, now)).toBeUndefined();
    expect(isPostingVisible("no_apply")).toBe(true);
    expect(isPostingVisible("portal_off")).toBe(false);
  });
  it("builds the careers paths", () => {
    expect(careersPath("acme")).toBe("/careers/acme");
    expect(postingPath("acme", "analista")).toBe("/careers/acme/analista");
  });
});

describe("postingFormNotice", () => {
  const base = { formLoaded: true, hasForm: false, postingLoaded: true, hasPosting: true };
  it("asks to create the form, with a link to it, when the posting exists", () => {
    expect(postingFormNotice(base)).toEqual({ key: "atsUi.posting.noForm", goToForm: true });
  });
  it("asks to save the posting first, without the link, when there is no posting yet", () => {
    expect(postingFormNotice({ ...base, hasPosting: false })).toEqual({
      key: "atsUi.posting.noPostingYet",
      goToForm: false,
    });
  });
  it("says nothing while the form loads or when it exists", () => {
    expect(postingFormNotice({ ...base, formLoaded: false })).toBeNull();
    expect(postingFormNotice({ ...base, hasForm: true })).toBeNull();
    expect(postingFormNotice({ ...base, hasForm: true, hasPosting: false })).toBeNull();
  });
  it("does not claim the posting is missing before it has loaded", () => {
    expect(postingFormNotice({ ...base, postingLoaded: false, hasPosting: false })).toEqual({
      key: "atsUi.posting.noForm",
      goToForm: true,
    });
  });
});

describe("canSavePublished (ATS-08)", () => {
  it("publishes only on an open vacancy", () => {
    expect(canSavePublished("open", false)).toBe(true);
    expect(canSavePublished("paused", false)).toBe(false);
    expect(canSavePublished("draft", false)).toBe(false);
  });
  it("keeps a published posting editable while the vacancy is paused", () => {
    expect(canSavePublished("paused", true)).toBe(true);
    expect(canSavePublished("open", true)).toBe(true);
    expect(canSavePublished("closed", true)).toBe(false);
  });
});
