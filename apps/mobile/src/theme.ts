import { StyleSheet } from "react-native";
import { font, palette } from "./game-design";

export const colors = {
  background: palette.bg,
  panel: palette.panel,
  inset: palette.inset,
  line: palette.line,
  text: palette.ink,
  muted: palette.muted,
  accent: palette.accent,
  warning: palette.errorText,
};

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  scroll: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 52 },
  shell: { width: "100%", maxWidth: 1100, alignSelf: "center", gap: 20 },
  masthead: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap",
    gap: 10, paddingVertical: 6,
  },
  wordmark: { color: colors.accent, fontFamily: font.display, fontSize: 24, letterSpacing: 2.4 },
  eyebrow: { color: colors.accent, fontSize: 12, fontFamily: font.strong, letterSpacing: 1.45 },
  heading: { color: colors.text, fontSize: 42, fontFamily: font.display },
  headingWide: { fontSize: 60 },
  body: { color: colors.muted, fontSize: 15, lineHeight: 23, fontFamily: font.body },
  label: { color: colors.text, fontSize: 15, fontFamily: font.strong },
  panel: { padding: 18, borderRadius: 16, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel, gap: 16 },
  hero: { overflow: "hidden", minHeight: 212, justifyContent: "center" },
  heroCopy: { maxWidth: 490, gap: 8, zIndex: 1 },
  row: { gap: 8, flexDirection: "row", flexWrap: "wrap" },
  columns: { flexDirection: "row", gap: 12 },
  column: { flex: 1, minWidth: 0, gap: 8 },
  flow: { gap: 8 },
  button: {
    minHeight: 44, paddingHorizontal: 12, paddingVertical: 10, borderWidth: 1, borderColor: colors.line,
    borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: colors.inset,
  },
  selected: { borderColor: palette.local, backgroundColor: palette.accentSurface },
  disclosure: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  primary: { backgroundColor: colors.accent, borderColor: colors.accent },
  primaryText: { color: colors.background },
  pressed: { opacity: 0.8 },
  disabled: { opacity: 0.45 },
  warning: { color: colors.warning, fontSize: 14, lineHeight: 22 },
  link: { color: colors.muted, fontSize: 13, textDecorationLine: "underline", paddingVertical: 8 },
  score: { color: colors.accent, fontSize: 58, fontFamily: font.display, fontVariant: ["tabular-nums"] },
  scoreRow: {
    flexDirection: "row", justifyContent: "space-between", gap: 8, paddingVertical: 8,
    borderBottomWidth: 1, borderColor: colors.line,
  },
  scoreName: { flexShrink: 1 },
  centered: { textAlign: "center" },
});
