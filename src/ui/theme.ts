import { useColorScheme, useWindowDimensions } from "react-native";
const dark = {
  bg: "#0a0e15",
  card: "#131a25",
  raised: "#1d2736",
  line: "#253145",
  ink: "#f1f5fb",
  sub: "#9babc1",
  accent: "#6cb2ff",
  fill: "#1d6fe8",
  good: "#46dba0",
  warn: "#ffbd5c",
  bad: "#ff8073",
};
const light: typeof dark = {
  bg: "#f1f4f9",
  card: "#ffffff",
  raised: "#e8eef7",
  line: "#d9e1ec",
  ink: "#0c1726",
  sub: "#51617a",
  accent: "#0a5fd1",
  fill: "#0b63dc",
  good: "#08734f",
  warn: "#8c5200",
  bad: "#b72f25",
};
export type Theme = typeof dark & {
  dark: boolean;
  wide: boolean;
  tall: boolean;
};
export type Tone = "good" | "warn" | "bad" | "sub" | "accent" | "ink";
export function useTheme(): Theme {
  const isDark = useColorScheme() === "dark";
  const { width, fontScale } = useWindowDimensions();
  return {
    ...(isDark ? dark : light),
    dark: isDark,
    wide: width > 760,
    // Large accessibility text: rows stack instead of squeezing.
    tall: fontScale > 1.4,
  };
}
