import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useId, useState } from "react";
import { AppState, Image, StyleSheet, View, useWindowDimensions } from "react-native";
import Animated, { useAnimatedStyle, useFrameCallback, useSharedValue } from "react-native-reanimated";
import type { SharedValue } from "react-native-reanimated";
import Svg, { Defs, Ellipse, RadialGradient, Stop } from "react-native-svg";

import { SurfaceLight, clippedSurface } from "./game-surface";

function noise(index: number, salt: number) {
  const sample = Math.sin((index + 1) * 127.1 + (salt + 1) * 311.7) * 43758.5453;
  return sample - Math.floor(sample);
}

const particles = Array.from({ length: 20 }, (_, index) => ({
  left: 3 + noise(index, 0) * 94,
  top: 28 + noise(index, 1) * 67,
  drift: (noise(index, 2) - 0.5) * 50,
  phase: noise(index, 3),
  duration: 16 + noise(index, 4) * 26,
  distance: 45 + noise(index, 5) * 65,
  size: 0.9 + noise(index, 6) * 1.6,
  opacity: 0.16 + noise(index, 7) * 0.30,
  twinkle: 5 + noise(index, 8) * 12,
}));

export function useLobbyMotion(enabled: boolean) {
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(AppState.currentState === null || AppState.currentState === "active");
  useFocusEffect(useCallback(() => {
    setFocused(true);
    return () => setFocused(false);
  }, []));
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (status) => setActive(status === "active"));
    return () => subscription.remove();
  }, []);
  return enabled && focused && active;
}

export function FeatheredGlow({ color, strength }: { color: string; strength: number }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "") + "-feather";
  return <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" pointerEvents="none">
    <Defs>
      <RadialGradient id={id} cx="50%" cy="50%" r="50%">
        <Stop offset="0" stopColor={color} stopOpacity={strength} />
        <Stop offset="0.35" stopColor={color} stopOpacity={strength * 0.57} />
        <Stop offset="0.72" stopColor={color} stopOpacity={strength * 0.13} />
        <Stop offset="1" stopColor={color} stopOpacity={0} />
      </RadialGradient>
    </Defs>
    <Ellipse cx={50} cy={50} rx={49} ry={49} fill={`url(#${id})`} />
  </Svg>;
}

function Dust({ particle, time }: { particle: typeof particles[number]; time: SharedValue<number> }) {
  const style = useAnimatedStyle(() => {
    const progress = (particle.phase + time.value / particle.duration) % 1;
    const edgeFade = Math.sin(progress * Math.PI) ** 2;
    const twinkle = Math.max(0, Math.sin((time.value / particle.twinkle + particle.phase) * 2 * Math.PI)) ** 14;
    return {
      opacity: edgeFade * (particle.opacity + twinkle * 0.18),
      transform: [
        { translateY: -particle.distance * progress },
        { translateX: particle.drift * progress + Math.sin(progress * 2 * Math.PI) * 4 },
      ],
    };
  });
  return <Animated.View style={[styles.dust, { left: `${particle.left}%`, top: `${particle.top}%`,
    width: particle.size, height: particle.size }, style]} />;
}

export function LobbyBackdrop({ motion }: { motion: boolean }) {
  const { width } = useWindowDimensions();
  const time = useSharedValue(0);
  const clock = useFrameCallback(({ timeSincePreviousFrame }) => {
    if (timeSincePreviousFrame !== null) time.value += Math.min(50, timeSincePreviousFrame) / 1000;
  }, false);
  useEffect(() => {
    clock.setActive(motion);
    return () => clock.setActive(false);
  }, [clock, motion]);

  const haze = useAnimatedStyle(() => ({
    opacity: 0.72 + Math.sin(time.value * 0.17) * 0.12,
    transform: [{ translateX: Math.sin(time.value * 0.13) * 19 }, { translateY: Math.sin(time.value * 0.096) * 5 }],
  }));
  const warm = useAnimatedStyle(() => ({ opacity: 0.75 + Math.sin(time.value * 0.25) * 0.12 }));
  const cool = useAnimatedStyle(() => ({ opacity: 0.76 + Math.sin(time.value * 0.21 + 1.5) * 0.13 }));

  return <View style={[StyleSheet.absoluteFill, clippedSurface]} pointerEvents="none" aria-hidden>
    <Image source={width >= 680 ? require("../assets/dusk-ground.jpg") : require("../assets/lobby-wicket.jpg")}
      style={styles.backdrop} resizeMode="cover" accessible={false} testID="lobby-stadium-image" />
    <SurfaceLight testID="stadium-shade" stops={[[0, "#050911", 0.95], [0.26, "#070C17", 0.57], [0.5, "#101C28", 0.12],
      [0.77, "#080E1B", 0.56], [1, "#04070E", 1]]} />
    <Animated.View style={[styles.bloom, styles.warm, warm]}><FeatheredGlow color="#E5BE88" strength={0.19} /></Animated.View>
    <Animated.View style={[styles.bloom, styles.cool, cool]}><FeatheredGlow color="#82ABDB" strength={0.15} /></Animated.View>
    <Animated.View style={[styles.haze, haze]} testID="lobby-haze"><FeatheredGlow color="#A1B3CF" strength={0.15} /></Animated.View>
    <View style={StyleSheet.absoluteFill} testID="lobby-dust">
      {particles.map((particle, index) => <Dust key={index} particle={particle} time={time} />)}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  backdrop: { width: "100%", height: "100%", position: "absolute" },
  haze: { position: "absolute", bottom: "13%", left: "-12%", width: "124%", height: "38%" },
  bloom: { position: "absolute", width: "54%", height: "46%" },
  warm: { top: "23%", left: "-18%" },
  cool: { top: "31%", right: "-16%" },
  dust: { position: "absolute", borderRadius: 4, backgroundColor: "#EED3A2" },
});
