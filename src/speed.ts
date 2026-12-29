import { connects, halt, type Engine, type Progress } from "./engine";
import { once } from "./ping";
import { mean } from "./core";
import { pause, timed } from "./net";
export type Site = { machine: string; place: string; down: string; up: string };
/** Reads the list of nearby Measurement Lab servers. */
export function sites(body: unknown): Site[] {
  const results = (body as { results?: unknown[] })?.results;
  if (!Array.isArray(results)) return [];
  return results.flatMap((r) => {
    const { machine, location, urls } = (r ?? {}) as {
      machine?: string;
      location?: { city?: string; country?: string };
      urls?: Record<string, string>;
    };
    const down = urls?.["wss:///ndt/v7/download"],
      up = urls?.["wss:///ndt/v7/upload"];
    const ours = (u?: string): u is string =>
      !!u && /^wss:\/\/[a-z0-9.-]+\.measurement-lab\.org(:\d+)?\//i.test(u);
    return machine && ours(down) && ours(up)
      ? [
          {
            machine,
            place: [location?.city, location?.country]
              .filter(Boolean)
              .join(", "),
            down,
            up,
          },
        ]
      : [];
  });
}
export async function locate(signal: AbortSignal): Promise<Site[]> {
  const r = await timed(signal, (s) =>
    fetch(
      "https://locate.measurementlab.net/v2/nearest/ndt/ndt7?client_name=port53",
      {
        signal: s,
        headers: { Accept: "application/json" },
      },
    ),
  );
  if (r.status === 204 || r.status === 429)
    throw Error("The free speed servers are busy. Try again in a few minutes.");
  if (!r.ok) throw Error("No speed server found (" + r.status + ").");
  const list = sites(await r.json());
  if (!list.length) throw Error("No speed server found.");
  return list;
}
const mbps = (bytes: number, ms: number) =>
  (bytes * 8) / Math.max(1, ms) / 1000;
/** For uploads the server's own count is the honest one: the phone only knows
 * what it handed to its buffers. */
export function goodput(p: Progress) {
  if (p.upload && p.server)
    try {
      const t = (JSON.parse(p.server) as { TCPInfo?: Record<string, number> })
        .TCPInfo;
      if (t && t.BytesReceived > 0 && t.ElapsedTime > 0)
        return mbps(t.BytesReceived, t.ElapsedTime / 1000);
    } catch {}
  return mbps(p.bytes, p.ms);
}
export function bufferbloat(idle?: number, loaded?: number) {
  if (idle == null || loaded == null) return undefined;
  const added = Math.max(0, loaded - idle);
  const grade =
    added < 5
      ? "A+"
      : added < 30
        ? "A"
        : added < 60
          ? "B"
          : added < 200
            ? "C"
            : added < 400
              ? "D"
              : "F";
  return { added, grade };
}
export type SpeedStage = "Finding a server" | "Delay" | "Download" | "Upload";
export type SpeedRun = {
  place: string;
  down: number;
  up: number;
  idle?: number;
  jitter?: number;
  loadedDown?: number;
  loadedUp?: number;
  bytes: number;
  curve: number[];
  samples: (number | null)[];
};
const middle = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1];
/** Idle delay, then download and upload with delay measured alongside. */
export async function speedTest(
  engine: Engine,
  signal: AbortSignal,
  progress: (stage: SpeedStage, rate?: number, share?: number) => void,
  find: (signal: AbortSignal) => Promise<Site[]> = locate,
): Promise<SpeedRun> {
  progress("Finding a server");
  const list = await find(signal);
  halt(signal);
  progress("Delay");
  const samples: (number | null)[] = [];
  for (let i = 0; i < 10; i++) {
    halt(signal);
    samples.push(await once(engine, "1.1.1.1", 9000 + i));
    await pause(signal, 80);
  }
  // Where ping is blocked, connection time stands in for it.
  const ping = samples.some((s) => s != null);
  const delay = async (i: number) =>
    ping
      ? once(engine, "1.1.1.1", 9100 + i)
      : connects(engine, ["1.1.1.1 443"], 1500, 1).then(([r]) =>
          r.state === 1 ? r.ms : null,
        );
  if (!ping) for (let i = 0; i < 6; i++) samples[i] = await delay(i);
  const good = samples.filter((s): s is number => s != null);
  const curve: number[] = [];
  const stop = () => engine.stopTransfer();
  signal.addEventListener("abort", stop);
  async function leg(site: Site, upload: boolean) {
    let busy = true;
    const loaded: number[] = [];
    const watch = engine.addListener("onTransfer", (p) => {
      if (p.upload !== upload || signal.aborted) return;
      const rate = goodput(p);
      curve.push(rate);
      progress(upload ? "Upload" : "Download", rate, Math.min(1, p.ms / 10000));
    });
    progress(upload ? "Upload" : "Download", 0, 0);
    try {
      const [final] = await Promise.all([
        engine.transfer(upload ? site.up : site.down, upload).finally(() => {
          busy = false;
        }),
        (async () => {
          await pause(signal, 1500).catch(() => {});
          for (let i = 0; busy && !signal.aborted; i++) {
            const ms = await delay(100 * (upload ? 2 : 1) + i);
            if (busy && ms != null) loaded.push(ms);
            await pause(signal, 150).catch(() => {});
          }
        })(),
      ]);
      halt(signal);
      return { rate: goodput(final), bytes: final.bytes, loaded };
    } finally {
      busy = false;
      watch.remove();
    }
  }
  try {
    let failure: unknown;
    for (const site of list.slice(0, 3)) {
      halt(signal);
      try {
        const down = await leg(site, false);
        const up = await leg(site, true);
        return {
          place: site.place,
          down: down.rate,
          up: up.rate,
          idle: good.length ? middle(good) : undefined,
          jitter: mean(good.slice(1).map((v, i) => Math.abs(v - good[i]))),
          loadedDown: down.loaded.length ? middle(down.loaded) : undefined,
          loadedUp: up.loaded.length ? middle(up.loaded) : undefined,
          bytes: down.bytes + up.bytes,
          curve,
          samples,
        };
      } catch (e) {
        halt(signal);
        failure = e;
      }
    }
    throw failure instanceof Error ? failure : Error("The speed test failed.");
  } finally {
    signal.removeEventListener("abort", stop);
  }
}
