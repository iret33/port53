/// <reference types="node" />
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { repository } from "../src/db";
import {
  stats,
  explain,
  subnet,
  csv,
  activities,
  discoveryError,
  granted,
  origin,
  type Result,
} from "../src/core";
import { timed, transfer, probe, run } from "../src/net";
const row: Result = {
  samples: [50, 60, 50],
  room: "Office",
  kind: "WIFI",
  time: 1,
  url: "https://unit.test",
};
test("transparent health and adjacent jitter", () => {
  assert.equal(stats([100, 100, 100]).score, 90);
  assert.equal(stats(row.samples).jitter, 10);
  assert.equal(stats([1, null, 2]).jitter, undefined);
  assert.equal(stats([null, null, null]).score, 0);
  assert.equal(stats([]).score, undefined);
});
test("outage, congestion and activity advice", () => {
  assert.match(explain({ ...row, samples: [null] }).join(), /second site/);
  assert.match(
    explain({
      ...row,
      speed: { loaded: [500], down: 5, up: 2, bytes: 1500000 },
    }).join(),
    /Queueing/,
  );
  assert.equal(activities(row)[0][1], "bandwidth unknown");
});
test("no endpoint credentials or insecure requests", () => {
  for (const url of [
    "http://test",
    "https://u:p@test",
    "https://foo/a",
    "https://foo?token=1",
  ])
    assert.throws(() => origin(url));
});
test("IPv4 boundaries", () => {
  assert.match(subnet("255.255.255.255/32"), /Addresses 1$/);
  assert.match(subnet("0.0.0.0/0"), /4294967296/);
  assert.throws(() => subnet("256.1.1.1/4"));
});
test("permission denial guidance", () =>
  assert.match(discoveryError("Access denied"), /Settings/));
test("lifetime only with active verified transaction", () => {
  for (const [id, v, r, a] of [
    ["other", true, false, false],
    ["port53.pro.lifetime", false, false, false],
    ["port53.pro.lifetime", true, true, false],
    ["port53.pro.lifetime", true, false, true],
  ] as const)
    assert.equal(granted(id, v, r), a);
});
test("redacted CSV", () =>
  assert.doesNotMatch(csv([row]), /Office|unit.test|WIFI/));
test("SQLite reopen repository, labels, individual and bulk delete", () => {
  const db = new DatabaseSync(":memory:");
  const open = () =>
    repository({
      execSync: (q) => db.exec(q),
      runSync: (q, ...a) => db.prepare(q).run(...a),
      getAllSync: <T>(q: string) => db.prepare(q).all() as T[],
    });
  open().save(row);
  open().save({ ...row, time: 2 });
  open().set({ room: "Joe's" });
  assert.equal(open().settings().room, "Joe's");
  open().remove(2);
  assert.deepEqual(open().all(), [row]);
  open().remove();
  assert.deepEqual(open().all(), []);
  db.close();
});
test("timeouts and cancellation", async () => {
  const c = new AbortController();
  await assert.rejects(
    timed(c.signal, () => new Promise(() => {}), 5),
    /timed out/,
  );
  c.abort();
  await assert.rejects(
    timed(c.signal, async () => 1),
    /Cancelled/,
  );
});
test("malformed transfers and failed responses", async (t) => {
  const s = new AbortController().signal;
  t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("1", { headers: { "x-port53": "1" } }),
  );
  await assert.rejects(transfer(row.url, 12, true, s), /Incomplete/);
  await assert.rejects(transfer(row.url, 12, false, s), /Incomplete/);
  t.mock.restoreAll();
  t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(null, { status: 503 }),
  );
  assert.equal(await probe(row.url, s), null);
});
test("complete six-sample run with resolver failure", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response(null));
  const r = await run(
    { ...row, samples: [] },
    new AbortController().signal,
    () => {},
    async () => {
      throw Error("DNS");
    },
    0,
  );
  assert.equal(r.dns, null);
  assert.equal(r.samples.length, 6);
});
test("native XHR adapter measures both directions and rejects short data", async () => {
  class Request {
    upload = { onprogress: (_e: { loaded: number }) => {} };
    status = 200;
    response = new ArrayBuffer(100);
    responseText = "100";
    onprogress = (_e: { loaded: number }) => {};
    onload = () => {};
    onloadend = () => {};
    open() {}
    getResponseHeader() {
      return "1";
    }
    send(body?: ArrayBuffer) {
      (body ? this.upload : this).onprogress({ loaded: 100 });
      this.onload();
      this.onloadend();
    }
  }
  const prev = globalThis.XMLHttpRequest;
  try {
    Object.assign(globalThis, { XMLHttpRequest: Request });
    const signal = new AbortController().signal;
    for (const up of [true, false]) {
      assert.ok((await transfer(row.url, 100, up, signal)) > 0);
      await assert.rejects(transfer(row.url, 101, up, signal), /Incomplete/);
    }
  } finally {
    globalThis.XMLHttpRequest = prev;
  }
});
