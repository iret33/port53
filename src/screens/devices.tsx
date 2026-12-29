import React, { useMemo, useState } from "react";
import { Linking, Platform, View } from "react-native";
import { useApp } from "../app";
import { cameraSigns, kindName, serviceTypes, type Kind } from "../classify";
import {
  homeId,
  randomized,
  remember,
  scan,
  type Device,
  type Home,
  type Known,
  type Plan,
} from "../lan";
import { known as portInfo, portName } from "../ports";
import { report } from "../storage";
import type { IconName } from "../ui/icons";
import {
  ago,
  Banner,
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
import { native } from "../native";
const icons: Record<Kind, IconName> = {
  router: "router",
  phone: "phone",
  tablet: "tablet",
  computer: "computer",
  tv: "tv",
  speaker: "speaker",
  printer: "printer",
  camera: "camera",
  storage: "storage",
  console: "console",
  light: "light",
  home: "plug",
  watch: "watch",
  server: "server",
  unknown: "question",
};
const title = (d: { label?: string; name: string; kind: Kind }) =>
  d.label || d.name || kindName[d.kind];
type Found = {
  home: string;
  plan: Plan;
  devices: Device[];
  fresh: string[];
  away: string[];
  hardware: boolean;
};
// Kept outside the component so the list survives switching tabs.
let last: Found | null = null;
let vendors: ((mac: string) => string) | undefined;
/** The maker list is large, so it loads on the first scan, not at launch. */
const vendor = (mac: string) => {
  vendors ??= (require("../oui") as typeof import("../oui")).vendor;
  return vendors(mac);
};
export function deviceCsv(devices: Known[]) {
  // A leading = + - @ would run as a formula in a spreadsheet.
  const cell = (v: string) =>
    '"' + v.replace(/^[=+\-@\t]/, "'$&").replace(/"/g, '""') + '"';
  return [
    "name,type,address,hardware_address,first_seen_UTC,last_seen_UTC,trusted",
    ...devices.map((d) =>
      [
        cell(title(d)),
        cell(kindName[d.kind]),
        cell(d.ip),
        cell(d.mac ?? ""),
        new Date(d.first).toISOString(),
        new Date(d.last).toISOString(),
        d.trusted,
      ].join(","),
    ),
  ].join("\n");
}
export function DevicesScreen() {
  const app = useApp();
  const [found, setFound] = useState<Found | null>(last);
  const [live, setLive] = useState<Device[] | null>(null);
  const [filter, setFilter] = useState(0);
  const [picked, pick] = useState<string | null>(null);
  const [naming, setNaming] = useState(false);
  const home: Home | undefined = found
    ? app.pref.homes.find((h) => h.id === found.home)
    : [...app.pref.homes].sort((a, b) => b.scanned - a.scanned)[0];
  const start = () =>
    void app
      .work(
        "Checking permission",
        async (signal, engine) => {
          setLive([]);
          const r = await scan(
            engine,
            signal,
            (devices, stage) => {
              if (signal.aborted) return;
              setLive(devices);
              app.note(stage.label, stage.done);
            },
            {
              vendor,
              tablet:
                Platform.OS === "ios" &&
                (Platform as { isPad?: boolean }).isPad,
            },
          );
          const id = homeId(r.plan, r.devices);
          let next!: Found;
          app.save((now) => {
            const old = now.homes.find((h) => h.id === id);
            const m = remember(old, id, r.devices, Date.now());
            next = { home: id, ...r, fresh: m.fresh, away: m.away };
            return {
              homes: [m.home, ...now.homes.filter((h) => h.id !== id)].slice(
                0,
                12,
              ),
            };
          });
          last = next;
          setFound(next);
          setFilter(next.fresh.length ? 1 : 0);
        },
        { awake: true },
      )
      .finally(() => setLive(null));
  const recordOf = (d: Device) => home?.devices.find((k) => k.key === d.key);
  const edit = (key: string, p: Partial<Known> | null) =>
    home &&
    app.save((now) => ({
      homes: now.homes.map((h) =>
        h.id !== home.id
          ? h
          : {
              ...h,
              devices: h.devices.flatMap((d) =>
                d.key !== key ? [d] : p ? [{ ...d, ...p }] : [],
              ),
            },
      ),
    }));
  const devices = live ?? found?.devices ?? [];
  const offline = (home?.devices ?? []).filter(
    (k) => !devices.some((d) => d.key === k.key),
  );
  const fresh = found?.fresh ?? [];
  const shown =
    filter === 1 && !live
      ? devices.filter((d) => fresh.includes(d.key))
      : filter === 2 && !live
        ? []
        : devices;
  const safety = useMemo(() => {
    if (!found) return null;
    const risks = found.devices.flatMap((d) =>
      d.self
        ? []
        : d.ports.flatMap((p) =>
            portInfo[p]?.risk ? [{ d, port: p, risk: portInfo[p].risk! }] : [],
          ),
    );
    const cameras = found.devices.flatMap((d) => {
      const signs = d.self ? [] : cameraSigns(d.kind, d);
      return signs.length ? [{ d, signs }] : [];
    });
    return { risks, cameras };
  }, [found]);
  const denied = app.message.startsWith("Local network access");
  const detail = devices.find((d) => d.key === picked);
  const absent = offline.find((d) => d.key === picked);
  return (
    <>
      {live && app.job ? (
        <Working label={app.job.name} share={app.job.share} onStop={app.stop} />
      ) : (
        <Button
          kind="main"
          icon="search"
          label={found ? "Scan again" : "Scan this network"}
          onPress={start}
        />
      )}
      {denied && (
        <Button
          label="Open iPhone Settings"
          icon="gear"
          onPress={() => void Linking.openSettings()}
        />
      )}
      {!live && !found && (
        <Card>
          <T bold>See everything on your Wi-Fi</T>
          <Note>
            port53 finds phones, TVs, cameras, printers and smart devices, tells
            you what each one is, and marks newcomers from then on. Scan as
            often as you like. Everything stays on this phone.
          </Note>
          <Note>
            iOS asks for local network access the first time. Only scan networks
            that you run or may check.
          </Note>
        </Card>
      )}
      {!live && found && (
        <>
          <Card>
            <Row label="Network" value={home?.name || found.plan.network} />
            <Row
              label="Found now"
              value={
                found.devices.length +
                (found.devices.length === 1 ? " device" : " devices")
              }
            />
            {fresh.length > 0 && (
              <Row
                label="New since last scan"
                value={fresh.length}
                tone="warn"
              />
            )}
            {naming ? (
              <Field
                label="Name this network"
                value={home?.name ?? ""}
                max={40}
                onChange={(name) =>
                  home &&
                  app.save((now) => ({
                    homes: now.homes.map((h) =>
                      h.id === home.id ? { ...h, name } : h,
                    ),
                  }))
                }
                onSubmit={() => setNaming(false)}
              />
            ) : (
              <Button
                label="Name this network"
                onPress={() => setNaming(true)}
              />
            )}
          </Card>
          {!found.plan.whole && (
            <Banner tone="accent" title="Only the nearest part was scanned">
              {"This network has room for more than a thousand addresses, so port53 checked the 254 around this phone. It is " +
                found.plan.network +
                "."}
            </Banner>
          )}
        </>
      )}
      {!live && home && (
        <Chips
          names={[
            "Here now" + (found ? " " + devices.length : ""),
            "New " + fresh.length,
            "Away " + offline.length,
          ]}
          current={filter}
          onChange={setFilter}
        />
      )}
      {shown.length > 0 && (
        <Card flush gap={0}>
          {shown.map((d, i) => {
            const k = recordOf(d);
            return (
              <Item
                key={d.ip}
                icon={icons[d.kind]}
                tint={fresh.includes(d.key) ? "warn" : "accent"}
                title={title({ ...d, label: k?.label })}
                detail={[
                  d.ip,
                  d.vendor ?? (d.name || k?.label ? kindName[d.kind] : d.why),
                ].join(" · ")}
                badge={
                  fresh.includes(d.key)
                    ? "New"
                    : k?.trusted
                      ? "Trusted"
                      : undefined
                }
                badgeTone={fresh.includes(d.key) ? "warn" : "good"}
                trailing={d.ms == null ? undefined : ms(d.ms)}
                onPress={live ? undefined : () => pick(d.key)}
                last={i === shown.length - 1}
              />
            );
          })}
        </Card>
      )}
      {!live && filter === 1 && !fresh.length && found && (
        <Note>Nothing new since the last scan of this network.</Note>
      )}
      {!live && filter === 2 && (
        <Card flush gap={0}>
          {offline.map((d, i) => (
            <Item
              key={d.key}
              icon={icons[d.kind]}
              tint="sub"
              title={title(d)}
              detail={"Last seen " + ago(d.last) + " at " + d.ip}
              onPress={() => pick(d.key)}
              last={i === offline.length - 1}
            />
          ))}
          {!offline.length && (
            <Item
              title="Nobody is missing"
              detail="Devices you saw before and that don't answer now show here."
              last
            />
          )}
        </Card>
      )}
      {!live && safety && (
        <>
          <Heading>Safety check</Heading>
          {!safety.risks.length && !safety.cameras.length ? (
            <Banner tone="good" title="Nothing risky stood out">
              port53 looked at 25 well-known ports on each device. This is a
              first look, not a full security test.
            </Banner>
          ) : (
            <Card flush gap={0}>
              {safety.cameras.map(({ d, signs }) => (
                <Item
                  key={"c" + d.ip}
                  icon="camera"
                  tint="warn"
                  title={
                    "Possible camera: " +
                    title({ ...d, label: recordOf(d)?.label })
                  }
                  detail={signs.join(". ") + "."}
                  onPress={() => pick(d.key)}
                />
              ))}
              {safety.risks.map(({ d, port, risk }) => (
                <Item
                  key={d.ip + port}
                  icon="alert"
                  tint="warn"
                  title={portInfo[port].name}
                  detail={
                    title({ ...d, label: recordOf(d)?.label }) + " · " + risk
                  }
                  onPress={() => pick(d.key)}
                />
              ))}
            </Card>
          )}
          <Note>
            A hidden camera can be switched off, on another network or recording
            to a card, and none of those show here.
          </Note>
        </>
      )}
      {!live && home && home.devices.length > 0 && (
        <Button
          icon="share"
          label="Share device list"
          onPress={() =>
            void report(deviceCsv(home.devices), false).catch(app.fail)
          }
        />
      )}
      {!live && found && !found.hardware && (
        <Note>
          This build can't read hardware addresses, so a device that changes
          both its name and its address looks new.
        </Note>
      )}
      {(detail || absent) && (
        <DeviceSheet
          device={detail}
          known={detail ? recordOf(detail) : absent}
          onEdit={(p) => {
            const key = (detail ?? absent)!.key;
            edit(key, p);
            if (!p) pick(null);
          }}
          onClose={() => pick(null)}
        />
      )}
    </>
  );
}
function DeviceSheet({
  device: d,
  known: k,
  onEdit,
  onClose,
}: {
  device?: Device;
  known?: Known;
  onEdit: (p: Partial<Known> | null) => void;
  onClose: () => void;
}) {
  const app = useApp();
  const base = (d ?? k)!;
  const mac = d?.mac ?? k?.mac;
  const use = (tool: "ping" | "ports" | "wake") => {
    onClose();
    // iOS shows one sheet at a time, so the next waits for this one to leave.
    setTimeout(
      () => app.open(tool, tool === "wake" ? base.ip + " " + mac : base.ip),
      450,
    );
  };
  return (
    <Sheet title={title({ ...base, label: k?.label })} onClose={onClose}>
      <Card>
        <Row label="Looks like" value={kindName[base.kind]} />
        {d && <Row label="Because" value={d.why} />}
        <Row label="Address" value={base.ip} />
        {d?.ms != null && <Row label="Answers in" value={ms(d.ms)} />}
        {mac && (
          <Row
            label="Hardware address"
            value={mac + (randomized(mac) ? " (private)" : "")}
          />
        )}
        {d?.vendor && <Row label="Maker" value={d.vendor} />}
        {k && (
          <Row label="First seen" value={new Date(k.first).toLocaleString()} />
        )}
        {k && (
          <Row label="Last seen" value={new Date(k.last).toLocaleString()} />
        )}
      </Card>
      {k && (
        <Card>
          <Field
            label="Your name for it"
            value={k.label}
            placeholder={k.name || "Living room TV"}
            max={48}
            onChange={(label) => onEdit({ label })}
          />
          <Button
            icon={k.trusted ? "check" : undefined}
            label={k.trusted ? "Trusted. Tap to undo" : "Mark as trusted"}
            onPress={() => onEdit({ trusted: !k.trusted })}
          />
        </Card>
      )}
      {d && !d.self && (
        <View style={{ gap: 10 }}>
          <Button icon="pulse" label="Ping it" onPress={() => use("ping")} />
          <Button
            icon="door"
            label="Check its ports"
            onPress={() => use("ports")}
          />
        </View>
      )}
      {mac && !d?.self && (
        <Button icon="power" label="Wake it up" onPress={() => use("wake")} />
      )}
      {d && d.ports.length > 0 && (
        <>
          <Heading>Open ports</Heading>
          <Card>
            {d.ports.map((p) => (
              <View key={p} style={{ gap: 3 }}>
                <Row
                  label={portName(p)}
                  value={p}
                  tone={portInfo[p]?.risk ? "warn" : "ink"}
                />
                {portInfo[p]?.risk && <Note>{portInfo[p].risk}</Note>}
              </View>
            ))}
          </Card>
        </>
      )}
      {d && d.services.length > 0 && (
        <>
          <Heading>Services it offers</Heading>
          <Card>
            {d.services.map((s, i) => (
              <Row
                key={i}
                label={serviceTypes[s.type.replace(/\.$/, "")] ?? s.type}
                value={s.name}
              />
            ))}
          </Card>
        </>
      )}
      {d && (d.names.length > 0 || d.text.length > 0) && (
        <>
          <Heading>What it says about itself</Heading>
          <Card gap={6}>
            {[...new Set([...d.names, ...d.text])].map((line) => (
              <Note key={line}>{line}</Note>
            ))}
            <T size="tiny" tone="sub">
              A device can claim to be anything.
            </T>
          </Card>
        </>
      )}
      {k && !d?.self && (
        <Button
          kind="danger"
          label="Forget this device"
          onPress={() => onEdit(null)}
        />
      )}
      {mac && native && (
        <Button
          icon="copy"
          label="Copy hardware address"
          onPress={() => void native!.copy(mac)}
        />
      )}
    </Sheet>
  );
}
