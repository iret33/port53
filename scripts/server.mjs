import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
const block = randomBytes(8000000);
export const server = createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-transform");
  res.setHeader("x-port53", "1");
  if (!URL.canParse(req.url, "http://localhost"))
    return res.writeHead(400).end();
  const u = new URL(req.url, "http://localhost");
  const n = Number(u.searchParams.get("bytes"));
  if (req.method === "HEAD" && u.pathname === "/") return res.end();
  if (n > 0 && Number.isInteger(n) && n <= block.length) {
    if (req.method === "GET" && u.pathname === "/down")
      return res.end(block.subarray(0, n));
    if (req.method === "POST" && u.pathname === "/up") {
      let received = 0;
      try {
        for await (const chunk of req) {
          received += chunk.length;
          if (received > n) {
            req.destroy();
            return;
          }
        }
      } catch {
        return;
      }
      return res.end(String(received));
    }
  }
  res.writeHead(400).end();
});
if (process.argv[1] === import.meta.filename) server.listen(8053, "127.0.0.1");
