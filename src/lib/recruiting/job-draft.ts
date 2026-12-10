/**
 * After a version conflict, keep only what the user changed: fields still equal to `base` (the
 * saved values the edits started from) take the latest saved value, so another person's change
 * is not silently reverted.
 */
export function rebaseDraft<T extends Record<string, unknown>>(value: T, base: T, latest: T): T {
  const next = { ...value };
  for (const field of Object.keys(latest) as (keyof T)[]) {
    if (value[field] === base[field]) next[field] = latest[field];
  }
  return next;
}
