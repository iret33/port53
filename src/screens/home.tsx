import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { useApp } from "../app";
import { stats, type Result } from "../core";
import {
  blank,
  diagnose,
  type Diagnosis,
  type Link,
  type Step,
} from "../diagnose";
import { Icon, type IconName } from "../ui/icons";
import {
  ago,
  Banner,
  Button,
  Card,
  Heading,
  Item,
  ms,
  rate,
  T,
  Working,
} from "../ui/kit";
import { useTheme, type Tone } from "../ui/theme";
const nodes: Record<Link, { icon: IconName; name: string }> = {
  device: { icon: "phone", name: "You" },
  router: { icon: "router", name: "Router" },
  internet: { icon: "globe", name: "Internet" },
  dns: { icon: "book", name: "DNS" },
  web: { icon: "lock", name: "Websites" },
};
const tones: Record<Step["state"], Tone> = {
  waiting: "sub",
  running: "accent",
  good: "good",
  slow: "warn",
  bad: "bad",
  unknown: "sub",
};
const words: Record<Step["state"], string> = {
  waiting: "not checked",
  running: "checking",
  good: "good",
  slow: "slow",
  bad: "failed",
  unknown: "unknown",
};
/** The way out, drawn as the links it really has. */
export function Chain({ steps }: { steps: Step[] }) {
  const t = useTheme();
  return (
    <View style={{ gap: 0 }}>
      {steps.map((s, i) => {
        const color = t[tones[s.state]];
        return (
          <View
            key={s.link}
            accessible
            accessibilityLabel={
              nodes[s.link].name +
              ", " +
              words[s.state] +
              ", " +
              s.value +
              ", " +
              s.detail
            }
            style={{ flexDirection: "row", gap: 14, minHeight: 56 }}
          >
            <View style={{ alignItems: "center", width: 40 }}>
              <View
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  borderWidth: 2,
                  borderColor: color,
                  alignItems: "center",
                  justifyContent: "center",
                  opacity: s.state === "waiting" ? 0.55 : 1,
                }}
              >
                <Icon name={nodes[s.link].icon} size={20} color={color} />
              </View>
              {i < steps.length - 1 && (
                <View
                  style={{
                    width: 2,
                    flex: 1,
                    minHeight: 12,
                    backgroundColor:
                      steps[i + 1].state === "waiting"
                        ? t.line
                        : t[tones[steps[i + 1].state]],
                  }}
                />
              )}
            </View>
            <View
              style={{
                flex: 1,
                flexDirection: t.tall ? "column" : "row",
                justifyContent: "space-between",
                gap: t.tall ? 0 : 10,
                paddingTop: 8,
                paddingBottom: 12,
              }}
            >
              <View style={{ flexShrink: 1 }}>
                <T bold>{nodes[s.link].name}</T>
                {!!s.detail && (
                  <T size="small" tone="sub">
                    {s.detail}
                  </T>
                )}
              </View>
              {!!s.value && (
                <View style={{ flexShrink: 0 }}>
                  <T bold mono tone={tones[s.state]}>
                    {s.value}
                  </T>
                </View>
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}
export function resultLine(r: Result) {
  return r.speed
    ? rate(r.speed.down) + " down · " + rate(r.speed.up) + " up Mbps"
    : r.verdict
      ? r.verdict
      : ms(stats(r.samples).latency);
}
export const resultIcon = (r: Result): IconName =>
  r.speed ? "speed" : r.monitor ? "clock" : r.room ? "room" : "pulse";
/** The last check outlives the screen, so a tab change does not wipe it. */
const kept: { steps: Step[] | null; result: Diagnosis | null } = {
  steps: null,
  result: null,
};
export function HomeScreen() {
  const app = useApp(),
    t = useTheme();
  const [steps, showSteps] = useState<Step[]>(() => kept.steps ?? blank());
  const [result, showResult] = useState<Diagnosis | null>(() => kept.result);
  const setSteps = (s: Step[]) => showSteps((kept.steps = s));
  const setResult = (d: Diagnosis | null) => showResult((kept.result = d));
  const [mine, setMine] = useState(false);
  const site = new URL(app.pref.url).hostname;
  const start = () =>
    void app
      .work("Following your connection outward", async (signal, engine) => {
        setMine(true);
        setResult(null);
        setSteps(blank());
        const d = await diagnose(engine, site, signal, (s) => {
          if (!signal.aborted) setSteps(s);
        });
        setSteps(d.steps);
        setResult(d);
        app.record({
          time: Date.now(),
          kind: app.kind,
          url: app.pref.url,
          room: "",
          samples: d.samples,
          probe: "internet",
          provider: app.pref.provider,
          verdict: d.verdict.title,
        });
      })
      .finally(() => setMine(false));
  const home = [...app.pref.homes].sort((a, b) => b.scanned - a.scanned)[0];
  const speed = app.rows.find((r) => r.speed);
  const tile = (
    icon: IconName,
    title: string,
    value: string,
    go: () => void,
  ) => (
    <Pressable
      key={title}
      accessibilityRole="button"
      accessibilityLabel={title + ", " + value}
      onPress={go}
      style={({ pressed }) => ({
        flexGrow: 1,
        flexBasis: t.tall ? "100%" : "46%",
        opacity: pressed ? 0.65 : 1,
      })}
    >
      <Card gap={6}>
        <Icon name={icon} size={24} color={t.accent} />
        <T bold>{title}</T>
        <T size="small" tone="sub">
          {value}
        </T>
      </Card>
    </Pressable>
  );
  return (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Icon
          name={app.kind === "Mobile data" ? "cell" : "wifi"}
          size={19}
          color={app.online === false ? t.bad : t.good}
        />
        <T size="small" tone="sub">
          {app.online === false
            ? "Not connected"
            : app.kind === "Connection"
              ? "Connected"
              : "Connected by " + app.kind}
        </T>
      </View>
      {result && (
        <Banner
          tone={
            result.verdict.tone === "good"
              ? "good"
              : result.verdict.tone === "slow"
                ? "warn"
                : "bad"
          }
          title={result.verdict.title}
        >
          {result.verdict.detail}
        </Banner>
      )}
      {mine && app.job ? (
        <Working label={app.job.name} onStop={app.stop} />
      ) : (
        <Button
          kind="main"
          icon="pulse"
          label={result ? "Check again" : "Check my connection"}
          onPress={start}
        />
      )}
      <Card>
        <Chain steps={steps} />
        {result && (
          <T size="tiny" tone="sub">
            Each step only shows what answered this phone just now. One silent
            address is not proof of an outage.
          </T>
        )}
      </Card>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        {tile(
          "devices",
          "Devices",
          home
            ? home.devices.length + " known · " + ago(home.scanned)
            : "See who is around you",
          () => app.go(1),
        )}
        {tile(
          "speed",
          "Speed",
          speed
            ? rate(speed.speed!.down) + " Mbps · " + ago(speed.time)
            : "Test your line",
          () => app.go(2),
        )}
        {tile("dns", "DNS", "Find the fastest, block ads", () => app.go(3))}
        {tile("list", "Services", "Is it down, or just you?", () =>
          app.open("services"),
        )}
      </View>
      {app.rows.length > 0 && (
        <>
          <Heading>Recent</Heading>
          <Card flush gap={0}>
            {app.rows.slice(0, 3).map((r) => (
              <Item
                key={r.time}
                icon={resultIcon(r)}
                title={resultLine(r)}
                detail={[r.kind, r.room, ago(r.time)]
                  .filter(Boolean)
                  .join(" · ")}
              />
            ))}
            <Item
              title="All history and reports"
              onPress={() => app.open("history")}
              last
            />
          </Card>
        </>
      )}
    </>
  );
}
