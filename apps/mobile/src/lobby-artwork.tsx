import { useCallback, useEffect, useState } from "react";
import { Image, Platform, StyleSheet, View } from "react-native";
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import type { SharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import type { Format } from "./game-api";
import type { OpponentChoice } from "./game-mode";

type ArtworkSource = number | { uri: string; width: number; height: number };

const artwork: Record<OpponentChoice, Record<Format, ArtworkSource>> = {
  cpu: {
    test: require("../assets/home-page/solo/lobby-solo-test.webp"),
    // The supplied ODI and T20 filenames are reversed relative to the subjects.
    odi: require("../assets/home-page/solo/lobby-solo-t20.webp"),
    t20i: require("../assets/home-page/solo/lobby-solo-odi.webp"),
    ipl: require("../assets/home-page/solo/lobby-solo-ipl.webp"),
  },
  private: {
    test: require("../assets/home-page/private/lobby-private-test.webp"),
    odi: require("../assets/home-page/private/lobby-private-odi.webp"),
    t20i: require("../assets/home-page/private/lobby-private-t20.webp"),
    ipl: require("../assets/home-page/private/lobby-private-ipl.webp"),
  },
  public: {
    test: require("../assets/home-page/lobby/lobby-online-test.webp"),
    odi: require("../assets/home-page/lobby/lobby-online-odi.webp"),
    t20i: require("../assets/home-page/lobby/lobby-online-t20.webp"),
    ipl: require("../assets/home-page/lobby/lobby-online-ipl.webp"),
  },
};

const artworkByMode = Object.values(artwork);
const sources = artworkByMode.flatMap(Object.values);
const aspectRatio = 1086 / 1448;
const web = Platform.OS === "web";
let webPreloaded = false;

type Frame = "visible" | "staged" | "outgoing" | "incoming" | "preloading";

function PortraitFrame({ source, frame, motion, progress, onReady }: {
  source: ArtworkSource; frame: Frame; motion: boolean; progress: SharedValue<number>; onReady: (source: ArtworkSource) => void;
}) {
  const [decoded, setDecoded] = useState(false);
  useEffect(() => {
    if (frame === "staged" && decoded) onReady(source);
  }, [decoded, frame, onReady, source]);
  const style = useAnimatedStyle(() => ({
    opacity: frame === "visible" ? 1 : frame === "outgoing" ? 1 - progress.value : frame === "incoming" ? progress.value : 0,
    transform: [{ scale: frame === "incoming" ? 0.985 + 0.015 * progress.value : 1 }],
  }));
  return <Animated.View style={[styles.frame, motion ? style : { opacity: Number(frame === "visible" || frame === "outgoing") },
      frame === "incoming" && styles.foreground]}
    testID={frame === "visible" || frame === "incoming" ? "lobby-character-artwork" : undefined}>
    <Image source={source} resizeMode="contain" resizeMethod="resize" fadeDuration={0} style={styles.image}
      accessible={false} onLoad={() => setDecoded(true)} />
  </Animated.View>;
}

export function LobbyArtwork({ format, opponent, motion, drift }: {
  format: Format; opponent: OpponentChoice; motion: boolean; drift: SharedValue<number>;
}) {
  const selected = artwork[opponent][format];
  const [{ shown, fadingTo }, setFrames] = useState<{ shown: ArtworkSource; fadingTo: ArtworkSource | null }>(
    () => ({ shown: selected, fadingTo: null }),
  );
  const [bounds, setBounds] = useState({ width: 0, height: 0 });
  const staged = fadingTo ?? (selected !== shown ? selected : null);
  const progress = useSharedValue(0);

  useEffect(() => {
    if (!web || webPreloaded) return;
    webPreloaded = true;
    for (const source of sources) {
      const uri = typeof source === "number" ? Image.resolveAssetSource?.(source)?.uri : source.uri;
      if (uri) void Image.prefetch(uri).catch(() => undefined);
    }
  }, []);

  const finish = useCallback((source: ArtworkSource) => {
    setFrames((previous) => previous.fadingTo === source ? { shown: source, fadingTo: null } : previous);
  }, []);
  useEffect(() => {
    if (fadingTo === null) return;
    if (!motion) {
      finish(fadingTo);
      return;
    }
    progress.value = withTiming(1, { duration: 300, easing: Easing.inOut(Easing.cubic) }, (finished) => {
      if (finished) scheduleOnRN(finish, fadingTo);
    });
    return () => cancelAnimation(progress);
  }, [fadingTo, finish, motion, progress]);

  const onReady = useCallback((source: ArtworkSource) => {
    if (source !== staged || fadingTo !== null) return;
    if (motion) progress.value = 0;
    setFrames(motion ? { shown, fadingTo: source } : { shown: source, fadingTo: null });
  }, [fadingTo, motion, progress, shown, staged]);

  const parallax = useAnimatedStyle(() => ({ transform: [{ translateX: drift.value }] }));
  const top = Math.max(bounds.height * 0.21, 95 + bounds.height * 0.03);
  const width = Math.min(bounds.width, Math.max(0, bounds.height - top) * aspectRatio);
  // Keep the other two modes ready at the current format on native. The selected
  // format also loads in place before the outgoing frame starts to fade.
  const warm = new Set(web ? [] : artworkByMode.map((mode) => mode[format]));
  warm.add(shown);
  if (staged !== null) warm.add(staged);

  return <View style={styles.stage} pointerEvents="none" aria-hidden
    onLayout={({ nativeEvent: { layout: { width: nextWidth, height: nextHeight } } }) => {
      setBounds((previous) => previous.width === nextWidth && previous.height === nextHeight
        ? previous : { width: nextWidth, height: nextHeight });
    }}>
    {width > 0 && <Animated.View style={[{ width, height: width / aspectRatio }, parallax]}>
      {sources.map((source, index) => warm.has(source) &&
        <PortraitFrame key={index} source={source} motion={motion} progress={progress} onReady={onReady}
          frame={source === shown ? fadingTo === null ? "visible" : "outgoing" :
            source === fadingTo ? "incoming" : source === staged ? "staged" : "preloading"} />)}
    </Animated.View>}
  </View>;
}

const styles = StyleSheet.create({
  stage: { position: "absolute", top: 0, left: "2%", right: "2%", bottom: 0, alignItems: "center", justifyContent: "flex-end" },
  frame: { ...StyleSheet.absoluteFill, transformOrigin: "center bottom" },
  foreground: { zIndex: 1 },
  image: { width: "100%", height: "100%" },
});
