import { connects, halt, type Engine } from "./engine";
import { once } from "./ping";
import { pause } from "./net";
export type Beat = {
  time: number;
  router: number | null;
  internet: number | null;
};
export type Outage = { start: number; end: number; side: "wifi" | "provider" };
/** Groups silence into outages. One lost packet is not an outage: it takes two
 * misses in a row. Whoever stopped answering first decides whose fault it is. */
export function outages(beats: Beat[], hasRouter: boolean): Outage[] {
  const out: Outage[] = [];
  let run: Beat[] = [];
  const close = (end: number) => {
    if (run.length >= 2)
      out.push({
        start: run[0].time,
        end,
        side:
          hasRouter &&
          run.filter((b) => b.router == null).length * 2 > run.length
            ? "wifi"
            : "provider",
      });
    run = [];
  };
  for (const b of beats)
    if (b.internet == null) run.push(b);
    else close(b.time);
  if (beats.length) close(beats[beats.length - 1].time);
  return out;
}
export async function monitor(
  engine: Engine,
  duration: number,
  signal: AbortSignal,
  progress: (beats: Beat[], hasRouter: boolean) => void,
  interval = 2000,
) {
  const path = await engine.network();
  const router =
    path.wifi || path.wired
      ? path.gateways.find((g) => !g.includes(":"))
      : undefined;
  // Some routers and networks never answer pings. Find out before judging.
  const [hearsRouter, hearsPing] = await Promise.all([
    router
      ? engine.ping([router], 1000, 1).then(([ms]) => ms >= 0)
      : Promise.resolve(false),
    engine.ping(["1.1.1.1"], 1500, 2).then(([ms]) => ms >= 0),
  ]);
  const beats: Beat[] = [];
  const begin = performance.now();
  for (let i = 0; performance.now() - begin < duration; i++) {
    halt(signal);
    const start = performance.now();
    const [r, net] = await Promise.all([
      hearsRouter ? once(engine, router!, 20000 + i, undefined, 1500) : null,
      hearsPing
        ? once(engine, "1.1.1.1", 30000 + i, undefined, 1500)
        : connects(engine, ["1.1.1.1 443"], 1500, 1).then(([c]) =>
            c.state === 1 ? c.ms : null,
          ),
    ]);
    halt(signal);
    beats.push({ time: Date.now(), router: r, internet: net });
    progress([...beats], hearsRouter);
    const wait = interval - (performance.now() - start);
    if (wait > 0) await pause(signal, wait);
  }
  return { beats, hasRouter: hearsRouter };
}
