import { server } from "../scripts/server.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { connect } from "node:net";
import { run } from "../src/net.ts";
test("port53 client over real loopback HTTP with HTTPS termination simulated", async (t) => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const real = fetch;
  const url = "http://127.0.0.1:" + server.address().port;
  t.mock.method(globalThis, "fetch", (input, opts) =>
    real(input.replace("https://unit.test", url), opts),
  );
  try {
    for (const n of [1000000, 8000000]) {
      const v = await run(
        {
          url: "https://unit.test",
          kind: "test",
          room: "",
          time: 0,
          samples: [],
        },
        new AbortController().signal,
        () => {},
        async () => ["127.0.0.1"],
        n,
      );
      assert.ok(v.speed.down > 0 && v.speed.up > 0);
      assert.equal(v.speed.bytes, 1.5 * n);
      assert.equal(v.samples.includes(null), false);
    }
  } finally {
    server.close();
  }
});
test("malformed request target gets 400 and leaves the server running", async () => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const send = async (target) => {
    const s = connect(server.address().port, "127.0.0.1");
    s.end(
      "HEAD " + target + " HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n",
    );
    let text = "";
    for await (const chunk of s) text += chunk;
    return text.split("\r\n")[0];
  };
  try {
    assert.match(await send("//"), / 400 /);
    assert.match(await send("/"), / 200 /);
  } finally {
    server.close();
  }
});
