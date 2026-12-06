/**
 * Public pulse flow error (`/p/$token`). The authenticated services reuse `PeopleError`
 * (same codes and statuses as the rest of the onboarding module).
 */
import { setResponseStatus } from "@tanstack/react-start/server";

export type PulsePublicErrorCode = "invalid" | "failed";
const STATUS: Record<PulsePublicErrorCode, number> = { invalid: 400, failed: 500 };

export class PulsePublicError extends Error {
  constructor(public readonly code: PulsePublicErrorCode) {
    super(code);
    this.name = "PulsePublicError";
    try {
      setResponseStatus(STATUS[code]);
    } catch {
      // Outside a request (unit tests, cron) there is no response to annotate.
    }
  }
}
