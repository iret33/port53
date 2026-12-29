import { connects, halt, lookup, type Engine } from "./engine";
import { pause } from "./net";
export type PingStats = {
  sent: number;
  received: number;
  loss: number;
  min?: number;
  avg?: number;
  max?: number;
  jitter?: number;
};
export function pingStats(samples: (number | null)[]): PingStats {
  const good = samples.filter((v): v is number => v != null);
  const steps = good.slice(1).map((v, i) => Math.abs(v - good[i]));
  const avg = (xs: number[]) =>
    xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : undefined;
  return {
    sent: samples.length,
    received: good.length,
    loss: samples.length ? 1 - good.length / samples.length : 0,
    min: good.length ? Math.min(...good) : undefined,
    avg: avg(good),
    max: good.length ? Math.max(...good) : undefined,
    jitter: avg(steps),
  };
}
/** One echo, or one TCP connection when a port is given. null = no answer. */
export async function once(
  engine: Engine,
  address: string,
  sequence: number,
  port?: number,
  timeout = 1000,
) {
  if (port) {
    const [r] = await connects(engine, [address + " " + port], timeout, 1);
    // "Refused" is still an answer from that machine, and just as quick.
    return r.state === 1 || r.state === 2 ? r.ms : null;
  }
  const [ms] = await engine.ping([address], timeout, sequence & 0xffff);
  return ms != null && ms >= 0 ? ms : null;
}
export async function pingRun(
  engine: Engine,
  host: string,
  count: number,
  signal: AbortSignal,
  progress: (samples: (number | null)[], address: string) => void,
  options: { port?: number; interval?: number } = {},
) {
  const address = await lookup(engine, host);
  const samples: (number | null)[] = [];
  const base = Math.floor(Math.random() * 60000);
  for (let i = 0; i < count; i++) {
    halt(signal);
    const start = performance.now();
    samples.push(await once(engine, address, base + i, options.port));
    halt(signal);
    progress([...samples], address);
    const wait = (options.interval ?? 500) - (performance.now() - start);
    if (i + 1 < count && wait > 0) await pause(signal, wait);
  }
  return { address, samples };
}
export type Hop = {
  ttl: number;
  address: string;
  name: string;
  times: number[];
  last: boolean;
};
export async function trace(
  engine: Engine,
  host: string,
  signal: AbortSignal,
  progress: (hops: Hop[]) => void,
  name: (address: string) => Promise<string>,
) {
  const address = await lookup(engine, host);
  const hops: Hop[] = [];
  let probe = Math.floor(Math.random() * 100),
    quiet = 0;
  for (let ttl = 1; ttl <= 30; ttl++) {
    const hop: Hop = { ttl, address: "", name: "", times: [], last: false };
    for (let i = 0; i < 3; i++) {
      halt(signal);
      const r = await engine.hop(address, ttl, probe++, 1200);
      if (r.code < 0)
        throw Error("Route tracing isn't possible on this network.");
      if (r.code > 0) {
        hop.address ||= r.from;
        hop.times.push(r.ms);
        hop.last ||= r.code === 2;
      } else if (i === 1 && !hop.times.length) break;
    }
    if (hop.address) hop.name = await name(hop.address).catch(() => "");
    hops.push(hop);
    progress([...hops]);
    quiet = hop.address ? 0 : quiet + 1;
    if (hop.last || quiet >= 5) break;
  }
  // Trailing silence says nothing about the route.
  while (hops.length && !hops[hops.length - 1].address) hops.pop();
  return { address, hops, arrived: hops.at(-1)?.last ?? false };
}
export const services = [
  ["WhatsApp", "web.whatsapp.com"],
  ["YouTube", "www.youtube.com"],
  ["Instagram", "www.instagram.com"],
  ["X", "x.com"],
  ["TikTok", "www.tiktok.com"],
  ["Snapchat", "www.snapchat.com"],
  ["Netflix", "www.netflix.com"],
  ["Google", "www.google.com"],
  ["iCloud", "www.icloud.com"],
  ["Microsoft 365", "outlook.office.com"],
  ["Zoom", "zoom.us"],
  ["Claude", "claude.ai"],
  ["GitHub", "github.com"],
  ["PlayStation", "www.playstation.com"],
  ["Xbox", "www.xbox.com"],
  ["Steam", "store.steampowered.com"],
] as const;
export type ServiceState = {
  name: string;
  host: string;
  ms?: number;
  state: "waiting" | "up" | "slow" | "down" | "dns";
};
/** Opens a secure-port connection to each service, three times, best kept. */
export async function board(
  engine: Engine,
  list: { name: string; host: string }[],
  signal: AbortSignal,
  progress: (states: ServiceState[]) => void,
) {
  const states: ServiceState[] = list.map((s) => ({ ...s, state: "waiting" }));
  const queue = states.map((_, i) => i);
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      while (queue.length) {
        halt(signal);
        const s = states[queue.shift()!];
        let address: string;
        try {
          address = await lookup(engine, s.host);
        } catch {
          s.state = "dns";
          progress([...states]);
          continue;
        }
        const times: number[] = [];
        for (let i = 0; i < 3; i++) {
          halt(signal);
          const [r] = await connects(engine, [address + " 443"], 2500, 1);
          if (r.state === 1) times.push(r.ms);
          else if (i === 1 && !times.length) break;
        }
        s.ms = times.length ? Math.min(...times) : undefined;
        s.state = s.ms == null ? "down" : s.ms > 250 ? "slow" : "up";
        progress([...states]);
      }
    }),
  );
  halt(signal);
  return states;
}
