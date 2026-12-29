import React, { useState } from "react";
import { Linking, View } from "react-native";
import { ask, defaults, useApp } from "../app";
import { activities, mean, stats, type Result } from "../core";
import { bufferbloat, speedTest } from "../speed";
import { run } from "../net";
import { Area, Dial, dialShare } from "../ui/charts";
import {
  ago,
  Button,
  Card,
  Heading,
  Item,
  ms,
  Note,
  rate,
  Row,
  T,
  Working,
} from "../ui/kit";
import type { Tone } from "../ui/theme";
import { useTheme } from "../ui/theme";
const fit: Record<string, [string, Tone]> = {
  "within targets": ["Good", "good"],
  "failed checks": ["Unreliable", "bad"],
  "too few samples": ["Not measured", "sub"],
  "slow response": ["Delay too long", "warn"],
  "uneven timing": ["Uneven", "warn"],
  "bandwidth unknown": ["Speed not measured", "sub"],
  "low download": ["Download too slow", "warn"],
  "low upload": ["Upload too slow", "warn"],
};
const meaning = {
  "A+": "Calls and games stay smooth even while someone downloads.",
  A: "Calls and games stay smooth while someone downloads.",
  B: "Slightly slower while the line is busy.",
  C: "Calls and games may stutter while someone downloads.",
  D: "Calls and games will suffer while the line is busy.",
  F: "A single big download makes everything else crawl.",
};
export function SpeedScreen() {
  const app = useApp(),
    t = useTheme();
  const [stage, setStage] = useState(""),
    [live, setLive] = useState<number>();
  const ownReady = app.pref.own && app.pref.url !== defaults.url;
  const last = app.rows.find((r) => r.speed);
  const begin = () =>
    void app
      .work(
        "Finding a server",
        async (signal, engine) => {
          setStage("Finding a server");
          const base: Result = {
            time: Date.now(),
            kind: app.kind,
            url: ownReady ? app.pref.url : "https://www.measurementlab.net",
            room: "",
            samples: [],
            provider: app.pref.provider,
          };
          if (ownReady) {
            const r = await run(
              base,
              signal,
              (name, _, v) => {
                if (signal.aborted) return;
                setStage(name);
                setLive(v);
              },
              (h) => engine.resolve(h),
              8000000,
            );
            app.record({
              ...r,
              idle: stats(r.samples).latency,
              loadedDown: mean(r.speed!.loaded),
            });
            return;
          }
          const r = await speedTest(engine, signal, (name, v, share) => {
            if (signal.aborted) return;
            setStage(name);
            setLive(v);
            app.note(name, share);
          });
          app.record({
            ...base,
            time: Date.now(),
            samples: r.samples,
            probe: "internet",
            place: r.place,
            idle: r.idle,
            loadedDown: r.loadedDown,
            loadedUp: r.loadedUp,
            curve: r.curve.map((v) => Math.round(v * 10) / 10),
            speed: { down: r.down, up: r.up, loaded: [], bytes: r.bytes },
          });
        },
        { awake: true },
      )
      .finally(() => {
        setStage("");
        setLive(undefined);
      });
  const warnData = () =>
    app.kind === "Mobile data"
      ? ask(
          "Use mobile data?",
          "On a fast connection this test can use several hundred megabytes, and more on 5G.",
          begin,
          "Run test",
        )
      : begin();
  const start = () =>
    ownReady || app.pref.consent
      ? warnData()
      : ask(
          "Test with Measurement Lab?",
          "This open research project runs the servers. It publishes every result for good, with your public IP address and the time, and no name. Its privacy policy is linked below the Start button.",
          () => app.save({ consent: true }) && warnData(),
          "Agree",
        );
  const busy = !!stage;
  const loaded = last && Math.max(last.loadedDown ?? 0, last.loadedUp ?? 0);
  const bloat = last && loaded ? bufferbloat(last.idle, loaded) : undefined;
  const shown = busy ? live : last?.speed?.down;
  return (
    <>
      <Dial value={shown == null ? undefined : dialShare(shown)} busy={busy}>
        <T size="tiny" tone="sub" bold>
          {busy ? stage.toUpperCase() : last ? "DOWNLOAD" : "READY"}
        </T>
        <T size="hero" bold mono>
          {rate(shown)}
        </T>
        <T size="small" tone="accent" bold>
          Mbps
        </T>
      </Dial>
      {busy ? (
        <Working label={stage} share={app.job?.share} onStop={app.stop} />
      ) : (
        <Button
          kind="main"
          icon="speed"
          label={last ? "Test again" : "Start"}
          onPress={start}
        />
      )}
      {!busy && last && (
        <>
          <View style={{ flexDirection: t.tall ? "column" : "row", gap: 10 }}>
            {(
              [
                ["Download", rate(last.speed!.down), "Mbps"],
                ["Upload", rate(last.speed!.up), "Mbps"],
                [
                  "Delay",
                  ms(last.idle ?? stats(last.samples).latency).replace(
                    " ms",
                    "",
                  ),
                  "ms",
                ],
              ] as const
            ).map(([name, value, unit]) => (
              <View
                key={name}
                style={{ flex: t.tall ? undefined : 1 }}
                accessible
              >
                <Card gap={0}>
                  <T size="tiny" tone="sub" bold>
                    {name}
                  </T>
                  <T size="head" bold mono>
                    {value}
                  </T>
                  <T size="tiny" tone="sub">
                    {unit}
                  </T>
                </Card>
              </View>
            ))}
          </View>
          {last.curve && (
            <Card gap={8}>
              <T size="small" tone="sub">
                Download, then upload, second by second
              </T>
              <Area values={last.curve} label="Speed during the test" />
            </Card>
          )}
          {bloat && (
            <Card>
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 16 }}
              >
                <T
                  size="hero"
                  bold
                  tone={
                    /A|B/.test(bloat.grade)
                      ? "good"
                      : bloat.grade === "C"
                        ? "warn"
                        : "bad"
                  }
                >
                  {bloat.grade}
                </T>
                <View style={{ flex: 1, gap: 2 }}>
                  <T bold>Under load</T>
                  <Note>{meaning[bloat.grade as keyof typeof meaning]}</Note>
                </View>
              </View>
              <Row label="Delay when quiet" value={ms(last.idle)} />
              <Row label="While downloading" value={ms(last.loadedDown)} />
              <Row label="While uploading" value={ms(last.loadedUp)} />
            </Card>
          )}
          <Heading>What it's good for</Heading>
          <Card>
            {activities(last).map(([name, reason]) => (
              <Row
                key={name}
                label={name}
                value={fit[reason]?.[0] ?? reason}
                tone={fit[reason]?.[1] ?? "ink"}
              />
            ))}
            <Note>Rough guide for one person at a time.</Note>
          </Card>
          <Note>
            {[
              last.place ? "Measurement Lab server in " + last.place : last.url,
              last.kind,
              ago(last.time),
              Math.round(last.speed!.bytes / 1e6) + " MB used",
            ].join(" · ")}
          </Note>
        </>
      )}
      <Heading>Compare</Heading>
      <Card flush gap={0}>
        <Item
          icon="globe"
          title="Open speedtest.net"
          detail="Ookla's own test, in your browser. Its result stays there."
          onPress={() =>
            void Linking.openURL("https://www.speedtest.net").catch(app.fail)
          }
        />
        <Item
          icon="room"
          title="Compare rooms"
          detail="Find where your Wi-Fi is weak"
          onPress={() => app.open("rooms")}
        />
        <Item
          icon="clock"
          title="Watch for dropouts"
          detail="Record each cut and whose side it was on"
          onPress={() => app.open("monitor")}
          last
        />
      </Card>
      <Note>
        {ownReady
          ? "Tests run against your own server at " + app.pref.url + "."
          : "Tests run on Measurement Lab, a free and open research platform. It publishes each result with your public IP address."}
      </Note>
      {!ownReady && (
        <Button
          label="Measurement Lab privacy policy"
          onPress={() =>
            void Linking.openURL(
              "https://www.measurementlab.net/privacy/",
            ).catch(app.fail)
          }
        />
      )}
    </>
  );
}
