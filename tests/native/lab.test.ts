/// <reference types="node" />
import test from "node:test";
import assert from "node:assert/strict";
import { engine } from "./engine";
import { scan } from "../../src/lan";
import { diagnose } from "../../src/diagnose";
import { pingRun, trace } from "../../src/ping";
import { scanPorts } from "../../src/ports";
const inLab = !process.env.PORT53_LAB && "needs tests/native/lab.py";
const signal = new AbortController().signal;
const base = engine();
const home = engine({
  network: async () => ({
    ...(await base.network()),
    gateways: ["10.53.0.1"],
  }),
});
test("a real scan of the pretend home", { skip: inLab }, async () => {
  const labels = new Set<string>();
  const start = Date.now();
  const { devices, plan } = await scan(home, signal, (_, s) =>
    labels.add(s.label),
  );
  console.log("scan took", Date.now() - start, "ms");
  assert.equal(plan.network, "10.53.0.0/24");
  assert.deepEqual(
    devices.map((d) => [d.ip, d.kind, d.name]),
    [
      ["10.53.0.1", "router", "OpenWrt - LuCI"],
      ["10.53.0.9", "phone", "This device"],
      ["10.53.0.20", "printer", "office-printer"],
      ["10.53.0.31", "computer", "DESK-PC"],
      ["10.53.0.40", "camera", "Front door"],
      ["10.53.0.50", "unknown", ""],
    ],
  );
  assert.equal(devices[3].mac, "00:1a:2b:3c:4d:5e");
  assert.deepEqual(devices[4].text[0], "Acme & Co IP Camera 2");
  assert.ok(labels.size > 3);
});
test("a cancelled scan stops", { skip: inLab }, async () => {
  const c = new AbortController();
  setTimeout(() => c.abort(), 300);
  const start = Date.now();
  await assert.rejects(
    scan(home, c.signal, () => {}),
    /Cancelled/,
  );
  assert.ok(Date.now() - start < 3000);
});
test(
  "route through the home router to the provider",
  { skip: inLab },
  async () => {
    const r = await trace(
      home,
      "10.54.0.2",
      signal,
      () => {},
      async () => "",
    );
    assert.deepEqual(
      r.hops.map((h) => [h.address, h.last]),
      [
        ["10.53.0.1", false],
        ["10.54.0.2", true],
      ],
    );
    assert.equal(r.arrived, true);
  },
);
test("ping and ports of one device", { skip: inLab }, async () => {
  const p = await pingRun(home, "10.53.0.20", 4, signal, () => {}, {
    interval: 20,
  });
  assert.equal(p.samples.length, 4);
  assert.ok(p.samples.every((v) => v != null && v < 100));
  const dead = await pingRun(home, "10.53.0.77", 1, signal, () => {});
  assert.deepEqual(dead.samples, [null]);
  const ports = await scanPorts(
    home,
    "10.53.0.20",
    Array.from({ length: 9200 }, (_, i) => i + 1),
    signal,
    () => {},
  );
  assert.deepEqual(ports.open, [80, 9100]);
  assert.equal(ports.refused, 9198);
});
test(
  "diagnosis blames the provider when only the router answers",
  { skip: inLab },
  async () => {
    const d = await diagnose(home, "example.com", signal, () => {});
    assert.equal(d.steps.find((s) => s.link === "router")!.state, "good");
    assert.equal(d.verdict.link, "internet");
    assert.equal(d.verdict.tone, "bad");
  },
);
