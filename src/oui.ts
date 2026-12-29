import { data } from "./oui-data";
const letters =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
/** Three bytes are always four base64 letters, so a prefix is found by its
 * letters without unpacking the list. */
const pack = (n: number) =>
  letters[n >> 18] +
  letters[(n >> 12) & 63] +
  letters[(n >> 6) & 63] +
  letters[n & 63];
let index: Map<string, string> | undefined;
/** Name of the company that registered the first half of a hardware address. */
export function vendor(mac: string) {
  if (!/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(mac)) return "";
  if (!index) {
    index = new Map();
    for (const line of data.split("\n")) {
      const cut = line.lastIndexOf("|"),
        name = line.slice(0, cut);
      for (let i = cut + 1; i < line.length; i += 4)
        index.set(line.slice(i, i + 4), name);
    }
  }
  return index.get(pack(parseInt(mac.replace(/:/g, "").slice(0, 6), 16))) ?? "";
}
