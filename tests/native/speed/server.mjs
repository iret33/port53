// A pretend ndt7 server on 127.0.0.1 for scripts/speed-lab.sh. No packages.
// Download: floods binary messages for 10 s, sends a JSON measurement every
// 250 ms, keeps sending measurements for CLOSE_DELAY ms after the last data,
// then closes. Upload: counts what arrives, reports it every 250 ms and closes
// when the client does (or after 12 s). Like the live servers seemed to, it
// never answers WebSocket pings.
import { createServer } from "node:http";
import { createHash } from "node:crypto";

const SECONDS = 10_000;
const CLOSE_DELAY = Number(process.env.CLOSE_DELAY ?? 1500);
const MAGIC = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const block = Buffer.alloc(1 << 16, 7);

function frame(op, payload) {
  const n = payload.length;
  const head =
    n < 126
      ? Buffer.from([0x80 | op, n])
      : n < 65536
        ? Buffer.from([0x80 | op, 126, n >> 8, n & 255])
        : (() => {
            const b = Buffer.alloc(10);
            b[0] = 0x80 | op;
            b[1] = 127;
            b.writeBigUInt64BE(BigInt(n), 2);
            return b;
          })();
  return Buffer.concat([head, payload]);
}

/** Reads masked client frames; calls back with (opcode, payload). */
function reader(onFrame) {
  let buf = Buffer.alloc(0);
  return (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    for (;;) {
      if (buf.length < 2) return;
      const op = buf[0] & 15;
      let n = buf[1] & 127,
        at = 2;
      if (n === 126) {
        if (buf.length < 4) return;
        n = buf.readUInt16BE(2);
        at = 4;
      } else if (n === 127) {
        if (buf.length < 10) return;
        n = Number(buf.readBigUInt64BE(2));
        at = 10;
      }
      const masked = buf[1] & 128;
      const need = at + (masked ? 4 : 0) + n;
      if (buf.length < need) return;
      const key = masked ? buf.subarray(at, at + 4) : null;
      const body = Buffer.from(buf.subarray(need - n, need));
      if (key) for (let i = 0; i < body.length; i++) body[i] ^= key[i & 3];
      buf = buf.subarray(need);
      onFrame(op, body);
    }
  };
}

const log = (o) => console.log(JSON.stringify(o));

const server = createServer((_, res) => res.writeHead(404).end());
server.on("upgrade", (req, socket) => {
  const test = { "/ndt/v7/download": "download", "/ndt/v7/upload": "upload" }[
    req.url.split("?")[0]
  ];
  const wanted = (req.headers["sec-websocket-protocol"] ?? "")
    .split(",")
    .map((s) => s.trim());
  if (!test || !wanted.includes("net.measurementlab.ndt.v7")) {
    socket.end("HTTP/1.1 400 Bad Request\r\nContent-Length: 0\r\n\r\n");
    log({ test: req.url, refused: true });
    return;
  }
  const accept = createHash("sha1")
    .update(req.headers["sec-websocket-key"] + MAGIC)
    .digest("base64");
  socket.write(
    "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n" +
      `Sec-WebSocket-Accept: ${accept}\r\nSec-WebSocket-Protocol: net.measurementlab.ndt.v7\r\n\r\n`,
  );
  socket.setNoDelay(true);
  const start = performance.now();
  const ms = () => performance.now() - start;
  let sent = 0,
    received = 0,
    lastData = 0,
    closed = false;
  const finish = (why) => {
    if (closed) return;
    closed = true;
    clearInterval(measure);
    clearTimeout(hard);
    if (!socket.destroyed) {
      const code = Buffer.alloc(2);
      code.writeUInt16BE(1000);
      socket.end(frame(8, code));
    }
    log({ test, why, sent, received, lastDataMs: Math.round(lastData), closeMs: Math.round(ms()) });
  };
  const measure = setInterval(() => {
    const us = Math.round(ms() * 1000);
    const m =
      test === "download"
        ? { Origin: "server", Test: test, AppInfo: { NumBytes: sent, ElapsedTime: us }, TCPInfo: { BytesAcked: sent, BytesReceived: 0, ElapsedTime: us } }
        : { Origin: "server", Test: test, AppInfo: { NumBytes: received, ElapsedTime: us }, TCPInfo: { BytesAcked: 0, BytesReceived: received, ElapsedTime: us } };
    if (!socket.destroyed) socket.write(frame(1, Buffer.from(JSON.stringify(m))));
  }, 250);
  const hard = setTimeout(() => finish("time"), 12_000);
  socket.on(
    "data",
    reader((op, body) => {
      if (op === 8) finish("client closed");
      else if (op === 0 || op === 2) {
        received += body.length;
        lastData = ms();
      }
      // op 9 (ping): deliberately left unanswered.
    }),
  );
  socket.on("error", () => {});
  socket.on("close", () => finish("socket closed"));
  if (test === "download") {
    const flood = () => {
      while (!closed && ms() < SECONDS) {
        sent += block.length;
        lastData = ms();
        if (!socket.write(frame(2, block))) return socket.once("drain", flood);
      }
      if (!closed) setTimeout(() => finish("done"), CLOSE_DELAY);
    };
    flood();
  }
});
server.listen(0, "127.0.0.1", () => console.log("PORT " + server.address().port));
