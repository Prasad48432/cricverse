import { Image, StyleSheet, Text, View } from "react-native";
import type { ImageSourcePropType } from "react-native";
import Svg, { Circle, Path, Text as SvgText } from "react-native-svg";

import type { Format } from "./game-api";
import { fieldPortraitAspect, font, palette, radius } from "./game-design";
import { resolvePlayerHeadshot } from "./game-headshots";
import { defaultKit, resolveKit } from "./game-jerseys";
import { SurfaceLight } from "./game-surface";

export { kitAccent } from "./game-jerseys";

export function Coin({ size = 18 }: { size?: number }) {
  return <Svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
    <Circle cx={12} cy={12} r={10} fill={palette.accent} stroke="#F0D8A4" strokeWidth={1.1} />
    <Circle cx={12} cy={12} r={7.2} fill="none" stroke="#87673E" strokeWidth={1.1} />
    <Path d="M8.8 9h6.4m-5.3 1v5.5m2.1-5.5v5.5m2.1-5.5v5.5" stroke="#513B20" fill="none" strokeWidth={1.05} />
  </Svg>;
}

export function Versus({ size = 40 }: { size?: number }) {
  return <Svg width={size} height={size * 0.72} viewBox="0 0 44 31" aria-hidden>
    <Path d="M8 2h30l4 6-6 21H6l-4-6z" fill={palette.raised} stroke={palette.line} />
    <Path d="M8 2h13M23 29h13" stroke={palette.accent} strokeOpacity={0.75} />
    <SvgText x={22} y={21} textAnchor="middle" fill={palette.accent} fontFamily={font.display} fontSize={16}>VS</SvgText>
  </Svg>;
}

export function Portrait({ name, source, size = 36, color = palette.local }: {
  name: string; source?: ImageSourcePropType; size?: number; color?: string;
}) {
  return <View style={[styles.portrait, { width: size, height: size, borderColor: color }]} aria-hidden>
    {source ? <Image source={source} style={styles.portraitImage} resizeMode="cover" testID="profile-photo" /> :
      <Text style={styles.portraitText}>{initials(name)}</Text>}
  </View>;
}

export const avatarSource = (avatar: string | null | undefined): ImageSourcePropType | undefined =>
  avatar ? { uri: "data:image/jpeg;base64," + avatar } : undefined;

export function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  const first = parts[0] ?? "";
  const last = parts.at(-1) ?? "";
  return (parts.length === 2 && /^[A-Z]{2,3}$/.test(first)
    ? first.slice(0, 1) + last.slice(0, 1)
    : parts.length > 1 ? first.slice(0, 1) + last.slice(0, 1) : first.slice(0, 2)).toUpperCase();
}

const kitAspect = 332 / 126;

export function KitThumbnail({ team, format, width }: { team: string; format: Format; width: number }) {
  return <Image source={resolveKit(team, format) ?? defaultKit} resizeMode="contain" aria-hidden
    style={{ width, height: width / kitAspect }} />;
}

export function EmptyPlayerPortrait({ size, owner }: { size: number; owner: string }) {
  return <Svg width={size} height={size / fieldPortraitAspect} viewBox="0 0 100 119" testID="empty-player-portrait" aria-hidden>
    <Path d="M4 115q1-23 13-27l20-8v-9q-8-7-11-20l-1-18C25 16 35 6 50 6s25 10 25 27l-1 18q-3 13-11 20v9l20 8q12 4 13 27Z"
      fill={palette.fieldRim} fillOpacity={0.58} stroke={owner} strokeOpacity={0.76} strokeWidth={2.5} />
    <Path d="M37 72q13 13 26 0M37 82q13 14 26 0M16 91q6 6 7 21m61-21q-6 6-7 21M6 115h88"
      fill="none" stroke={owner} strokeOpacity={0.64} strokeWidth={2.2} strokeLinecap="round" />
  </Svg>;
}

const defaultHead: ImageSourcePropType = require("../assets/cricket-vectors/default-headshot.png");

export function PlayerPortrait({ id, name, team, format, size = 48, owner, background = palette.raised, field = false }: {
  id: string; name?: string; team?: string; format: Format; size?: number; owner?: string; background?: string; field?: boolean;
}) {
  const head = resolvePlayerHeadshot(id, name);
  const kit = resolveKit(team, format);
  const height = field ? size / fieldPortraitAspect : size;
  const kitWidth = field ? size : size * 0.96;
  const headHeight = height * (field ? 0.80 : 0.74);
  const headWidth = headHeight * 105 / 147;
  // Carry the neck past the deepest collar opening so the shirt covers the cut edge.
  const neckBottom = kitWidth * 0.14;
  return <View style={[styles.playerPortrait, field && styles.fieldPortrait,
    { width: size, height, backgroundColor: field ? "transparent" : background,
      borderBottomColor: owner ?? "transparent" }]} aria-hidden testID={field ? "drafted-player-portrait" : undefined}>
    <View style={[styles.layer, { bottom: neckBottom, width: headWidth, height: headHeight }]}>
      <Image source={head ?? defaultHead} style={styles.portraitImage} resizeMode="contain"
        testID={head ? "player-headshot" : "player-head-fallback"} />
    </View>
    <View style={[styles.layer, { bottom: 0 }]}>
      <Image source={kit ?? defaultKit} resizeMode="contain" testID={kit ? "player-kit-image" : "player-kit-fallback"}
        style={{ width: kitWidth, height: kitWidth / kitAspect }} aria-hidden />
    </View>
  </View>;
}

export function VerticalShade({ color, top, middle, bottom, bottomColor = color }: {
  color: string; top: number; middle: number; bottom: number; bottomColor?: string;
}) {
  return <SurfaceLight testID="stadium-shade" stops={[[0, color, top], [0.49, color, middle], [1, bottomColor, bottom]]} />;
}

const styles = StyleSheet.create({
  portrait: { backgroundColor: palette.raised, borderWidth: 1.4, borderRadius: radius.pill, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  portraitImage: { width: "100%", height: "100%" },
  portraitText: { color: palette.ink, fontFamily: font.strong, fontSize: 12 },
  playerPortrait: { position: "relative", alignItems: "center", borderRadius: radius.sm, overflow: "hidden", borderBottomWidth: 2 },
  fieldPortrait: { borderRadius: 4, borderBottomWidth: 1.5 },
  layer: { position: "absolute" },
});
