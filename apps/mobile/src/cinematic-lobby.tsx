import * as Haptics from "expo-haptics";
import { useEffect, useRef } from "react";
import type { PropsWithChildren } from "react";
import { PanResponder, Platform, StyleSheet, Text, View } from "react-native";
import Animated, { Easing, FadeIn, FadeInUp, cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";

import type { Format, Mode } from "./game-api";
import { Coin, Portrait, avatarSource } from "./game-art";
import { font, palette, radius, space } from "./game-design";
import { GameIcon } from "./game-icon";
import { FormatChip } from "./game-mode";
import type { OpponentChoice } from "./game-mode";
import { Finish, SurfaceLight, TactilePressable, clippedSurface } from "./game-surface";
import { LobbyArtwork } from "./lobby-artwork";
import { FeatheredGlow } from "./lobby-atmosphere";
import type { Profile } from "./online";

const modes = {
  cpu: { title: "SOLO DRAFT", detail: "Draft against the computer", light: "#D49B5C" },
  private: { title: "PRIVATE ROOM", detail: "Take on a friend", light: "#B9AE9B" },
  public: { title: "ONLINE DRAFT", detail: "Find a human rival", light: "#5B98EA" },
};
const choices: OpponentChoice[] = ["cpu", "private", "public"];
const formats: Format[] = ["test", "odi", "t20i", "ipl"];

function CarouselArrow({ direction, onPress }: { direction: -1 | 1; onPress: () => void }) {
  const previous = direction === -1;
  return <TactilePressable style={[styles.arrow, previous ? styles.previous : styles.next]} accessibilityRole="button"
    accessibilityLabel={previous ? "Previous mode" : "Next mode"} onPress={onPress}>
    <View style={StyleSheet.absoluteFill} pointerEvents="none" aria-hidden>
      <FeatheredGlow color="#D4B477" strength={0.17} />
    </View>
    <GameIcon name={previous ? "previous" : "next"} size={23} color="#F1DBA7" />
  </TactilePressable>;
}

function PlayButton({ moving, disabled, busy, onPress }: {
  moving: boolean; disabled: boolean; busy: boolean; onPress: () => void;
}) {
  const reducedMotion = useReducedMotion();
  const animate = moving && !disabled && !reducedMotion;
  const phase = useSharedValue(0);
  useEffect(() => {
    if (!animate) return;
    phase.value = 0;
    phase.value = withRepeat(withTiming(1, { duration: 3300, easing: Easing.linear }), -1);
    return () => { cancelAnimation(phase); phase.value = 0; };
  }, [animate, phase]);
  const halo = useAnimatedStyle(() => ({
    opacity: 0.62 + 0.38 * Math.sin(phase.value * Math.PI) ** 2,
    transform: [{ translateX: 24 * Math.sin(phase.value * 2 * Math.PI) }],
  }));
  const gleam = useAnimatedStyle(() => {
    const travel = Math.min(1, phase.value / 0.55);
    return { opacity: Math.sin(travel * Math.PI),
      transform: [{ translateX: `${-75 + travel * 150}%` }, { skewX: "-22deg" }] };
  });
  const sparks = useAnimatedStyle(() => {
    const twinkle = Math.sin(phase.value * Math.PI) ** 4;
    return { opacity: twinkle, transform: [{ translateY: -10 * phase.value }, { scale: 0.65 + 0.35 * twinkle }] };
  });

  return <View style={styles.playWrap}>
    {!disabled && <Animated.View style={[styles.playGlow, halo]} pointerEvents="none" aria-hidden testID="play-glow">
      <FeatheredGlow color="#FFC764" strength={0.78} />
    </Animated.View>}
    <TactilePressable accessibilityRole="button" accessibilityLabel="Play" accessibilityState={{ disabled, busy }} disabled={disabled}
      style={[styles.play, disabled && styles.disabled]} onPress={() => {
        if (moving && Platform.OS !== "web") void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
        onPress();
      }}>
      <SurfaceLight stops={[[0, "#FFE6A5"], [0.36, "#F3C668"], [0.7, "#D6A34C"], [1, "#BA8235"]]} />
      {animate && <Animated.View style={[StyleSheet.absoluteFill, gleam]} pointerEvents="none" aria-hidden>
        <SurfaceLight axis="horizontal" stops={[[0.17, "#FFF1C2", 0], [0.5, "#FFFAE7", 0.48], [0.83, "#FFF1C2", 0]]} />
      </Animated.View>}
      <Text style={styles.playText}>{busy ? "STARTING" : "PLAY"}</Text>
    </TactilePressable>
    {animate && <Animated.View style={[styles.playSparkles, sparks]} pointerEvents="none" aria-hidden>
      <Text style={[styles.playSpark, styles.leftSpark]}>✦</Text>
      <Text style={[styles.playSpark, styles.rightSpark]}>✧</Text>
    </Animated.View>}
  </View>;
}

export function CinematicLobby({ motion: moving, profile, signedIn, profileEnabled, level, xp, coins, opponent, draftStyle,
  format, available, playDisabled, busy, onProfile, onSettings, onOpponent, onFormat, onPlay, onMode, children }: PropsWithChildren<{
  motion: boolean; profile?: Profile; signedIn: boolean; profileEnabled: boolean;
  level: number; xp: number; coins: number; opponent: OpponentChoice; format: Format; available: Partial<Record<Format, unknown>>;
  draftStyle: Mode;
  playDisabled: boolean; busy: boolean;
  onProfile: () => void; onSettings: () => void; onOpponent: (opponent: OpponentChoice) => void;
  onFormat: (format: Format) => void; onPlay: () => void; onMode: () => void;
}>) {
  const mode = modes[opponent];
  const index = choices.indexOf(opponent);
  const step = (direction: number) => onOpponent(choices[(index + direction + choices.length) % choices.length] ?? "cpu");
  const swipe = useRef(step);
  swipe.current = step;
  const drift = useSharedValue(0);
  const progress = useSharedValue(0);
  const movingRef = useRef(moving);
  movingRef.current = moving;
  useEffect(() => {
    progress.value = moving ? withTiming(xp / 300, { duration: 470, easing: Easing.out(Easing.cubic) }) : xp / 300;
  }, [moving, progress, xp]);
  const gesture = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, state) => Math.abs(state.dx) > 10 && Math.abs(state.dx) > 1.4 * Math.abs(state.dy),
    onPanResponderMove: (_, state) => { if (movingRef.current) drift.value = Math.max(-6, Math.min(6, state.dx * 0.08)); },
    onPanResponderRelease: (_, state) => {
      drift.value = movingRef.current ? withTiming(0, { duration: 230 }) : 0;
      if (Math.abs(state.dx) > 35) swipe.current(state.dx < 0 ? 1 : -1);
    },
    onPanResponderTerminate: () => { drift.value = 0; },
  })).current;
  const title = useAnimatedStyle(() => ({ transform: [{ translateX: -0.36 * drift.value }] }));
  const xpFill = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));

  return <View style={styles.lobby}>
    <View style={styles.header} testID="lobby-profile">
      <TactilePressable accessibilityRole="button" accessibilityLabel={signedIn ? "Profile" : "Open sign-in"}
        disabled={!profileEnabled} onPress={onProfile} style={styles.profile}>
        <Portrait name={profile?.name ?? "?"} source={avatarSource(profile?.avatar)} size={40} color={palette.accent} />
        <View style={styles.identity}>
          <Text style={styles.name} numberOfLines={1}>{profile?.name ?? "Sign in"}</Text>
          {signedIn && <View style={styles.levelRow}><Text style={styles.level}>LV. {level}</Text>
            <View style={styles.xpTrack} accessibilityRole="progressbar" accessibilityLabel="Level progress"
              aria-valuemin={0} aria-valuemax={300} aria-valuenow={xp}>
              <Animated.View style={[styles.xp, xpFill]} />
            </View></View>}
        </View>
      </TactilePressable>
      <View style={styles.wallet} accessibilityLabel={`${coins} Match Coins`}>
        <Coin size={19} /><Text style={styles.balance} testID="local-coins">{coins.toLocaleString("en")}</Text>
      </View>
      <TactilePressable accessibilityRole="button" accessibilityLabel="Settings" onPress={onSettings} style={styles.settings}>
        <GameIcon name="settings" color={palette.ink} size={19} />
      </TactilePressable>
    </View>
    <View style={styles.hero} testID="lobby-hero">
      <Animated.View key={mode.title + "-light"} entering={moving ? FadeIn.duration(420) : undefined}
        style={styles.modeGlow} pointerEvents="none" aria-hidden>
        <FeatheredGlow color={mode.light} strength={0.27} />
      </Animated.View>
      <View style={styles.artGesture} {...gesture.panHandlers}>
        <LobbyArtwork format={format} opponent={opponent} motion={moving} drift={drift} />
        <View style={styles.sceneFade} pointerEvents="none" aria-hidden>
          <FeatheredGlow color="#080E19" strength={0.91} />
        </View>
        <Animated.View style={[styles.heading, title]} pointerEvents="none">
          <Text style={styles.brand}>CRICVERSE</Text>
          <Animated.View key={opponent} entering={moving ? FadeInUp.duration(320) : undefined} style={styles.modeCopy}>
            <Text accessibilityRole="header" style={styles.title} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{mode.title}</Text>
            <Text style={styles.detail}>{mode.detail}</Text>
          </Animated.View>
        </Animated.View>
      </View>
      <CarouselArrow direction={-1} onPress={() => step(-1)} />
      <CarouselArrow direction={1} onPress={() => step(1)} />
      <View style={styles.pagination}>{choices.map((choice) =>
        <TactilePressable key={choice} onPress={() => onOpponent(choice)} accessibilityRole="button"
          accessibilityLabel={modes[choice].title} accessibilityState={{ selected: choice === opponent }}
          aria-pressed={choice === opponent} style={styles.pageHit}>
          {choice === opponent ? <Animated.View entering={moving ? FadeIn.duration(240) : undefined} style={styles.pageActive} /> : <View style={styles.page} />}
        </TactilePressable>)}</View>
    </View>
    <View style={styles.actions}>
      <PlayButton moving={moving} disabled={playDisabled} busy={busy} onPress={onPlay} />
      <TactilePressable accessibilityRole="button" accessibilityLabel="Mode"
        accessibilityHint={draftStyle === "classic" ? "Classic Draft" : "Role-Based Draft"} onPress={onMode} style={styles.mode}>
        <Finish kind="blue" /><GameIcon name="mode" size={17} color="#9FB6D6" />
        <View><Text style={styles.modeText}>MODE</Text>
          <Text style={styles.modeStyle}>{draftStyle === "classic" ? "Classic" : "Role-based"}</Text></View>
      </TactilePressable>
    </View>
    <View style={styles.formats}>{formats.map((item) => <FormatChip key={item} format={item} selected={format === item}
      disabled={!available[item]} onPress={() => onFormat(item)} />)}</View>
    {children}
  </View>;
}

const styles = StyleSheet.create({
  lobby: { width: "100%", maxWidth: 620, flex: 1, alignSelf: "center", paddingHorizontal: space.md },
  header: { flexDirection: "row", alignItems: "center", gap: 9, minHeight: 55 },
  profile: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 8, minHeight: 46 },
  identity: { flex: 1, minWidth: 0 },
  name: { color: palette.ink, fontFamily: font.strong, fontSize: 13 },
  levelRow: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 4 },
  level: { fontFamily: font.strong, fontSize: 9, color: "#E6CF9B", letterSpacing: 0.6 },
  xpTrack: { width: "57%", maxWidth: 110, backgroundColor: "#252A35", height: 5, overflow: "hidden", borderRadius: 3 },
  xp: { height: 5, backgroundColor: "#DCB977", borderRadius: 3 },
  wallet: { alignItems: "center", flexDirection: "row", gap: 7, minHeight: 31, paddingHorizontal: 10,
    backgroundColor: "#111926", borderColor: "#545044", borderWidth: 1, borderRadius: 7 },
  balance: { fontFamily: font.strong, color: palette.ink, fontSize: 13, fontVariant: ["tabular-nums"] },
  settings: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 8,
    borderWidth: 1, borderColor: palette.line, backgroundColor: "#121A26" },
  hero: { flex: 1, minHeight: 235, position: "relative", justifyContent: "flex-end", marginHorizontal: -8 },
  artGesture: { ...StyleSheet.absoluteFill, overflow: "hidden" },
  modeGlow: { position: "absolute", top: "9%", bottom: "4%", left: "3%", right: "3%" },
  sceneFade: { position: "absolute", left: 0, right: 0, bottom: "-16%", height: "42%" },
  heading: { position: "absolute", top: "3%", left: 33, right: 33, alignItems: "center" },
  brand: { color: "#E6C586", fontFamily: font.strong, fontSize: 11, letterSpacing: 4, textAlign: "center" },
  modeCopy: { alignItems: "center", alignSelf: "stretch" },
  title: { color: "#F9F4E6", fontFamily: font.display, fontSize: 58, lineHeight: 60, textAlign: "center",
    letterSpacing: 1, textShadowColor: "#080D17", textShadowOffset: { width: 0, height: 4 }, textShadowRadius: 14 },
  detail: { color: "#E4E9F0", fontFamily: font.strong, fontSize: 12, textAlign: "center",
    textShadowColor: "#080D17", textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 8 },
  arrow: { position: "absolute", top: "53%", width: 44, height: 48, borderRadius: 9, alignItems: "center",
    justifyContent: "center", backgroundColor: "#10182385", borderWidth: 1, borderColor: "#AC956658" },
  previous: { left: 3 }, next: { right: 3 },
  pagination: { alignSelf: "center", flexDirection: "row", paddingBottom: 4 },
  pageHit: { minWidth: 32, minHeight: 28, alignItems: "center", justifyContent: "center" },
  page: { height: 4, width: 10, borderRadius: 2, backgroundColor: "#738093" },
  pageActive: { height: 4, width: 21, borderRadius: 3, backgroundColor: "#FFDB92" },
  actions: { flexDirection: "row", gap: 9, paddingBottom: 10 },
  playWrap: { flex: 1.85 },
  play: { minHeight: 58, paddingHorizontal: 20, justifyContent: "center", alignItems: "center",
    backgroundColor: "#D6A34C", borderRadius: radius.md, borderWidth: 1, borderColor: "#F1CD83", ...clippedSurface },
  playGlow: { position: "absolute", left: "-16%", top: -34, width: "132%", bottom: -30 },
  playSparkles: StyleSheet.absoluteFill,
  playSpark: { position: "absolute", color: "#FFE5A8", textShadowColor: "#FFBD58",
    textShadowRadius: 7, textShadowOffset: { width: 0, height: 0 } },
  leftSpark: { top: -5, left: "11%", fontSize: 13 },
  rightSpark: { top: -10, right: "12%", fontSize: 11 },
  playText: { color: "#23190C", fontFamily: font.display, fontSize: 34, letterSpacing: 1.5 },
  disabled: { opacity: 0.62 },
  mode: { flex: 1, justifyContent: "center", alignItems: "center", flexDirection: "row", gap: 7,
    borderRadius: radius.md, borderWidth: 1, borderColor: "#667B98", backgroundColor: "#203652", ...clippedSurface },
  modeText: { color: palette.ink, fontFamily: font.display, fontSize: 23, lineHeight: 25, letterSpacing: 0.7 },
  modeStyle: { color: "#C2D0E3", fontFamily: font.strong, fontSize: 10 },
  formats: { flexDirection: "row", gap: 5, marginBottom: 4 },
});
