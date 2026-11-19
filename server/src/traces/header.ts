const MAGIC = [0x53, 0x48, 0x54, 0x32];
const MAX_HEADER = 1024 * 1024;
const MAX_INFLATED = 256 * 1024 * 1024;

export type TraceHeader = { setId: string; consent: string[]; asked: boolean };

export async function readHeader(file: ArrayBuffer): Promise<TraceHeader | null> {
  const reader = new Blob([file]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  let start = new Uint8Array(0);
  let end = Infinity;
  let inflated = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      inflated += value.length;
      if (inflated > MAX_INFLATED || (end !== Infinity && end > MAX_HEADER)) {
        await reader.cancel();
        return null;
      }
      if (start.length < end) {
        start = concat(start, value);
        if (start.length >= 8) end = 8 + new DataView(start.buffer).getUint32(4, true);
      }
    }
  } catch {
    return null;
  }
  if (start.length < 8 || start.length < end || MAGIC.some((byte, i) => start[i] !== byte)) {
    return null;
  }
  try {
    const header: unknown = JSON.parse(new TextDecoder().decode(start.subarray(8, end)));
    if (typeof header !== 'object' || header === null) return null;
    if (!('setId' in header && 'consent' in header)) return null;
    const { setId, consent } = header;
    if (typeof setId !== 'string' || !Array.isArray(consent)) return null;
    const asked = !('asked' in header) || header.asked !== false;
    return { setId, consent: consent.filter((c) => typeof c === 'string'), asked };
  } catch {
    return null;
  }
}

function concat(a: Uint8Array, b: Uint8Array) {
  const both = new Uint8Array(a.length + b.length);
  both.set(a);
  both.set(b, a.length);
  return both;
}
