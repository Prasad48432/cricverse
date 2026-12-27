import { useId } from "react";
import type { PropsWithChildren } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import type { PressableProps, StyleProp, ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from "react-native-svg";

import { finishes } from "./game-design";

type GradientStop = readonly [offset: number, color: string, opacity?: number];

export const clippedSurface = { overflow: "hidden" } as const;
export const surfacePlane = 100;

// Anchor a native view to the surface first. The SVG should never size or position itself against its host.
export function SurfaceLayer({ children, testID }: PropsWithChildren<{ testID?: string }>) {
  return <View style={StyleSheet.absoluteFill} pointerEvents="none" aria-hidden
    accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID={testID ?? "surface-light"}>
    <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" pointerEvents="none">
      {children}
    </Svg>
  </View>;
}

export function SurfaceLight({ stops, axis = "vertical", testID }: {
  stops: readonly GradientStop[]; axis?: "vertical" | "horizontal"; testID?: string;
}) {
  const gradient = useId().replace(/[^a-zA-Z0-9_-]/g, "") + "-surface";
  return <SurfaceLayer testID={testID}>
    <Defs>
      <LinearGradient id={gradient} gradientUnits="userSpaceOnUse" x1={0} y1={0}
        x2={axis === "vertical" ? 0 : surfacePlane} y2={axis === "horizontal" ? 0 : surfacePlane}>
        {stops.map(([offset, color, opacity = 1]) => <Stop key={offset} offset={offset} stopColor={color} stopOpacity={opacity} />)}
      </LinearGradient>
    </Defs>
    <Rect width={surfacePlane} height={surfacePlane} fill={`url(#${gradient})`} />
  </SurfaceLayer>;
}

export function Finish({ kind }: { kind: keyof typeof finishes }) {
  const [light, middle, dark] = finishes[kind];
  return <SurfaceLight stops={[[0, light], [0.42, middle], [1, dark]]} />;
}

export function SurfaceGlow({ color, x = 70, y = 50, strength = 0.23 }: {
  color: string; x?: number; y?: number; strength?: number;
}) {
  const gradient = useId().replace(/[^a-zA-Z0-9_-]/g, "") + "-glow";
  return <SurfaceLayer>
    <Defs>
      <RadialGradient id={gradient} gradientUnits="userSpaceOnUse" cx={x} cy={y} rx={54} ry={76}>
        <Stop offset={0} stopColor={color} stopOpacity={strength} />
        <Stop offset={0.45} stopColor={color} stopOpacity={strength * 0.58} />
        <Stop offset={1} stopColor={color} stopOpacity={0} />
      </RadialGradient>
    </Defs>
    <Rect width={surfacePlane} height={surfacePlane} fill={`url(#${gradient})`} />
  </SurfaceLayer>;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const spring = { stiffness: 440, damping: 27, mass: 0.65 };

export function TactilePressable({ style, ...props }: Omit<PressableProps, "style" | "onPressIn" | "onPressOut"> & {
  style?: StyleProp<ViewStyle>;
}) {
  const scale = useSharedValue(1);
  const feedback = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return <AnimatedPressable {...props} style={[style, feedback]}
    onPressIn={() => { scale.value = withSpring(0.975, spring); }}
    onPressOut={() => { scale.value = withSpring(1, spring); }} />;
}

