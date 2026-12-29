// Builds the wire replies that the tests' pretend servers send.
export function question(q) {
  let at = 12;
  const labels = [];
  while (q[at]) {
    labels.push(q.subarray(at + 1, at + 1 + q[at]).toString());
    at += q[at] + 1;
  }
  return { name: labels.join("."), type: q.readUInt16BE(at + 1), end: at + 5 };
}
const encode = (name) =>
  Buffer.concat([
    ...name.split(".").map((l) => Buffer.from([l.length, ...Buffer.from(l)])),
    Buffer.from([0]),
  ]);
export function answer(q, names, rcode = 3) {
  const { name, type, end } = question(q);
  const value = names[name] ?? names["*"];
  const data =
    value == null
      ? null
      : type === 12
        ? encode(value)
        : type === 1
          ? Buffer.from(value.split(".").map(Number))
          : type === 16
            ? Buffer.from([value.length, ...Buffer.from(value)])
            : null;
  const head = Buffer.from(q.subarray(0, end));
  head[2] = 0x81;
  head[3] = 0x80 | (value == null ? rcode : 0);
  head.writeUInt16BE(data ? 1 : 0, 6);
  if (!data) return head;
  const row = Buffer.alloc(12);
  row.writeUInt16BE(0xc00c, 0);
  row.writeUInt16BE(type, 2);
  row.writeUInt16BE(1, 4);
  row.writeUInt32BE(300, 6);
  row.writeUInt16BE(data.length, 10);
  return Buffer.concat([head, row, data]);
}
export function nodeStatus(name, mac) {
  const head = Buffer.alloc(57);
  head[2] = 0x84;
  head[56] = 2;
  const row = (text, suffix, flags) =>
    Buffer.concat([
      Buffer.from(text.padEnd(15)),
      Buffer.from([suffix]),
      Buffer.from([flags, 0]),
    ]);
  return Buffer.concat([
    head,
    row("WORKGROUP", 0, 0x84),
    row(name, 0, 0x04),
    Buffer.from(mac, "hex"),
    Buffer.alloc(40),
  ]);
}
