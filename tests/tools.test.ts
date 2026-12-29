/// <reference types="node" />
import test from "node:test";
import assert from "node:assert/strict";
import { createSocket, type Socket } from "node:dgram";
import { createServer, type Server } from "node:net";
import { once as event } from "node:events";
import { engine, run } from "./native/engine";
import { answer, nodeStatus, question as asked } from "./native/replies.mjs";
import {
  adCheck,
  ask,
  benchmark,
  integrity,
  ipv6,
  parse,
  question,
  records,
  resolvers,
  score,
} from "../src/dns";
import {
  homeId,
  parseNode,
  plan,
  randomized,
  remember,
  type Device,
} from "../src/lan";
import { cameraSigns, classify, serviceTypes } from "../src/classify";
import { parsePorts, scanPorts } from "../src/ports";
import { board, pingRun, pingStats } from "../src/ping";
import { blank, diagnose, judge, type Step } from "../src/diagnose";
import { bufferbloat, goodput, sites, speedTest } from "../src/speed";
import { monitor, outages } from "../src/monitor";
import { summary, whois } from "../src/whois";
import {
  isAddress,
  type Engine,
  type Path,
  type Progress,
} from "../src/engine";
import { clean, toHex } from "../src/bytes";
const signal = new AbortController().signal;
const path = (over: Partial<Path> = {}): Path => ({
  interfaces: [{ name: "en0", address: "192.168.1.23", mask: "255.255.255.0" }],
  gateways: ["192.168.1.1"],
  online: true,
  wifi: true,
  wired: false,
  cellular: false,
  vpn: false,
  expensive: false,
  lowData: false,
  ...over,
});
async function dnsServer(reply: (q: Buffer) => Buffer | null) {
  const s = createSocket("udp4");
  s.on("message", (q, from) => {
    const out = reply(q);
    if (out) s.send(out, from.port, from.address);
  });
  s.bind(0, "127.0.0.1");
  await event(s, "listening");
  return s;
}
/** Sends every port-53 question to loopback servers, through real sockets. */
const wired = (
  route: (server: string) => Socket | null,
  over: Partial<Engine> = {},
) => {
  const real = engine();
  return engine({
    udp: (address, port, hex, timeout) => {
      const s = port === 53 ? route(address) : null;
      return s
        ? real.udp("127.0.0.1", s.address().port, hex, timeout)
        : Promise.resolve({ code: -110, ms: -1, hex: "" });
    },
    ...over,
  });
};

test("socket engine: open, refused, silent and invalid targets", async (t) => {
  const s = createServer((c) => {
    c.on("error", () => {});
    c.end("hello\r\n");
  }).listen(0, "127.0.0.1");
  t.after(() => s.close());
  await event(s, "listening");
  const port = (s.address() as { port: number }).port;
  const e = engine();
  const flat = await e.tcp(
    ["127.0.0.1 " + port, "127.0.0.1 1", "nonsense", "127.0.0.1 70000"],
    400,
    2,
  );
  assert.deepEqual(
    flat.filter((_, i) => i % 2 === 0),
    [1, 2, 3, 3],
  );
  assert.ok(flat[1] >= 0 && flat[1] < 400);
  const talk = await e.talk("127.0.0.1", port, "", 1000, 100);
  assert.equal(Buffer.from(talk.hex, "hex").toString(), "hello\r\n");
  assert.ok((await e.talk("127.0.0.1", 1, "", 500, 100)).code < 0);
  assert.ok((await e.udp("127.0.0.1", 1, "00", 500)).code < 0);
});
test("socket engine: many targets through a narrow window", async () => {
  const flat = await engine().tcp(
    Array.from({ length: 900 }, (_, i) => "127.0.0.1 " + (i + 2)),
    800,
    128,
  );
  assert.equal(flat.length, 1800);
  assert.ok(flat.every((v, i) => i % 2 || v === 1 || v === 2));
});
test("neighbour table parser: real, placeholder, broadcast and cut entries", async () => {
  const entry = (ip: number[], mac: number[], name = "en0") => {
    const b = Buffer.alloc(92 + 16 + 20);
    b.writeUInt16LE(b.length, 0);
    b.set([16, 2, 0, 0, ...ip], 92);
    b.set([20, 18, 1, 0, 6, name.length, mac.length, 0], 108);
    b.set([...Buffer.from(name), ...mac], 116);
    return b;
  };
  const table = Buffer.concat([
    entry([192, 168, 1, 1], [0, 0x11, 0x22, 0x33, 0x44, 0x55]),
    entry([192, 168, 1, 2], [2, 0, 0, 0, 0, 0]),
    entry([192, 168, 1, 3], []),
    entry([192, 168, 1, 255], [255, 255, 255, 255, 255, 255]),
    entry([192, 168, 1, 9], [0xa2, 1, 2, 3, 4, 5]),
    entry([192, 168, 1, 10], [0, 1, 2, 3, 4, 5]).subarray(0, 100),
  ]);
  assert.deepEqual((await run(["neighbours", toHex(table)])).filter(Boolean), [
    "192.168.1.1 00:11:22:33:44:55",
    "192.168.1.9 a2:01:02:03:04:05",
  ]);
  assert.equal(randomized("a2:01:02:03:04:05"), true);
  assert.equal(randomized("00:11:22:33:44:55"), false);
});

test("DNS questions and replies", () => {
  assert.equal(
    question("example.com", "A", 0x1234),
    "12340100000100000000000007" + "6578616d706c65" + "03636f6d00" + "00010001",
  );
  assert.throws(() => question("a..b", "A"));
  const reply = answer(Buffer.from(question("example.com", "A", 7), "hex"), {
    "example.com": "93.184.216.34",
  });
  assert.deepEqual(parse(toHex(reply)).answers, [
    { name: "example.com", type: "A", ttl: 300, data: "93.184.216.34" },
  ]);
  assert.equal(
    ipv6([0x20, 1, 0xd, 0xb8, ...Array(11).fill(0), 1]),
    "2001:db8::1",
  );
  assert.equal(ipv6(Array(16).fill(0)), "::");
});
test("damaged and hostile DNS replies are rejected, never looped on", () => {
  const loop = "000081800001000000000000" + "c00c" + "00010001";
  assert.throws(() => parse(loop), /Damaged/);
  const good = toHex(
    answer(Buffer.from(question("example.com", "A", 7), "hex"), {
      "*": "1.2.3.4",
    }),
  );
  for (let i = 0; i < good.length; i += 2)
    try {
      parse(good.slice(0, i));
    } catch (e) {
      assert.match(String(e), /DNS reply/);
    }
  for (let i = 0; i < 3000; i++) {
    const b = Buffer.from(good, "hex");
    for (let j = 0; j < 4; j++)
      b[Math.floor(Math.random() * b.length)] = Math.floor(Math.random() * 256);
    try {
      parse(toHex(b));
    } catch (e) {
      assert.match(String(e), /DNS reply/);
    }
  }
});
test("DNS comparison ranks a fast resolver above slow and lossy ones", async (t) => {
  const list = resolvers.slice(0, 3);
  const fast = await dnsServer((q) => answer(q, { "*": "1.2.3.4" }));
  const slow = createSocket("udp4").bind(0, "127.0.0.1");
  slow.on("message", (q, from) =>
    setTimeout(
      () => slow.send(answer(q, { "*": "1.2.3.4" }), from.port, from.address),
      60,
    ),
  );
  await event(slow, "listening");
  t.after(() => (fast.close(), slow.close()));
  const e = wired((s) =>
    s === "9.9.9.9" ? fast : s === "1.1.1.1" ? slow : null,
  );
  let last = 0;
  const result = await benchmark(e, list, false, signal, (_, d) => (last = d));
  assert.deepEqual(
    result.map((r) => r.id),
    ["quad9", "cloudflare", "google"],
  );
  assert.equal(result[0].lost, 0);
  assert.equal(result[2].total, undefined);
  assert.equal(result[2].lost, 14);
  assert.equal(last, 1);
  assert.ok(
    score("a", [10, 10], [20]).total! < score("b", [10, null], [20]).total!,
  );
});
test("encrypted comparison leaves the handshake out", async () => {
  const e = engine({
    doh: async (_, queries) =>
      queries.map((_, i) => ({ code: 200, ms: i ? 10 : 900, hex: "" })),
  });
  const [r] = await benchmark(e, resolvers.slice(0, 1), true, signal, () => {});
  assert.equal(r.cached, 10);
  assert.equal(r.fresh, 10);
});
test("interception, redirected names and unsigned answers are noticed", async (t) => {
  const s = await dnsServer((q) => answer(q, { "*": "5.6.7.8" }));
  t.after(() => s.close());
  const tampered = await integrity(
    wired(() => s, { resolve: async () => ["5.6.7.8"] }),
    signal,
  );
  assert.deepEqual(
    tampered.map((f) => f.ok),
    [false, false, null],
  );
  const honest = await integrity(
    wired((a) => (a === "1.1.1.1" ? s : null), {
      resolve: async (h) => {
        if (h !== "example.com") throw Error("none");
        return ["5.6.7.8"];
      },
    }),
    signal,
  );
  assert.deepEqual(
    honest.map((f) => f.ok),
    [true, true, true],
  );
  const closed = await integrity(
    wired(() => null, { resolve: async () => [] }),
    signal,
  );
  assert.equal(closed[0].ok, null);
});
test("ad blocking counts refusals, not names that no longer exist", async (t) => {
  const s = await dnsServer((q) =>
    answer(q, asked(q).name.includes("criteo") ? {} : { "*": "5.6.7.8" }),
  );
  t.after(() => s.close());
  const r = await adCheck(
    wired(() => s, {
      resolve: async (h) => {
        if (h.includes("doubleclick")) return ["0.0.0.0"];
        if (h.includes("taboola") || h.includes("criteo")) throw Error("none");
        return ["9.9.9.9"];
      },
    }),
    signal,
  );
  assert.deepEqual(r, { blocked: 2, judged: 9 });
});
test("record lookup, reverse lookup and bad names", async (t) => {
  const s = await dnsServer((q) =>
    answer(q, {
      "example.com": "1.2.3.4",
      "4.3.2.1.in-addr.arpa": "host.example.com",
    }),
  );
  t.after(() => s.close());
  const e = wired(() => s);
  const a = await records(e, "1.1.1.1", "example.com", signal);
  assert.ok(a.records.some((r) => r.type === "A" && r.data === "1.2.3.4"));
  const b = await records(e, "1.1.1.1", "1.2.3.4", signal);
  assert.equal(b.records[0].data, "host.example.com");
  await assert.rejects(records(e, "1.1.1.1", "bad name;", signal), /domain/);
  assert.equal(
    (await ask(
      wired(() => null),
      "1.1.1.1",
      "a.b",
      "A",
    )) as null,
    null,
  );
});

test("scan plan: ordinary, tiny, huge, hotspot, cellular and offline", () => {
  const home = plan(path());
  assert.equal(home.hosts.length, 253);
  assert.equal(home.gateway, "192.168.1.1");
  assert.ok(!home.hosts.includes("192.168.1.23"));
  const mask = (address: string, m: string, gateway = "") =>
    plan(
      path({
        interfaces: [{ name: "en0", address, mask: m }],
        gateways: gateway ? [gateway] : [],
      }),
    );
  assert.equal(mask("172.20.10.1", "255.255.255.240").hosts.length, 13);
  const big = mask("10.1.7.9", "255.0.0.0", "10.0.0.1");
  assert.equal(big.whole, false);
  assert.equal(big.hosts.length, 253);
  assert.equal(big.hosts[0], "10.1.7.1");
  assert.equal(big.network, "10.0.0.0/8");
  assert.equal(mask("10.0.1.5", "255.255.252.0").hosts.length, 1021);
  assert.throws(
    () => plan(path({ interfaces: [], cellular: true })),
    /mobile data/,
  );
  assert.throws(() => plan(path({ interfaces: [], online: false })), /Join/);
});
test("NetBIOS answers and cut answers", () => {
  const hex = toHex(nodeStatus("DESK-PC", "001a2b3c4d5e"));
  assert.deepEqual(parseNode(hex), {
    name: "DESK-PC",
    mac: "00:1a:2b:3c:4d:5e",
  });
  for (let i = 0; i < 180; i += 2) parseNode(hex.slice(0, i));
  assert.equal(parseNode(hex.slice(0, 80)), null);
});
test("device recognition from the clues a device gives", () => {
  const kind = (c: Partial<Parameters<typeof classify>[0]>) =>
    classify({ services: [], ports: [], names: [], text: [], ...c }).kind;
  const service = (type: string, txt = {}, name = "x") => ({ name, type, txt });
  assert.equal(kind({ router: true }), "router");
  assert.equal(
    kind({ services: [service("_airplay._tcp", { model: "AppleTV14,1" })] }),
    "tv",
  );
  assert.equal(
    kind({
      services: [service("_airplay._tcp", { model: "AudioAccessory5,1" })],
    }),
    "speaker",
  );
  assert.equal(
    kind({
      services: [service("_companion-link._tcp", { rpMd: "MacBookPro18,3" })],
    }),
    "computer",
  );
  assert.equal(kind({ services: [service("_ipp._tcp")] }), "printer");
  assert.equal(kind({ names: ["Living-Room-Echo"] }), "speaker");
  assert.equal(kind({ names: ["iPhone"] }), "phone");
  assert.equal(kind({ names: ["Galaxy-S24"] }), "phone");
  assert.equal(kind({ ports: [554] }), "camera");
  assert.equal(kind({ ports: [62078] }), "phone");
  assert.equal(kind({ vendor: "Espressif Inc." }), "home");
  assert.equal(kind({ text: ["Synology DiskStation"] }), "storage");
  assert.equal(kind({}), "unknown");
  assert.deepEqual(
    cameraSigns("unknown", { ports: [554] }),
    ["Offers a video stream"],
  );
  assert.ok(
    Object.keys(serviceTypes).every((t) => /^_[a-z0-9-]{1,16}\._tcp$/.test(t)),
  );
});
const device = (over: Partial<Device>): Device => ({
  ip: "192.168.1.5",
  key: "ip:192.168.1.5",
  name: "",
  kind: "unknown",
  why: "",
  self: false,
  router: false,
  ports: [],
  services: [],
  names: [],
  text: [],
  ...over,
});
test("new, returning, renamed and absent devices", () => {
  const first = remember(
    undefined,
    "h",
    [device({}), device({ ip: "192.168.1.6", key: "name:tv", name: "TV" })],
    1,
  );
  assert.deepEqual(first.fresh, []);
  first.home.devices[0].label = "Dad's laptop";
  // Now it has a name, and the TV moved to another address.
  const second = remember(
    first.home,
    "h",
    [
      device({ key: "name:laptop", name: "laptop" }),
      device({ ip: "192.168.1.9", key: "name:tv", name: "TV" }),
      device({ ip: "192.168.1.66", key: "ip:192.168.1.66" }),
    ],
    2,
  );
  assert.deepEqual(second.fresh, ["ip:192.168.1.66"]);
  assert.equal(
    second.home.devices.find((d) => d.key === "name:laptop")!.label,
    "Dad's laptop",
  );
  assert.equal(
    second.home.devices.find((d) => d.key === "name:tv")!.ip,
    "192.168.1.9",
  );
  assert.equal(second.home.devices.length, 3);
  const third = remember(second.home, "h", [], 3);
  assert.equal(third.away.length, 3);
  assert.notEqual(
    homeId(plan(path()), []),
    homeId(plan(path({ gateways: ["192.168.1.254"] })), []),
  );
});

test("port lists", () => {
  assert.deepEqual(
    parsePorts("443, 80 8000-8002,80"),
    [80, 443, 8000, 8001, 8002],
  );
  for (const bad of ["", "0", "70000", "9-3", "abc"])
    assert.throws(() => parsePorts(bad));
});
test("port scan finds a real listener and can be cancelled", async () => {
  const s = createServer((c) => c.on("error", () => {})).listen(0, "127.0.0.1");
  await event(s, "listening");
  const port = (s.address() as { port: number }).port;
  const r = await scanPorts(
    engine(),
    "127.0.0.1",
    [1, 2, port],
    signal,
    () => {},
  );
  assert.deepEqual(r, { open: [port], refused: 2, silent: 0 });
  const c = new AbortController();
  c.abort();
  await assert.rejects(
    scanPorts(engine(), "127.0.0.1", [1], c.signal, () => {}),
    /Cancelled/,
  );
  s.close();
});
test("ping figures and a TCP ping run", async () => {
  assert.deepEqual(pingStats([10, null, 14, 12]), {
    sent: 4,
    received: 3,
    loss: 0.25,
    min: 10,
    avg: 12,
    max: 14,
    jitter: 3,
  });
  assert.equal(pingStats([null]).avg, undefined);
  const r = await pingRun(engine(), "127.0.0.1", 3, signal, () => {}, {
    port: 1,
    interval: 5,
  });
  assert.ok(r.samples.every((v) => v != null));
  await assert.rejects(
    pingRun(engine(), "bad host!", 1, signal, () => {}),
    /Enter/,
  );
});
test("service board separates down, slow, up and no such name", async () => {
  const e = engine({
    resolve: async (h) => {
      if (h === "gone") throw Error("none");
      return [
        h === "slow" ? "10.0.0.1" : h === "down" ? "10.0.0.2" : "10.0.0.3",
      ];
    },
    tcp: async ([t]) =>
      t.startsWith("10.0.0.2")
        ? [0, -1]
        : [1, t.startsWith("10.0.0.1") ? 400 : 20],
  });
  const r = await board(
    e,
    ["gone", "slow", "down", "fine"].map((h) => ({ name: h, host: h })),
    signal,
    () => {},
  );
  assert.deepEqual(
    r.map((s) => s.state),
    ["dns", "slow", "down", "up"],
  );
});

test("the verdict names the first broken link", () => {
  const with_ = (o: Partial<Record<Step["link"], Step["state"]>>) =>
    judge(
      blank().map((s) => ({ ...s, state: o[s.link] ?? "good" })),
      false,
    );
  assert.equal(with_({}).tone, "good");
  assert.equal(with_({ device: "bad" }).link, "device");
  assert.equal(
    with_({ internet: "bad", dns: "bad", web: "bad" }).link,
    "internet",
  );
  assert.equal(
    with_({ router: "unknown", internet: "bad", dns: "bad", web: "bad" }).link,
    "router",
  );
  // One silent network with working websites is not an outage.
  assert.notEqual(with_({ internet: "bad" }).tone, "bad");
  assert.equal(with_({ dns: "bad", web: "bad" }).link, "dns");
  assert.equal(with_({ router: "slow", internet: "slow" }).link, "router");
});
test("an outage diagnosis ends promptly", async () => {
  const start = Date.now();
  const d = await diagnose(
    engine({
      network: async () => path(),
      ping: async (t) => t.map((a) => (a === "192.168.1.1" ? 4 : -1)),
      tcp: async (t) => t.flatMap(() => [0, -1]),
      resolve: () => new Promise(() => {}),
    }),
    "example.com",
    signal,
    () => {},
  );
  assert.equal(d.verdict.link, "internet");
  assert.ok(Date.now() - start < 8000);
});

const nearby = {
  results: [
    {
      machine: "mlab1",
      location: { city: "Manama", country: "BH" },
      urls: {
        "wss:///ndt/v7/download":
          "wss://ndt-a.measurement-lab.org/ndt/v7/download?access_token=t",
        "wss:///ndt/v7/upload":
          "wss://ndt-a.measurement-lab.org/ndt/v7/upload?access_token=t",
      },
    },
    {
      machine: "evil",
      urls: {
        "wss:///ndt/v7/download": "wss://evil.test/x",
        "wss:///ndt/v7/upload": "ws://x",
      },
    },
  ],
};
test("speed servers: only Measurement Lab addresses are used", () => {
  assert.equal(sites(nearby).length, 1);
  assert.equal(sites(nearby)[0].place, "Manama, BH");
  assert.deepEqual(sites(null), []);
  assert.deepEqual(sites({ results: [null, {}] }), []);
});
test("speed test: rates, loaded delay and fallback to the next server", async () => {
  let listener: (p: Progress) => void = () => {};
  let calls = 0;
  const e = engine({
    ping: async () => [listening ? 45 : 15],
    addListener: (_, l) => ((listener = l), { remove() {} }),
    async transfer(_, upload) {
      if (!calls++) throw Error("refused");
      listening = true;
      listener({ bytes: 1e6, ms: 500, server: "", upload });
      await new Promise((r) => setTimeout(r, 1900));
      listening = false;
      return {
        bytes: 12_500_000,
        ms: 1000,
        upload,
        server: upload
          ? '{"TCPInfo":{"BytesReceived":2500000,"ElapsedTime":1000000}}'
          : "",
      };
    },
  });
  let listening = false;
  const [site] = sites(nearby);
  const r = await speedTest(
    e,
    signal,
    () => {},
    async () => [site, site],
  );
  assert.equal(r.down, 100);
  assert.equal(r.up, 20);
  assert.equal(r.idle, 15);
  assert.equal(r.loadedDown, 45);
  assert.deepEqual(bufferbloat(r.idle, r.loadedDown), {
    added: 30,
    grade: "B",
  });
  assert.equal(
    goodput({ bytes: 1e6, ms: 1000, server: "broken", upload: true }),
    8,
  );
});
test("whois follows IANA's pointer and keeps the useful lines", async () => {
  const e = engine({
    resolve: async (h) => [h === "whois.iana.org" ? "10.0.0.1" : "10.0.0.2"],
    talk: async (a) => {
      const text =
        a === "10.0.0.1"
          ? "refer:        whois.example.net\n"
          : "Domain Name: EXAMPLE.COM\r\nRegistrar: Test\r\nPhone: 1\r\n>>> end\r\nRegistrar: no";
      return { code: text.length, hex: toHex(Buffer.from(text)) };
    },
  });
  const r = await whois(e, "example.com", signal);
  assert.equal(r.server, "whois.example.net");
  assert.deepEqual(r.rows, [
    ["Domain Name", "EXAMPLE.COM"],
    ["Registrar", "Test"],
  ]);
  assert.deepEqual(summary(""), []);
  await assert.rejects(whois(e, "a b", signal), /Enter/);
});
test("addresses and untrusted names", () => {
  assert.ok(isAddress("1.2.3.4") && isAddress("fe80::1") && isAddress("::1"));
  assert.ok(
    !isAddress("1.2.3.400") && !isAddress("abc") && !isAddress("example.com"),
  );
  assert.equal(clean("a\u202eb\n\tc  d"), "a b c d");
});
test("monitor: outages need two misses and name the side that failed", async () => {
  const beat = (
    time: number,
    router: number | null,
    internet: number | null,
  ) => ({ time, router, internet });
  const beats = [
    beat(1, 3, 10),
    beat(2, 3, null),
    beat(3, 3, 11),
    beat(4, 3, null),
    beat(5, 3, null),
    beat(6, 3, 12),
    beat(7, null, null),
    beat(8, null, null),
    beat(9, null, null),
  ];
  assert.deepEqual(outages(beats, true), [
    { start: 4, end: 6, side: "provider" },
    { start: 7, end: 9, side: "wifi" },
  ]);
  assert.deepEqual(outages([], true), []);
  let n = 0;
  const r = await monitor(
    engine({
      network: async () => path(),
      ping: async () => [n++ > 3 ? -1 : 5],
    }),
    120,
    signal,
    () => {},
    10,
  );
  assert.ok(
    r.hasRouter && r.beats.length > 4 && r.beats.at(-1)!.internet === null,
  );
});
