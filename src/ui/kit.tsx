import React from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
  type TextStyle,
} from "react-native";
import * as Haptics from "expo-haptics";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { useTheme, type Theme, type Tone } from "./theme";
import { Icon, type IconName } from "./icons";
const web = Platform.OS === "web";
const tick = () => {
  if (!web) void Haptics.selectionAsync().catch(() => {});
};
const sizes = {
  hero: 44,
  title: 30,
  head: 20,
  body: 16,
  small: 14,
  tiny: 12,
} as const;
/** Titles and figures stop growing at a point, as Apple's do. Body text keeps
 * the full accessibility range. */
const caps: Partial<Record<keyof typeof sizes, number>> = {
  hero: 1.3,
  title: 1.6,
  tiny: 1.7,
};
export function T({
  children,
  size = "body",
  tone = "ink",
  bold,
  center,
  mono,
  color,
  lines,
  select,
}: {
  children: React.ReactNode;
  size?: keyof typeof sizes;
  tone?: Tone;
  bold?: boolean;
  center?: boolean;
  mono?: boolean;
  color?: string;
  lines?: number;
  select?: boolean;
}) {
  const t = useTheme();
  const style: TextStyle = {
    fontSize: sizes[size],
    lineHeight: Math.round(sizes[size] * (size === "hero" ? 1.12 : 1.36)),
    color: color ?? t[tone],
    fontWeight: bold ? "600" : "400",
    flexShrink: 1,
    textAlign: center ? "center" : undefined,
    fontVariant: mono ? ["tabular-nums"] : undefined,
    letterSpacing: size === "hero" || size === "title" ? -0.6 : undefined,
  };
  return (
    <Text
      style={style}
      maxFontSizeMultiplier={caps[size]}
      numberOfLines={lines}
      selectable={select}
    >
      {children}
    </Text>
  );
}
export const Note = ({ children }: { children: React.ReactNode }) => (
  <T size="small" tone="sub">
    {children}
  </T>
);
export const Heading = ({ children }: { children: React.ReactNode }) => (
  <View accessibilityRole="header" style={{ marginTop: 14, marginBottom: -2 }}>
    <T size="head" bold>
      {children}
    </T>
  </View>
);
export function Card({
  children,
  gap = 12,
  flush,
}: {
  children: React.ReactNode;
  gap?: number;
  flush?: boolean;
}) {
  const t = useTheme();
  return (
    <View
      style={{
        backgroundColor: t.card,
        borderRadius: 18,
        padding: flush ? 0 : 16,
        gap,
        overflow: "hidden",
        borderWidth: t.dark ? 1 : 0,
        borderColor: t.line,
      }}
    >
      {children}
    </View>
  );
}
export function Row({
  label,
  value,
  tone = "ink",
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  tone?: Tone;
}) {
  const t = useTheme();
  return (
    <View
      accessible
      style={{
        flexDirection: t.tall ? "column" : "row",
        justifyContent: "space-between",
        gap: t.tall ? 2 : 14,
      }}
    >
      <View style={{ flexShrink: 1 }}>
        <T size="small" tone="sub">
          {label}
        </T>
      </View>
      <View style={{ flexShrink: 1, maxWidth: t.tall ? undefined : "66%" }}>
        <T size="small" tone={tone} bold mono select>
          {value}
        </T>
      </View>
    </View>
  );
}
export function Button({
  label,
  onPress,
  kind = "soft",
  icon,
  disabled,
}: {
  label: string;
  onPress: () => void;
  kind?: "main" | "soft" | "danger";
  icon?: IconName;
  disabled?: boolean;
}) {
  const t = useTheme();
  const color =
    kind === "main" ? "#ffffff" : kind === "danger" ? t.bad : t.accent;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => {
        tick();
        onPress();
      }}
      style={({ pressed }) => ({
        minHeight: kind === "main" ? 54 : 46,
        paddingHorizontal: 16,
        paddingVertical: 10,
        borderRadius: 14,
        flexDirection: "row",
        gap: 8,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: kind === "main" ? t.fill : t.raised,
        opacity: disabled ? 0.45 : pressed ? 0.7 : 1,
      })}
    >
      {icon && <Icon name={icon} size={19} color={color} />}
      <T bold center color={color} size={kind === "main" ? "body" : "small"}>
        {label}
      </T>
    </Pressable>
  );
}
export function Chips({
  names,
  current,
  onChange,
}: {
  names: readonly string[];
  current: number;
  onChange: (i: number) => void;
}) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 7 }}>
      {names.map((n, i) => (
        <Pressable
          key={n + i}
          accessibilityRole="button"
          accessibilityState={{ selected: current === i }}
          onPress={() => {
            tick();
            onChange(i);
          }}
          style={{
            minHeight: 44,
            paddingHorizontal: 14,
            justifyContent: "center",
            borderRadius: 22,
            backgroundColor: i === current ? t.fill : t.raised,
          }}
        >
          <T
            size="small"
            bold
            color={i === current ? "#ffffff" : t.dark ? t.ink : t.accent}
          >
            {n}
          </T>
        </Pressable>
      ))}
    </View>
  );
}
export function Field({
  label,
  value,
  onChange,
  placeholder,
  secure,
  keyboard,
  onSubmit,
  max = 260,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  secure?: boolean;
  keyboard?: KeyboardTypeOptions;
  onSubmit?: () => void;
  max?: number;
}) {
  const t = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <T size="small" tone="sub">
        {label}
      </T>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={t.sub}
        secureTextEntry={secure}
        keyboardType={keyboard}
        maxLength={max}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType={onSubmit ? "go" : "done"}
        onSubmitEditing={onSubmit}
        style={{
          fontSize: 16,
          minHeight: 48,
          paddingHorizontal: 14,
          paddingVertical: 11,
          borderRadius: 12,
          color: t.ink,
          backgroundColor: t.bg,
          borderWidth: 1,
          borderColor: t.line,
        }}
      />
    </View>
  );
}
export function Item({
  icon,
  tint = "accent",
  title,
  detail,
  trailing,
  badge,
  badgeTone = "accent",
  onPress,
  last,
}: {
  icon?: IconName;
  tint?: Tone;
  title: string;
  detail?: string;
  trailing?: React.ReactNode;
  badge?: string;
  badgeTone?: Tone;
  onPress?: () => void;
  last?: boolean;
}) {
  const t = useTheme();
  const body = (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 13,
        minHeight: 62,
        paddingHorizontal: 15,
        paddingVertical: 11,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: t.line,
      }}
    >
      {icon && (
        <View
          style={{
            width: 38,
            height: 38,
            borderRadius: 11,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: t.raised,
          }}
        >
          <Icon name={icon} size={21} color={t[tint]} />
        </View>
      )}
      <View style={{ flex: 1, gap: 1 }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap",
          }}
        >
          <T bold>{title}</T>
          {badge && <Pill label={badge} tone={badgeTone} />}
        </View>
        {!!detail && (
          <T size="small" tone="sub">
            {detail}
          </T>
        )}
      </View>
      {typeof trailing === "string" ? (
        <T size="small" tone="sub" mono>
          {trailing}
        </T>
      ) : (
        trailing
      )}
      {onPress && <Icon name="right" size={16} color={t.sub} />}
    </View>
  );
  return onPress ? (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        tick();
        onPress();
      }}
      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
    >
      {body}
    </Pressable>
  ) : (
    <View accessible>{body}</View>
  );
}
export function Pill({ label, tone }: { label: string; tone: Tone }) {
  const t = useTheme();
  return (
    <View
      style={{
        borderRadius: 7,
        paddingHorizontal: 7,
        paddingVertical: 1,
        borderWidth: 1,
        borderColor: t[tone],
      }}
    >
      <T size="tiny" bold tone={tone}>
        {label}
      </T>
    </View>
  );
}
export function Banner({
  tone,
  title,
  children,
}: {
  tone: "good" | "warn" | "bad" | "accent";
  title: string;
  children?: React.ReactNode;
}) {
  const t = useTheme();
  return (
    <View
      accessible
      accessibilityLiveRegion="polite"
      style={{
        flexDirection: "row",
        gap: 12,
        padding: 15,
        borderRadius: 18,
        backgroundColor: t.card,
        borderWidth: 1,
        borderColor: t[tone],
      }}
    >
      <Icon
        name={
          tone === "good" ? "check" : tone === "accent" ? "question" : "alert"
        }
        size={22}
        color={t[tone]}
      />
      <View style={{ flex: 1, gap: 3 }}>
        <T bold>{title}</T>
        {typeof children === "string" ? (
          <T size="small" tone="sub">
            {children}
          </T>
        ) : (
          children
        )}
      </View>
    </View>
  );
}
export function Bar({
  share,
  tone = "accent",
}: {
  share: number;
  tone?: Tone;
}) {
  const t = useTheme();
  return (
    <View
      style={{
        height: 6,
        borderRadius: 3,
        backgroundColor: t.raised,
        overflow: "hidden",
      }}
    >
      <View
        style={{
          height: 6,
          borderRadius: 3,
          backgroundColor: t[tone],
          width: (100 * Math.max(0, Math.min(1, share)) + "%") as `${number}%`,
        }}
      />
    </View>
  );
}
export function Working({
  label,
  share,
  onStop,
}: {
  label: string;
  share?: number;
  onStop: () => void;
}) {
  const t = useTheme();
  return (
    <Card>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <ActivityIndicator color={t.accent} />
        <View style={{ flex: 1 }}>
          <T bold>{label}</T>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Stop"
          hitSlop={12}
          onPress={onStop}
          style={{
            minHeight: 34,
            justifyContent: "center",
            paddingHorizontal: 6,
          }}
        >
          <T bold tone="bad" size="small">
            Stop
          </T>
        </Pressable>
      </View>
      {share != null && <Bar share={share} />}
    </Card>
  );
}
export function Sheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const t = useTheme();
  return (
    <Modal
      visible
      presentationStyle="pageSheet"
      animationType={web ? "none" : "slide"}
      onRequestClose={onClose}
    >
      <SafeAreaProvider>
        <SafeAreaView
          edges={["left", "right", "bottom"]}
          style={{ flex: 1, backgroundColor: t.bg }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              paddingHorizontal: 20,
              paddingTop: 18,
              paddingBottom: 10,
            }}
          >
            <View accessibilityRole="header" style={{ flexShrink: 1 }}>
              <T size="title" bold>
                {title}
              </T>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close"
              onPress={onClose}
              hitSlop={8}
              style={{
                width: 38,
                height: 38,
                borderRadius: 19,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: t.raised,
              }}
            >
              <Icon name="close" size={18} color={t.sub} width={2.2} />
            </Pressable>
          </View>
          <KeyboardAvoidingView
            behavior={web ? undefined : "padding"}
            style={{ flex: 1 }}
          >
            <Page>{children}</Page>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}
export const Page = React.forwardRef<
  React.ComponentRef<typeof ScrollView>,
  { children: React.ReactNode; bottom?: number }
>(function Page({ children, bottom = 0 }, ref) {
  return (
    <ScrollView
      ref={ref}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{
        alignSelf: "center",
        width: "100%",
        maxWidth: 680,
        paddingHorizontal: 18,
        paddingTop: 6,
        paddingBottom: 40 + bottom,
        gap: 13,
      }}
    >
      {children}
    </ScrollView>
  );
});
export const ms = (v?: number | null) =>
  v == null ? "—" : (v < 10 ? v.toFixed(1) : Math.round(v)) + " ms";
export const rate = (v?: number | null) =>
  v == null ? "—" : v < 10 ? v.toFixed(1) : String(Math.round(v));
export const ago = (time: number, now = Date.now()) => {
  const m = Math.round((now - time) / 60000);
  return m < 1
    ? "just now"
    : m < 60
      ? m + " min ago"
      : m < 1440
        ? Math.round(m / 60) + " h ago"
        : new Date(time).toLocaleDateString();
};
export type { Theme };
