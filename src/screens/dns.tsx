import React, { useEffect, useState } from "react";
import { Switch, View } from "react-native";
import { useApp } from "../app";
import {
  adCheck,
  benchmark,
  integrity,
  resolvers,
  whoAnswers,
  type Finding,
  type Resolver,
  type Score,
} from "../dns";
import type { DnsState } from "../engine";
import { halt } from "../engine";
import { native } from "../native";
import {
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
  Row,
  Sheet,
  T,
  Working,
} from "../ui/kit";
import { useTheme } from "../ui/theme";
type Who = { address: string; name: string } | null;
// Results stay while the app is open. They depend on the current network.
const kept: {
  scores?: Score[];
  encrypted?: boolean;
  ads?: { blocked: number; judged: number };
  findings?: Finding[];
  who?: Who;
} = {};
const top = resolvers.filter((r) => r.blocks !== "family");
export function DnsScreen() {
  const app = useApp(),
    t = useTheme();
  const [part, setPart] = useState(0);
  const [scores, setScores] = useState(kept.scores);
  const [encrypted, setEncrypted] = useState(false);
  const [ads, setAds] = useState(kept.ads);
  const [findings, setFindings] = useState(kept.findings);
  const [who, setWho] = useState<Who | undefined>(kept.who);
  const [mine, setMine] = useState(false);
  const [chosen, choose] = useState<Resolver | null>(null);
  const [custom, setCustom] = useState("");
  const [state, setState] = useState<DnsState | null>(null);
  const status = () =>
    void native
      ?.dnsStatus()
      .then(setState)
      .catch(() => {});
  useEffect(status, []);
  const go = (name: string, body: Parameters<typeof app.work>[1]) =>
    void app
      .work(name, async (s, e) => {
        setMine(true);
        await body(s, e);
      })
      .finally(() => setMine(false));
  const compare = () =>
    go("Asking each DNS the same questions", async (signal, engine) => {
      setScores(undefined);
      const result = await benchmark(
        engine,
        top,
        encrypted,
        signal,
        (list, done) => {
          app.note("Asking each DNS the same questions", done);
          setScores(list);
        },
      );
      kept.scores = result;
      kept.encrypted = encrypted;
      setScores(result);
    });
  const checkAds = () =>
    go("Looking up ten ad networks", async (signal, engine) => {
      const r = await adCheck(engine, signal);
      kept.ads = r;
      setAds(r);
    });
  const inspect = () =>
    go("Looking for tampering", async (signal, engine) => {
      const list = await integrity(engine, signal);
      const w = await whoAnswers(engine);
      halt(signal);
      kept.findings = list;
      kept.who = w;
      setFindings(list);
      setWho(w);
    });
  const worst = Math.max(1, ...(scores ?? []).map((s) => s.cached ?? 0));
  const best = !mine && scores?.[0]?.total != null ? scores[0] : null;
  const named = (id: string) => resolvers.find((r) => r.id === id)!;
  const working = mine && app.job && (
    <Working label={app.job.name} share={app.job.share} onStop={app.stop} />
  );
  return (
    <>
      <Chips
        names={["Fastest", "Block ads", "Check"]}
        current={part}
        onChange={setPart}
      />
      {state?.enabled && (
        <Banner tone="good" title="port53's DNS is on">
          {"This device uses " +
            state.url +
            ". Turn it off here or in Settings."}
        </Banner>
      )}
      {state?.installed && (
        <Button
          kind="danger"
          label="Remove port53's DNS"
          onPress={() => void native?.dnsRemove().then(status).catch(app.fail)}
        />
      )}
      {part === 0 && (
        <>
          {working || (
            <Button
              kind="main"
              icon="speed"
              label={scores ? "Compare again" : "Compare DNS"}
              onPress={compare}
            />
          )}
          <Card>
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: 12 }}
            >
              <View style={{ flex: 1 }}>
                <T bold>Encrypted</T>
                <Note>Compare them the private way, over HTTPS.</Note>
              </View>
              <Switch
                accessibilityLabel="Compare encrypted DNS"
                value={encrypted}
                disabled={mine}
                onValueChange={setEncrypted}
                trackColor={{ true: t.fill }}
              />
            </View>
          </Card>
          {best && (
            <Banner
              tone="good"
              title={named(best.id).name + " is fastest for you right now"}
            >
              {scores![1]?.total != null &&
              Math.abs((scores![1].cached ?? 0) - (best.cached ?? 0)) < 5
                ? "The top ones are within 5 ms, which you won't feel. Choose by what they block."
                : "Run it again at another time of day before you switch."}
            </Banner>
          )}
          <Card flush gap={0}>
            {(
              scores ??
              top.map((r) => ({ id: r.id, lost: 0, asked: 0 }) as Score)
            ).map((s, i, all) => {
              const r = named(s.id);
              return (
                <View key={s.id}>
                  <Item
                    title={r.name}
                    detail={r.v4[0] + " · " + r.note}
                    badge={
                      !mine && i === 0 && s.total != null
                        ? "Fastest"
                        : undefined
                    }
                    badgeTone="good"
                    trailing={
                      s.asked
                        ? s.cached == null
                          ? "No answer"
                          : ms(s.cached)
                        : undefined
                    }
                    onPress={mine ? undefined : () => choose(r)}
                    last
                  />
                  {s.cached != null && (
                    <View
                      style={{
                        paddingHorizontal: 15,
                        paddingBottom: 12,
                        gap: 6,
                      }}
                    >
                      <Bar
                        share={s.cached / worst}
                        tone={i === 0 ? "good" : "accent"}
                      />
                      <T size="tiny" tone="sub">
                        {"New names " +
                          ms(s.fresh) +
                          (s.lost
                            ? " · " + s.lost + " of " + s.asked + " unanswered"
                            : "")}
                      </T>
                    </View>
                  )}
                  {i < all.length - 1 && (
                    <View style={{ height: 1, backgroundColor: t.line }} />
                  )}
                </View>
              );
            })}
          </Card>
          <Note>
            {(kept.encrypted ? "Encrypted. " : "") +
              "Times are the middle of eight everyday names. “New names” are made up, so the DNS has to go and ask. Ranking weighs everyday names three to one and punishes missing answers."}
          </Note>
        </>
      )}
      {part === 1 && (
        <>
          {working || (
            <Button
              kind="main"
              icon="dns"
              label="Are ads blocked now?"
              onPress={checkAds}
            />
          )}
          {ads && !mine && (
            <Banner
              tone={
                ads.judged && ads.blocked / ads.judged > 0.6 ? "good" : "warn"
              }
              title={
                ads.judged
                  ? ads.blocked + " of " + ads.judged + " ad networks blocked"
                  : "Couldn't tell on this network"
              }
            >
              {ads.judged
                ? "These are lookups this phone just made with the DNS it uses now."
                : "Outside DNS is unreachable here, so there is nothing to compare with."}
            </Banner>
          )}
          <Heading>Pick a blocker</Heading>
          <Card flush gap={0}>
            {resolvers
              .filter((r) => r.blocks === "ads" || r.blocks === "family")
              .map((r, i, all) => (
                <Item
                  key={r.id}
                  icon={r.blocks === "family" ? "lock" : "dns"}
                  title={r.name}
                  detail={r.note}
                  onPress={() => choose(r)}
                  last={i === all.length - 1}
                />
              ))}
          </Card>
          <Card>
            <Field
              label="Your own blocker (Pi-hole, AdGuard Home and others)"
              placeholder="192.168.1.2 or https://dns.example.com/dns-query"
              value={custom}
              onChange={setCustom}
            />
            <Button
              label="Use this one"
              disabled={!custom.trim()}
              onPress={() => {
                const v = custom.trim();
                const address = /^(\d{1,3}\.){3}\d{1,3}$/.test(v);
                if (!address && !/^https:\/\/[^\s/]+\/\S+$/.test(v))
                  return app.fail(
                    "Enter an address like 192.168.1.2 or a link that starts with https://.",
                  );
                choose({
                  id: "custom",
                  name: "Your blocker",
                  v4: address ? [v] : [],
                  doh: address ? "" : v,
                  blocks: "ads",
                  note: "Set up by you",
                });
              }}
            />
          </Card>
          <Note>
            Blocking by DNS stops ads and trackers in most apps and websites. It
            can't remove ads that come from the same place as the content, such
            as those in YouTube or Instagram. Whoever runs the DNS sees the
            names you look up.
          </Note>
        </>
      )}
      {part === 2 && (
        <>
          {working || (
            <Button
              kind="main"
              icon="search"
              label="Check for tampering"
              onPress={inspect}
            />
          )}
          {!findings && !mine && (
            <Card>
              <T bold>Is your DNS telling the truth?</T>
              <Note>
                Some routers and providers answer DNS requests themselves,
                whatever you typed into Settings, or send missing sites to their
                own page. This check finds that out.
              </Note>
            </Card>
          )}
          {!mine &&
            findings?.map((f) => (
              <Banner
                key={f.title}
                tone={f.ok === null ? "accent" : f.ok ? "good" : "bad"}
                title={f.title}
              >
                {f.detail}
              </Banner>
            ))}
          {!mine && who !== undefined && findings && (
            <Card>
              <T bold>Who looks names up for you</T>
              {who ? (
                <>
                  <Row label="Address" value={who.address} />
                  {!!who.name && <Row label="Belongs to" value={who.name} />}
                </>
              ) : (
                <Note>The network didn't say.</Note>
              )}
            </Card>
          )}
          <Button
            icon="book"
            label="Look up a domain's records"
            onPress={() => app.open("records")}
          />
        </>
      )}
      {chosen && (
        <SetupSheet
          resolver={chosen}
          ready={!!state?.available}
          onClose={() => {
            choose(null);
            status();
          }}
        />
      )}
    </>
  );
}
function SetupSheet({
  resolver: r,
  ready,
  onClose,
}: {
  resolver: Resolver;
  ready: boolean;
  onClose: () => void;
}) {
  const app = useApp();
  const [done, setDone] = useState(false),
    [copied, setCopied] = useState("");
  const copy = (v: string) =>
    void native
      ?.copy(v)
      .then(() => setCopied(v))
      .catch(app.fail);
  return (
    <Sheet title={r.name} onClose={onClose}>
      <Note>{r.note}</Note>
      {!!app.message && (
        <Banner tone={app.trouble ? "warn" : "good"} title={app.message} />
      )}
      {ready && !!r.doh && (
        <Card>
          <T bold>Everywhere on this device, encrypted</T>
          <Note>
            Works on every Wi-Fi network and on mobile data. port53 saves the
            setting, and you switch it on.
          </Note>
          <Button
            kind="main"
            label="Set it up"
            onPress={() =>
              void native
                ?.dnsApply(r.name, r.doh, r.v4)
                .then(() => setDone(true))
                .catch(app.fail)
            }
          />
          {done && (
            <Banner tone="good" title="Saved. One step left">
              Open Settings, then General, VPN & Device Management, DNS, and
              choose port53.
            </Banner>
          )}
        </Card>
      )}
      {r.v4.length > 0 ? (
        <Card>
          <T bold>
            {ready ? "Or only on this Wi-Fi" : "On this Wi-Fi network"}
          </T>
          {[
            "Open Settings, then Wi-Fi.",
            "Tap the ⓘ beside your network.",
            "Tap Configure DNS, then Manual.",
            "Delete the servers listed there.",
            "Add " + r.v4.join(" and ") + ", then Save.",
          ].map((step, i) => (
            <View key={i} style={{ flexDirection: "row", gap: 10 }}>
              <T bold tone="accent">
                {i + 1}
              </T>
              <View style={{ flex: 1 }}>
                <T>{step}</T>
              </View>
            </View>
          ))}
          {r.v4.map((v) => (
            <Button
              key={v}
              icon={copied === v ? "check" : "copy"}
              label={(copied === v ? "Copied " : "Copy ") + v}
              onPress={() => copy(v)}
            />
          ))}
          <Note>
            To undo it, go back to the same place and choose Automatic. On
            mobile data the phone keeps using your provider's DNS.
          </Note>
        </Card>
      ) : (
        !ready && (
          <Card>
            <Note>
              This build can't set an encrypted address for the whole device.
              Enter your blocker's plain IP address instead.
            </Note>
          </Card>
        )
      )}
      <Card>
        <T bold>For the whole home</T>
        <Note>
          Put the same addresses in your router's DNS settings and every device
          follows, TVs included.
        </Note>
      </Card>
    </Sheet>
  );
}
