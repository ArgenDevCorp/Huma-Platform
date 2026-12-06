import { describe, expect, it } from "vitest";
import { sanitizeEvent, sanitizeRecipient, type RawEvent } from "./sanitize";

const actorOf = (id: string | null) =>
  id ? { actorName: "Ana", actor: "user" as const } : { actorName: null, actor: "system" as const };

function ev(p: Partial<RawEvent>): RawEvent {
  return {
    id: 1,
    event_type: "profile_updated",
    effective_date: "2024-01-01",
    from_stage: "active",
    to_stage: "active",
    changes: {},
    actor_user_id: null,
    created_at: "2024-01-01T10:00:00Z",
    ...p,
  };
}

const opts = { actorOf, employeeName: () => null, sensitiveLabels: false };

describe("sanitizeEvent", () => {
  it("old profile_updated with identity values: no names nor values leave", () => {
    const item = sanitizeEvent(
      ev({
        changes: {
          from: { first_name: "Leonor", gender: "female", modality: "remote" },
          to: { first_name: "Leo", gender: "male", modality: "hybrid" },
        },
      }),
      opts,
    );
    expect(item?.data).toEqual({ kind: "profile_updated", fields: [], identity: true });
    expect(JSON.stringify(item)).not.toMatch(/Leonor|Leo"|female|first_name|gender|modality/);
  });

  it("B19 shape with only job keys: no item (they are job_changed)", () => {
    expect(
      sanitizeEvent(ev({ changes: { from: {}, to: {}, fields: ["modality"] } }), opts),
    ).toBeNull();
  });

  it("sensitive_updated carries labels only for records editors", () => {
    const raw = ev({ event_type: "sensitive_updated", changes: { fields: ["cuil"] } });
    expect(sanitizeEvent(raw, opts)?.data).toEqual({ kind: "sensitive_updated" });
    expect(sanitizeEvent(raw, { ...opts, sensitiveLabels: true })?.data).toEqual({
      kind: "sensitive_updated",
      fields: ["cuil"],
    });
  });

  it("offboarding without exit permission has no type nor reason", () => {
    const item = sanitizeEvent(ev({ event_type: "offboarding_started" }), opts);
    expect(Object.keys(item!.data).sort()).toEqual(["exitDate", "kind"]);
  });

  it("only whitelisted keys leave the server", () => {
    const allowed = ["id", "kind", "on", "at", "upcoming", "actorName", "actor", "data"];
    for (const type of ["hired", "profile_updated", "sensitive_updated", "buddy_changed"]) {
      const item = sanitizeEvent(
        ev({
          event_type: type,
          changes: { from: { first_name: "X" }, to: { first_name: "Y" }, secret: "s" },
        }),
        opts,
      );
      if (item) {
        expect(Object.keys(item).every((k) => allowed.includes(k))).toBe(true);
        expect(JSON.stringify(item)).not.toContain("secret");
      }
    }
  });
});

describe("sanitizeRecipient", () => {
  it("never carries the decline reason nor the message", () => {
    const raw = {
      id: "r1",
      status: "declined",
      sent_on: "2024-01-01",
      signed_on: null,
      declined_at: "2024-01-02T12:00:00Z",
      created_at: "2024-01-01T10:00:00Z",
      decline_reason: "personal reason",
      message: "hello",
      document: { name: "Contrato", category: "contracts", created_by: null },
    };
    const items = sanitizeRecipient(raw, actorOf, (ts) => ts.slice(0, 10));
    expect(items.map((i) => i.kind)).toEqual(["document_sent", "document_declined"]);
    expect(JSON.stringify(items)).not.toMatch(/personal reason|hello/);
  });
  it("cancelled sends are not shown", () => {
    expect(
      sanitizeRecipient(
        {
          id: "r2",
          status: "cancelled",
          sent_on: "2024-01-01",
          signed_on: null,
          declined_at: null,
          created_at: "2024-01-01T10:00:00Z",
          document: { name: "X", category: null, created_by: null },
        },
        actorOf,
        (ts) => ts,
      ),
    ).toEqual([]);
  });
});
