import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Alert, AppState, Platform } from "react-native";
import { useNetworkState } from "expo-network";
import * as Haptics from "expo-haptics";
import { discoveryError, type Result } from "./core";
import type { Home } from "./lan";
import { native, need, sample, type Native } from "./native";
import { storage } from "./storage";
export const web = Platform.OS === "web";
export type Pref = {
  url: string;
  rooms: string[];
  provider: string;
  homes: Home[];
  /** The person agreed that Measurement Lab publishes their speed tests. */
  consent: boolean;
  /** Use the person's own port53 server for speed tests. */
  own: boolean;
  services: { name: string; host: string }[];
};
export const defaults: Pref = {
  url: "https://www.apple.com",
  rooms: [],
  provider: "",
  homes: [],
  consent: false,
  own: false,
  services: [],
};
export type Tool =
  | "ping"
  | "services"
  | "route"
  | "ports"
  | "records"
  | "whois"
  | "website"
  | "monitor"
  | "rooms"
  | "address"
  | "subnet"
  | "qr"
  | "wake"
  | "history"
  | "settings";
export type Job = { name: string; share?: number };
type App = {
  pref: Pref;
  save(p: Partial<Pref> | ((now: Pref) => Partial<Pref>)): boolean;
  rows: Result[];
  record(r: Result): void;
  forget(time?: number): void;
  job: Job | null;
  note(name: string, share?: number): void;
  /** Runs one foreground job at a time. Leaving the app stops it. */
  work(
    name: string,
    job: (signal: AbortSignal, engine: Native) => Promise<void>,
    options?: { steady?: boolean; awake?: boolean },
  ): Promise<void>;
  stop(): void;
  message: string;
  /** True when the message reports trouble, not good news. */
  trouble: boolean;
  say(text: string): void;
  fail(e: unknown): void;
  kind: string;
  online: boolean | undefined;
  tool: { name: Tool; host?: string } | null;
  open(name: Tool, host?: string): void;
  close(): void;
  tab: number;
  go(tab: number): void;
};
const Context = createContext<App | null>(null);
export function useApp() {
  const value = useContext(Context);
  if (!value) throw Error("Missing app context");
  return value;
}
export function ask(
  title: string,
  detail: string,
  action: () => void,
  yes = "Continue",
) {
  if (web) {
    // The sample preview runs in frames that refuse dialogs.
    if (sample || window.confirm(title + "\n\n" + detail)) action();
  } else
    Alert.alert(title, detail, [
      { text: "Cancel", style: "cancel" },
      { text: yes, onPress: action },
    ]);
}
const kinds: Record<string, string> = {
  WIFI: "Wi-Fi",
  CELLULAR: "Mobile data",
  ETHERNET: "Ethernet",
  NONE: "Offline",
  VPN: "VPN",
};
export function AppProvider({ children }: { children: React.ReactNode }) {
  const [db] = useState(() => {
    try {
      const value = storage();
      value.settings();
      value.all();
      return value;
    } catch {
      return null;
    }
  });
  const [pref, setPref] = useState<Pref>(() => ({
    ...defaults,
    ...db?.settings(),
  }));
  const [rows, setRows] = useState<Result[]>(() => db?.all() ?? []);
  const [job, setJob] = useState<Job | null>(null);
  const [message, setMessage] = useState(
    db ? "" : "Storage is unavailable. Results won't be kept.",
  );
  const [trouble, setTrouble] = useState(!db);
  const [tool, setTool] = useState<App["tool"]>(null);
  const [tab, setTab] = useState(0);
  const latest = useRef(pref),
    active = useRef<AbortController | null>(null),
    steady = useRef(false),
    // Set while a tool's sheet is open, so closing it stops only its own check.
    sheet = useRef(false),
    fromSheet = useRef(false);
  const network = useNetworkState(),
    type = String(network.type ?? "UNKNOWN"),
    kind = kinds[type] ?? "Connection";

  const say = useCallback((text: string) => {
    setTrouble(false);
    setMessage(text);
  }, []);
  const warn = useCallback((text: string) => {
    setTrouble(true);
    setMessage(text);
  }, []);
  const fail = useCallback(
    (e: unknown) =>
      warn(discoveryError(e instanceof Error ? e.message : String(e))),
    [warn],
  );
  const stop = useCallback(() => active.current?.abort(), []);
  const save = useCallback<App["save"]>(
    (p) => {
      const next = {
        ...latest.current,
        ...(typeof p === "function" ? p(latest.current) : p),
      };
      try {
        if (!db) throw Error("Storage unavailable");
        db.set(next);
      } catch (e) {
        fail(e);
        return false;
      }
      latest.current = next;
      setPref(next);
      return true;
    },
    [db, fail],
  );
  const record = useCallback(
    (r: Result) => {
      setRows((old) => [r, ...old]);
      try {
        db?.save(r);
      } catch (e) {
        fail(e);
      }
      if (!web)
        void Haptics.notificationAsync(
          Haptics.NotificationFeedbackType.Success,
        ).catch(() => {});
    },
    [db, fail],
  );
  const forget = useCallback(
    (time?: number) => {
      try {
        db?.remove(time);
        setRows(db?.all() ?? []);
      } catch (e) {
        fail(e);
      }
    },
    [db, fail],
  );
  const note = useCallback(
    (name: string, share?: number) => setJob({ name, share }),
    [],
  );
  const work = useCallback<App["work"]>(
    async (name, body, options = {}) => {
      if (active.current) {
        warn("Another check is still running. Stop it first.");
        return;
      }
      const c = new AbortController();
      active.current = c;
      steady.current = !!options.steady;
      fromSheet.current = sheet.current;
      setJob({ name });
      setMessage("");
      try {
        const engine = need();
        if (options.awake) void engine.awake(true).catch(() => {});
        await body(c.signal, engine);
      } catch (e) {
        if (!c.signal.aborted) fail(e);
      } finally {
        if (options.awake) void native?.awake(false).catch(() => {});
        active.current = null;
        setJob(null);
      }
    },
    [fail, warn],
  );
  const last = useRef(type);
  useEffect(() => {
    // The first value replaces "Unknown" at launch and is not a change.
    const before = last.current;
    last.current = type;
    if (before === type || before === "UNKNOWN") return;
    // A monitor has to outlive a dropped connection to record the outage.
    if (active.current && !steady.current) {
      active.current.abort();
      warn("Your connection changed, so the check stopped. Start it again.");
    }
  }, [type, warn]);
  useEffect(() => {
    const l = AppState.addEventListener("change", (state) => {
      if (state === "background" && active.current) {
        active.current.abort();
        warn("The check stopped because port53 left the screen.");
      }
    });
    return () => {
      active.current?.abort();
      l.remove();
    };
  }, [warn]);
  const value = useMemo<App>(
    () => ({
      pref,
      save,
      rows,
      record,
      forget,
      job,
      note,
      work,
      stop,
      message,
      trouble,
      say,
      fail,
      kind,
      online: network.isConnected,
      tool,
      open: (name, host) => {
        setMessage("");
        sheet.current = true;
        setTool({ name, host });
      },
      close: () => {
        sheet.current = false;
        if (fromSheet.current) active.current?.abort();
        setMessage("");
        setTool(null);
      },
      tab,
      go: (i) => {
        setMessage("");
        setTab(i);
      },
    }),
    [
      pref,
      save,
      rows,
      record,
      forget,
      job,
      note,
      work,
      stop,
      message,
      trouble,
      say,
      fail,
      kind,
      network.isConnected,
      tool,
      tab,
    ],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
