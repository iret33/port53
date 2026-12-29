// What the Swift module offers to the diagnostics code. The Node tests provide
// the same functions from the same C engine, so the logic runs unchanged there.
export type Path = {
  interfaces: { name: string; address: string; mask: string }[];
  gateways: string[];
  online: boolean;
  wifi: boolean;
  wired: boolean;
  cellular: boolean;
  vpn: boolean;
  expensive: boolean;
  lowData: boolean;
};
export type Reply = { code: number; ms: number; hex: string };
export type Service = {
  name: string;
  type: string;
  address?: string;
  port?: number;
  txt: Record<string, string>;
};
export type Progress = {
  bytes: number;
  ms: number;
  server: string;
  upload: boolean;
};
export type DnsState = {
  available: boolean;
  installed: boolean;
  enabled: boolean;
  url: string;
};
export interface Engine {
  network(): Promise<Path>;
  resolve(host: string): Promise<string[]>;
  /** state, ms, state, ms… States: 0 silent, 1 open, 2 refused, 3 unreachable. */
  tcp(targets: string[], timeout: number, width: number): Promise<number[]>;
  /** ms per target, -1 no reply, -2 not sent. */
  ping(targets: string[], timeout: number, sequence: number): Promise<number[]>;
  udp(
    address: string,
    port: number,
    hex: string,
    timeout: number,
  ): Promise<Reply>;
  talk(
    address: string,
    port: number,
    hex: string,
    timeout: number,
    capacity: number,
  ): Promise<{ code: number; hex: string }>;
  hop(
    address: string,
    ttl: number,
    probe: number,
    timeout: number,
  ): Promise<{ code: number; ms: number; from: string }>;
  neighbours(): Promise<Record<string, string>>;
  access(): Promise<boolean>;
  discover(
    types: string[],
    seconds: number,
  ): Promise<{ denied: boolean; services: Service[] }>;
  doh(url: string, queries: string[], timeout: number): Promise<Reply[]>;
  transfer(url: string, upload: boolean): Promise<Progress>;
  stopTransfer(): void;
  addListener(
    name: "onTransfer",
    listener: (progress: Progress) => void,
  ): { remove(): void };
  dnsStatus(): Promise<DnsState>;
  dnsApply(name: string, url: string, servers: string[]): Promise<void>;
  dnsRemove(): Promise<void>;
}
export const OPEN = 1,
  REFUSED = 2;
export function halt(signal: AbortSignal) {
  if (signal.aborted) throw Error("Cancelled");
}
/** Runs jobs with at most `width` in flight and stops early on cancel. */
export async function pool<T>(
  items: T[],
  width: number,
  signal: AbortSignal,
  job: (item: T, index: number) => Promise<void>,
) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(width, items.length) }, async () => {
      while (next < items.length) {
        halt(signal);
        const index = next++;
        await job(items[index], index);
      }
    }),
  );
  halt(signal);
}
export async function connects(
  engine: Engine,
  targets: string[],
  timeout: number,
  width = 48,
) {
  const flat = targets.length ? await engine.tcp(targets, timeout, width) : [];
  return targets.map((_, i) => ({
    state: flat[2 * i] ?? 3,
    ms: flat[2 * i + 1] ?? -1,
  }));
}
export const isAddress = (host: string) =>
  /^(\d{1,3}\.){3}\d{1,3}$/.test(host)
    ? host.split(".").every((x) => Number(x) < 256)
    : /^[0-9a-f:.]+(%\w+)?$/i.test(host) && host.split(":").length > 2;
export async function lookup(engine: Engine, host: string) {
  const name = host.trim();
  if (isAddress(name)) return name;
  if (!/^[a-z0-9_]([a-z0-9_.-]{0,251}[a-z0-9])?\.?$/i.test(name))
    throw Error("Enter a host name or an IP address.");
  const found = await engine.resolve(name);
  if (!found.length) throw Error("No address found for " + name);
  return found.find((a) => !a.includes(":")) ?? found[0];
}
