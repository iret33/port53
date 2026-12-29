import { ascii, clean, fromHex, latin, toHex } from "./bytes";
import { classify, serviceTypes, type Kind } from "./classify";
import { parse, question } from "./dns";
import {
  connects,
  halt,
  pool,
  type Engine,
  type Path,
  type Service,
} from "./engine";

export type Device = {
  ip: string;
  key: string;
  mac?: string;
  vendor?: string;
  name: string;
  kind: Kind;
  why: string;
  self: boolean;
  router: boolean;
  ms?: number;
  ports: number[];
  services: Service[];
  names: string[];
  text: string[];
};
const number = (ip: string) =>
  ip.split(".").reduce((n, x) => n * 256 + Number(x), 0);
const dotted = (n: number) =>
  [24, 16, 8, 0].map((s) => Math.floor(n / 2 ** s) % 256).join(".");
export type Plan = {
  self: string;
  prefix: number;
  network: string;
  hosts: string[];
  /** False when the network is too big and only the nearest part is scanned. */
  whole: boolean;
  gateway?: string;
};
const LARGEST = 22;
export function plan(path: Path): Plan {
  if (!path.online && !path.interfaces.length)
    throw Error("Join a Wi-Fi network first.");
  const gateway = path.gateways.find((g) => !g.includes(":"));
  const contains = (i: Path["interfaces"][0], ip: string) => {
    const size = 2 ** 32 - number(i.mask);
    return (
      Math.floor(number(i.address) / size) === Math.floor(number(ip) / size)
    );
  };
  const usable = path.interfaces.filter(
    (i) => !i.address.startsWith("169.254."),
  );
  const link = usable.find((i) => gateway && contains(i, gateway)) ?? usable[0];
  if (!link)
    throw Error(
      path.cellular
        ? "You're on mobile data. Join Wi-Fi to see the devices around you."
        : "Join a Wi-Fi network first.",
    );
  const size = 2 ** 32 - number(link.mask),
    prefix = 32 - Math.round(Math.log2(size)),
    whole = prefix >= LARGEST,
    span = whole ? size : 256,
    self = number(link.address),
    first = self - (self % span);
  const hosts: string[] = [];
  const from = span > 2 ? 1 : 0,
    to = span > 2 ? span - 1 : span;
  for (let i = from; i < to; i++)
    if (first + i !== self) hosts.push(dotted(first + i));
  return {
    self: link.address,
    prefix,
    network: dotted(self - (self % size)) + "/" + prefix,
    hosts,
    whole,
    gateway: gateway && contains(link, gateway) ? gateway : undefined,
  };
}
// Ports that tell device types apart, and ports likely to answer at all.
const wake = [80, 443, 445, 62078];
const telling = [
  22, 23, 80, 139, 443, 445, 515, 554, 1883, 3389, 5000, 5900, 6466, 7000, 8009,
  8060, 8080, 8123, 8443, 8554, 9100, 32400, 34567, 37777, 62078,
];

/** NetBIOS node status: name and hardware address of Windows machines, many
 * storage boxes and some printers. */
export const nodeQuery =
  "53530000000100000000000020434b" + "41".repeat(30) + "0000210001";
export function parseNode(hex: string) {
  const b = fromHex(hex);
  // header 12, name 34, type 2, class 2, ttl 4, length 2, count 1
  if (b.length < 57 || b[2] < 0x80) return null;
  const count = b[56];
  let name = "";
  for (let i = 0; i < count; i++) {
    const at = 57 + 18 * i;
    if (at + 18 > b.length) return null;
    const group = b[at + 16] & 0x80;
    if (!group && (b[at + 15] === 0 || b[at + 15] === 0x20) && !name)
      name = clean(latin(b.subarray(at, at + 15)), 15);
  }
  const at = 57 + 18 * count;
  const mac = b.length >= at + 6 ? hardware(b.subarray(at, at + 6)) : undefined;
  return name || mac ? { name, mac } : null;
}
function hardware(b: Uint8Array) {
  const text = Array.from(b, (v) => v.toString(16).padStart(2, "0")).join(":");
  return b[0] & 1 || !b.some(Boolean) ? undefined : text;
}
/** Phones and laptops invent an address per network. It has no maker. */
export const randomized = (mac: string) =>
  !!(parseInt(mac.slice(0, 2), 16) & 2);

const between = (xml: string, tag: string) =>
  clean(
    (new RegExp("<" + tag + "[^>]*>([^<]{1,120})<", "i").exec(xml)?.[1] ?? "")
      .replace(/&amp;/g, "&")
      .replace(/&(#39|apos);/g, "'")
      .replace(/&(quot|#34);/g, '"')
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">"),
  );
const http = (host: string, path: string) =>
  toHex(
    ascii(
      "GET " +
        path +
        " HTTP/1.0\r\nHost: " +
        host +
        "\r\nUser-Agent: port53\r\nAccept: */*\r\nConnection: close\r\n\r\n",
    ),
  );
/** Reads a UPnP device's own description. Only ever fetched from the device
 * that announced it, whatever address its answer names. */
async function upnp(engine: Engine, ip: string) {
  const search =
    "M-SEARCH * HTTP/1.1\r\nHOST: " +
    ip +
    ':1900\r\nMAN: "ssdp:discover"\r\nST: upnp:rootdevice\r\nUSER-AGENT: iOS UPnP/1.1 port53\r\n\r\n';
  const reply = await engine.udp(ip, 1900, toHex(ascii(search)), 900);
  if (reply.code <= 0) return null;
  const head = latin(fromHex(reply.hex));
  const server = clean(/^server:(.*)$/im.exec(head)?.[1] ?? "");
  const place =
    /^location:\s*http:\/\/([\d.]+):(\d{1,5})(\/[^\s]{0,200})?/im.exec(head);
  let name = "",
    about = "";
  if (place && place[1] === ip) {
    const page = await engine.talk(
      ip,
      Number(place[2]),
      http(ip, place[3] ?? "/"),
      1500,
      32768,
    );
    if (page.code > 0) {
      const xml = latin(fromHex(page.hex));
      name = between(xml, "friendlyName");
      about = [between(xml, "manufacturer"), between(xml, "modelName")]
        .filter(Boolean)
        .join(" ");
    }
  }
  return { name, about, server };
}
async function reverse(
  engine: Engine,
  ip: string,
  server: string,
  port: number,
) {
  const reply = await engine.udp(
    server,
    port,
    question(ip.split(".").reverse().join(".") + ".in-addr.arpa", "PTR"),
    800,
  );
  if (reply.code <= 0) return "";
  try {
    const found = parse(reply.hex).answers.find((a) => a.type === "PTR");
    return clean(found?.data ?? "").replace(
      /\.(local|lan|home|localdomain|home\.arpa|internal)$/i,
      "",
    );
  } catch {
    return "";
  }
}
export function identity(d: Pick<Device, "ip" | "mac" | "names" | "services">) {
  if (d.mac) return "mac:" + d.mac;
  const id = d.services
    .map((s) => s.txt.deviceid ?? s.txt.id ?? s.txt.bs)
    .find((v) => v && v.length > 5);
  if (id) return "id:" + id.toLowerCase();
  const name = d.names.find((n) => n && !/^[\d.-]+$/.test(n));
  return name ? "name:" + name.toLowerCase() : "ip:" + d.ip;
}
export type Stage = { label: string; done: number };
export async function scan(
  engine: Engine,
  signal: AbortSignal,
  progress: (devices: Device[], stage: Stage) => void,
  options: { vendor?: (mac: string) => string; tablet?: boolean } = {},
) {
  const path = await engine.network();
  const p = plan(path);
  progress([], { label: "Checking permission", done: 0.02 });
  if (!(await engine.access())) throw Error("Local network access denied");
  halt(signal);
  const devices = new Map<string, Device>();
  const add = (ip: string, ms?: number) => {
    const old = devices.get(ip);
    if (old) {
      if (ms != null && ms >= 0) old.ms = Math.min(old.ms ?? ms, ms);
      return old;
    }
    const d: Device = {
      ip,
      key: "",
      name: "",
      kind: "unknown",
      why: "",
      self: ip === p.self,
      router: ip === p.gateway,
      ms: ms != null && ms >= 0 ? ms : undefined,
      ports: [],
      services: [],
      names: [],
      text: [],
    };
    devices.set(ip, d);
    return d;
  };
  const settle = () => {
    for (const d of devices.values()) {
      if (d.mac && !randomized(d.mac))
        d.vendor = options.vendor?.(d.mac) || undefined;
      const { kind, why } = classify({
        router: d.router,
        self: d.self ? (options.tablet ? "tablet" : "phone") : undefined,
        services: d.services,
        ports: d.ports,
        names: d.names,
        vendor: d.vendor,
        text: d.text,
      });
      const friendly =
        d.services.map((s) => s.txt.fn).find(Boolean) ??
        d.services.find((s) => !/^_(raop|ssh|sftp|http)/.test(s.type))?.name ??
        d.services[0]?.name.replace(/^[0-9A-F]{12}@/, "");
      Object.assign(d, {
        kind,
        why,
        name: clean(
          d.self
            ? "This device"
            : (friendly ?? d.names.find(Boolean) ?? d.text[0] ?? ""),
          48,
        ),
        key: d.self ? "self" : identity(d),
      });
    }
    return [...devices.values()]
      .map((d) => ({ ...d }))
      .sort((a, b) => number(a.ip) - number(b.ip));
  };
  add(p.self);
  const inside = new Set(p.hosts);
  const listening = engine
    .discover(Object.keys(serviceTypes), 6)
    .catch(() => ({ denied: false, services: [] as Service[] }));
  // Two rounds: a sleeping phone often misses the first and hears the second.
  const chunks: string[][] = [];
  for (let i = 0; i < p.hosts.length; i += 64)
    chunks.push(p.hosts.slice(i, i + 64));
  let step = 0;
  for (const round of [0, 1])
    for (const chunk of chunks) {
      halt(signal);
      const rest = chunk.filter((ip) => !devices.has(ip));
      if (rest.length) {
        const times = await engine.ping(rest, round ? 900 : 600, 4000 + step);
        rest.forEach((ip, i) => times[i] >= 0 && add(ip, times[i]));
      }
      progress(settle(), {
        label: "Looking for devices",
        done: 0.05 + (0.3 * ++step) / (2 * chunks.length),
      });
    }
  for (const [i, chunk] of chunks.entries()) {
    halt(signal);
    const rest = chunk.filter((ip) => !devices.has(ip));
    const targets = rest.flatMap((ip) => wake.map((port) => ip + " " + port));
    (await connects(engine, targets, 450, 128)).forEach((r, j) => {
      if (r.state === 1 || r.state === 2)
        add(rest[Math.floor(j / wake.length)], r.ms);
    });
    progress(settle(), {
      label: "Checking quiet addresses",
      done: 0.35 + (0.2 * (i + 1)) / chunks.length,
    });
  }
  const heard = await listening;
  halt(signal);
  if (heard.denied && devices.size < 2)
    throw Error("Local network access denied");
  for (const s of heard.services) {
    if (!s.address || (s.address !== p.self && !inside.has(s.address)))
      continue;
    add(s.address).services.push(s);
  }
  progress(settle(), { label: "Asking devices what they are", done: 0.6 });
  const found = [...devices.values()].filter((d) => !d.self);
  let known = 0;
  await pool(found, 6, signal, async (d) => {
    const [node, multicast, router, about, open] = await Promise.all([
      engine.udp(d.ip, 137, nodeQuery, 800),
      reverse(engine, d.ip, d.ip, 5353),
      p.gateway ? reverse(engine, d.ip, p.gateway, 53) : "",
      upnp(engine, d.ip),
      connects(
        engine,
        telling.map((port) => d.ip + " " + port),
        700,
        25,
      ),
    ]);
    const windows = node.code > 0 ? parseNode(node.hex) : null;
    if (windows?.mac) d.mac = windows.mac;
    d.names = [
      multicast,
      windows?.name ?? "",
      about?.name ?? "",
      router,
    ].filter(Boolean);
    if (about) d.text.push(...[about.about, about.server].filter(Boolean));
    d.ports = telling.filter((_, i) => open[i].state === 1);
    if (d.ports.includes(80)) {
      const page = await engine.talk(d.ip, 80, http(d.ip, "/"), 1500, 8192);
      if (page.code > 0) {
        const html = latin(fromHex(page.hex));
        d.text.push(
          ...[
            between(html, "title"),
            clean(/^server:(.*)$/im.exec(html)?.[1] ?? ""),
          ].filter(Boolean),
        );
      }
    }
    progress(settle(), {
      label: "Asking devices what they are",
      done: 0.6 + (0.39 * ++known) / found.length,
    });
  });
  const table = await engine
    .neighbours()
    .catch(() => ({}) as Record<string, string>);
  for (const d of devices.values()) d.mac = table[d.ip] ?? d.mac;
  halt(signal);
  const list = settle();
  progress(list, { label: "Done", done: 1 });
  return { plan: p, devices: list, hardware: Object.keys(table).length > 0 };
}
/** What changed on the network since the last scan. */
export type Known = {
  key: string;
  ip: string;
  mac?: string;
  name: string;
  label: string;
  kind: Kind;
  trusted: boolean;
  first: number;
  last: number;
};
export type Home = {
  id: string;
  name: string;
  scanned: number;
  devices: Known[];
};
export const homeId = (p: Plan, devices: Device[]) => {
  const router = devices.find((d) => d.router);
  return router?.mac
    ? "mac:" + router.mac
    : p.network + "@" + (p.gateway ?? "");
};
export function remember(
  old: Home | undefined,
  id: string,
  devices: Device[],
  now: number,
) {
  const list = (old?.devices ?? []).map((d) => ({ ...d }));
  const used = new Set<Known>();
  const fresh: string[] = [];
  for (const d of devices) {
    if (d.self) continue;
    // Exact identity first. A device that gained a name since last time keeps
    // its record when its address still matches a record without one.
    const match =
      list.find((k) => !used.has(k) && k.key === d.key) ??
      list.find(
        (k) =>
          !used.has(k) &&
          k.ip === d.ip &&
          (k.key.startsWith("ip:") || d.key.startsWith("ip:")),
      );
    if (match) {
      used.add(match);
      if (!d.key.startsWith("ip:")) match.key = d.key;
      Object.assign(match, {
        ip: d.ip,
        mac: d.mac ?? match.mac,
        name: d.name || match.name,
        kind: d.kind === "unknown" ? match.kind : d.kind,
        last: now,
      });
    } else {
      const k: Known = {
        key: d.key,
        ip: d.ip,
        mac: d.mac,
        name: d.name,
        label: "",
        kind: d.kind,
        trusted: false,
        first: now,
        last: now,
      };
      list.push(k);
      used.add(k);
      // Everything is new on the first scan, so nothing is worth a warning.
      if (old) fresh.push(k.key);
    }
  }
  return {
    home: { id, name: old?.name ?? "", scanned: now, devices: list } as Home,
    fresh,
    away: list.filter((k) => !used.has(k)).map((k) => k.key),
  };
}
