import React, { useEffect, useRef } from "react";
import { AccessibilityInfo, Animated, View } from "react-native";
import Svg, { Circle, Line, Path, Polyline } from "react-native-svg";
import { useTheme } from "./theme";
/** Gauge for a live rate. The scale is logarithmic: 1, 10, 100, 1000 Mbps. */
export function Dial({
  value,
  busy,
  children,
}: {
  value?: number;
  busy: boolean;
  children: React.ReactNode;
}) {
  const t = useTheme();
  const fade = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    let live = true;
    const pulse = Animated.loop(
      Animated.sequence(
        [0.45, 1].map((toValue) =>
          Animated.timing(fade, {
            toValue,
            duration: 740,
            useNativeDriver: true,
          }),
        ),
      ),
    );
    if (busy)
      void AccessibilityInfo.isReduceMotionEnabled().then((v) => {
        if (!v && live) pulse.start();
      });
    return () => {
      live = false;
      pulse.stop();
      fade.setValue(1);
    };
  }, [busy, fade]);
  const at = (i: number, r: number) => {
    const a = ((140 + 2.6 * i) * Math.PI) / 180;
    return { x: 150 + r * Math.cos(a), y: 143 + r * Math.sin(a) };
  };
  return (
    <View
      style={{ alignItems: "center", justifyContent: "center", minHeight: 232 }}
    >
      <Animated.View style={{ position: "absolute", opacity: fade }}>
        <Svg width={278} height={242} viewBox="0 0 300 260">
          {Array.from({ length: 101 }, (_, i) => {
            const a = at(i, i % 10 ? 118 : 109),
              b = at(i, 130),
              lit = i <= (value ?? -1);
            return (
              <Line
                key={i}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                strokeWidth={3}
                strokeLinecap="round"
                stroke={lit ? (i > 66 ? t.good : t.accent) : t.sub}
                opacity={lit ? 1 : 0.28}
              />
            );
          })}
        </Svg>
      </Animated.View>
      {children}
    </View>
  );
}
export const dialShare = (mbps: number) =>
  Math.min(100, (100 * Math.log10(mbps + 1)) / 3);
/** Line of response times. Gaps are unanswered requests, marked in red. */
export function Trace({
  values,
  second,
  height = 84,
  label,
}: {
  values: (number | null)[];
  second?: (number | null)[];
  height?: number;
  label: string;
}) {
  const t = useTheme();
  const all = [...values, ...(second ?? [])].filter(
    (v): v is number => v != null,
  );
  const max = Math.max(1, ...all) * 1.1;
  const x = (i: number, n: number) => 4 + (312 * i) / Math.max(1, n - 1);
  const y = (v: number) => 74 - (66 * v) / max;
  const line = (list: (number | null)[], color: string) => {
    const runs: string[][] = [[]];
    list.forEach((v, i) =>
      v == null
        ? runs.push([])
        : runs[runs.length - 1].push(x(i, list.length) + "," + y(v)),
    );
    return runs
      .filter((r) => r.length)
      .map((r, i) =>
        r.length > 1 ? (
          <Polyline
            key={i}
            points={r.join(" ")}
            stroke={color}
            strokeWidth={2.2}
            strokeLinejoin="round"
            fill="none"
          />
        ) : (
          <Circle
            key={i}
            cx={r[0].split(",")[0]}
            cy={r[0].split(",")[1]}
            r={2.4}
            fill={color}
          />
        ),
      );
  };
  return (
    <View accessible accessibilityLabel={label}>
      <Svg
        width="100%"
        height={height}
        viewBox="0 0 320 80"
        preserveAspectRatio="none"
      >
        {[8, 41, 74].map((v) => (
          <Line
            key={v}
            x1={0}
            x2={320}
            y1={v}
            y2={v}
            stroke={t.line}
            strokeWidth={1}
          />
        ))}
        {second && line(second, t.good)}
        {line(values, t.accent)}
        {values.map((v, i) =>
          v == null ? (
            <Line
              key={"m" + i}
              x1={x(i, values.length)}
              x2={x(i, values.length)}
              y1={8}
              y2={74}
              stroke={t.bad}
              strokeWidth={2}
              opacity={0.75}
            />
          ) : null,
        )}
      </Svg>
    </View>
  );
}
export function Area({ values, label }: { values: number[]; label: string }) {
  const t = useTheme();
  if (values.length < 2) return null;
  const max = Math.max(1, ...values);
  const points = values.map(
    (v, i) => [(320 * i) / (values.length - 1), 58 - (52 * v) / max] as const,
  );
  const d =
    "M" + points.map((p) => p.map((v) => v.toFixed(1)).join(" ")).join("L");
  return (
    <View accessible accessibilityLabel={label}>
      <Svg
        width="100%"
        height={60}
        viewBox="0 0 320 60"
        preserveAspectRatio="none"
      >
        <Path d={d + "L320 60L0 60Z"} fill={t.accent} opacity={0.18} />
        <Path d={d} stroke={t.accent} strokeWidth={2.2} fill="none" />
      </Svg>
    </View>
  );
}
