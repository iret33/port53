import { fromHex, latin, toHex, utf8 } from "./bytes";
import { halt, isAddress, pool, type Engine, type Reply } from "./engine";

export const types = {
  A: 1,
  NS: 2,
  CNAME: 5,
  SOA: 6,
  PTR: 12,
  MX: 15,
  TXT: 16,
  AAAA: 28,
  SRV: 33,
  HTTPS: 65,
  CAA: 257,
} as const;
export type RecordType = keyof typeof types;
const typeName = (n: number) =>
  Object.entries(types).find(([, v]) => v === n)?.[0] ?? "TYPE" + n;
export type Answer = { name: string; type: string; ttl: number; data: string };
export type Message = {
  id: number;
  rcode: number;
  truncated: boolean;
  verified: boolean;
  answers: Answer[];
};

export function question(
  name: string,
  type: RecordType,
  id = Math.floor(Math.random() * 65536),
  options: { chaos?: boolean; unicast?: boolean } = {},
) {
  const out = [id >> 8, id & 255, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0];
  for (const label of name.replace(/\.$/, "").split(".")) {
    if (!label || label.length > 63) throw Error("Invalid name");
    out.push(label.length, ...Array.from(label, (c) => c.charCodeAt(0) & 255));
  }
  out.push(0, types[type] >> 8, types[type] & 255);
  out.push(options.unicast ? 0x80 : 0, options.chaos ? 3 : 1);
  return toHex(out);
}

export function parse(hex: string): Message {
  const b = fromHex(hex);
  if (b.length < 12) throw Error("Short DNS reply");
  const u16 = (i: number) => {
    if (i + 2 > b.length) throw Error("Damaged DNS reply");
    return (b[i] << 8) | b[i + 1];
  };
  const u32 = (i: number) => u16(i) * 65536 + u16(i + 2);
  function name(at: number): [string, number] {
    const labels: string[] = [];
    let end = -1;
    for (let steps = 0; steps < 128; steps++) {
      if (at >= b.length) throw Error("Damaged DNS reply");
      const n = b[at];
      if (n >= 192) {
        if (end < 0) end = at + 2;
        at = ((n & 63) << 8) | b[at + 1];
      } else if (n) {
        if (at + 1 + n > b.length) throw Error("Damaged DNS reply");
        labels.push(utf8(b.subarray(at + 1, at + 1 + n)));
        at += n + 1;
      } else return [labels.join(".") || ".", end < 0 ? at + 1 : end];
    }
    throw Error("Damaged DNS reply");
  }
  const flags = u16(2);
  let at = 12;
  for (let i = u16(4); i > 0; i--) at = name(at)[1] + 4;
  const answers: Answer[] = [];
  for (let i = u16(6); i > 0; i--) {
    const [owner, next] = name(at);
    const type = u16(next),
      ttl = u32(next + 4),
      size = u16(next + 8),
      start = next + 10;
    if (start + size > b.length) throw Error("Damaged DNS reply");
    const raw = b.subarray(start, start + size);
    let data: string;
    if (type === 1 && size === 4) data = Array.from(raw).join(".");
    else if (type === 28 && size === 16) data = ipv6(raw);
    else if (type === 2 || type === 5 || type === 12) data = name(start)[0];
    else if (type === 15) data = u16(start) + " " + name(start + 2)[0];
    else if (type === 33) data = name(start + 6)[0] + " port " + u16(start + 4);
    else if (type === 16) {
      data = "";
      for (let j = 0; j < size; j += raw[j] + 1)
        data += utf8(raw.subarray(j + 1, j + 1 + raw[j]));
    } else if (type === 6) {
      const [server, mail] = name(start);
      const [person, rest] = name(mail);
      data = server + " " + person + " serial " + u32(rest);
    } else if (type === 257 && size > 2)
      data =
        latin(raw.subarray(2, 2 + raw[1])) +
        " " +
        latin(raw.subarray(2 + raw[1]));
    else data = toHex(raw.subarray(0, 48));
    answers.push({ name: owner, type: typeName(type), ttl, data });
    at = start + size;
  }
  return {
    id: u16(0),
    rcode: flags & 15,
    truncated: !!(flags & 0x200),
    verified: !!(flags & 0x20),
    answers,
  };
}
export function ipv6(raw: ArrayLike<number>) {
  const parts = Array.from({ length: 8 }, (_, i) =>
    ((raw[2 * i] << 8) | raw[2 * i + 1]).toString(16),
  );
  let best = -1,
    size = 1;
  for (let i = 0; i < 8; i++) {
    let n = 0;
    while (parts[i + n] === "0") n++;
    if (n > size) [best, size] = [i, n];
  }
  return best < 0
    ? parts.join(":")
    : parts.slice(0, best).join(":") +
        "::" +
        parts.slice(best + size).join(":");
}
export const outcome = (rcode: number) =>
  ({
    0: "OK",
    1: "Format error",
    2: "Server failure",
    3: "No such name",
    5: "Refused",
  })[rcode] ?? "Error " + rcode;

export type Resolver = {
  id: string;
  name: string;
  v4: string[];
  doh: string;
  blocks: "nothing" | "malware" | "ads" | "family";
  note: string;
};
// Addresses from each operator's published list, checked December 2026.
export const resolvers: Resolver[] = [
  {
    id: "cloudflare",
    name: "Cloudflare",
    v4: ["1.1.1.1", "1.0.0.1"],
    doh: "https://cloudflare-dns.com/dns-query",
    blocks: "nothing",
    note: "No filtering",
  },
  {
    id: "google",
    name: "Google",
    v4: ["8.8.8.8", "8.8.4.4"],
    doh: "https://dns.google/dns-query",
    blocks: "nothing",
    note: "No filtering",
  },
  {
    id: "quad9",
    name: "Quad9",
    v4: ["9.9.9.9", "149.112.112.112"],
    doh: "https://dns.quad9.net/dns-query",
    blocks: "malware",
    note: "Blocks known malicious sites",
  },
  {
    id: "opendns",
    name: "OpenDNS",
    v4: ["208.67.222.222", "208.67.220.220"],
    doh: "https://doh.opendns.com/dns-query",
    blocks: "malware",
    note: "Run by Cisco. Blocks some malicious sites",
  },
  {
    id: "adguard",
    name: "AdGuard",
    v4: ["94.140.14.14", "94.140.15.15"],
    doh: "https://dns.adguard-dns.com/dns-query",
    blocks: "ads",
    note: "Blocks ads and trackers",
  },
  {
    id: "controld",
    name: "Control D",
    v4: ["76.76.2.2", "76.76.10.2"],
    doh: "https://freedns.controld.com/p2",
    blocks: "ads",
    note: "Blocks malware, ads and trackers",
  },
  {
    id: "adguard-family",
    name: "AdGuard Family",
    v4: ["94.140.14.15", "94.140.15.16"],
    doh: "https://family.adguard-dns.com/dns-query",
    blocks: "family",
    note: "Blocks ads, trackers and adult content",
  },
  {
    id: "cloudflare-family",
    name: "Cloudflare Family",
    v4: ["1.1.1.3", "1.0.0.3"],
    doh: "https://family.cloudflare-dns.com/dns-query",
    blocks: "family",
    note: "Blocks malware and adult content",
  },
];
export async function ask(
  engine: Engine,
  server: string,
  name: string,
  type: RecordType,
  timeout = 1500,
) {
  const query = question(name, type);
  const reply = await engine.udp(server, 53, query, timeout);
  if (reply.code <= 0) return null;
  try {
    const message = parse(reply.hex);
    return message.id === parseInt(query.slice(0, 4), 16)
      ? { ms: reply.ms, message }
      : null;
  } catch {
    return null;
  }
}
const median = (xs: number[]) => {
  if (!xs.length) return undefined;
  const s = [...xs].sort((a, b) => a - b),
    m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const popular = [
  "www.google.com",
  "www.apple.com",
  "www.youtube.com",
  "www.instagram.com",
  "www.whatsapp.com",
  "www.wikipedia.org",
  "www.microsoft.com",
  "www.amazon.com",
];
const fresh = ["com", "net", "org"];
export const random = () =>
  "p53" +
  Array.from({ length: 13 }, () =>
    "abcdefghijklmnopqrstuvwxyz234567".charAt(Math.floor(Math.random() * 32)),
  ).join("");
export type Score = {
  id: string;
  cached?: number;
  fresh?: number;
  lost: number;
  asked: number;
  /** Weighted time used for the ranking. Lower is better. */
  total?: number;
};
export function rank(list: Score[]) {
  return [...list].sort(
    (a, b) => (a.total ?? Infinity) - (b.total ?? Infinity),
  );
}
export function score(
  id: string,
  cached: (number | null)[],
  uncached: (number | null)[],
): Score {
  const good = (xs: (number | null)[]) =>
    xs.filter((x): x is number => x != null);
  const c = median(good(cached)),
    f = median(good(uncached)),
    all = [...cached, ...uncached],
    lost = all.length - good(all).length;
  // Most lookups hit the resolver's cache, so that time weighs three times as
  // much. Every lost answer costs what a phone waits before it asks again.
  const total =
    c == null
      ? undefined
      : 0.75 * c +
        0.25 * (f ?? c * 3) +
        (1000 * lost) / Math.max(1, all.length);
  return { id, cached: c, fresh: f, lost, asked: all.length, total };
}
/** Asks every resolver the same names in the same round, so a slow moment on
 * the network hits all of them alike. */
export async function benchmark(
  engine: Engine,
  list: Resolver[],
  encrypted: boolean,
  signal: AbortSignal,
  progress: (scores: Score[], done: number) => void,
) {
  const times = new Map(
    list.map((r) => [
      r.id,
      { cached: [] as (number | null)[], fresh: [] as (number | null)[] },
    ]),
  );
  const names = [
    ...popular.map((name) => ({ name, kind: "cached" as const })),
    ...[...fresh, ...fresh].map((zone) => ({
      name: random() + "." + zone,
      kind: "fresh" as const,
    })),
  ];
  const scores = () =>
    list.map((r) =>
      score(r.id, times.get(r.id)!.cached, times.get(r.id)!.fresh),
    );
  if (encrypted) {
    let done = 0;
    await pool(list, 3, signal, async (r) => {
      const queries = [popular[0], ...names.map((n) => n.name)].map((n) =>
        question(n, "A", 0),
      );
      const replies: Reply[] = await engine.doh(r.doh, queries, 4000);
      // The first answer pays for the secure handshake and is not counted.
      names.forEach((n, i) => {
        const reply = replies[i + 1];
        times
          .get(r.id)!
          [n.kind].push(reply && reply.code === 200 ? reply.ms : null);
      });
      progress(scores(), ++done / list.length);
    });
  } else {
    // One unscored question each wakes the radio and the route.
    await Promise.all(list.map((r) => ask(engine, r.v4[0], popular[0], "A")));
    for (const [i, { name, kind }] of names.entries()) {
      halt(signal);
      await Promise.all(
        list.map(async (r) => {
          const a = await ask(engine, r.v4[0], name, "A");
          times.get(r.id)![kind].push(a?.ms ?? null);
        }),
      );
      progress(scores(), (i + 1) / names.length);
    }
  }
  halt(signal);
  return rank(scores());
}

export const adHosts = [
  "doubleclick.net",
  "pagead2.googlesyndication.com",
  "www.googleadservices.com",
  "ads.youtube.com",
  "static.ads-twitter.com",
  "app-measurement.com",
  "c.amazon-adsystem.com",
  "cdn.taboola.com",
  "widgets.outbrain.com",
  "bidder.criteo.com",
];
const sink = /^(0\.0\.0\.0|127\.\d+\.\d+\.\d+|::|::1)$/;
/** How many well-known ad hosts the phone's current DNS refuses to resolve. */
export async function adCheck(engine: Engine, signal: AbortSignal) {
  let blocked = 0,
    judged = 0;
  await pool(adHosts, 4, signal, async (host) => {
    const mine = await engine.resolve(host).catch(() => [] as string[]);
    if (mine.length && !mine.every((a) => sink.test(a))) {
      judged++;
      return;
    }
    // Nothing came back. Count it as blocked only if the name exists elsewhere.
    const other = await ask(engine, "1.1.1.1", host, "A");
    if (!other) return;
    if (
      other.message.answers.some((a) => a.type === "A" && !sink.test(a.data))
    ) {
      judged++;
      blocked++;
    }
  });
  return { blocked, judged };
}
export type Finding = { ok: boolean | null; title: string; detail: string };
/** Looks for tampering between the phone and the resolver it chose. */
export async function integrity(
  engine: Engine,
  signal: AbortSignal,
): Promise<Finding[]> {
  const out: Finding[] = [];
  const control = await ask(engine, "1.1.1.1", "example.com", "A");
  halt(signal);
  // 192.0.2.0/24 is reserved for documentation: nobody can answer from there.
  const ghost = await ask(engine, "192.0.2.53", "example.com", "A", 2000);
  halt(signal);
  out.push(
    ghost
      ? {
          ok: false,
          title: "Your DNS requests are being intercepted",
          detail:
            "A test address where no server exists answered. Your router, VPN or provider answers ordinary DNS itself, so a DNS address typed into Settings has no effect. Encrypted DNS gets around this.",
        }
      : control
        ? {
            ok: true,
            title: "No interception found",
            detail:
              "Ordinary DNS requests to an address with no server went unanswered, as they should.",
          }
        : {
            ok: null,
            title: "Outside DNS is blocked here",
            detail:
              "This network doesn't let ordinary DNS reach 1.1.1.1. Work, school and hotel networks often do this.",
          },
  );
  const invented = random() + ".com";
  let made: string[] | null = null;
  try {
    made = await engine.resolve(invented);
  } catch {
    made = [];
  }
  halt(signal);
  out.push(
    made.length
      ? {
          ok: false,
          title: "Missing sites are redirected",
          detail:
            "A made-up name came back with " +
            made[0] +
            ". Your DNS sends mistyped addresses to a page of its own.",
        }
      : {
          ok: true,
          title: "Missing sites are reported honestly",
          detail: "A made-up name was correctly reported as not existing.",
        },
  );
  const signed = await engine
    .resolve("dnssec-failed.org")
    .then((a) => a.length > 0)
    .catch(() => false);
  halt(signal);
  const reachable = control
    ? await engine
        .resolve("example.com")
        .then((a) => a.length > 0)
        .catch(() => false)
    : false;
  if (reachable)
    out.push(
      signed
        ? {
            ok: null,
            title: "Forged answers would not be caught",
            detail:
              "Your DNS accepted a test name whose signature is broken on purpose. Cloudflare, Google and Quad9 reject it.",
          }
        : {
            ok: true,
            title: "Signatures are checked",
            detail:
              "Your DNS refused a test name whose signature is broken on purpose.",
          },
    );
  return out;
}
/** The public address that asks questions on the phone's behalf. */
export async function whoAnswers(engine: Engine) {
  const found = await engine.resolve("whoami.akamai.net").catch(() => []);
  const address = found.find((a) => !a.includes(":"));
  if (!address) return null;
  const reverse = await ask(
    engine,
    "1.1.1.1",
    address.split(".").reverse().join(".") + ".in-addr.arpa",
    "PTR",
  );
  const name = reverse?.message.answers.find((a) => a.type === "PTR")?.data;
  return { address, name: name ?? "" };
}
export async function records(
  engine: Engine,
  server: string,
  name: string,
  signal: AbortSignal,
) {
  const host = name.trim().replace(/\.$/, "");
  const reversed = isAddress(host) && !host.includes(":");
  const target = reversed
    ? host.split(".").reverse().join(".") + ".in-addr.arpa"
    : host;
  if (!/^[a-z0-9_.-]{1,253}$/i.test(target))
    throw Error("Enter a domain name.");
  const wanted: RecordType[] = reversed
    ? ["PTR"]
    : ["A", "AAAA", "CNAME", "MX", "NS", "TXT", "SOA", "CAA", "HTTPS"];
  const out: Answer[] = [];
  let heard = false,
    code = 0,
    cut = false;
  await pool(wanted, 5, signal, async (type) => {
    const a = await ask(engine, server, target, type, 2500);
    if (!a) return;
    heard = true;
    code ||= a.message.rcode;
    cut ||= a.message.truncated;
    for (const r of a.message.answers)
      if (!out.some((o) => o.type === r.type && o.data === r.data)) out.push(r);
  });
  if (!heard) throw Error("No answer from " + server);
  const order = Object.keys(types);
  out.sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));
  return { records: out, status: outcome(code), cut };
}
