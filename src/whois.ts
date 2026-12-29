import { ascii, fromHex, toHex, utf8 } from "./bytes";
import { halt, isAddress, lookup, type Engine } from "./engine";
async function query(engine: Engine, server: string, text: string) {
  const r = await engine.talk(
    await lookup(engine, server),
    43,
    toHex(ascii(text + "\r\n")),
    6000,
    65536,
  );
  if (r.code <= 0) throw Error("No answer from " + server);
  return utf8(fromHex(r.hex));
}
const wanted =
  /^\s*(domain name|registrar|creation date|created|registered on|registry expiry date|expiry date|expires|updated date|name server|nserver|domain status|status|netname|orgname|org-name|organization|organisation|descr|country|inetnum|netrange|cidr|route|origin)\s*:\s*(\S.*)$/i;
export function summary(text: string) {
  const out: [string, string][] = [];
  for (const line of text.split(/\r?\n/)) {
    if (/^(>>>|--)/.test(line)) break;
    const m = wanted.exec(line);
    if (!m) continue;
    const value = m[2].replace(/\s+https?:\/\/\S+$/, "").trim();
    if (
      !out.some(
        ([k, v]) => k.toLowerCase() === m[1].toLowerCase() && v === value,
      )
    )
      out.push([m[1], value]);
  }
  return out.slice(0, 24);
}
/** Asks IANA who keeps the record, then asks that registry. */
export async function whois(engine: Engine, name: string, signal: AbortSignal) {
  const subject = name.trim().toLowerCase();
  if (!isAddress(subject) && !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(subject))
    throw Error("Enter a domain such as example.com, or an IP address.");
  const first = await query(engine, "whois.iana.org", subject);
  halt(signal);
  const server = /^\s*(?:refer|whois):\s*([a-z0-9.-]+)\s*$/im.exec(first)?.[1];
  if (!server) return { server: "whois.iana.org", rows: summary(first) };
  const text = await query(engine, server, subject);
  halt(signal);
  return { server, rows: summary(text) };
}
