/**
 * Work email rule of the new-hire wizard: the address is exactly what the user typed. HUMA
 * never invents one (an address on a guessed domain receives nothing, and B6 signature mails
 * go to the work email first). Empty means "no work email" (null in the database).
 */
export function resolveWorkEmail(typed: string): string | null {
  const value = typed.trim().toLowerCase();
  return value === "" ? null : value;
}
