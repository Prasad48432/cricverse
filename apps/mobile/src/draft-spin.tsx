import { useEffect, useRef } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";

import { finishes, font, palette, playMotion, radius, space } from "./game-design";
import { GameIcon } from "./game-icon";
import { SurfaceGlow, SurfaceLight, TactilePressable, clippedSurface } from "./game-surface";

export function DraftSpin({ pending, remaining, recovery, disabled, onPress }: {
  pending: boolean; remaining: number; recovery?: boolean; disabled: boolean; onPress: () => void;
}) {
  const spinning = remaining > 0;
  const busy = pending || spinning;
  const reduced = useReducedMotion();
  const phase = useSharedValue(0);
  const progress = useSharedValue(0);
  const remainingRef = useRef(remaining);
  remainingRef.current = remaining;

  useEffect(() => {
    if (!busy || reduced) return;
    phase.value = 0;
    phase.value = withRepeat(withTiming(1, { duration: 620, easing: Easing.linear }), -1);
    return () => cancelAnimation(phase);
  }, [busy, phase, reduced]);
  useEffect(() => {
    progress.value = 0;
    if (!spinning || reduced) return;
    progress.value = withTiming(1, { duration: remainingRef.current, easing: playMotion.reelEase });
    return () => cancelAnimation(progress);
  }, [progress, reduced, spinning]);
  const wheel = useAnimatedStyle(() => ({ transform: [{ rotate: phase.value * 360 + "deg" }] }));
  const blueReel = useAnimatedStyle(() => ({ opacity: 0.6 + 0.4 * Math.cos(phase.value * Math.PI) ** 2 }));
  const goldReel = useAnimatedStyle(() => ({ opacity: 0.6 + 0.4 * Math.sin(phase.value * Math.PI) ** 2 }));
  const rail = useAnimatedStyle(() => ({ width: progress.value * 100 + "%" }));

  const label = recovery ? "Draw another pool" : "Spin historical pool";
  return <TactilePressable accessibilityRole="button" accessibilityLabel={busy ? "Spinning reels" : label}
    accessibilityState={{ busy, disabled: busy || disabled }} disabled={busy || disabled}
    accessibilityLiveRegion="polite" onPress={onPress} testID="draft-spin"
    style={[styles.button, busy && styles.live, disabled && !busy && styles.disabled]}>
    <SurfaceLight stops={busy ? [[0, palette.accentSurface], [0.48, palette.inset], [1, palette.inset]] :
      [[0, finishes.blue[0]], [0.22, palette.accentSurface], [1, palette.inset]]} />
    <SurfaceGlow color={busy ? palette.accent : palette.local} x={16} y={24} strength={busy ? 0.28 : 0.45} />
    <View style={[styles.wheel, busy && styles.liveWheel]} aria-hidden>
      <Animated.View style={busy && wheel}>
        <GameIcon name="spin" size={22} color={busy ? palette.accent : palette.localText} />
      </Animated.View>
    </View>
    <Text style={styles.label}>{busy ? "REELS IN MOTION" : recovery ? "SPIN AGAIN" : "SPIN THE REELS"}</Text>
    <View style={styles.reels} aria-hidden>
      {[palette.localText, palette.accent].map((color, index) =>
        <Animated.View key={color} style={[styles.reel, { borderColor: color + "80" }, busy && (index === 0 ? blueReel : goldReel)]}>
          <View style={styles.reelMark} /><View style={[styles.reelMark, styles.reelCenter, { backgroundColor: color }]} />
          <View style={styles.reelMark} />
        </Animated.View>)}
      {!busy && <GameIcon name="next" size={15} color={palette.localText} />}
    </View>
    {spinning && !reduced && <Animated.View pointerEvents="none" aria-hidden style={[styles.progress, rail]}>
      <SurfaceLight axis="horizontal" stops={[[0, palette.local], [0.74, palette.localText], [1, palette.accent]]} />
    </Animated.View>}
  </TactilePressable>;
}

const styles = StyleSheet.create({
  button: { minHeight: 55, flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.sm,
    paddingVertical: space.xs, backgroundColor: palette.accentSurface, borderWidth: 1, borderColor: palette.local,
    borderRadius: radius.md, ...clippedSurface },
  live: { borderColor: palette.accent + "92" },
  disabled: { opacity: 0.55 },
  wheel: { width: 37, height: 37, borderRadius: radius.pill, backgroundColor: palette.inset, borderWidth: 1,
    borderColor: palette.local, alignItems: "center", justifyContent: "center" },
  liveWheel: { borderColor: palette.accent },
  label: { flex: 1, color: palette.ink, fontFamily: font.display, fontSize: 22, lineHeight: 24, letterSpacing: 0.75 },
  reels: { flexDirection: "row", alignItems: "center", gap: space.xxs },
  reel: { width: 15, height: 25, borderWidth: 1, borderRadius: 4, borderColor: palette.rim,
    backgroundColor: palette.inset, alignItems: "center", justifyContent: "center", gap: 3 },
  reelMark: { width: 6, height: 1, backgroundColor: palette.rim },
  reelCenter: { width: 8, height: 2 },
  progress: { position: "absolute", bottom: 0, left: 0, height: 2, backgroundColor: palette.local },
});
