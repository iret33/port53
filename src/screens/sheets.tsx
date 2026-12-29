import React, { useEffect, useMemo, useRef, useState } from "react";
import { Linking, Switch, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { ask, defaults, useApp, type Tool } from "../app";
import {
  csv,
  granted,
  mean,
  origin,
  stats,
  subnet,
  type Result,
} from "../core";
import { ask as askDns, records, resolvers } from "../dns";
import { halt, isAddress, lookup } from "../engine";
import { monitor, outages, type Beat } from "../monitor";
import { inspect, timed } from "../net";
import {
  board,
  once,
  pingRun,
  pingStats,
  services,
  trace,
  type Hop,
  type ServiceState,
} from "../ping";
import { common, known, parsePorts, portName, scanPorts } from "../ports";
import { native, need } from "../native";
import { report } from "../storage";
import { whois } from "../whois";
import { Trace } from "../ui/charts";
import {
  ago,
  Banner,
  Bar,
  Button,
  Card,
  Chips,
  Field,
  Heading,
  Item,
  ms,
  Note,
  rate,
  Row,
  Sheet,
  T,
  Working,
} from "../ui/kit";
import { useTheme, type Tone } from "../ui/theme";
import { resultIcon, resultLine } from "./home";
const titles: Record<Tool, string> = {
  ping: "Ping",
  services: "Services",
  route: "Route",
  ports: "Ports",
  records: "DNS records",
  whois: "Whois",
  website: "Website",
  monitor: "Dropout watch",
  rooms: "Room comparison",
  address: "My addresses",
  subnet: "Subnet calculator",
  qr: "Wi-Fi code",
  wake: "Wake a computer",
  history: "History",
  settings: "Settings",
};
export function ToolSheet() {
  const app = useApp();
  if (!app.tool) return null;
  const Body = bodies[app.tool.name];
  return (
    <Sheet title={titles[app.tool.name]} onClose={app.close}>
      {!!app.message && (
        <Banner tone={app.trouble ? "warn" : "good"} title={app.message} />
      )}
      <Body key={app.tool.name} host={app.tool.host ?? ""} />
    </Sheet>
  );
}
type Props = { host: string };
function Go({
  label,
  onPress,
  disabled,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const { job, stop } = useApp();
  return job ? (
    <Working label={job.name} share={job.share} onStop={stop} />
  ) : (
    <Button kind="main" label={label} onPress={onPress} disabled={disabled} />
  );
}

function Ping({ host }: Props) {
  const app = useApp();
  const [target, setTarget] = useState(host || "1.1.1.1"),
    [mode, setMode] = useState(0),
    [port, setPort] = useState("443"),
    [samples, setSamples] = useState<(number | null)[]>([]),
    [address, setAddress] = useState("");
  const s = pingStats(samples);
  const start = () =>
    void app.work(
      "Pinging",
      async (signal, engine) => {
        setSamples([]);
        const p = mode ? parsePorts(port)[0] : undefined;
        await pingRun(
          engine,
          target,
          mode === 2 ? 600 : 30,
          signal,
          (list, a) => {
            setSamples(list);
            setAddress(a);
          },
          { port: mode === 1 ? p : undefined },
        );
      },
      { awake: true },
    );
  return (
    <>
      <Card>
        <Field
          label="Name or address"
          value={target}
          onChange={setTarget}
          onSubmit={start}
          keyboard="url"
        />
        <Chips
          names={["Ping", "Port", "Keep going"]}
          current={mode}
          onChange={setMode}
        />
        {mode === 1 && (
          <Field
            label="Port"
            value={port}
            onChange={setPort}
            keyboard="number-pad"
            max={5}
          />
        )}
        <Note>
          {mode === 1
            ? "Opens a connection instead. Useful when a server ignores pings."
            : mode === 2
              ? "Runs for up to five minutes. Walk around to see your Wi-Fi change."
              : "Thirty small packets, two a second."}
        </Note>
      </Card>
      <Go label="Start" onPress={start} />
      {samples.length > 0 && (
        <Card>
          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "flex-end",
            }}
          >
            <T size="hero" bold mono>
              {ms(samples.at(-1))}
            </T>
            <T size="small" tone="sub">
              {address}
            </T>
          </View>
          <Trace
            values={samples.slice(-60)}
            label={
              "Response times, " + s.received + " of " + s.sent + " answered"
            }
          />
          <Row label="Average" value={ms(s.avg)} />
          <Row
            label="Fastest and slowest"
            value={ms(s.min) + " to " + ms(s.max)}
          />
          <Row label="Variation" value={ms(s.jitter)} />
          <Row
            label="Lost"
            value={
              s.sent -
              s.received +
              " of " +
              s.sent +
              " (" +
              Math.round(100 * s.loss) +
              "%)"
            }
            tone={s.loss > 0.02 ? "warn" : "good"}
          />
          {!s.received && s.sent > 2 && (
            <Note>
              No answer isn't proof that it's off. Many firewalls and phones
              ignore pings. Try the Port mode.
            </Note>
          )}
        </Card>
      )}
    </>
  );
}

const stateWords: Record<ServiceState["state"], [string, Tone]> = {
  waiting: ["…", "sub"],
  up: ["Up", "good"],
  slow: ["Slow", "warn"],
  down: ["No answer", "bad"],
  dns: ["Name not found", "bad"],
};
function Services() {
  const app = useApp();
  const all = useMemo(
    () => [
      ...app.pref.services,
      ...services.map(([name, host]) => ({ name, host })),
    ],
    [app.pref.services],
  );
  const [states, setStates] = useState<ServiceState[]>([]),
    [host, setHost] = useState("");
  const start = () =>
    void app.work("Knocking on each door", async (signal, engine) => {
      setStates([]);
      await board(engine, all, signal, setStates);
    });
  const ran = useRef(false);
  useEffect(() => {
    if (!ran.current && !app.job && native) {
      ran.current = true;
      start();
    }
  }, []);
  const finished = states.length > 0 && !app.job;
  const failing = states.filter(
    (s) => s.state === "down" || s.state === "dns",
  ).length;
  const add = () => {
    let name: string;
    try {
      name = new URL("https://" + host.trim().replace(/^https?:\/\//, ""))
        .hostname;
    } catch {
      return app.fail("Enter a site such as example.com.");
    }
    if (!all.some((s) => s.host === name))
      app.save({
        services: [{ name, host: name }, ...app.pref.services].slice(0, 20),
      });
    setHost("");
  };
  return (
    <>
      <Go label="Check again" onPress={start} />
      {finished && (
        <Banner
          tone={!failing ? "good" : "warn"}
          title={
            !failing
              ? "Everything answers from here"
              : failing === states.length
                ? "Nothing answers, so it's probably your connection"
                : failing +
                  (failing === 1 ? " doesn't answer" : " don't answer") +
                  " and the rest do"
          }
        >
          {failing && failing < states.length
            ? "Your internet works, so those are down, blocked on this network or having trouble."
            : "This shows that their servers accept a connection. An app can still have trouble inside."}
        </Banner>
      )}
      <Card flush gap={0}>
        {(states.length
          ? states
          : all.map((s) => ({ ...s, state: "waiting" }) as ServiceState)
        ).map((s, i, list) => {
          const [word, tone] = stateWords[s.state];
          const mine = app.pref.services.some((p) => p.host === s.host);
          return (
            <Item
              key={s.host}
              title={s.name}
              detail={s.name === s.host ? undefined : s.host}
              badge={mine ? "Yours" : undefined}
              trailing={
                <T size="small" bold mono tone={tone}>
                  {s.ms == null ? word : ms(s.ms)}
                </T>
              }
              onPress={
                mine && !app.job
                  ? () =>
                      ask(
                        "Remove " + s.name + "?",
                        "It leaves your list.",
                        () =>
                          app.save({
                            services: app.pref.services.filter(
                              (p) => p.host !== s.host,
                            ),
                          }),
                        "Remove",
                      )
                  : undefined
              }
              last={i === list.length - 1}
            />
          );
        })}
      </Card>
      <Card>
        <Field
          label="Add your own"
          placeholder="example.com"
          value={host}
          onChange={setHost}
          onSubmit={add}
          keyboard="url"
        />
        <Button label="Add" onPress={add} disabled={!host.trim()} />
      </Card>
      <Note>port53 isn't connected with any of these companies.</Note>
    </>
  );
}

function Route({ host }: Props) {
  const app = useApp();
  const [target, setTarget] = useState(host || "www.google.com"),
    [hops, setHops] = useState<Hop[]>([]),
    [arrived, setArrived] = useState<boolean | null>(null);
  const start = () =>
    void app.work("Following the route", async (signal, engine) => {
      setHops([]);
      setArrived(null);
      const gateway = (await engine.network()).gateways[0];
      const r = await trace(engine, target, signal, setHops, async (a) => {
        if (a === gateway) return "Your router";
        if (a.includes(":")) return "";
        const back = a.split(".").reverse().join(".") + ".in-addr.arpa";
        const reply = await askDns(engine, "1.1.1.1", back, "PTR", 900);
        return reply?.message.answers.find((x) => x.type === "PTR")?.data ?? "";
      });
      setHops(r.hops);
      setArrived(r.arrived);
    });
  const worst = Math.max(
    1,
    ...hops.map((h) => Math.min(...h.times, Infinity)).filter(Number.isFinite),
  );
  return (
    <>
      <Card>
        <Field
          label="Name or address"
          value={target}
          onChange={setTarget}
          onSubmit={start}
          keyboard="url"
        />
      </Card>
      <Go label="Trace the route" onPress={start} />
      {hops.length > 0 && (
        <Card gap={14}>
          {hops.map((h) => {
            const best = h.times.length ? Math.min(...h.times) : undefined;
            return (
              <View key={h.ttl} accessible style={{ gap: 5 }}>
                <Row
                  label={
                    h.ttl + ". " + (h.name || h.address || "Doesn't answer")
                  }
                  value={ms(best)}
                  tone={h.last ? "good" : "ink"}
                />
                {!!h.name && (
                  <T size="tiny" tone="sub">
                    {h.address}
                  </T>
                )}
                {best != null && (
                  <Bar share={best / worst} tone={h.last ? "good" : "accent"} />
                )}
              </View>
            );
          })}
        </Card>
      )}
      {arrived === false && (
        <Note>
          The last answer came from the stop above. The destination or a
          firewall near it stays silent, which is common and not a fault.
        </Note>
      )}
      <Note>
        A stop that is slow while later ones are quick is only slow to answer
        you. Look for a rise that carries on to the end.
      </Note>
    </>
  );
}

function Ports({ host }: Props) {
  const app = useApp();
  const [target, setTarget] = useState(host),
    [mode, setMode] = useState(0),
    [text, setText] = useState("1-1024"),
    [open, setOpen] = useState<number[] | null>(null),
    [summary, setSummary] = useState<{
      refused: number;
      silent: number;
    } | null>(null);
  const start = () =>
    void app.work(
      "Checking ports",
      async (signal, engine) => {
        setOpen(null);
        setSummary(null);
        const list = mode ? parsePorts(text) : common;
        const address = await lookup(engine, target);
        const r = await scanPorts(engine, address, list, signal, (o, done) => {
          setOpen(o);
          app.note("Checking ports", done);
        });
        setOpen(r.open);
        setSummary(r);
      },
      { awake: true },
    );
  return (
    <>
      <Card>
        <Field
          label="Name or address"
          placeholder="192.168.1.1"
          value={target}
          onChange={setTarget}
          keyboard="url"
        />
        <Chips
          names={[common.length + " well-known ports", "Choose ports"]}
          current={mode}
          onChange={setMode}
        />
        {mode === 1 && <Field label="Ports" value={text} onChange={setText} />}
        <Note>
          Only check devices that you own or have permission to test. Some
          networks treat this as an attack.
        </Note>
      </Card>
      <Go label="Check ports" onPress={start} disabled={!target.trim()} />
      {open && open.length > 0 && (
        <Card>
          {open.map((p) => (
            <View key={p} style={{ gap: 3 }}>
              <Row
                label={portName(p)}
                value={p}
                tone={known[p]?.risk ? "warn" : "good"}
              />
              {known[p]?.risk && <Note>{known[p].risk}</Note>}
            </View>
          ))}
        </Card>
      )}
      {summary && (
        <Banner
          tone={open!.length ? "accent" : summary.refused ? "good" : "warn"}
          title={
            open!.length
              ? open!.length + " open"
              : summary.refused
                ? "Nothing open among these"
                : "No answer at all"
          }
        >
          {summary.refused +
            " answered “closed” and " +
            summary.silent +
            " gave no answer. Silence usually means a firewall" +
            (summary.refused || open!.length
              ? "."
              : ", or that nothing is there.")}
        </Banner>
      )}
    </>
  );
}

function Records({ host }: Props) {
  const app = useApp();
  const [name, setName] = useState(host || "example.com"),
    [server, setServer] = useState(0),
    [result, setResult] = useState<Awaited<ReturnType<typeof records>> | null>(
      null,
    );
  const choices = resolvers.slice(0, 3);
  const start = () =>
    void app.work("Asking " + choices[server].name, async (signal, engine) => {
      setResult(null);
      setResult(await records(engine, choices[server].v4[0], name, signal));
    });
  return (
    <>
      <Card>
        <Field
          label="Domain, or an address to look up backwards"
          value={name}
          onChange={setName}
          onSubmit={start}
          keyboard="url"
        />
        <Chips
          names={choices.map((r) => r.name)}
          current={server}
          onChange={setServer}
        />
      </Card>
      <Go label="Look up" onPress={start} />
      {result && (
        <Card>
          {result.records.map((r, i) => (
            <View key={i} style={{ gap: 1 }}>
              <T size="tiny" bold tone="accent">
                {r.type + " · kept " + r.ttl + " s"}
              </T>
              <T size="small" select>
                {r.data}
              </T>
            </View>
          ))}
          {!result.records.length && (
            <T>
              {result.status === "OK"
                ? "No records of the usual types"
                : result.status}
            </T>
          )}
          {result.cut && (
            <Note>One answer was too long and is not complete.</Note>
          )}
        </Card>
      )}
    </>
  );
}

function Whois({ host }: Props) {
  const app = useApp();
  const [name, setName] = useState(host || "example.com"),
    [result, setResult] = useState<Awaited<ReturnType<typeof whois>> | null>(
      null,
    );
  const start = () =>
    void app.work("Asking the registry", async (signal, engine) => {
      setResult(null);
      setResult(await whois(engine, name, signal));
    });
  return (
    <>
      <Card>
        <Field
          label="Domain or address"
          value={name}
          onChange={setName}
          onSubmit={start}
          keyboard="url"
        />
      </Card>
      <Go label="Look up" onPress={start} />
      {result && (
        <Card>
          {result.rows.map(([k, v], i) => (
            <Row key={i} label={k} value={v} />
          ))}
          {!result.rows.length && <T>The registry shared nothing readable.</T>}
          <Note>{"From " + result.server}</Note>
        </Card>
      )}
    </>
  );
}

function Website({ host }: Props) {
  const app = useApp();
  const [name, setName] = useState(host || "example.com"),
    [rows, setRows] = useState<[string, string, Tone?][]>([]),
    [cert, setCert] = useState<{ host: string; end: string } | null>(null);
  const start = () =>
    void app.work("Visiting the site", async (signal) => {
      setRows([]);
      setCert(null);
      const base = origin(
        "https://" +
          name
            .trim()
            .replace(/^https?:\/\//, "")
            .replace(/\/.*$/, ""),
      );
      const site = new URL(base).hostname;
      const list: [string, string, Tone?][] = [];
      const add = (...r: [string, string, Tone?]) => {
        list.push(r);
        setRows([...list]);
      };
      const found = await timed(signal, () => need().resolve(site));
      add("Address", found.slice(0, 4).join("\n") || "None");
      const page = await inspect(base, signal);
      add("Answer", "HTTP " + page.status, page.status < 400 ? "good" : "warn");
      add("Time", ms(page.ms));
      if (page.server) add("Server", page.server);
      const c = await timed(signal, () => need().certificate(base));
      const days = Math.floor((Date.parse(c.end) - Date.now()) / 86400000);
      add("Certificate for", c.subject);
      add(
        "Valid until",
        new Date(c.end).toLocaleDateString() + " (" + days + " days)",
        days < 14 ? "warn" : "good",
      );
      setCert({ host: site, end: c.end });
    });
  return (
    <>
      <Card>
        <Field
          label="Website"
          value={name}
          onChange={setName}
          onSubmit={start}
          keyboard="url"
        />
      </Card>
      <Go label="Look at it" onPress={start} />
      {rows.length > 0 && (
        <Card>
          {rows.map(([k, v, tone]) => (
            <Row key={k} label={k} value={v} tone={tone} />
          ))}
          {cert && (
            <Button
              icon="clock"
              label="Remind me a week before it expires"
              onPress={() =>
                void need()
                  .remind(cert.host, cert.end)
                  .then((ok) =>
                    app.say(
                      ok
                        ? "Reminder set."
                        : "Allow notifications first. The date also has to be more than a week away.",
                    ),
                  )
                  .catch(app.fail)
              }
            />
          )}
        </Card>
      )}
    </>
  );
}

const spans = [5, 15, 60];
function Monitor() {
  const app = useApp();
  const [span, setSpan] = useState(0),
    [beats, setBeats] = useState<Beat[]>([]),
    [router, setRouter] = useState(false);
  const cuts = outages(beats, router);
  const keep = (list: Beat[], hasRouter: boolean) => {
    if (list.length < 3) return;
    const found = outages(list, hasRouter);
    app.record({
      time: Date.now(),
      kind: app.kind,
      url: "",
      room: "",
      samples: list.map((b) => b.internet),
      probe: "internet",
      monitor: true,
      provider: app.pref.provider,
      outages: found.length,
      verdict: found.length
        ? found.length + (found.length === 1 ? " dropout" : " dropouts")
        : "No dropouts",
    });
  };
  const start = () => {
    let list: Beat[] = [],
      has = false;
    void app
      .work(
        "Watching",
        async (signal, engine) => {
          setBeats([]);
          const begin = Date.now(),
            total = spans[span] * 60000;
          await monitor(engine, total, signal, (b, r) => {
            list = b;
            has = r;
            setBeats(b);
            setRouter(r);
            app.note("Watching", (Date.now() - begin) / total);
          });
        },
        { steady: true, awake: true },
      )
      .finally(() => keep(list, has));
  };
  const last = beats.at(-1);
  return (
    <>
      <Card>
        <Chips
          names={spans.map((m) => m + " min")}
          current={span}
          onChange={setSpan}
        />
        <Note>
          Asks your router and the internet every two seconds and writes down
          each cut. Leave this screen open. iOS stops the watch when you leave
          the app, and what was recorded is kept.
        </Note>
      </Card>
      <Go label="Start watching" onPress={start} />
      {beats.length > 0 && (
        <>
          <Card>
            {router && (
              <Row
                label="Router now"
                value={ms(last?.router)}
                tone={last?.router == null ? "bad" : "good"}
              />
            )}
            <Row
              label="Internet now"
              value={ms(last?.internet)}
              tone={last?.internet == null ? "bad" : "good"}
            />
            <Trace
              values={beats.slice(-90).map((b) => b.internet)}
              second={
                router ? beats.slice(-90).map((b) => b.router) : undefined
              }
              label={cuts.length + " dropouts so far"}
            />
            <Note>
              {router
                ? "Blue is the internet, green is your router."
                : "Your router doesn't answer pings, so sides can't be told apart."}
            </Note>
          </Card>
          <Banner
            tone={cuts.length ? "warn" : "good"}
            title={
              cuts.length
                ? cuts.length + (cuts.length === 1 ? " dropout" : " dropouts")
                : "No dropouts so far"
            }
          >
            {cuts.length
              ? cuts
                  .slice(-6)
                  .map(
                    (c) =>
                      new Date(c.start).toLocaleTimeString() +
                      " for " +
                      Math.max(2, Math.round((c.end - c.start) / 1000)) +
                      " s · " +
                      (c.side === "wifi"
                        ? "Wi-Fi or router"
                        : router
                          ? "past the router"
                          : "side unknown"),
                  )
                  .join("\n")
              : "One lost packet doesn't count. Two in a row do."}
          </Banner>
        </>
      )}
    </>
  );
}

function Rooms() {
  const app = useApp();
  const [name, setName] = useState(""),
    [room, setRoom] = useState(0);
  const { rooms } = app.pref;
  const latest = rooms.map((r) =>
    app.rows.find((v) => v.room === r && v.probe === "router"),
  );
  const values = latest.map((r) => (r ? stats(r.samples) : null));
  const best = Math.min(...values.map((v) => v?.latency ?? Infinity));
  const worst = Math.max(1, ...values.map((v) => v?.latency ?? 0));
  const add = () => {
    const n = name.trim();
    if (!n || rooms.includes(n)) return;
    if (app.save({ rooms: [...rooms, n] })) {
      setRoom(rooms.length);
      setName("");
    }
  };
  const measure = () =>
    void app.work("Measuring " + rooms[room], async (signal, engine) => {
      const path = await engine.network();
      const gateway = path.gateways.find((g) => !g.includes(":"));
      if (!path.wifi || !gateway) throw Error("Join your Wi-Fi first.");
      const samples: (number | null)[] = [];
      for (let i = 0; i < 30; i++) {
        halt(signal);
        samples.push(await once(engine, gateway, 40000 + i, undefined, 800));
        app.note("Measuring " + rooms[room], (i + 1) / 30);
        await new Promise((r) => setTimeout(r, 100));
      }
      halt(signal);
      if (samples.every((s) => s == null))
        throw Error(
          "Your router doesn't answer pings, so rooms can't be compared this way.",
        );
      app.record({
        time: Date.now(),
        kind: app.kind,
        url: "",
        room: rooms[room],
        samples,
        probe: "router",
        provider: app.pref.provider,
      });
    });
  return (
    <>
      <Card>
        <Field
          label="Add a room"
          placeholder="Bedroom"
          value={name}
          onChange={setName}
          onSubmit={add}
          max={30}
        />
        <Button label="Add" onPress={add} disabled={!name.trim()} />
      </Card>
      {rooms.length > 0 && (
        <>
          <Card>
            <T bold>Where are you standing?</T>
            <Chips names={rooms} current={room} onChange={setRoom} />
          </Card>
          <Go label={"Measure " + (rooms[room] ?? "")} onPress={measure} />
          <Card gap={16}>
            {rooms.map((r, i) => {
              const v = values[i];
              const weak =
                v && (v.success < 0.95 || (v.latency ?? 0) > best * 3 + 5);
              return (
                <View key={r} accessible style={{ gap: 6 }}>
                  <Row
                    label={r}
                    value={v ? ms(v.latency) : "Not measured"}
                    tone={!v ? "sub" : weak ? "warn" : "good"}
                  />
                  {v && (
                    <>
                      <Bar
                        share={(v.latency ?? worst) / worst}
                        tone={weak ? "warn" : "good"}
                      />
                      <T size="tiny" tone="sub">
                        {Math.round(100 * (1 - v.success)) +
                          "% lost · varies " +
                          ms(v.jitter) +
                          " · " +
                          ago(latest[i]!.time)}
                      </T>
                    </>
                  )}
                </View>
              );
            })}
          </Card>
          <Button
            kind="danger"
            label={"Remove " + (rooms[room] ?? "")}
            onPress={() => {
              app.save({ rooms: rooms.filter((_, i) => i !== room) });
              setRoom(0);
            }}
          />
        </>
      )}
      <Note>
        Measures the trip to your own router, so your provider plays no part.
        Shorter bars are better. iOS doesn't let apps read signal strength.
      </Note>
    </>
  );
}

function Addresses() {
  const app = useApp();
  const [inside, setInside] = useState<string[]>([]),
    [gateways, setGateways] = useState<string[]>([]),
    [outside, setOutside] = useState("");
  const refresh = () => {
    void native
      ?.interfaces()
      .then(setInside)
      .catch(() => setInside([]));
    void native
      ?.network()
      .then((p) => setGateways(p.gateways))
      .catch(() => {});
  };
  useEffect(refresh, []);
  return (
    <>
      <Heading>Outside</Heading>
      <Card>
        {outside ? (
          <Row label="The internet sees" value={outside} />
        ) : (
          <Note>
            Your public address. Finding it sends one request to
            api64.ipify.org, which sees that address.
          </Note>
        )}
        <Button
          label={outside ? "Look again" : "Show my public address"}
          onPress={() =>
            void app.work("Asking", async (signal) => {
              const text = await timed(signal, async (s) =>
                (await fetch("https://api64.ipify.org", { signal: s })).text(),
              );
              if (!isAddress(text.trim()))
                throw Error("No clear answer. Try again.");
              setOutside(text.trim());
            })
          }
        />
      </Card>
      <Heading>Inside</Heading>
      <Card>
        {gateways.map((g) => (
          <Row key={g} label="Router" value={g} />
        ))}
        {inside.map((line) => {
          const [name, address] = line.split(/\s{2,}/);
          return <Row key={line} label={name} value={address ?? ""} />;
        })}
        {!inside.length && <Note>No addresses to show.</Note>}
        <Button label="Refresh" onPress={refresh} />
      </Card>
    </>
  );
}

function Subnet() {
  const [text, setText] = useState("192.168.1.10/24");
  let lines: string[];
  try {
    lines = subnet(text).split("\n");
  } catch {
    lines = [];
  }
  return (
    <Card>
      <Field label="Address and prefix" value={text} onChange={setText} />
      {lines.map((l) => {
        const cut = l.indexOf(" ");
        return <Row key={l} label={l.slice(0, cut)} value={l.slice(cut + 1)} />;
      })}
      {!lines.length && <Note>Write it like 192.168.1.10/24.</Note>}
    </Card>
  );
}

const escape = (v: string) => v.replace(/([\\;,":])/g, "\\$1");
function Code() {
  const [name, setName] = useState(""),
    [key, setKey] = useState("");
  const ready = name && key.length >= 8;
  return (
    <>
      <Card>
        <Field label="Network name" value={name} onChange={setName} max={32} />
        <Field label="Password" value={key} onChange={setKey} secure max={63} />
        <Note>
          Never saved, and it leaves the phone only as the picture below.
        </Note>
      </Card>
      {ready && (
        <View
          accessible
          accessibilityLabel={"Code to join " + name}
          style={{
            alignSelf: "center",
            backgroundColor: "white",
            padding: 18,
            borderRadius: 18,
          }}
        >
          <QRCode
            size={220}
            value={"WIFI:T:WPA;S:" + escape(name) + ";P:" + escape(key) + ";;"}
          />
        </View>
      )}
      {ready && (
        <Note>
          Guests point their camera at it. Anyone who sees it can join.
        </Note>
      )}
    </>
  );
}

function Wake({ host }: Props) {
  const app = useApp();
  const [first, second] = host.split(" ");
  const [ip, setIp] = useState(first ?? ""),
    [mac, setMac] = useState(second ?? "");
  return (
    <>
      <Card>
        <Field
          label="Its address"
          placeholder="192.168.1.20"
          value={ip}
          onChange={setIp}
        />
        <Field
          label="Hardware address"
          placeholder="aa:bb:cc:dd:ee:ff"
          value={mac}
          onChange={setMac}
          max={17}
        />
      </Card>
      <Go
        label="Send the wake signal"
        onPress={() =>
          void app.work("Sending", async (signal) => {
            const a = ip.trim(),
              m = mac.trim().replace(/-/g, ":");
            if (
              !isAddress(a) ||
              !/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a) ||
              a.endsWith(".255") ||
              !/^([a-f0-9]{2}:){5}[a-f0-9]{2}$/i.test(m)
            )
              throw Error(
                "Check both addresses. The first has to be on your home network.",
              );
            await timed(signal, () => need().wake(a, m));
            app.say("Signal sent. It can't confirm that the computer woke up.");
          })
        }
      />
      <Note>
        The computer needs Wake-on-LAN switched on. After a long sleep the
        router may have forgotten its address, and then this can't reach it.
      </Note>
    </>
  );
}

const windows = [1, 7, 30];
function History() {
  const app = useApp();
  const [span, setSpan] = useState(1),
    [picked, pick] = useState<number | null>(null),
    [owned, setOwned] = useState(false);
  useEffect(() => {
    void native
      ?.owned()
      .then((id) => setOwned(granted(id ?? "", id != null, false)))
      .catch(() => {});
  }, []);
  const day = 86400000,
    now = Date.now();
  const recent = app.rows.filter((r) => now - r.time < windows[span] * day);
  const before = app.rows.filter(
    (r) =>
      now - r.time >= windows[span] * day &&
      now - r.time < 2 * windows[span] * day,
  );
  const down = (list: Result[]) =>
    mean(list.flatMap((r) => (r.speed ? [r.speed.down] : [])));
  const delay = (list: Result[]) =>
    mean(
      list
        .filter((r) => r.probe !== "router")
        .flatMap((r) => r.samples.filter((v): v is number => v != null)),
    );
  const one = app.rows.find((r) => r.time === picked);
  if (one) {
    const s = stats(one.samples);
    return (
      <>
        <Card>
          <Row label="When" value={new Date(one.time).toLocaleString()} />
          <Row
            label="Connection"
            value={[one.kind, one.room, one.provider]
              .filter(Boolean)
              .join(" · ")}
          />
          {one.verdict && <Row label="Result" value={one.verdict} />}
          {one.speed && (
            <Row label="Download" value={rate(one.speed.down) + " Mbps"} />
          )}
          {one.speed && (
            <Row label="Upload" value={rate(one.speed.up) + " Mbps"} />
          )}
          <Row label="Delay" value={ms(one.idle ?? s.latency)} />
          <Row label="Variation" value={ms(s.jitter)} />
          <Row
            label="Answered"
            value={
              one.samples.filter((v) => v != null).length +
              " of " +
              one.samples.length
            }
          />
          {one.place && <Row label="Server" value={one.place} />}
          {one.samples.length > 1 && (
            <Trace values={one.samples.slice(-120)} label="Response times" />
          )}
        </Card>
        <Button label="Back to the list" onPress={() => pick(null)} />
        <Button
          kind="danger"
          label="Delete this result"
          onPress={() => {
            app.forget(one.time);
            pick(null);
          }}
        />
      </>
    );
  }
  return (
    <>
      <Chips
        names={["1 day", "7 days", "30 days"]}
        current={span}
        onChange={setSpan}
      />
      <Card>
        <Row label="Average download" value={rate(down(recent)) + " Mbps"} />
        <Row label="Average delay" value={ms(delay(recent))} />
        <Row
          label="The period before"
          value={
            before.length
              ? rate(down(before)) + " Mbps · " + ms(delay(before))
              : "Nothing yet"
          }
        />
        {owned && (
          <Trace
            values={recent
              .slice(0, 40)
              .reverse()
              .map((r) => stats(r.samples).latency ?? null)}
            label="Delay over time"
          />
        )}
      </Card>
      {recent.length > 0 && (
        <View style={{ gap: 10 }}>
          <Button
            icon="share"
            label="Share as a spreadsheet"
            onPress={() => void report(csv(recent), false).catch(app.fail)}
          />
          <Button
            icon="share"
            label="Share as a PDF"
            onPress={() => void report(csv(recent), true).catch(app.fail)}
          />
          <Note>
            Reports hold times and measurements. Rooms, names and addresses stay
            out.
          </Note>
        </View>
      )}
      <Card flush gap={0}>
        {recent.slice(0, 100).map((r, i, all) => (
          <Item
            key={r.time}
            icon={resultIcon(r)}
            title={resultLine(r)}
            detail={[r.kind, r.room, new Date(r.time).toLocaleString()]
              .filter(Boolean)
              .join(" · ")}
            onPress={() => pick(r.time)}
            last={i === all.length - 1}
          />
        ))}
        {!recent.length && (
          <Item
            title="Nothing yet"
            detail="Results show here after your first check."
            last
          />
        )}
      </Card>
      {app.rows.length > 0 && (
        <Button
          kind="danger"
          label="Delete all history"
          onPress={() =>
            ask(
              "Delete all history?",
              "This can't be undone.",
              () => app.forget(),
              "Delete",
            )
          }
        />
      )}
    </>
  );
}

const pages = "https://github.com/iret33/port53/blob/main/";
function Settings() {
  const app = useApp(),
    t = useTheme();
  const [url, setUrl] = useState(
      app.pref.url === defaults.url ? "" : app.pref.url,
    ),
    [provider, setProvider] = useState(app.pref.provider);
  const link = (address: string) =>
    void Linking.openURL(address).catch(app.fail);
  return (
    <>
      <Card>
        <T bold>Private by design</T>
        <Note>
          No account, no ads, no tracking. Scans, names and results stay on this
          device. A check contacts only what it names on screen.
        </Note>
      </Card>
      <Heading>Your provider</Heading>
      <Card>
        <Field
          label="Label for reports (optional)"
          placeholder="Fibre 500"
          value={provider}
          max={40}
          onChange={(v) => {
            setProvider(v);
            app.save({ provider: v });
          }}
        />
      </Card>
      <Heading>Speed test</Heading>
      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View style={{ flex: 1 }}>
            <T bold>Use my own server</T>
            <Note>Runs against a port53 speed server that you host.</Note>
          </View>
          <Switch
            accessibilityLabel="Use my own speed server"
            value={app.pref.own}
            onValueChange={(own) => void app.save({ own })}
            trackColor={{ true: t.fill }}
          />
        </View>
        {app.pref.own && (
          <>
            <Field
              label="Server"
              placeholder="https://speed.example.com"
              value={url}
              onChange={setUrl}
              keyboard="url"
            />
            <Button
              label="Save server"
              onPress={() => {
                try {
                  const next = url.trim() ? origin(url) : defaults.url;
                  if (app.save({ url: next })) app.say("Saved.");
                } catch {
                  app.fail(
                    "Enter a plain https:// address with nothing after the name.",
                  );
                }
              }}
            />
          </>
        )}
        {app.pref.consent && (
          <Button
            label="Withdraw Measurement Lab consent"
            onPress={() => {
              if (app.save({ consent: false }))
                app.say("Done. port53 will ask again before the next test.");
            }}
          />
        )}
      </Card>
      <Heading>Who port53 talks to</Heading>
      <Card>
        <Row
          label="Connection check"
          value="1.1.1.1, 8.8.8.8, 9.9.9.9, example.com and apple.com, or your server"
        />
        <Row label="Speed test" value="Measurement Lab, or your server" />
        <Row label="DNS" value="The DNS services listed on that tab" />
        <Row
          label="DNS check"
          value="Also Akamai and dnssec-failed.org, to see who looks names up"
        />
        <Row
          label="Services and Whois"
          value="The companies on the list, and the registries"
        />
        <Row label="Public address" value="ipify.org" />
        <Button
          label="Measurement Lab privacy policy"
          onPress={() => link("https://www.measurementlab.net/privacy/")}
        />
      </Card>
      <Heading>Help and privacy</Heading>
      <Card>
        <Button
          icon="lock"
          label="port53 privacy policy"
          onPress={() => link(pages + "PRIVACY.md")}
        />
        <Button
          icon="book"
          label="Support"
          onPress={() => link(pages + "SUPPORT.md")}
        />
      </Card>
    </>
  );
}

const bodies: Record<Tool, (p: Props) => React.ReactNode> = {
  ping: Ping,
  services: Services,
  route: Route,
  ports: Ports,
  records: Records,
  whois: Whois,
  website: Website,
  monitor: Monitor,
  rooms: Rooms,
  address: Addresses,
  subnet: Subnet,
  qr: Code,
  wake: Wake,
  history: History,
  settings: Settings,
};
