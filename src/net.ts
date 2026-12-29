import { origin, type Result } from "./core";
export async function timed<T>(
  signal: AbortSignal,
  fn: (signal: AbortSignal) => Promise<T>,
  ms = 8000,
) {
  const c = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stop = () => {};
  try {
    return await Promise.race([
      new Promise<never>((_, reject) => {
        stop = () => {
          reject(Error("Cancelled"));
          c.abort();
        };
        if (signal.aborted) return stop();
        signal.addEventListener("abort", stop);
        timer = setTimeout(() => {
          reject(Error("Request timed out"));
          c.abort();
        }, ms);
      }),
      Promise.resolve().then(() => {
        if (c.signal.aborted) throw Error("Cancelled");
        return fn(c.signal);
      }),
    ]);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", stop);
  }
}
export const pause = (s: AbortSignal, n: number) =>
  timed(
    s,
    (c) =>
      new Promise<void>((done) => {
        const id = setTimeout(done, n);
        c.addEventListener("abort", () => clearTimeout(id));
      }),
    n + 2000,
  );
export async function inspect(url: string, s: AbortSignal) {
  return timed(s, async (signal) => {
    const start = performance.now();
    const r = await fetch(origin(url) + "/?port53=" + Date.now(), {
      method: "HEAD",
      headers: { "Cache-Control": "no-cache" },
      signal,
    });
    return {
      ms: Math.round(performance.now() - start),
      status: r.status,
      server: r.headers.get("server"),
      type: r.headers.get("content-type"),
    };
  });
}
export async function probe(url: string, s: AbortSignal) {
  try {
    const r = await inspect(url, s);
    return r.status >= 200 && r.status < 400 ? r.ms : null;
  } catch (e) {
    if (s.aborted) throw e;
    return null;
  }
}
export async function transfer(
  url: string,
  bytes: number,
  upload: boolean,
  s: AbortSignal,
  progress?: (rate: number) => void,
) {
  return timed(
    s,
    async (signal) => {
      const body = upload ? new Uint8Array(bytes).buffer : undefined;
      const start = performance.now();
      const target =
        origin(url) +
        (upload ? "/up" : "/down") +
        "?bytes=" +
        bytes +
        "&t=" +
        Date.now();
      const method = upload ? "POST" : "GET";
      const rate = (n: number) =>
        (n * 8) / Math.max(1, performance.now() - start) / 1000;
      let count: number;
      if (typeof XMLHttpRequest !== "undefined") {
        count = await new Promise<number>((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.open(method, target);
          xhr.withCredentials = false;
          xhr.responseType = upload ? "text" : "arraybuffer";
          const abort = () => xhr.abort();
          signal.addEventListener("abort", abort);
          xhr.onloadend = () => signal.removeEventListener("abort", abort);
          xhr.onerror = () => reject(Error("Transfer failed"));
          xhr.onabort = () => reject(Error("Cancelled"));
          xhr.onload = () => {
            if (xhr.status !== 200 || xhr.getResponseHeader("x-port53") !== "1")
              reject(Error("Expected a port53 speed server."));
            else
              resolve(
                upload ? Number(xhr.responseText) : xhr.response?.byteLength,
              );
          };
          const events = upload ? xhr.upload : xhr;
          let last = 0;
          events.onprogress = (e) => {
            if (e.loaded > bytes) {
              xhr.abort();
              return;
            }
            if (e.loaded > 0 && performance.now() - last > 100) {
              last = performance.now();
              progress?.(rate(e.loaded));
            }
          };
          xhr.send(body ?? null);
        });
      } else {
        const r = await fetch(target, { method, body, signal });
        if (!r.ok || r.headers.get("x-port53") !== "1")
          throw Error("Expected a port53 speed server.");
        count = upload
          ? Number(await r.text())
          : (await r.arrayBuffer()).byteLength;
      }
      if (count !== bytes) throw Error("Incomplete transfer");
      return (bytes * 8) / Math.max(1, performance.now() - start) / 1000;
    },
    30000,
  );
}
export async function run(
  r: Result,
  s: AbortSignal,
  update: (stage: string, r: Result, rate?: number) => void,
  resolve: (host: string) => Promise<string[]>,
  bytes = 0,
  duration = 0,
) {
  const url = origin(r.url);
  const emit = (name: string) =>
    update(name, { ...r, samples: [...r.samples] });
  emit("Resolving host");
  const t = performance.now();
  try {
    const ips = await timed(s, () => resolve(new URL(url).hostname));
    r.dns = ips.length ? Math.round(performance.now() - t) : null;
  } catch {
    r.dns = null;
  }
  const start = performance.now();
  do {
    if (r.samples.length) await pause(s, duration ? 5000 : 300);
    r.samples.push(await probe(url, s));
    emit(
      duration
        ? r.samples.at(-1) == null
          ? "Endpoint unavailable"
          : r.samples.at(-2) === null
            ? "Response restored"
            : "Monitoring"
        : "Checking HTTPS",
    );
  } while (
    duration ? performance.now() - start < duration : r.samples.length < 6
  );
  if (bytes) {
    const loaded: number[] = [];
    async function leg(up: boolean) {
      emit(up ? "Uploading" : "Downloading");
      let done = false;
      const task = transfer(url, up ? bytes / 2 : bytes, up, s, (rate) =>
        update(up ? "Uploading" : "Downloading", { ...r }, rate),
      ).finally(() => {
        done = true;
      });
      const [rate] = await Promise.all([
        task,
        (async () => {
          while (!done) {
            const v = await probe(url, s);
            if (!done && v != null) loaded.push(v);
            if (!done) await pause(s, 300);
          }
        })(),
      ]);
      return rate;
    }
    const down = await leg(false),
      up = await leg(true);
    r.speed = { down, up, loaded, bytes: bytes * 1.5 };
  }
  if (s.aborted) throw Error("Cancelled");
  r.time = Date.now();
  return r;
}
