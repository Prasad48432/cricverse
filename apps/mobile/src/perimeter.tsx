import { useCallback, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { Easing, cancelAnimation, useAnimatedProps, useFrameCallback, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import Svg, { Path, Rect } from "react-native-svg";

import { palette } from "./game-design";

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedRect = Animated.createAnimatedComponent(Rect);
export const clockWarningColors = { amber: "#F4CF68", red: palette.errorText } as const;
type ClockWarning = keyof typeof clockWarningColors;

export function clockWarning(seconds: number): ClockWarning | undefined {
  return seconds <= 5 ? "red" : seconds <= 10 ? "amber" : undefined;
}

export function useClockPulse(warning: ClockWarning | undefined, motion: boolean) {
  const pulse = useSharedValue(1);
  useEffect(() => {
    pulse.value = 1;
    if (warning && motion) {
      pulse.value = withRepeat(withTiming(0.14, { duration: warning === "red" ? 360 : 650,
        easing: Easing.inOut(Easing.sin) }), -1, true);
    }
    return () => cancelAnimation(pulse);
  }, [motion, pulse, warning]);
  return pulse;
}

export function Perimeter({ color, radius, motion, deadline, duration, offset = 0, warning }: {
  color: string; radius: number; motion: boolean; deadline?: number; duration?: number; offset?: number; warning?: ClockWarning;
}) {
  const [{ width, height }, setSize] = useState({ width: 0, height: 0 });
  const countdown = deadline !== undefined;
  const position = useSharedValue(0);
  const pulse = useClockPulse(warning, motion);
  const inset = countdown ? 1 : 2;
  const corner = Math.max(0, Math.min(countdown ? radius - inset : radius, Math.min(width, height) / 2 - inset));
  const right = width - inset;
  const bottom = height - inset;
  const length = Math.max(1, 2 * (width + height - 4 * inset - 4 * corner) + 2 * Math.PI * corner);
  const updateClock = useCallback(() => {
    "worklet";
    if (deadline === undefined || !duration) return;
    const remaining = Math.max(0, Math.min(duration, deadline - Date.now() / 1000 - offset));
    position.value = 1 - remaining / duration;
  }, [deadline, duration, offset, position]);
  const frame = useFrameCallback(updateClock, false);
  useEffect(() => {
    if (countdown) {
      updateClock();
      frame.setActive(motion);
      return () => frame.setActive(false);
    }
    position.value = 0;
    if (motion) position.value = withRepeat(withTiming(1, { duration: 3000, easing: Easing.linear }), -1);
    return () => cancelAnimation(position);
  }, [countdown, frame, motion, position, updateClock]);
  const stroke = useAnimatedProps(() => ({
    strokeDashoffset: -length * position.value,
    opacity: 0.7 + 0.3 * pulse.value,
  }));
  const track = useAnimatedProps(() => ({ opacity: warning ? 0.26 + 0.38 * pulse.value : 0.27 }));
  const tint = useAnimatedProps(() => ({ opacity: 0.025 + 0.1 * pulse.value }));
  const lead = useAnimatedProps(() => ({ strokeDashoffset: -length * position.value + 17 }));
  const d = `M${width / 2} ${inset} H${right - corner} A${corner} ${corner} 0 0 1 ${right} ${inset + corner}
    V${bottom - corner} A${corner} ${corner} 0 0 1 ${right - corner} ${bottom}
    H${inset + corner} A${corner} ${corner} 0 0 1 ${inset} ${bottom - corner}
    V${inset + corner} A${corner} ${corner} 0 0 1 ${inset + corner} ${inset} Z`;
  return <View style={StyleSheet.absoluteFill} pointerEvents="none" aria-hidden
    onLayout={({ nativeEvent: { layout: size } }) => setSize({ width: size.width, height: size.height })}>
    {width > 5 && height > 5 && <Svg width={width} height={height}>
      {countdown ? <>
        {warning && <AnimatedRect width={width} height={height} rx={radius} fill={color} animatedProps={tint} />}
        <AnimatedPath d={d} fill="none" stroke={color} strokeWidth={1.5} animatedProps={track} />
        <AnimatedPath d={d} fill="none" stroke={color} strokeWidth={1.5}
          strokeDasharray={[length, length]} animatedProps={stroke} />
      </> : <Path d={d} fill="none" stroke={color} strokeOpacity={0.5} strokeWidth={1.2} />}
      {motion && !countdown && <AnimatedPath d={d} fill="none" stroke={color} strokeOpacity={0.42} strokeWidth={4}
        strokeLinecap="round" strokeDasharray={[34, Math.max(1, length - 34)]} animatedProps={lead} />}
      {motion && !countdown && <AnimatedPath d={d} fill="none" stroke="#FFF1C8" strokeWidth={1.8}
        strokeLinecap="round" strokeDasharray={[17, Math.max(1, length - 17)]} animatedProps={stroke} />}
    </Svg>}
  </View>;
}
