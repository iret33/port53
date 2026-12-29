// A pretend home for the network lab: a router with DNS, a printer, a Windows
// PC and a camera, each on its own address. Run inside the "home" namespace.
import { createSocket } from "node:dgram";
import { createServer } from "node:net";
import { answer, nodeStatus } from "./replies.mjs";
const udp = (address, port, reply) =>
  createSocket("udp4")
    .on("message", function (data, from) {
      const out = reply(data);
      if (out) this.send(out, from.port, from.address);
    })
    .bind(port, address);
const tcp = (address, port, reply = "") =>
  createServer((s) => {
    s.on("error", () => {});
    if (reply) s.once("data", () => s.end(reply));
  }).listen(port, address);
const page = (title, server) =>
  `HTTP/1.0 200 OK\r\nServer: ${server}\r\n\r\n<html><title>${title}</title>`;
const names = { "20.0.53.10.in-addr.arpa": "office-printer.lan" };
udp("10.53.0.1", 53, (q) => answer(q, names));
tcp("10.53.0.1", 80, page("OpenWrt - LuCI", "uhttpd"));
tcp("10.53.0.20", 9100);
tcp("10.53.0.20", 80, page("HP LaserJet", "HP HTTP"));
udp("10.53.0.31", 137, () => nodeStatus("DESK-PC", "001a2b3c4d5e"));
tcp("10.53.0.31", 445);
tcp("10.53.0.40", 554);
udp("10.53.0.40", 1900, () =>
  Buffer.from(
    "HTTP/1.1 200 OK\r\nSERVER: Linux UPnP/1.0\r\nLOCATION: http://10.53.0.40:8081/d.xml\r\n\r\n",
  ),
);
tcp(
  "10.53.0.40",
  8081,
  "HTTP/1.0 200 OK\r\n\r\n<root><device><friendlyName>Front door</friendlyName><manufacturer>Acme &amp; Co</manufacturer><modelName>IP Camera 2</modelName></device></root>",
);
// Tries to send the scanner to somebody else's address. It must not go.
udp("10.53.0.50", 1900, () =>
  Buffer.from(
    "HTTP/1.1 200 OK\r\nLOCATION: http://10.53.0.40:8081/d.xml\r\n\r\n",
  ),
);
console.log("ready");
