export const toHex = (b: ArrayLike<number>) =>
  Array.from(b, (v) => (v & 255).toString(16).padStart(2, "0")).join("");
export const fromHex = (h: string) =>
  Uint8Array.from({ length: h.length >> 1 }, (_, i) =>
    parseInt(h.slice(2 * i, 2 * i + 2), 16),
  );
/** Latin-1 on purpose: replies are untrusted bytes, not guaranteed UTF-8. */
export const latin = (b: ArrayLike<number>) => {
  let s = "";
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return s;
};
export const ascii = (s: string) =>
  Uint8Array.from(s, (c) => c.charCodeAt(0) & 255);
export function utf8(b: Uint8Array) {
  try {
    return decodeURIComponent(
      Array.from(b, (v) => "%" + v.toString(16).padStart(2, "0")).join(""),
    );
  } catch {
    return latin(b);
  }
}
/** One line of printable text from a device, for display. */
export const clean = (s: string, max = 80) =>
  s
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
