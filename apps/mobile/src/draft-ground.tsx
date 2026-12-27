import { useEffect, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Animated, { Extrapolation, interpolate, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import Svg, { Circle, Ellipse, Line, Path } from "react-native-svg";

import { EmptyPlayerPortrait, PlayerPortrait, Versus } from "./game-art";
import { dividerHeight, layoutDraftFormation, shirtLabelHeight } from "./draft-formation";
import { PowerToken } from "./draft-power";
import { POWERS, ROLES, playerPrimaryRole } from "./game-api";
import type { Card, Draft, Role } from "./game-api";
import { fieldPortraitAspect, font, layout, palette, playMotion, radius } from "./game-design";
import { SurfaceLayer } from "./game-surface";
import { playerName } from "./draft-player";
import type { Seat } from "./online";
import { ui } from "./game-ui";

const picture = require("../assets/arena-overhead.jpg");
const turfFrame = { cx: 49.85, cy: 50, rx: 46.05, ry: 43.55 };
const { cx, cy, rx, ry } = turfFrame;
// Follow the inner grass edge of the source artwork so the seating stays outside the field.
const turfMask = `M0 0H100V100H0Z M${cx - rx} ${cy} a${rx} ${ry} 0 1 0 ${2 * rx} 0 a${rx} ${ry} 0 1 0 ${-2 * rx} 0Z`;
const labels: Record<Role, string> = { opener: "OPN", middle: "BAT", keeper: "WK", all_rounder: "AR", bowler: "BOWL" };

function FieldPlayer({ card, format, size, slotWidth, owner, arriving, onPlayer }: {
  card: Card; format: Draft["format"]; size: number; slotWidth: number; owner: string; arriving: boolean; onPlayer: (card: Card) => void;
}) {
  const name = playerName(card);
  const used = card.powers_used ?? (card.prime ? ["prime"] as const : []);
  const progress = useSharedValue(arriving ? 0 : 1);
  useEffect(() => {
    progress.value = arriving ? withTiming(1, { duration: playMotion.placement }) : 1;
  }, [arriving, progress]);
  const placeholder = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.18, 0.48], [1, 0.9, 0], Extrapolation.CLAMP),
    transform: [{ scale: interpolate(progress.value, [0, 0.25, 0.48], [1, 1.08, 0.9], Extrapolation.CLAMP) }],
  }));
  const portrait = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0.19, 0.59], [0, 1], Extrapolation.CLAMP),
    transform: [
      { translateY: interpolate(progress.value, [0.19, 0.7], [7, 0], Extrapolation.CLAMP) },
      { scale: interpolate(progress.value, [0.19, 0.61, 0.88], [0.78, 1.11, 1], Extrapolation.CLAMP) },
    ],
  }));
  const sparks = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0.24, 0.47, 0.74, 1], [0, 1, 0.62, 0], Extrapolation.CLAMP),
    transform: [{ scale: interpolate(progress.value, [0.24, 1], [0.54, 1.36], Extrapolation.CLAMP) }],
  }));
  const ring = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0.22, 0.47, 0.9], [0, 0.88, 0], Extrapolation.CLAMP),
    transform: [{ scale: interpolate(progress.value, [0.22, 0.9], [0.5, 1.38], Extrapolation.CLAMP) }],
  }));
  const badgeSize = Math.max(9, Math.floor(Math.min(13, slotWidth * 0.34, size / fieldPortraitAspect / Math.max(1, used.length) - 1)));
  const portraitInset = (slotWidth - size) / 2;
  const role = playerPrimaryRole(card);
  const detail = [name, role === "batter" ? "Batter" : ROLES[role], card.period, ...used.map((power) => POWERS[power].title)].join(", ");
  return <Pressable accessibilityRole="button" accessibilityLabel={detail} onPress={() => onPlayer(card)}
    style={({ pressed }) => [styles.shirt, pressed && ui.pressed]}>
    {arriving && <Animated.View pointerEvents="none" style={[styles.effect, placeholder]} aria-hidden>
      <EmptyPlayerPortrait owner={owner} size={size} />
    </Animated.View>}
    {arriving && <Animated.View pointerEvents="none" style={[styles.effect, ring]} aria-hidden>
      <Svg width={size * 1.28} height={size * 1.28} viewBox="0 0 64 64">
        <Circle cx={32} cy={32} r={22} fill={owner} fillOpacity={0.22} stroke={owner} strokeWidth={2} />
        <Circle cx={32} cy={32} r={27} fill="none" stroke="#F0D8A4" strokeOpacity={0.52} />
      </Svg>
    </Animated.View>}
    <Animated.View style={[styles.player, portrait]}>
      <View style={styles.portraitFrame}>
        <PlayerPortrait id={card.id} name={card.name} team={card.kit_team ?? card.team} format={format}
          owner={card.prime ? palette.accent : owner} size={size} field />
        {role === "keeper" && <Text style={[styles.keeper, { left: Math.max(0, portraitInset - 5) }]}
          testID="field-keeper" aria-hidden>WK</Text>}
        {!!used.length && <View style={[styles.badges, { right: Math.max(0, portraitInset - 2) }]}
          pointerEvents="none" aria-hidden>{used.map((power) =>
          <View key={power} testID={"power-badge-" + power}>
            <PowerToken power={power} size={badgeSize} />
          </View>)}</View>}
      </View>
      <Text style={[styles.surname, slotWidth < 34 && styles.compactSurname]} numberOfLines={1}
        maxFontSizeMultiplier={1.3}>{name.split(/\s+/).at(-1)}</Text>
    </Animated.View>
    {arriving && <Animated.View pointerEvents="none" style={[styles.effect, sparks]} testID="jersey-reveal" aria-hidden>
      <Svg width={size * 1.59} height={size * 1.59} viewBox="0 0 72 72">
        <Path d="M56 11l1.5 4.5L62 17l-4.5 1.5L56 23l-1.5-4.5L50 17l4.5-1.5zM12 37l1.5 3.5L17 42l-3.5 1.5L12 47l-1.5-3.5L7 42l3.5-1.5zM51 53l1 3 3 1-3 1-1 3-1-3-3-1 3-1z" fill="#F0D8A4" />
        <Path d="M22 13l1 3 3 1-3 1-1 3-1-3-3-1 3-1zM62 36l1 3 3 1-3 1-1 3-1-3-3-1 3-1z" fill={owner} />
        <Circle cx={12} cy={25} r={1.6} fill={palette.ink} />
        <Circle cx={25} cy={57} r={1.4} fill={owner} />
        <Circle cx={65} cy={28} r={1.2} fill={palette.ink} />
      </Svg>
    </Animated.View>}
  </Pressable>;
}

type FormationProps = {
  draft: Draft; seat: Seat; upper: boolean; height: number; width: number; arriving: Set<string>; onPlayer: (card: Card) => void;
};

function Formation({ draft, seat, upper, height, width, arriving, onPlayer }: FormationProps) {
  const owner = upper ? palette.opponent : palette.local;
  const side = upper ? "top" : "bottom";
  return <View style={StyleSheet.absoluteFill} pointerEvents="box-none" testID={upper ? "rival-formation" : "local-formation"}
    accessibilityLabel={(upper ? "Top roster, " : "Bottom roster, ") + draft.names[seat]}>
    {layoutDraftFormation(draft, draft.squads[seat], width, height, upper).map((row) =>
      <View key={row.id} testID={"formation-" + row.id} pointerEvents="box-none" style={StyleSheet.absoluteFill}>
        {row.slots.map(({ box, card, emptyRole }, index) => {
          return <View key={card?.id ?? index} testID={["jersey", side, row.id, index].join("-")}
            style={[styles.slot, box, card && arriving.has(card.id) && styles.front]}>
            {card ? <FieldPlayer card={card} format={draft.format} size={row.portraitSize} slotWidth={box.width} owner={owner}
              arriving={arriving.has(card.id)} onPlayer={onPlayer} /> :
              <View style={styles.shirt} aria-hidden>
                <EmptyPlayerPortrait owner={owner} size={row.portraitSize} />
                <Text style={[styles.surname, styles.empty]} numberOfLines={1}
                  testID={emptyRole === "keeper" ? "field-keeper-preview" : undefined}>{emptyRole ? labels[emptyRole] : ""}</Text>
              </View>}
          </View>;
        })}
      </View>)}
  </View>;
}

export function DraftGround({ draft, local, arriving, onPlayer }: {
  draft: Draft; local: Seat; arriving: Set<string>; onPlayer: (card: Card) => void;
}) {
  const { height, width } = useWindowDimensions();
  const groundHeight = Math.round(Math.max(425, Math.min(460, height * 0.52)));
  const [measuredWidth, setMeasuredWidth] = useState<number>();
  const groundWidth = Math.max(1, (measuredWidth ?? Math.min(layout.arenaMax, width - layout.gutter * 2)) - 2);
  const rival = local === 0 ? 1 : 0;
  return <View style={[styles.ground, { height: groundHeight }]} testID="draft-ground"
    onLayout={(event) => setMeasuredWidth(event.nativeEvent.layout.width)}>
    <Image source={picture} style={styles.image} resizeMode="stretch" accessible={false} testID="draft-stadium-image" />
    <SurfaceLayer>
      <Path d={turfMask} fill="#0B131C" fillRule="evenodd" />
      <Ellipse {...turfFrame} stroke="#8DA783" strokeWidth={0.28} strokeOpacity={0.7} fill="none" />
    </SurfaceLayer>
    <View pointerEvents="none" aria-hidden style={styles.divider} testID="stadium-divider">
      <View style={ui.flex}>
        <Svg width="100%" height={3}><Line x1={0} x2="100%" y1={1.5} y2={1.5} stroke={palette.crease}
          strokeWidth={1.3} strokeOpacity={0.56} strokeLinecap="round" strokeDasharray="1 4" /></Svg>
      </View>
      <Versus size={22} />
      <View style={ui.flex}>
        <Svg width="100%" height={3}><Line x1={0} x2="100%" y1={1.5} y2={1.5} stroke={palette.crease}
          strokeWidth={1.3} strokeOpacity={0.56} strokeLinecap="round" strokeDasharray="1 4" /></Svg>
      </View>
    </View>
    <Formation draft={draft} seat={rival} upper height={groundHeight - 2} width={groundWidth} arriving={arriving} onPlayer={onPlayer} />
    <Formation draft={draft} seat={local} upper={false} height={groundHeight - 2} width={groundWidth} arriving={arriving} onPlayer={onPlayer} />
  </View>;
}

const styles = StyleSheet.create({
  ground: { position: "relative", overflow: "hidden", borderRadius: radius.md, borderColor: palette.line,
    borderWidth: 1, backgroundColor: "#0B131C" },
  image: { ...StyleSheet.absoluteFill, width: "100%", height: "100%" },
  divider: { position: "absolute", left: "7%", right: "7%", top: "50%", marginTop: -dividerHeight / 2,
    height: dividerHeight, flexDirection: "row", alignItems: "center", gap: 5 },
  slot: { position: "absolute", alignItems: "center", overflow: "hidden" },
  front: { zIndex: 1 },
  shirt: { alignItems: "center", justifyContent: "center", width: "100%", height: "100%" },
  player: { alignItems: "center", width: "100%" },
  portraitFrame: { alignItems: "center", width: "100%" },
  effect: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center", paddingBottom: shirtLabelHeight },
  surname: { width: "98%", color: palette.ink, fontSize: 10, fontFamily: font.strong, lineHeight: shirtLabelHeight,
    textAlign: "center", textShadowColor: "#071015", textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
  compactSurname: { fontFamily: font.announcement },
  empty: { height: shirtLabelHeight, color: "#C9D6CF", fontFamily: font.medium },
  badges: { position: "absolute", top: 0, alignItems: "flex-end", gap: 1 },
  keeper: { position: "absolute", bottom: 0, paddingHorizontal: 2, color: palette.ink,
    backgroundColor: palette.fieldRim, borderColor: palette.fieldLine, borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 3, fontFamily: font.display, fontSize: 8, lineHeight: 9 },
});
