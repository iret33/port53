// Browser preview only. Metro never puts this file in the iPhone app.
// With ?demo the screens run on invented data, and say so.
import { ascii, toHex } from "./bytes";
import type { Engine, Service } from "./engine";
import type { Native } from "./native";
export type { Native } from "./native";
export const sample =
  (globalThis as { port53sample?: boolean }).port53sample === true ||
  (typeof location !== "undefined" && /[?&]demo\b/.test(location.search));
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const near = (v: number, spread = 0.25) =>
  Math.max(0.4, v * (1 + (Math.random() - 0.5) * 2 * spread));
type Pretend = {
  ms: number;
  ports?: number[];
  name?: string;
  mac?: string;
  service?: Omit<Service, "address">[];
  title?: string;
};
const s = (type: string, name: string, txt: Record<string, string> = {}) => ({
  type,
  name,
  txt,
});
const house: Record<string, Pretend> = {
  "192.168.1.1": {
    ms: 3,
    ports: [80, 443, 22],
    title: "OpenWrt",
    mac: "24:0f:9b:11:22:33",
  },
  "192.168.1.12": {
    ms: 6,
    ports: [7000, 5000],
    service: [s("_airplay._tcp", "Living Room", { model: "AppleTV14,1" })],
  },
  "192.168.1.15": {
    ms: 9,
    ports: [80, 9100],
    service: [s("_ipp._tcp", "HP LaserJet M209", { ty: "HP LaserJet M209" })],
  },
  "192.168.1.18": {
    ms: 14,
    ports: [8009],
    service: [
      s("_googlecast._tcp", "Majlis TV", { fn: "Majlis TV", md: "Smart TV" }),
    ],
  },
  "192.168.1.21": {
    ms: 5,
    ports: [22, 445, 5900],
    service: [s("_companion-link._tcp", "Studio", { rpMd: "Mac15,3" })],
  },
  "192.168.1.27": { ms: 31, ports: [62078], name: "iPhone" },
  "192.168.1.33": { ms: 22, ports: [80, 1883], name: "shelly-kitchen" },
  "192.168.1.40": { ms: 18, ports: [80, 554], title: "IP Camera" },
  "192.168.1.52": { ms: 41, ports: [23] },
};
const self = "192.168.1.8";
const outside: Record<string, number> = {
  "1.1.1.1": 9,
  "8.8.8.8": 24,
  "9.9.9.9": 31,
  "208.67.222.222": 38,
  "94.140.14.14": 44,
  "76.76.2.2": 52,
};
const dnsName = (hex: string) => {
  let at = 24,
    out = "";
  for (;;) {
    const n = parseInt(hex.slice(at, at + 2), 16);
    if (!n) return out.slice(0, -1);
    for (let i = 0; i < n; i++)
      out += String.fromCharCode(
        parseInt(hex.slice(at + 2 + 2 * i, at + 4 + 2 * i), 16),
      );
    out += ".";
    at += 2 + 2 * n;
  }
};
const dnsReply = (hex: string, data: string | null, type = "0001") =>
  hex.slice(0, 4) +
  (data ? "81800001000100000000" : "81830001000000000000") +
  hex.slice(24) +
  (data
    ? "c00c" +
      type +
      "00010000012c" +
      (data.length / 2).toString(16).padStart(4, "0") +
      data
    : "");
const label = (name: string) =>
  name
    .split(".")
    .map((l) => toHex([l.length, ...ascii(l)]))
    .join("") + "00";
let listener: Parameters<Engine["addListener"]>[1] = () => {};
let stopped = false;
let scans = 0;
const demo: Native = {
  network: async () => ({
    interfaces: [{ name: "en0", address: self, mask: "255.255.255.0" }],
    gateways: ["192.168.1.1"],
    online: true,
    wifi: true,
    wired: false,
    cellular: false,
    vpn: false,
    expensive: false,
    lowData: false,
  }),
  interfaces: async () => ["en0  " + self],
  access: async () => true,
  neighbours: async () => {
    scans++;
    return {};
  },
  async resolve(host) {
    await wait(near(20));
    if (/^p53/.test(host) || host === "dnssec-failed.org") throw Error("none");
    if (host === "whoami.akamai.net") return ["172.69.1.10"];
    if (/doubleclick|taboola/.test(host)) return ["0.0.0.0"];
    return ["104.16.1." + (host.length % 250)];
  },
  async tcp(targets, timeout) {
    await wait(Math.min(timeout, 90));
    return targets.flatMap((t) => {
      const [ip, port] = t.split(" ");
      const d = ip === "192.168.1.52" && !scans ? undefined : house[ip];
      if (d)
        return d.ports?.includes(Number(port))
          ? [1, near(d.ms)]
          : [2, near(d.ms)];
      if (ip.startsWith("192.168.")) return [0, -1];
      return ip.endsWith(".14")
        ? [0, -1]
        : [1, near(18 + (Number(ip.split(".")[3]) % 5) * 9)];
    });
  },
  async ping(targets, timeout) {
    const [first] = targets;
    const one = targets.length === 1;
    const get = (ip: string) =>
      ip === "192.168.1.52" && !scans
        ? undefined
        : (house[ip]?.ms ?? outside[ip]);
    await wait(one ? near(get(first) ?? timeout) : 260);
    return targets.map((ip) => {
      const v = get(ip);
      return v == null ? -1 : near(v);
    });
  },
  async udp(address, port, hex, timeout) {
    const none = { code: -60, ms: -1, hex: "" };
    if (port === 53 && outside[address] != null) {
      const v = near(outside[address], 0.15);
      await wait(v / 4);
      const name = dnsName(hex);
      const made = /^p53/.test(name);
      const ptr = name.endsWith(".in-addr.arpa");
      return {
        code: 40,
        ms: made ? v * 3 : v,
        hex: dnsReply(
          hex,
          made ? null : ptr ? label("edge.example.net") : "5db8d822",
          ptr ? "000c" : "0001",
        ),
      };
    }
    if (port === 5353 && house[address]?.name)
      return {
        code: 40,
        ms: 9,
        hex: dnsReply(hex, label(house[address].name + ".local"), "000c"),
      };
    await wait(Math.min(timeout, 60));
    return none;
  },
  async talk(address) {
    const title = house[address]?.title;
    if (!title) return { code: -1, hex: "" };
    const text = "HTTP/1.0 200 OK\r\n\r\n<title>" + title + "</title>";
    return { code: text.length, hex: toHex(ascii(text)) };
  },
  async hop(_, ttl) {
    const stops = ["192.168.1.1", "10.20.0.1", "", "185.0.2.9", "104.16.1.14"];
    await wait(60);
    const from = stops[ttl - 1] ?? "";
    return from
      ? {
          code: ttl >= stops.length ? 2 : 1,
          ms: near([3, 8, 0, 14, 19][ttl - 1]),
          from,
        }
      : { code: 0, ms: -1, from: "" };
  },
  async discover() {
    await wait(1500);
    return {
      denied: false,
      services: Object.entries(house).flatMap(([address, d]) =>
        (d.service ?? []).map((v) => ({ ...v, address })),
      ),
    };
  },
  doh: async (_, queries) =>
    queries.map(() => ({ code: 200, ms: near(30), hex: "" })),
  async transfer(_, upload) {
    stopped = false;
    const top = upload ? 96 : 412;
    let bytes = 0;
    for (let i = 1; i <= 18 && !stopped; i++) {
      await wait(110);
      const rate = near(top * Math.min(1, i / 5), 0.07);
      bytes = (rate * 1e6 * i * 0.55) / 8;
      listener({ bytes, ms: i * 550, server: "", upload });
    }
    return { bytes: (top * 1e6 * 10) / 8, ms: 10000, server: "", upload };
  },
  stopTransfer: () => void (stopped = true),
  addListener: (_, l) => ((listener = l), { remove() {} }),
  dnsStatus: async () => ({
    available: false,
    installed: false,
    enabled: false,
    url: "",
  }),
  dnsApply: async () => {},
  dnsRemove: async () => {},
  certificate: async () => ({
    subject: "example.com",
    start: "2026-10-01T00:00:00Z",
    end: "2027-03-01T00:00:00Z",
  }),
  remind: async () => true,
  wake: async () => true,
  owned: async () => null,
  restore: async () => null,
  buy: async () => null,
  copy: async () => {},
  awake: async () => {},
};
if (sample)
  globalThis.fetch = async (input) => {
    await wait(160);
    const url = String(input);
    const place = "wss://sample.measurement-lab.org/ndt/v7/";
    return new Response(
      url.includes("measurementlab")
        ? JSON.stringify({
            results: [
              {
                machine: "sample",
                location: { city: "Dubai", country: "AE" },
                urls: {
                  "wss:///ndt/v7/download": place + "download",
                  "wss:///ndt/v7/upload": place + "upload",
                },
              },
            ],
          })
        : "203.0.113.7",
      { headers: { server: "sample" } },
    );
  };
export const native: Native | null = sample ? demo : null;
export function need() {
  if (!native) throw Error("This needs the iPhone or iPad app.");
  return native;
}
