import { useEffect, useRef, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import Animated, { Easing, FadeIn, cancelAnimation, useAnimatedReaction, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import type { SharedValue } from "react-native-reanimated";
import { Path } from "react-native-svg";
import { scheduleOnRN } from "react-native-worklets";

import type { Draft, RoundParticipant } from "./game-api";
import { KitThumbnail, kitAccent } from "./game-art";
import { finishes, font, palette, playMotion, radius, space } from "./game-design";
import { GameIcon } from "./game-icon";
import { Finish, SurfaceLayer, SurfaceLight, clippedSurface } from "./game-surface";
import { ui } from "./game-ui";

const reelHeight = 63;
const cellHeight = 28;
const drumRadius = 32;
const focalDistance = 132;
const stepAngle = 0.65;
const blank = "—";
const web = Platform.OS === "web";
const spinEase = playMotion.reelEase;

function tick() {
  void Haptics.selectionAsync().catch(() => undefined);
}

function ReelCell({ value, index, center, position, spinning }: {
  value: string; index: number; center: number; position: SharedValue<number>; spinning: boolean;
}) {
  const projection = useAnimatedStyle(() => {
    const raw = (index - center + position.value) * stepAngle;
    const angle = Math.max(-1.35, Math.min(1.35, raw));
    const sine = Math.sin(angle);
    const cosine = Math.cos(angle);
    const y = drumRadius * sine;
    const z = drumRadius * (cosine - 1);
    const opacity = Math.abs(raw) <= 1.35 ? Math.pow(Math.max(0, cosine), 6.5) : 0;
    // Perspective × translation (including Z) × rotateX, around the center of the face.
    const transform = web ? `perspective(${focalDistance}px) translateY(${y}px) translateZ(${z}px) rotateX(${angle}rad)` : [
      { matrix: [
        1, 0, 0, 0,
        0, cosine, sine, -sine / focalDistance,
        0, -sine, cosine, -cosine / focalDistance,
        0, y, z, 1 - z / focalDistance,
      ] },
    ];
    return { transform, opacity };
  });
  const adjacent = !spinning && index !== center;
  return <Animated.View style={[styles.cell, projection, adjacent && styles.softCell]}>
    <Text style={[styles.value, value.length > 21 && styles.longValue, adjacent && styles.softValue]} numberOfLines={1}>{value}</Text>
  </Animated.View>;
}

function ReelShine({ trim }: { trim: string }) {
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.value = withTiming(1, { duration: playMotion.reelShine, easing: Easing.out(Easing.quad) });
    return () => cancelAnimation(progress);
  }, [progress]);
  const sweep = useAnimatedStyle(() => ({
    opacity: Math.sin(progress.value * Math.PI),
    transform: [{ translateX: `${-66 + progress.value * 132}%` }, { skewX: "-19deg" }],
  }));
  return <Animated.View style={[StyleSheet.absoluteFill, sweep]} pointerEvents="none" aria-hidden testID="reel-shine">
    <SurfaceLight axis="horizontal" stops={[[0.25, trim, 0], [0.41, trim, 0.13], [0.5, "#FFFCF0", 0.54],
      [0.58, trim, 0.2], [0.75, trim, 0]]} />
  </Animated.View>;
}

function Reel({ title, history, target, previous, remaining, era, current, haptics, shining }: {
  title: string; history: string[]; target: string | null; previous: string | null; remaining: number; era: boolean; current: boolean; haptics: boolean;
  shining: boolean;
}) {
  const spinning = remaining > 0;
  const duration = useRef(remaining);
  const alternatives = [...new Set(history.filter((value) => value !== target))];
  const loop = alternatives.length ? alternatives : [target ? blank : ""];
  const upper = alternatives.at(-1) ?? "";
  const lower = alternatives[0] ?? "";
  const leadIn = Array.from({ length: era ? 17 : 13 }, (_, index) => loop[index % loop.length] ?? blank);
  const values = spinning
    ? ["", upper, target ?? blank, ...leadIn, previous ?? blank, lower]
    : ["", upper, target ?? blank, lower, ""];
  const center = 2;
  const trim = era ? palette.accent : palette.local;
  const start = center - (values.length - 2);
  const position = useSharedValue(spinning ? start : 0);
  const lastTick = useSharedValue(0);
  useAnimatedReaction(() => haptics && spinning ? Math.round(position.value) : null, (index, previousIndex) => {
    if (index === null || previousIndex === null || index === previousIndex || index >= 0) return;
    const now = Date.now();
    if (now - lastTick.value >= 85) {
      lastTick.value = now;
      scheduleOnRN(tick);
    }
  });
  const settle = useAnimatedStyle(() => ({
    opacity: target && current ? Math.max(0, Math.min(1, 1 - Math.abs(position.value) * 1.15)) : 0,
  }));
  useEffect(() => {
    position.value = spinning ? start : 0;
    if (spinning) {
      const delay = Math.min(playMotion.press, duration.current * 0.1);
      const settle = Math.min(115, duration.current * 0.18);
      position.value = withDelay(delay, withSequence(
        withTiming(0.12, { duration: duration.current - delay - settle, easing: spinEase }),
        withTiming(0, { duration: settle, easing: Easing.out(Easing.cubic) }),
      ));
    }
    return () => cancelAnimation(position);
  }, [era, position, spinning, start]);

  return <View style={[ui.flex, !era && styles.teamReel]}>
    <Text style={styles.label}>{title}</Text>
    <View style={[styles.housing, { borderColor: trim + "68" }]} testID="reel-housing">
      <Finish kind="graphite" />
      <View style={styles.reel} accessibilityLabel={!spinning && target ? title + " " + target : title}
        accessibilityLiveRegion={spinning ? "none" : "polite"}>
        <SurfaceLight stops={[[0, finishes.reel[0]], [0.51, finishes.reel[1]], [1, finishes.reel[2]]]} />
        <SurfaceLight axis="horizontal" stops={[[0, palette.bg, 1], [0.025, trim, 0.53], [0.067, palette.bg, 0.32],
          [0.13, palette.bg, 0], [0.87, palette.bg, 0], [0.933, palette.bg, 0.32], [0.975, trim, 0.53], [1, palette.bg, 1]]} />
        <SurfaceLayer>
          <Path d="M7 1Q1 50 7 99M93 1Q99 50 93 99" stroke={palette.silver}
            fill="none" strokeOpacity={0.29} strokeWidth={0.5} />
        </SurfaceLayer>
        <View style={StyleSheet.absoluteFill} aria-hidden>
          {values.map((value, index) => <ReelCell key={index} value={value} index={index} center={center}
            position={position} spinning={spinning} />)}
        </View>
        <SurfaceLight stops={[[0, palette.bg, 0.79], [0.17, palette.inset, 0.26], [0.34, palette.inset, 0],
          [0.66, palette.inset, 0], [0.86, palette.inset, 0.24], [1, palette.bg, 0.81]]} />
        <Animated.View pointerEvents="none" style={[styles.gate, { borderColor: trim }, settle]} aria-hidden>
          <View style={[styles.marker, styles.leftMarker, { backgroundColor: trim }]} />
          <View style={[styles.marker, styles.rightMarker, { backgroundColor: trim }]} />
        </Animated.View>
        {shining && <ReelShine trim={trim} />}
      </View>
    </View>
  </View>;
}

export function useDrawReveal(hasPool: boolean, spinNumber: number, revealAt: number | null | undefined, clockOffset: number) {
  const [shown, setShown] = useState(spinNumber);
  const [elapsed, setElapsed] = useState<number | null>(null);
  const timed = hasPool && typeof revealAt === "number";
  const untilReveal = timed ? Math.ceil(revealAt * 1000 - Date.now() - clockOffset * 1000) : 0;
  const legacySpin = hasPool && !timed && shown !== spinNumber;
  const remaining = timed ? (elapsed === revealAt ? 0 : Math.max(0, untilReveal)) : legacySpin ? playMotion.spin : 0;
  const pending = remaining > 0;

  useEffect(() => {
    if (!pending) {
      if (shown !== spinNumber) setShown(spinNumber);
      return;
    }
    const duration = timed ? Math.max(0, (revealAt - clockOffset) * 1000 - Date.now()) : playMotion.spin;
    const reveal = setTimeout(() => {
      if (timed) setElapsed(revealAt);
      setShown(spinNumber);
    }, Math.ceil(duration));
    return () => clearTimeout(reveal);
  }, [clockOffset, pending, revealAt, shown, spinNumber, timed]);

  return remaining;
}

export function DraftReels({ draft, remaining, haptics, shining, awaiting }: {
  draft: Draft; remaining: number; haptics: boolean; shining: boolean; awaiting?: boolean;
}) {
  const spinning = remaining > 0;
  const display = draft.pool ?? draft.orbit.at(-1) ?? null;
  const previous = useRef(display);
  useEffect(() => {
    if (!spinning) previous.current = display;
  }, [display, spinning]);
  return <View style={styles.group} testID="draw-result" accessibilityLabel={spinning || awaiting ? "Your reels spinning" :
    draft.pool ? `Your spin ${draft.pool.team}, ${draft.pool.period}` : "You have not spun"}>
    <Reel key={"team" + draft.spin_number} title={draft.format === "ipl" ? "FRANCHISE" : "COUNTRY"}
      history={draft.orbit.map((pool) => pool.team)} target={display?.team ?? null}
      previous={previous.current?.team ?? null} remaining={remaining} era={false} current={!!draft.pool}
      haptics={haptics && !web} shining={shining} />
    <Reel key={"period" + draft.spin_number} title={draft.format === "ipl" ? "SEASON" : "ERA"}
      history={draft.orbit.map((pool) => pool.period)} target={display?.period ?? null}
      previous={previous.current?.period ?? null} remaining={remaining} era current={!!draft.pool} haptics={false} shining={shining} />
  </View>;
}

export function OpponentReels({ participant, format, clockOffset, offline }: {
  participant: RoundParticipant; format: Draft["format"]; clockOffset: number; offline: boolean;
}) {
  const pool = participant.pool;
  const remaining = useDrawReveal(!!pool, participant.spin_number, participant.reveal_at, clockOffset);
  const pending = remaining > 0;
  const rotation = useSharedValue(0);
  useEffect(() => {
    if (!pending) return;
    rotation.value = 0;
    rotation.value = withRepeat(withTiming(360, { duration: 710, easing: Easing.linear }), -1);
    return () => cancelAnimation(rotation);
  }, [pending, rotation]);
  const travel = useAnimatedStyle(() => ({ transform: [{ rotate: rotation.value + "deg" }] }));
  const team = pending ? undefined : pool?.team;
  const color = team ? kitAccent(team, format) : palette.opponentText;
  return <View style={[styles.mini, offline && styles.dim]} testID="opponent-reels"
    accessibilityLabel={pending ? "Opponent reels spinning" :
      pool ? `Opponent spin ${pool.team}, ${pool.period}` : "Opponent has not spun"} accessibilityLiveRegion="polite">
    {team ? <>
      <SurfaceLight axis="horizontal" stops={[[0, color, 0.27], [1, color, 0.04]]} />
      <Animated.View entering={FadeIn.duration(220)} style={styles.miniValues} aria-hidden>
        <View style={styles.miniIcon}><KitThumbnail team={team} format={format} width={24} /></View>
        <View style={ui.flex}>
          <Text numberOfLines={2} style={styles.miniTeam}>{team}</Text>
          <Text numberOfLines={1} style={styles.miniPeriod}>{pool?.period}</Text>
        </View>
      </Animated.View>
    </> : <View style={styles.miniValues} aria-hidden>
      <View style={[styles.miniIcon, styles.miniIdleIcon]}>
        <Animated.View style={pending ? travel : undefined}>
          <GameIcon name="spin" size={14} color={pending ? palette.opponentText : palette.muted} />
        </Animated.View>
      </View>
      <Text numberOfLines={1} style={styles.miniIdle}>{pending ? "Drawing pool…" : "Awaiting draw"}</Text>
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  group: { flexDirection: "row", gap: space.sm },
  teamReel: { flex: 1.65 },
  label: { color: palette.muted, fontFamily: font.strong, fontSize: 10, letterSpacing: 1.65, marginBottom: 4, paddingLeft: 2 },
  housing: { padding: 3, backgroundColor: palette.raised, borderWidth: 1,
    borderColor: palette.rim, borderRadius: radius.md, ...clippedSurface },
  reel: { height: reelHeight, overflow: "hidden", borderWidth: 1, borderColor: palette.bg, borderRadius: radius.sm,
    backgroundColor: palette.inset },
  gate: { position: "absolute", left: "9%", right: "9%", height: 30, top: 15, borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth },
  marker: { position: "absolute", height: 9, width: 2, top: 9, borderRadius: 1 },
  leftMarker: { left: 0 },
  rightMarker: { right: 0 },
  cell: { position: "absolute", left: 0, right: 0, top: (reelHeight - 2 - cellHeight) / 2, height: cellHeight,
    justifyContent: "center", paddingHorizontal: space.lg },
  value: { textAlign: "center", color: palette.ink, fontFamily: font.display, fontSize: 20, lineHeight: 23, letterSpacing: 0.2 },
  longValue: { fontSize: 16, letterSpacing: 0 },
  softCell: { filter: web || Platform.OS === "android" ? "blur(1px)" : undefined },
  softValue: { color: palette.muted, textShadowColor: "#9BAAC060", textShadowRadius: 2,
    textShadowOffset: { width: 0, height: 0 } },
  mini: { flex: 1, minHeight: 40, justifyContent: "center", backgroundColor: "#080D1460", ...clippedSurface },
  miniValues: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 4, paddingHorizontal: 8 },
  miniIcon: { width: 23, height: 23, alignItems: "center", justifyContent: "center" },
  miniIdleIcon: { backgroundColor: "#C38A581F", borderRadius: radius.pill },
  dim: { opacity: 0.57 },
  miniTeam: { color: palette.ink, fontFamily: font.display, fontSize: 13, lineHeight: 13 },
  miniIdle: { color: palette.muted, fontFamily: font.medium, fontSize: 10 },
  miniPeriod: { color: palette.opponentText, fontFamily: font.strong, fontSize: 10, lineHeight: 12, fontVariant: ["tabular-nums"] },
});
