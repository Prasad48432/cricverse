import * as Haptics from "expo-haptics";
import { useId } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Path, Stop } from "react-native-svg";

import { font, palette, playMotion, radius, space } from "./game-design";
import { Finish, TactilePressable, clippedSurface } from "./game-surface";

const tabs = [
  { name: "Friends", icon: "friends", live: true },
  { name: "Rankings", icon: "rank", live: false },
  { name: "Home", icon: "home", live: true },
  { name: "Challenges", icon: "challenge", live: false },
  { name: "Store", icon: "store", live: true },
] as const;
const tabHeight = 65;
const playLift = 12;
export const lobbyDockHeight = tabHeight + playLift + 1;

const shapes = {
  home: "M3 11 13 3l10 8v11h-7v-7h-6v7H3z",
  friends: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM3 22v-2a7 7 0 0 1 7-6h4a7 7 0 0 1 7 6v2ZM19 5a3.5 3.5 0 0 1 0 7m3 3a5 5 0 0 1 2 4v3",
  challenge: "M13 3 22 8v10l-9 5-9-5V8z M13 7l5 3v6l-5 3-5-3v-6z M13 11l2 2-2 2-2-2z",
  rank: "M8 4h10v6a5 5 0 0 1-4 5v4h4v3H8v-3h4v-4a5 5 0 0 1-4-5Zm0 2H3v2a4 4 0 0 0 5 4m10-6h5v2a4 4 0 0 1-5 4",
  store: "M5 8h16l2 14H3z M9 10V7a4 4 0 0 1 8 0v3",
};

function NavigationIcon({ icon, active }: { icon: keyof typeof shapes; active: boolean }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "") + "-nav";
  const play = icon === "home" && active;
  return <Svg width={play ? 29 : 23} height={play ? 29 : 23} viewBox="0 0 26 26" aria-hidden>
    <Defs>
      <LinearGradient id={id} x1="0%" y1="0%" x2="0%" y2="100%">
        <Stop offset="0" stopColor={play ? "#3B2D18" : active ? "#FEFFFF" : "#B0BBC6"} />
        <Stop offset="0.53" stopColor={play ? "#1A1814" : active ? "#C8D1DA" : "#6F7A86"} />
        <Stop offset="1" stopColor={play ? "#111111" : active ? "#7F95AB" : "#414952"} />
      </LinearGradient>
    </Defs>
    <Path d={shapes[icon]} fill={`url(#${id})`} fillRule="evenodd"
      stroke={play ? "#503C24" : active ? "#E3EDF5" : "#88929D"} strokeWidth={0.75} strokeLinejoin="round" />
  </Svg>;
}

export function LobbyNavigation({ friends, store, onHome, onFriends, onStore }: {
  friends: boolean; store: boolean; onHome: () => void; onFriends: () => void; onStore: () => void;
}) {
  return <View style={styles.dock} testID="lobby-navigation">
    <View style={styles.bar} pointerEvents="none" aria-hidden testID="lobby-nav-surface" />
    {tabs.map(({ name, icon, live }) => {
      const active = icon === (friends ? "friends" : store ? "store" : "home");
      const play = icon === "home" && active;
      const disabled = !live;
      return <TactilePressable key={name} accessibilityRole="button"
        accessibilityLabel={live ? name : name + " · Coming soon"} accessibilityState={{ disabled, selected: active }}
        disabled={disabled} onPress={() => {
          if (Platform.OS !== "web") void Haptics.selectionAsync().catch(() => undefined);
          if (icon === "friends") onFriends();
          else if (icon === "store") onStore();
          else onHome();
        }} style={[styles.tab, play && styles.playTab, disabled && styles.disabled]}>
        <View style={[styles.icon, play && styles.playFace]} testID={play ? "lobby-home-face" : undefined}>
          {play && <Finish kind="gold" />}
          {active && !play && <Animated.View entering={FadeIn.duration(playMotion.reveal)} style={styles.reflection}>
            <Finish kind="graphite" />
          </Animated.View>}
          <View><NavigationIcon icon={icon} active={active} /></View>
        </View>
        <Text style={[styles.label, (active || play) && styles.selected]} numberOfLines={1}>{name}</Text>
      </TactilePressable>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  dock: { width: "100%", maxWidth: 640, minHeight: lobbyDockHeight, alignSelf: "center", flexDirection: "row",
    alignItems: "flex-end", paddingHorizontal: space.xs },
  bar: { ...StyleSheet.absoluteFill, top: playLift, borderTopColor: "#695C47", borderTopWidth: 1, backgroundColor: "#0A0F18" },
  tab: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0, minHeight: tabHeight, alignItems: "center", justifyContent: "flex-end",
    gap: 4, paddingBottom: 8 },
  icon: { width: 40, height: 32, alignItems: "center", justifyContent: "center" },
  reflection: { ...StyleSheet.absoluteFill, borderRadius: radius.md, ...clippedSurface, borderWidth: 1,
    borderColor: palette.line, borderTopColor: palette.rim },
  playTab: { minHeight: tabHeight + playLift },
  playFace: { width: 66, height: 47, borderRadius: 12, borderWidth: 1, borderColor: "#E6CF9B", ...clippedSurface,
    backgroundColor: palette.accent },
  label: { color: palette.muted, fontFamily: font.strong, fontSize: 8, lineHeight: 11, letterSpacing: 0.55, textTransform: "uppercase" },
  selected: { color: palette.ink },
  disabled: { opacity: 0.63 },
});
