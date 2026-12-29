import { random } from "./dns";
import { connects, halt, type Engine } from "./engine";
import { once, pingStats, type PingStats } from "./ping";
import { pause, timed } from "./net";
export type Link = "device" | "router" | "internet" | "dns" | "web";
export type Step = {
  link: Link;
  state: "waiting" | "running" | "good" | "slow" | "bad" | "unknown";
  value: string;
  detail: string;
};
export type Verdict = {
  title: string;
  detail: string;
  tone: "good" | "slow" | "bad";
  link: Link | null;
};
export type Diagnosis = {
  steps: Step[];
  verdict: Verdict;
  samples: (number | null)[];
};
const show = (ms?: number) =>
  ms == null
    ? "No answer"
    : ms < 10
      ? ms.toFixed(1) + " ms"
      : Math.round(ms) + " ms";
const order: Link[] = ["device", "router", "internet", "dns", "web"];
export const blank = (): Step[] =>
  order.map((link) => ({ link, state: "waiting", value: "", detail: "" }));

export function judge(steps: Step[], cellular: boolean): Verdict {
  const at = (l: Link) => steps.find((s) => s.link === l)!;
  const bad = (l: Link) => at(l).state === "bad",
    slow = (l: Link) => at(l).state === "slow";
  if (bad("device"))
    return {
      title: "This device isn't connected",
      detail: "Turn on Wi-Fi or mobile data, or switch Airplane Mode off.",
      tone: "bad",
      link: "device",
    };
  if (bad("internet") && bad("web"))
    return at("router").state === "good" || slow("router")
      ? {
          title: "Your provider's side is down",
          detail:
            "The router answers but nothing beyond it does. Restart the router once. If that doesn't help, contact your internet provider.",
          tone: "bad",
          link: "internet",
        }
      : {
          title: cellular ? "Mobile data isn't working" : "Nothing answers",
          detail: cellular
            ? "Switch Airplane Mode on and off, or check your data plan."
            : "Neither the router nor the internet answered. Rejoin the Wi-Fi network, then restart the router.",
          tone: "bad",
          link: cellular ? "internet" : "router",
        };
  if (bad("dns"))
    return {
      title: "Name lookup is broken",
      detail:
        "The internet works, but names like apple.com don't resolve. Try another DNS on the DNS tab.",
      tone: "bad",
      link: "dns",
    };
  if (bad("web"))
    return {
      title: "Websites don't load",
      detail:
        "The connection and name lookup work, but secure websites fail. Check for a sign-in page, a VPN or a filter.",
      tone: "bad",
      link: "web",
    };
  if (slow("router"))
    return {
      title: "Your Wi-Fi is the slow part",
      detail:
        "Answers from your own router are slow or go missing. Move closer to it, or try the other Wi-Fi band.",
      tone: "slow",
      link: "router",
    };
  if (slow("internet"))
    return {
      title: "The slowdown is past your router",
      detail:
        "Your Wi-Fi is fine. The delay starts with your provider, or someone at home is filling the line.",
      tone: "slow",
      link: "internet",
    };
  if (slow("dns"))
    return {
      title: "Slow name lookup",
      detail:
        "Pages start late, then load normally. Compare DNS on the DNS tab.",
      tone: "slow",
      link: "dns",
    };
  if (slow("web"))
    return {
      title: "Websites answer slowly",
      detail: "The connection is fine, so the site itself may be busy.",
      tone: "slow",
      link: "web",
    };
  return {
    title: "Everything answers quickly",
    detail:
      "If one app is slow, the trouble is probably at its end. Check it on the service board.",
    tone: "good",
    link: null,
  };
}
async function burst(
  engine: Engine,
  address: string,
  n: number,
  signal: AbortSignal,
): Promise<PingStats & { samples: (number | null)[] }> {
  const samples: (number | null)[] = [];
  const base = Math.floor(Math.random() * 60000);
  for (let i = 0; i < n; i++) {
    halt(signal);
    samples.push(await once(engine, address, base + i, undefined, 1000));
    await pause(signal, 60);
  }
  return { ...pingStats(samples), samples };
}
/** Follows a request outward and stops blaming the first link that is fine. */
export async function diagnose(
  engine: Engine,
  site: string,
  signal: AbortSignal,
  progress: (steps: Step[]) => void,
): Promise<Diagnosis> {
  const steps = blank();
  const set = (link: Link, p: Partial<Step>) => {
    Object.assign(
      steps.find((s) => s.link === link)!,
      p,
    );
    progress(steps.map((s) => ({ ...s })));
  };
  let samples: (number | null)[] = [];
  set("device", { state: "running" });
  const path = await engine.network();
  halt(signal);
  const kind = path.wifi
    ? "Wi-Fi"
    : path.wired
      ? "Ethernet"
      : path.cellular
        ? "Mobile data"
        : "Connected";
  set(
    "device",
    path.online
      ? {
          state: "good",
          value: kind,
          detail: path.vpn
            ? "A VPN is on, so everything below goes through it."
            : (path.interfaces[0]?.address ?? ""),
        }
      : { state: "bad", value: "Offline", detail: "No network connection" },
  );
  if (path.online) {
    const local = path.wifi || path.wired;
    const gateway = path.gateways.find((g) => !g.includes(":"));
    set("router", { state: "running" });
    if (!local || !gateway)
      set("router", {
        state: "unknown",
        value: local ? "Not visible" : "Not used",
        detail: local
          ? "iOS did not report the router's address."
          : "Mobile data has no home router.",
      });
    else {
      const s = await burst(engine, gateway, 12, signal);
      set("router", {
        state: !s.received
          ? "unknown"
          : s.loss > 0.1 || (s.avg ?? 0) > 30 || (s.jitter ?? 0) > 30
            ? "slow"
            : "good",
        value: s.received ? show(s.avg) : "No reply",
        detail: s.received
          ? gateway +
            (s.loss ? " · " + Math.round(s.loss * 100) + "% lost" : "")
          : gateway + " doesn't answer pings. Some routers never do.",
      });
    }
    set("internet", { state: "running" });
    const outside = await burst(engine, "1.1.1.1", 8, signal);
    samples = outside.samples;
    let time = outside.avg,
      loss = outside.loss;
    if (!outside.received) {
      // Ping may be blocked. A connection to a web port settles it.
      const tries = await connects(
        engine,
        ["1.1.1.1 443", "8.8.8.8 443", "9.9.9.9 443"],
        2500,
      );
      const good = tries.filter((t) => t.state === 1);
      time = good.length ? Math.min(...good.map((t) => t.ms)) : undefined;
      loss = 0;
    }
    halt(signal);
    set("internet", {
      state: time == null ? "bad" : loss > 0.1 || time > 150 ? "slow" : "good",
      value: show(time),
      detail:
        time == null
          ? "Three large networks did not answer"
          : "To 1.1.1.1" +
            (loss ? " · " + Math.round(loss * 100) + "% lost" : ""),
    });
    set("dns", { state: "running" });
    // Two invented names under a real zone, so no cache can answer for the
    // server. "No such name" is the prompt, correct reply to those.
    const patience = 3500;
    const find = (host: string) =>
      timed(signal, () => engine.resolve(host), patience).catch(() => {
        halt(signal);
        return [] as string[];
      });
    const [here, spare] = await Promise.all([find(site), find("example.com")]);
    const answers = here.length + spare.length > 0;
    const times: number[] = [];
    for (let i = 0; answers && i < 2; i++) {
      const start = performance.now();
      await find(random() + ".example.com");
      times.push(performance.now() - start);
    }
    const lookup = Math.max(...times);
    set("dns", {
      state: !answers ? "bad" : lookup > 400 ? "slow" : "good",
      value: !answers
        ? "Failed"
        : lookup >= patience
          ? "Very slow"
          : show(lookup),
      detail: answers
        ? "New name lookup"
        : "The system could not look up names",
    });
    set("web", { state: "running" });
    let web: number | undefined;
    if (answers) {
      const address = here[0];
      if (address) {
        const tries = await connects(
          engine,
          [address + " 443", address + " 443", address + " 443"],
          3000,
          1,
        );
        const good = tries.filter((t) => t.state === 1).map((t) => t.ms);
        web = good.length ? Math.min(...good) : undefined;
      }
    }
    halt(signal);
    set("web", {
      state: web == null ? "bad" : web > 300 ? "slow" : "good",
      value: show(web),
      detail: "Secure connection to " + site,
    });
  }
  return { steps, samples, verdict: judge(steps, path.cellular && !path.wifi) };
}
