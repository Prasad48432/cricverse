import { Pressable, StyleSheet, Text, View } from "react-native";
import { LocalSvg } from "react-native-svg/css";

import { Portrait, avatarSource } from "./game-art";
import { FORMATS } from "./game-api";
import type { Format, Mode } from "./game-api";
import { font, palette, radius, space } from "./game-design";
import { GameIcon } from "./game-icon";
import type { GameIconName } from "./game-icon";
import { Finish, SurfaceGlow, SurfaceLight, TactilePressable, clippedSurface } from "./game-surface";
import { ui } from "./game-ui";
import type { CompetitorProfile } from "./online";

const formatTileHeight = 91;
const formatArtHeight = formatTileHeight - 2;

const formats = {
  test: { title: "TEST", color: FORMATS.test.color, panel: "#263B3D", art: require("../assets/formats/test.svg") },
  odi: { title: "ODI", color: FORMATS.odi.color, panel: "#1C3555", art: require("../assets/formats/odi.svg") },
  t20i: { title: "T20", color: FORMATS.t20i.color, panel: "#153B46", art: require("../assets/formats/t20.svg") },
  ipl: { title: "IPL", color: FORMATS.ipl.color, panel: "#392D33", art: require("../assets/formats/ipl.svg") },
};

const draftStyles = {
  classic: { title: "Classic Draft", detail: "Pick any eligible role", icon: "classic" },
  roles: { title: "Role-Based Draft", detail: "Draft in role stages", icon: "stages" },
} as const;

const opponents = {
  cpu: { title: "Play vs Computer", detail: "Draft against the CPU", icon: "cpu" },
  private: { title: "Private room", detail: "Invite a friend with a code", icon: "private" },
  public: { title: "Online matchmaking", detail: "Find a human rival", icon: "public" },
} as const;
export type OpponentChoice = keyof typeof opponents;

export function FormatChip({ format, selected, disabled, onPress }: {
  format: Format; selected: boolean; disabled: boolean; onPress: () => void;
}) {
  const { title, color, art } = formats[format];
  return <TactilePressable accessibilityRole="button" accessibilityLabel={`Select ${title}`}
    accessibilityHint={FORMATS[format].rules} accessibilityState={{ selected, disabled }} aria-pressed={selected} disabled={disabled}
    onPress={onPress} style={[styles.chip, selected && { borderColor: color, backgroundColor: "#192639" }, disabled && styles.unavailableFormat]}>
    <View pointerEvents="none" aria-hidden style={styles.chipArt}>
      <LocalSvg asset={art} width={30} height={25} preserveAspectRatio="xMaxYMid meet" />
    </View>
    <Text style={[styles.chipText, selected && { color }]}>{title}</Text>
  </TactilePressable>;
}

export function FormatTile({ format, selected, disabled, onPress }: {
  format: Format; selected: boolean; disabled: boolean; onPress: () => void;
}) {
  const { title, color, panel, art } = formats[format];
  const subtitle = FORMATS[format].rules;
  return <TactilePressable accessibilityRole="button" accessibilityLabel={title} accessibilityHint={subtitle}
    accessibilityState={{ selected, disabled }} aria-pressed={selected} disabled={disabled} onPress={onPress}
    style={[styles.formatTile, { backgroundColor: panel }, selected && { borderColor: color }, disabled && styles.unavailableFormat]}>
    <SurfaceLight stops={[[0, palette.bg, 0.12], [1, palette.bg, 0.40]]} />
    <SurfaceGlow color={color} x={75} strength={0.14} />
    <View style={ui.flex} testID="format-copy">
      <Text style={styles.formatTitle}>{title}</Text>
      <View style={[styles.rule, { backgroundColor: color }]} />
      <Text style={styles.formatDescription}>{subtitle}</Text>
    </View>
    <View style={styles.formatArt} aria-hidden pointerEvents="none" testID={"format-art-" + format}>
      <LocalSvg asset={art} width="100%" height={formatArtHeight} style={StyleSheet.absoluteFill}
        preserveAspectRatio="xMaxYMid meet" />
    </View>
    <View style={styles.indicator} testID="format-chevron">
      <GameIcon name="next" color={color} size={19} />
    </View>
  </TactilePressable>;
}

export function GameSetup({ format, mode, opponent, profile, supportedModes, changeFormat, changeMode, changeOpponent }: {
  format: Format; mode: Mode; opponent: OpponentChoice; profile?: CompetitorProfile; supportedModes?: Mode[];
  changeFormat: () => void; changeMode: (mode: Mode) => void; changeOpponent: (opponent: OpponentChoice) => void;
}) {
  const formatInfo = formats[format];
  const name = profile?.name;
  return <View style={styles.setup}>
    <Pressable accessibilityRole="button" accessibilityLabel="Change format" accessibilityHint={formatInfo.title}
      onPress={changeFormat}
      style={({ pressed }) => [styles.formatSelector, { backgroundColor: formatInfo.panel }, pressed && ui.pressed]}>
      <View style={[styles.formatMark, { borderLeftColor: formatInfo.color }]}>
        <Text style={[ui.eyebrow, { color: formatInfo.color }]}>FORMAT</Text>
        <Text style={styles.formatValue}>{formatInfo.title}</Text>
      </View>
      <View style={styles.changeFormat}>
        <Text style={styles.changeLabel}>Change format</Text>
        <GameIcon name="next" size={16} color={palette.ink} />
      </View>
    </Pressable>
    <View style={styles.group}>
      <Text accessibilityRole="header" style={ui.eyebrow}>DRAFT STYLE</Text>
      <View style={styles.draftStyles}>
        {(Object.keys(draftStyles) as Mode[]).map((item) => <SetupChoice key={item} {...draftStyles[item]}
          selected={item === mode} disabled={!supportedModes?.includes(item)} onPress={() => changeMode(item)} stacked />)}
      </View>
    </View>
    <View style={styles.group}>
      <Text accessibilityRole="header" style={ui.eyebrow}>OPPONENT</Text>
      {(Object.keys(opponents) as OpponentChoice[]).map((item) => <SetupChoice key={item} {...opponents[item]}
        selected={item === opponent} onPress={() => changeOpponent(item)} />)}
    </View>
    {name && <View style={styles.team}>
      <Portrait name={name} source={avatarSource(profile.avatar)} size={32} color={palette.local} />
      <View style={ui.flex}>
        <Text style={ui.micro}>YOUR TEAM</Text>
        <Text style={styles.teamName} testID="setup-xi">{name.toLowerCase().endsWith(" xi") ? name : name + "'s XI"}</Text>
      </View>
    </View>}
  </View>;
}

function SetupChoice({ title, detail, icon, selected, stacked, disabled, onPress }: {
  title: string; detail: string; icon: GameIconName; selected: boolean; stacked?: boolean; disabled?: boolean; onPress: () => void;
}) {
  const color = selected ? palette.localText : palette.accent;
  const marker = <View style={[styles.selection, selected && styles.selectedMarker]} testID={selected ? "mode-selected" : undefined}>
    {selected && <GameIcon name="check" color={palette.localText} size={14} />}
  </View>;
  return <TactilePressable accessibilityRole="button" accessibilityLabel={title} accessibilityHint={detail}
    accessibilityState={{ selected, disabled }} aria-pressed={selected} disabled={disabled} onPress={onPress}
    style={[styles.choice, stacked ? styles.stackedChoice : styles.opponentChoice,
      selected && styles.selectedChoice, disabled && ui.disabled]}>
    {selected && <Finish kind="selected" />}
    {stacked ? <View style={ui.split}><GameIcon name={icon} color={color} size={19} />{marker}</View> :
      <View><GameIcon name={icon} color={color} size={19} /></View>}
    <View style={!stacked && ui.flex}>
      <Text style={styles.choiceTitle}>{title}</Text>
      <Text style={ui.micro}>{detail}</Text>
    </View>
    {!stacked && marker}
  </TactilePressable>;
}

const styles = StyleSheet.create({
  chip: { flex: 1, minWidth: 0, minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center",
    paddingHorizontal: 3, borderColor: "#34404B", borderWidth: 1, borderRadius: radius.sm, backgroundColor: "#111923" },
  chipArt: { flexShrink: 1 },
  chipText: { color: palette.ink, fontFamily: font.display, fontSize: 17, marginRight: 4 },
  formatTile: { minHeight: formatTileHeight, borderRadius: radius.md, borderWidth: 1, borderColor: palette.line, flexDirection: "row",
    alignItems: "center", gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.xs, ...clippedSurface },
  formatTitle: { color: palette.ink, fontFamily: font.display, fontSize: 32, lineHeight: 34 },
  rule: { width: 23, height: 2, marginVertical: 3 },
  formatDescription: { color: palette.ink, fontFamily: font.medium, fontSize: 11 },
  formatArt: { width: "40%", maxWidth: 172, height: formatArtHeight, marginVertical: -space.xs, overflow: "hidden" },
  unavailableFormat: { opacity: 0.45 },
  indicator: { width: 30, height: 30, alignItems: "center", justifyContent: "center" },
  setup: { gap: space.md },
  formatSelector: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm,
    minHeight: 62, paddingHorizontal: space.sm, paddingVertical: space.xs, borderRadius: radius.md, borderWidth: 1, borderColor: palette.line },
  formatMark: { gap: 1, borderLeftWidth: 3, paddingLeft: space.sm },
  formatValue: { color: palette.ink, fontFamily: font.display, fontSize: 25, lineHeight: 27 },
  changeFormat: { minHeight: 42, flexShrink: 1, flexDirection: "row", alignItems: "center", gap: space.xs,
    paddingHorizontal: space.sm, borderRadius: radius.sm, backgroundColor: palette.bg },
  changeLabel: { color: palette.ink, fontFamily: font.strong, fontSize: 12, flexShrink: 1 },
  group: { gap: space.xs },
  draftStyles: { flexDirection: "row", gap: space.xs },
  choice: { borderWidth: 1, borderColor: palette.line, borderRadius: radius.md, backgroundColor: palette.inset,
    paddingHorizontal: space.sm, paddingVertical: space.xs, ...clippedSurface },
  stackedChoice: { flex: 1, minWidth: 0, gap: space.xs, paddingVertical: space.sm },
  opponentChoice: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: space.sm },
  selectedChoice: { borderColor: palette.local, backgroundColor: palette.accentSurface },
  choiceTitle: { color: palette.ink, fontFamily: font.display, fontSize: 20, lineHeight: 22 },
  selection: { width: 22, height: 22, borderWidth: 1, borderColor: palette.muted, borderRadius: radius.pill,
    alignItems: "center", justifyContent: "center" },
  selectedMarker: { borderColor: palette.local, backgroundColor: palette.bg },
  team: { ...ui.split, borderTopColor: palette.line, borderTopWidth: 1, paddingTop: space.sm },
  teamName: { color: palette.ink, fontFamily: font.strong, fontSize: 14 },
});
