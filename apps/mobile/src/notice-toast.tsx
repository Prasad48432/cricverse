import { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { font, overlayElevation, palette, radius, space, type } from "./game-design";
import { GameIcon } from "./game-icon";
import type { OnlineNotice } from "./online";

const fadeDuration = 240;

export function NoticeToast({ notice }: { notice: OnlineNotice }) {
  const { top } = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const opacity = useSharedValue(reduceMotion ? 1 : 0);
  useEffect(() => {
    const remaining = notice.expiresAt - Date.now();
    opacity.value = reduceMotion ? 1 : withTiming(1, { duration: 160 });
    const timer = setTimeout(() => {
      opacity.value = reduceMotion ? 0 : withTiming(0, { duration: fadeDuration });
    }, Math.max(0, remaining - fadeDuration));
    return () => { clearTimeout(timer); cancelAnimation(opacity); };
  }, [notice, opacity, reduceMotion]);
  const fade = useAnimatedStyle(() => ({ opacity: opacity.value,
    transform: [{ translateY: reduceMotion ? 0 : (1 - opacity.value) * -6 }] }));

  return <View pointerEvents="none" style={[styles.overlay, { top: top + 64 }]}>
    <Animated.View style={[styles.toast, fade]} testID="notice-toast">
      <View style={styles.icon} aria-hidden><GameIcon name="flag" size={15} color={palette.accent} /></View>
      <Text style={styles.message} role="status" accessibilityLiveRegion="polite">{notice.message}</Text>
    </Animated.View>
  </View>;
}

const styles = StyleSheet.create({
  overlay: { position: "absolute", left: space.md, right: space.md, zIndex: 10, alignItems: "center" },
  toast: { maxWidth: 370, flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.sm,
    paddingVertical: 8, borderRadius: radius.lg, borderWidth: 1, borderColor: "#D4B47765",
    backgroundColor: "#171F29", ...overlayElevation },
  icon: { width: 28, height: 28, borderRadius: radius.pill, backgroundColor: palette.goldInset,
    alignItems: "center", justifyContent: "center" },
  message: { flexShrink: 1, color: palette.ink, fontFamily: font.medium, fontSize: type.label, lineHeight: 18 },
});
