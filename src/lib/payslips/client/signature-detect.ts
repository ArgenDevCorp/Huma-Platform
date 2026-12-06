/** Fallback detection of a digital signature: `/ByteRange` in the raw bytes (decision 10). */
const NEEDLE = new TextEncoder().encode("/ByteRange");

export function hasByteRange(bytes: Uint8Array): boolean {
  const first = NEEDLE[0];
  let i = bytes.indexOf(first);
  while (i !== -1 && i <= bytes.length - NEEDLE.length) {
    let match = true;
    for (let j = 1; j < NEEDLE.length; j++) {
      if (bytes[i + j] !== NEEDLE[j]) {
        match = false;
        break;
      }
    }
    if (match) return true;
    i = bytes.indexOf(first, i + 1);
  }
  return false;
}
