export type Speed = {
  down: number;
  up: number;
  loaded: number[];
  bytes: number;
};
export type Result = {
  time: number;
  kind: string;
  url: string;
  room: string;
  samples: (number | null)[];
  dns?: number | null;
  speed?: Speed;
  monitor?: boolean;
  provider?: string;
  /** What the samples timed. Older records without it are HTTPS checks. */
  probe?: "internet" | "router";
  /** Speed tests through Measurement Lab. */
  place?: string;
  idle?: number;
  loadedDown?: number;
  loadedUp?: number;
  curve?: number[];
  /** Diagnosis result, or the monitor's outage count. */
  verdict?: string;
  outages?: number;
};
export const mean = (xs: number[]) =>
  xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : undefined;
export function stats(samples: Result["samples"]) {
  const good = samples.filter((x): x is number => x != null);
  const latency = mean(good);
  const jitter = mean(
    samples.flatMap((x, i) => {
      const y = samples[i - 1];
      return x != null && y != null ? [Math.abs(x - y)] : [];
    }),
  );
  const success = good.length / Math.max(1, samples.length);
  const score =
    samples.length >= 3
      ? Math.round(
          100 *
            success *
            Math.max(
              0,
              1 -
                Math.min(0.5, (latency ?? 0) / 1000) -
                Math.min(0.3, (jitter ?? 0) / 300),
            ),
        )
      : undefined;
  return { latency, jitter, success, score };
}
export function explain(r: Result) {
  const { success, latency, jitter } = stats(r.samples),
    loaded = mean(r.speed?.loaded ?? []);
  const notes: string[] = [];
  if (!success)
    notes.push(
      "No successful response. Check Wi-Fi or cellular data and try a second site. A blocked or unavailable server can look like an outage.",
    );
  else if (success < 1)
    notes.push(
      "Some checks failed. Move closer to the router and repeat. Compare cellular to isolate a Wi-Fi problem.",
    );
  if (r.dns === null)
    notes.push(
      "Name lookup failed or timed out. Check the spelling, VPN and DNS settings. Cached connections may still work.",
    );
  else if (r.dns && r.dns > 350)
    notes.push(
      "Slow name lookup. Try another domain before changing DNS settings.",
    );
  if (latency != null && latency > 180)
    notes.push(
      "Slow HTTPS responses. Pause downloads, try a closer server and compare another network before contacting your provider.",
    );
  if (jitter != null && jitter > 35)
    notes.push(
      "Response times vary. Calls and games may stutter. Repeat near the router with other downloads paused.",
    );
  if (loaded != null && latency != null && loaded - latency > 100)
    notes.push(
      "Slower during transfers. Queueing or connection setup may contribute. Try limiting large uploads.",
    );
  if (r.speed && r.speed.down < 25)
    notes.push(
      "Limited download headroom for 4K. Try lower video quality and repeat off peak.",
    );
  if (!notes.length)
    notes.push(
      "This endpoint responded consistently. If one app is slow, check its service status." +
        (r.speed ? "" : " Run a transfer test to check bandwidth."),
    );
  return notes;
}
export function activities(r: Result) {
  const { latency, jitter, success } = stats(r.samples);
  return (
    [
      ["Gaming", 100, 25, 3, 1],
      ["Video calls", 180, 35, 4, 3],
      ["4K streaming", 500, 150, 25, 0],
      ["Remote work", 250, 60, 8, 2],
      ["Cloud gaming", 70, 15, 35, 5],
      ["SSH", 150, 50, 0.2, 0.1],
      ["Remote desktop", 120, 30, 10, 2],
    ] as const
  ).map(([name, l, j, d, u]) => {
    const reason =
      success < 1
        ? "failed checks"
        : latency == null || jitter == null
          ? "too few samples"
          : latency > l
            ? "slow response"
            : jitter > j
              ? "uneven timing"
              : !r.speed
                ? "bandwidth unknown"
                : r.speed.down < d
                  ? "low download"
                  : r.speed.up < u
                    ? "low upload"
                    : "within targets";
    return [name, reason];
  });
}
export function origin(input: string) {
  const u = new URL(input.trim());
  if (
    u.protocol !== "https:" ||
    u.username ||
    u.password ||
    u.pathname !== "/" ||
    u.search ||
    u.hash
  )
    throw Error("Enter a bare HTTPS origin without credentials.");
  return u.origin;
}
export function subnet(s: string) {
  if (!/^(\d{1,3}\.){3}\d{1,3}\/\d{1,2}$/.test(s))
    throw Error("Use IPv4/prefix format");
  const [a, b] = s.split("/"),
    p = Number(b),
    oct = a.split(".").map(Number);
  if (p > 32 || oct.some((x) => x > 255))
    throw Error("Invalid address or prefix");
  const n = oct.reduce((v, x) => v * 256 + x, 0),
    count = 2 ** (32 - p),
    first = n - (n % count);
  const ip = (n: number) =>
    [24, 16, 8, 0].map((i) => (n >>> i) & 255).join(".");
  return (
    "Network " +
    ip(first) +
    "\nMask " +
    ip(2 ** 32 - count) +
    "\nLast " +
    ip(first + count - 1) +
    "\nAddresses " +
    count
  );
}
export const granted = (id: string, verified: boolean, revoked: boolean) =>
  id === "port53.pro.lifetime" && verified && !revoked;
export const discoveryError = (v: string) =>
  v.includes("denied")
    ? "Local network access unavailable. Check Settings → Privacy & Security → Local Network."
    : v;
export function csv(rows: Result[]) {
  return [
    "UTC,down_Mbps,up_Mbps,delay_ms,variation_ms,success_fraction,score",
    ...rows.map((r) => {
      const s = stats(r.samples);
      return [
        new Date(r.time).toISOString(),
        r.speed?.down,
        r.speed?.up,
        s.latency,
        s.jitter,
        s.success,
        s.score,
      ].join(",");
    }),
  ].join("\n");
}
