/// <reference types="node" />
// The app's engine interface on top of the C test helper, so the tests drive
// real sockets through the same code the iPhone runs.
import { execFile, execFileSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { lookup as system } from "node:dns/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import type { Engine } from "../../src/engine";

const here = import.meta.dirname,
  root = join(here, "../.."),
  source = join(root, "modules/port53/ios/p53net.c"),
  cli = join(tmpdir(), "p53cli-test");
export function build() {
  const newest = Math.max(
    statSync(source).mtimeMs,
    statSync(join(here, "p53cli.c")).mtimeMs,
  );
  if (!existsSync(cli) || statSync(cli).mtimeMs < newest)
    execFileSync("cc", [
      "-std=c11",
      "-Wall",
      "-Wextra",
      "-Werror",
      "-g",
      "-fsanitize=address,undefined",
      "-o",
      cli,
      join(here, "p53cli.c"),
      source,
    ]);
  return cli;
}
export const run = (args: (string | number)[], input = "") =>
  new Promise<string[]>((resolve, reject) => {
    const child = execFile(
      build(),
      args.map(String),
      { maxBuffer: 1 << 24 },
      (error, out, err) =>
        error ? reject(Error(err || error.message)) : resolve(out.split("\n")),
    );
    child.stdin!.end(input);
  });
const pair = (line: string) => line.split(" ").map(Number);
export function engine(over: Partial<Engine> = {}): Engine {
  return {
    async network() {
      const rows = (await run(["interfaces"])).filter(Boolean);
      return {
        interfaces: rows.map((r) => {
          const [name, address, mask] = r.split(" ");
          return { name, address, mask };
        }),
        gateways: [],
        online: true,
        wifi: true,
        wired: false,
        cellular: false,
        vpn: false,
        expensive: false,
        lowData: false,
      };
    },
    resolve: async (host) =>
      (await system(host, { all: true })).map((a) => a.address),
    async tcp(targets, timeout, width) {
      const [n, ...rows] = await run(
        ["tcp", timeout, targets.length, width],
        targets.join("\n"),
      );
      return rows.slice(0, Math.max(0, Number(n))).flatMap(pair);
    },
    async ping(targets, timeout, sequence) {
      const [n, ...rows] = await run(
        ["ping", timeout, targets.length, sequence],
        targets.join("\n"),
      );
      return rows.slice(0, Math.max(0, Number(n))).map((r) => pair(r)[1]);
    },
    async udp(address, port, hex, timeout) {
      const [head, data] = await run(["udp", address, port, hex, timeout]);
      const [code, ms] = pair(head);
      return { code, ms, hex: code > 0 ? data : "" };
    },
    async talk(address, port, hex, timeout, capacity) {
      const [head, data] = await run([
        "talk",
        address,
        port,
        hex,
        timeout,
        capacity,
      ]);
      const [code] = pair(head);
      return { code, hex: code > 0 ? data : "" };
    },
    async hop(address, ttl, probe, timeout) {
      const [head, from] = await run(["hop", address, ttl, probe, timeout]);
      const [code, ms] = pair(head);
      return { code, ms, from };
    },
    neighbours: async () => ({}),
    access: async () => true,
    discover: async () => ({ denied: false, services: [] }),
    doh: async () => [],
    transfer: async () => {
      throw Error("not in this helper");
    },
    stopTransfer() {},
    addListener: () => ({ remove() {} }),
    dnsStatus: async () => ({
      available: false,
      installed: false,
      enabled: false,
      url: "",
    }),
    dnsApply: async () => {},
    dnsRemove: async () => {},
    ...over,
  };
}
