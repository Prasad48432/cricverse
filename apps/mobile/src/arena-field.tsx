import { useEffect } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated";

import type { FieldProps } from "./field-types";
import { palette, radius, space } from "./game-design";

export function ArenaField({ delivery, runs, wicket, motion, color }: FieldProps) {
  const { width } = useWindowDimensions();
  const size = Math.min(256, width - 72);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const impact = useSharedValue(0);
  useEffect(() => {
    const direction = delivery * 2.4;
    const distance = wicket ? 0 : size * Math.min(0.47, 0.09 + runs * 0.064);
    x.value = 0;
    y.value = size * 0.13;
    const targetX = distance * Math.cos(direction);
    const targetY = distance * Math.sin(direction);
    const timing = { duration: 250, easing: Easing.out(Easing.cubic) };
    x.value = motion ? withTiming(targetX, timing) : targetX;
    y.value = motion ? withTiming(targetY, timing) : targetY;
    impact.value = 0;
    if (motion && (wicket || runs >= 4)) impact.value = withDelay(120, withTiming(1, { duration: 380 }));
    return () => { cancelAnimation(x); cancelAnimation(y); cancelAnimation(impact); };
  }, [delivery, impact, motion, runs, size, wicket, x, y]);
  const trail = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value }] }));
  const ripple = useAnimatedStyle(() => ({
    opacity: Math.sin(impact.value * Math.PI) * 0.7,
    transform: [{ translateX: x.value }, { translateY: y.value }, { scale: 0.3 + impact.value * 2.5 }],
  }));
  const ball = wicket || runs >= 4 ? 10 : 7;
  return <View style={styles.surface} aria-hidden>
    <View style={[styles.ground, { width: size, height: size, borderRadius: size / 2 }]} testID="match-boundary">
      <View style={[styles.ring, { width: size * 0.81, height: size * 0.81, borderRadius: size / 2 }]}>
        <View style={[styles.inner, { width: size * 0.64, height: size * 0.64, borderRadius: size / 2 }]}>
          <View style={[styles.strip, { height: size * 0.34, width: size * 0.12 }]}>
            {[0, 1].map((end) => <View key={end} style={styles.crease}><View style={styles.stumps} /></View>)}
          </View>
        </View>
      </View>
      <Animated.View style={[styles.impact, { borderColor: color }, ripple]} />
      <Animated.View style={[styles.ball, { backgroundColor: wicket ? palette.errorText : color,
        width: ball, height: ball, marginLeft: -ball / 2, marginTop: -ball / 2 }, trail]} />
    </View>
  </View>;
}

const styles = StyleSheet.create({
  surface: { alignItems: "center", paddingVertical: space.md, borderRadius: radius.md, backgroundColor: palette.inset },
  ground: { justifyContent: "center", alignItems: "center", borderWidth: 2, borderColor: "#74A78C", backgroundColor: "#234D3F" },
  ring: { justifyContent: "center", alignItems: "center", backgroundColor: "#2A5948" },
  inner: { justifyContent: "center", alignItems: "center", borderWidth: 1, borderStyle: "dashed", borderColor: "#79A992", backgroundColor: "#306450" },
  strip: { backgroundColor: "#B5A67E", borderRadius: 2, justifyContent: "space-between", paddingVertical: 9 },
  crease: { alignItems: "center", borderTopWidth: 1, borderColor: "#F6EDD6" },
  stumps: { width: 7, height: 2, backgroundColor: "#F6EDD6", borderRadius: 1 },
  ball: { position: "absolute", left: "50%", top: "50%", borderRadius: 8, borderWidth: 1, borderColor: palette.ink },
  impact: { position: "absolute", left: "50%", top: "50%", width: 18, height: 18, marginLeft: -9, marginTop: -9,
    borderRadius: 9, borderWidth: 1 },
});
