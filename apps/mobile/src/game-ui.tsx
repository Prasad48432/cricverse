import type { PropsWithChildren, ReactNode } from "react";
import { Image, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { font, layout, palette, radius, space, type } from "./game-design";
import { GameIcon } from "./game-icon";
import type { GameIconName } from "./game-icon";
import { Finish, SurfaceLight, TactilePressable, clippedSurface } from "./game-surface";

export { palette };

export function Shell({ children, focused }: PropsWithChildren<{ focused?: boolean }>) {
  const wide = useWide();
  return (
    <SafeAreaView style={ui.screen}>
      {wide && focused && <View style={StyleSheet.absoluteFill} pointerEvents="none" aria-hidden>
        <Image source={require("../assets/dusk-ground.jpg")} style={ui.ambientArt} resizeMode="cover" accessible={false} />
        <SurfaceLight stops={[[0, palette.bg, 0.77], [0.42, palette.bg, 0.88], [1, palette.bg, 1]]} />
      </View>}
      <ScrollView contentContainerStyle={ui.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={[ui.shell, focused && ui.focusedShell]}>{children}</View>
      </ScrollView>
    </SafeAreaView>
  );
}

export function Header({ children }: PropsWithChildren) {
  return <View style={ui.header}>
    <Wordmark />
    {children && <View style={ui.row}>{children}</View>}
  </View>;
}

export function Wordmark({ heading, compact }: { heading?: boolean; compact?: boolean }) {
  return <View style={[ui.brandGroup, compact && { gap: space.xs }]}>
    <View style={[ui.brandMark, compact && { width: 29, height: 29 }]} aria-hidden>
      <Finish kind="graphite" />
      <View><GameIcon name="wicket" size={21} color={palette.accent} /></View>
    </View>
    <Text accessibilityRole={heading ? "header" : undefined} style={[ui.brand, compact && { fontSize: 20 }]}>CRICVERSE</Text>
  </View>;
}

export function Action({ label, text, icon, iconAfter, onPress, accent, variant, disabled, selected, expanded, compact, testID }: {
  label: string; onPress?: () => void; accent?: string; disabled?: boolean;
  selected?: boolean; expanded?: boolean; compact?: boolean; testID?: string; text?: string;
  icon?: GameIconName; iconAfter?: boolean;
  variant?: "primary" | "secondary" | "quiet" | "feature";
}) {
  const fill = accent ?? (variant === "primary" ? palette.action : variant === "feature" ? palette.accent : undefined);
  const color = accent || variant === "feature" ? palette.bg : variant === "quiet" && !selected ? palette.muted : palette.ink;
  const title = text ?? (icon ? undefined : label);
  const symbol = icon && <View><GameIcon name={icon} color={color} size={title ? 16 : 20} /></View>;
  return <TactilePressable
    accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled, selected, expanded }} disabled={disabled}
    onPress={onPress} testID={testID}
    style={[ui.action, compact && ui.compact, variant === "quiet" && ui.quiet,
      selected && ui.selected, fill && { backgroundColor: fill, borderColor: accent ?? (variant === "feature" ? palette.accent : palette.local) },
      disabled && ui.disabled]}
  >
    {!accent && variant !== "quiet" &&
      <Finish kind={selected ? "selected" : variant === "primary" ? "blue" : variant === "feature" ? "gold" : "graphite"} />}
    {!iconAfter && symbol}
    {title && <Text style={[ui.actionLabel, { color }]}>{title}</Text>}
    {iconAfter && symbol}
  </TactilePressable>;
}

export function Heading({ children, color = palette.accent }: PropsWithChildren<{ color?: string }>) {
  return <Text accessibilityRole="header" style={[ui.eyebrow, { color }]}>{children}</Text>;
}

export function Alert({ children }: { children: ReactNode }) {
  return <Text accessibilityRole="alert" style={ui.alert}>{children}</Text>;
}

export function useWide() {
  return useWindowDimensions().width >= 1024;
}

export const ui = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.bg },
  ambientArt: { ...StyleSheet.absoluteFill, width: "100%", height: "100%" },
  scroll: { paddingHorizontal: layout.gutter, paddingTop: space.sm, paddingBottom: space.xxl },
  shell: { width: "100%", maxWidth: 760, alignSelf: "center", gap: space.md },
  focusedShell: { maxWidth: layout.gameMax },
  header: { minHeight: layout.touch, flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: space.xs, flexWrap: "wrap" },
  brandGroup: { flexDirection: "row", alignItems: "center", gap: space.sm },
  brandMark: { width: 34, height: 34, borderRadius: radius.sm, backgroundColor: palette.raised, justifyContent: "center",
    alignItems: "center", borderWidth: 1, borderColor: palette.rim, ...clippedSurface },
  brand: { color: palette.ink, fontFamily: font.display, letterSpacing: 2.4, fontSize: 23 },
  panel: { padding: space.md, gap: space.sm, backgroundColor: palette.panel, borderWidth: 1, borderColor: palette.line, borderRadius: radius.lg },
  tray: { padding: space.md, gap: space.sm, backgroundColor: palette.panel, borderRadius: radius.lg },
  row: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: space.xs },
  split: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: space.sm },
  stack: { gap: space.sm },
  flex: { flex: 1, minWidth: 0 },
  action: { minHeight: layout.touch, flexDirection: "row", justifyContent: "center", alignItems: "center", gap: space.xs,
    paddingVertical: space.xs, paddingHorizontal: space.md,
    borderRadius: radius.md, backgroundColor: palette.raised, borderWidth: 1, borderColor: palette.line,
    ...clippedSurface },
  actionLabel: { flexShrink: 1, fontFamily: font.strong, fontSize: type.body, textAlign: "center" },
  quiet: { backgroundColor: "transparent", borderColor: "transparent" },
  compact: { minWidth: layout.touch, paddingHorizontal: space.sm },
  selected: { borderColor: palette.local, backgroundColor: palette.accentSurface },
  disabled: { opacity: 0.58 },
  pressed: { opacity: 0.78 },
  eyebrow: { color: palette.accent, fontSize: type.label, letterSpacing: 1.45, fontFamily: font.strong },
  title: { color: palette.ink, fontSize: type.title, fontFamily: font.display },
  subtitle: { color: palette.ink, fontSize: type.card, fontFamily: font.strong },
  text: { color: palette.ink, fontSize: type.body, fontFamily: font.body },
  muted: { color: palette.muted, fontSize: type.body, fontFamily: font.body, lineHeight: 20 },
  micro: { color: palette.muted, fontSize: type.micro, fontFamily: font.medium, lineHeight: 15 },
  alert: { color: palette.errorText, fontFamily: font.body, fontSize: type.body, lineHeight: 20 },
  number: { fontVariant: ["tabular-nums"], color: palette.ink, fontFamily: font.strong },
  divider: { borderBottomWidth: 1, borderColor: palette.line, paddingBottom: 8 },
});
