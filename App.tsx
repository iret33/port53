import React, { useEffect, useRef } from "react";
import { Pressable, View, type ScrollView } from "react-native";
import { StatusBar } from "expo-status-bar";
import {
  SafeAreaProvider,
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { AppProvider, useApp, web } from "./src/app";
import { sample } from "./src/native";
import { Icon, type IconName } from "./src/ui/icons";
import { Banner, Page, Pill, T } from "./src/ui/kit";
import { useTheme } from "./src/ui/theme";
import { HomeScreen } from "./src/screens/home";
import { DevicesScreen } from "./src/screens/devices";
import { SpeedScreen } from "./src/screens/speed";
import { DnsScreen } from "./src/screens/dns";
import { ToolsScreen } from "./src/screens/tools";
import { ToolSheet } from "./src/screens/sheets";
const tabs: { name: string; title: string; icon: IconName }[] = [
  { name: "Home", title: "port53", icon: "home" },
  { name: "Devices", title: "Devices", icon: "devices" },
  { name: "Speed", title: "Speed", icon: "speed" },
  { name: "DNS", title: "DNS", icon: "dns" },
  { name: "Tools", title: "Tools", icon: "tools" },
];
const screens = [
  HomeScreen,
  DevicesScreen,
  SpeedScreen,
  DnsScreen,
  ToolsScreen,
];
export default function App() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <Main />
      </AppProvider>
    </SafeAreaProvider>
  );
}
function Main() {
  const t = useTheme(),
    app = useApp(),
    bottom = useSafeAreaInsets().bottom,
    scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [app.tab]);
  useEffect(() => {
    if (app.message) scroll.current?.scrollTo({ y: 0 });
  }, [app.message]);
  const Screen = screens[app.tab];
  const nav = (
    <View
      accessibilityRole="tablist"
      style={{
        flexDirection: t.wide ? "column" : "row",
        backgroundColor: t.card,
        borderTopWidth: t.wide ? 0 : 1,
        borderRightWidth: t.wide ? 1 : 0,
        borderColor: t.line,
        padding: t.wide ? 14 : 4,
        paddingBottom: (t.wide ? 14 : 4) + bottom,
        width: t.wide ? 208 : "100%",
        gap: t.wide ? 6 : 0,
      }}
    >
      {t.wide && (
        <View style={{ padding: 10, paddingBottom: 16 }}>
          <T size="title" bold>
            port53
          </T>
        </View>
      )}
      {tabs.map((v, i) => {
        const on = i === app.tab;
        return (
          <Pressable
            key={v.name}
            accessibilityRole="tab"
            accessibilityLabel={v.name}
            accessibilityState={{ selected: on }}
            onPress={() => app.go(i)}
            style={{
              flex: t.wide ? undefined : 1,
              flexDirection: t.wide ? "row" : "column",
              alignItems: "center",
              justifyContent: t.wide ? "flex-start" : "center",
              paddingHorizontal: t.wide ? 12 : 0,
              gap: t.wide ? 12 : 3,
              minHeight: t.wide ? 48 : 54,
              borderRadius: 13,
              backgroundColor: on && t.wide ? t.raised : undefined,
            }}
          >
            <Icon
              name={v.icon}
              size={24}
              color={on ? t.accent : t.sub}
              width={on ? 2.1 : 1.7}
            />
            <T
              size={t.wide ? "body" : "tiny"}
              bold={on}
              tone={on ? "accent" : "sub"}
              lines={1}
            >
              {v.name}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
  return (
    <SafeAreaView
      edges={["top", "left", "right"]}
      style={{
        flex: 1,
        backgroundColor: t.bg,
        flexDirection: t.wide ? "row" : "column",
      }}
    >
      <StatusBar style={t.dark ? "light" : "dark"} />
      {t.wide && nav}
      <View style={{ flex: 1 }}>
        <Page ref={scroll} bottom={t.wide ? bottom : 0}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              paddingTop: 6,
            }}
          >
            <View
              accessibilityRole="header"
              style={{ flexDirection: "row", gap: 10, alignItems: "center" }}
            >
              <T size="title" bold>
                {tabs[app.tab].title}
              </T>
              {sample && <Pill label="Sample data" tone="warn" />}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Settings"
              hitSlop={8}
              onPress={() => app.open("settings")}
              style={{
                width: 42,
                height: 42,
                borderRadius: 21,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: t.raised,
              }}
            >
              <Icon name="gear" size={22} color={t.accent} />
            </Pressable>
          </View>
          {web && !sample && (
            <Banner tone="accent" title="Browser preview">
              Network checks need the iPhone or iPad app.
            </Banner>
          )}
          {!!app.message && !app.tool && (
            <Banner tone={app.trouble ? "warn" : "good"} title={app.message} />
          )}
          <Screen />
        </Page>
      </View>
      {!t.wide && nav}
      <ToolSheet />
    </SafeAreaView>
  );
}
