import { useEffect, useState } from "react";
import { Image, Platform, Share, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeInDown, cancelAnimation, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";

import { FORMATS } from "./game-api";
import { Portrait, Versus, avatarSource } from "./game-art";
import { font, palette, playMotion, radius, space } from "./game-design";
import { GameIcon } from "./game-icon";
import { SurfaceGlow, SurfaceLight, clippedSurface } from "./game-surface";
import { Action, ui } from "./game-ui";
import type { Room } from "./online";

const ground = require("../assets/dusk-ground.jpg");
const sparks = [[-44, -15], [-32, -40], [12, -46], [42, -25], [47, 13], [22, 38], [-26, 34]] as const;

function Spark({ x, y, index }: { x: number; y: number; index: number }) {
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.value = withTiming(1, { duration: 720 + index * 36, easing: playMotion.easeOut });
    return () => cancelAnimation(progress);
  }, [index, progress]);
  const travel = useAnimatedStyle(() => ({
    opacity: Math.sin(progress.value * Math.PI) * 0.94,
    transform: [{ translateX: x * progress.value }, { translateY: y * progress.value }, { rotate: "45deg" },
      { scale: 1.15 - progress.value * 0.65 }],
  }));
  return <Animated.View style={[styles.spark, travel, index % 3 === 0 && styles.brightSpark]} />;
}

function RoomSeat({ member, ready, local, live }: {
  member?: Room["members"][number]; ready: boolean; local?: boolean; live: boolean;
}) {
  const color = local ? palette.local : palette.opponent;
  const offline = !!member && !local && !member.connected;
  const [entrances, setEntrances] = useState(0);
  const connected = live && !!member && !offline;
  useEffect(() => {
    if (connected && !local) setEntrances((value) => value + 1);
  }, [connected, local]);
  const state = offline ? "Reconnecting" : !member ? "Waiting for a rival" : ready ? "Ready" : "Not ready";
  const statusColor = offline ? palette.opponentText : ready ? palette.success : palette.muted;
  return <View style={[styles.seat, member && !offline && { borderColor: color + "66" }]}
    testID={local ? "room-local-seat" : "room-rival-seat"}>
    <SurfaceLight stops={[[0, palette.raised], [0.7, palette.inset], [1, palette.inset]]} />
    {member && !offline && <SurfaceGlow color={color} x={50} y={12} strength={0.28} />}
    <Text style={[styles.seatLabel, { color: local ? palette.localText : palette.opponentText }]}>{local ? "YOU" : "OPPONENT"}</Text>
    <View style={styles.portraitFrame}>
      <Animated.View key={member ? "occupied" : "open"} entering={FadeInDown.duration(320)}
        style={offline && styles.offline}>
        {member ? <Portrait name={member.name} source={avatarSource(member.avatar)} color={color} size={65} /> :
          <View style={styles.emptyPortrait}><GameIcon name="friends" color={palette.muted} size={28} /></View>}
      </Animated.View>
      {connected && entrances > 0 && <View key={entrances} style={styles.sparkOrigin} pointerEvents="none" aria-hidden testID="room-join-sparkles">
        {sparks.map(([x, y], index) => <Spark key={x} x={x} y={y} index={index} />)}
      </View>}
    </View>
    <Text style={[styles.seatName, offline && styles.offline]} numberOfLines={1}>{member?.name ?? "Open seat"}</Text>
    <View style={styles.presence} accessibilityLiveRegion="polite">
      {offline ? <GameIcon name="offline" color={statusColor} size={12} /> :
        ready ? <GameIcon name="check" color={statusColor} size={12} /> :
        <View style={[styles.dot, { backgroundColor: member ? color : palette.rim }]} />}
      <Text numberOfLines={1} style={[ui.micro, styles.presenceText, { color: statusColor }]}>{state}</Text>
    </View>
  </View>;
}

export function RoomLobby({ room, live, pending, onReady, onStart, onExit }: {
  room: Room; live: boolean; pending: boolean; onReady: () => void; onStart: () => void; onExit: () => void;
}) {
  const own = room.members.find((member) => member.seat === room.seat);
  const rival = room.members.find((member) => member.seat !== room.seat);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [copyState, setCopyState] = useState<"idle" | "copied" | "manual">("idle");
  const ready = room.ready[room.seat];
  const canStart = live && !pending && !!own?.connected && !!rival?.connected && room.ready.every(Boolean);
  const format = FORMATS[room.options.format];

  async function shareCode() {
    if (Platform.OS !== "web") {
      try { await Share.share({ message: "CRICVERSE room code " + room.code }); }
      catch { setCopyState("manual"); }
      return;
    }
    try {
      await navigator.clipboard.writeText(room.code);
      setCopyState("copied");
    } catch { setCopyState("manual"); }
  }

  return <View style={styles.lobby}>
    <View style={styles.hero} testID="room-hero" onLayout={({ nativeEvent: { layout } }) => {
      setSize((previous) => previous.width === layout.width && previous.height === layout.height ?
        previous : { width: layout.width, height: layout.height });
    }}>
      {size.width > 0 && <Image source={ground} style={[styles.ground, size]} resizeMode="cover"
        accessible={false} testID="room-stadium" />}
      <SurfaceLight stops={[[0, palette.bg, 0.36], [0.38, palette.bg, 0.08], [0.76, palette.bg, 0.63], [1, palette.bg, 1]]} />
      <SurfaceLight axis="horizontal" stops={[[0, palette.bg, 0.75], [0.58, palette.bg, 0.30], [1, palette.bg, 0]]} />
      <View style={styles.heroHeading}>
        <View style={styles.format}><GameIcon name={rival ? "friends" : "private"} color={format.color} size={13} />
          <Text style={[styles.formatText, { color: format.color }]}>{format.label} · {room.options.mode === "roles" ? "ROLE-BASED" : "CLASSIC"}</Text>
        </View>
        <Animated.Text key={rival ? "paired" : "private"} entering={FadeIn.duration(300)} accessibilityRole="header"
          style={styles.title}>{rival ? "Match Found" : "Private Room"}</Animated.Text>
      </View>
      <View style={styles.invitation}>
        <View style={ui.flex}>
          <Text style={styles.codeLabel}>ROOM CODE</Text>
          <Text selectable style={styles.code} testID="room-code">{room.code}</Text>
        </View>
        <Action label={Platform.OS === "web" ? "Copy room code" : "Share room code"}
          text={copyState === "copied" ? "Copied" : Platform.OS === "web" ? "Copy" : "Share"}
          icon={copyState === "copied" ? "check" : Platform.OS === "web" ? "copy" : "share"}
          compact onPress={() => { void shareCode(); }} />
      </View>
    </View>
    {copyState === "manual" && <Text style={styles.hint} accessibilityLiveRegion="polite">Select the room code to copy it.</Text>}
    {room.options.stake !== undefined && <View style={ui.panel}>
      <Text style={ui.subtitle}>{room.options.stake ? `${room.options.stake} Match Coins per player` : "Free match"}</Text>
      {!!room.options.stake && <Text style={ui.muted}>
        Winner receives {(room.options.stake * 2).toLocaleString()} Match Coins. A tie or draw returns both entries. Each seat starts with all four powers.
      </Text>}
    </View>}
    <View style={styles.versus}>
      <RoomSeat member={own} ready={ready} local live={live} />
      <RoomSeat member={rival} ready={!!rival && room.ready[rival.seat]} live={live} />
      <View style={styles.versusBadge} pointerEvents="none" aria-hidden><Versus size={38} /></View>
    </View>
    <View style={room.seat === 0 ? styles.controls : styles.guestControls}>
      <View style={room.seat === 0 ? ui.flex : styles.fullWidth}>
        <Action label={ready ? "Unready" : "Ready"} variant={ready ? "secondary" : "primary"}
          icon={ready ? "check" : undefined} text={ready ? "Unready" : undefined} disabled={pending} onPress={onReady} />
      </View>
      {room.seat === 0 ? <View style={ui.flex}>
        <Action label="Start draft" text="Start draft" icon="play" variant={canStart ? "feature" : "secondary"}
          disabled={!canStart} onPress={onStart} />
      </View> : <Text style={styles.hint}>The host starts once both players are ready and connected.</Text>}
    </View>
    {rival && !rival.connected && <Text style={styles.hint} accessibilityLiveRegion="polite">
      Waiting for your opponent to reconnect.
    </Text>}
    <View style={styles.roomFooter}>
      {room.expires_at && <Text style={[ui.micro, ui.flex]}>
        Expires {new Date(room.expires_at * 1000).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
      </Text>}
      <Action label={room.seat === 0 ? "Close room" : "Leave room"} text={room.seat === 0 ? "Close room" : "Leave room"}
        variant="quiet" icon="exit" compact disabled={pending} onPress={onExit} />
    </View>
  </View>;
}

const styles = StyleSheet.create({
  lobby: { gap: space.md },
  hero: { minHeight: 224, justifyContent: "space-between", gap: space.lg, padding: space.md,
    borderRadius: radius.xl, borderWidth: 1, borderColor: palette.line,
    backgroundColor: palette.inset, ...clippedSurface },
  ground: { position: "absolute", top: 0, left: 0 },
  heroHeading: { gap: space.xs, paddingHorizontal: space.xs },
  format: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: space.xs, paddingVertical: 5,
    paddingHorizontal: space.xs, borderRadius: radius.sm, backgroundColor: "#0D1118BA" },
  formatText: { fontFamily: font.strong, fontSize: 10, letterSpacing: 1.15 },
  title: { color: palette.ink, fontFamily: font.display, fontSize: 45, lineHeight: 48, textTransform: "uppercase" },
  invitation: { ...ui.split, paddingHorizontal: space.sm, paddingVertical: space.xs, minHeight: 67,
    backgroundColor: "#111820E8", borderRadius: radius.md, borderWidth: 1, borderColor: palette.rim },
  codeLabel: { color: palette.muted, fontFamily: font.strong, fontSize: 9, letterSpacing: 1.6 },
  code: { color: palette.accent, fontSize: 32, lineHeight: 35, fontFamily: font.display, letterSpacing: 3.5,
    fontVariant: ["tabular-nums"] },
  versus: { flexDirection: "row", alignItems: "stretch", gap: space.md, position: "relative" },
  seat: { ...ui.flex, alignItems: "center", gap: space.xs, paddingVertical: space.md, paddingHorizontal: space.sm,
    borderRadius: radius.lg, borderWidth: 1, borderColor: palette.line, backgroundColor: palette.inset, ...clippedSurface },
  seatLabel: { fontFamily: font.strong, fontSize: 9, letterSpacing: 1.6 },
  portraitFrame: { width: 84, height: 75, alignItems: "center", justifyContent: "center" },
  emptyPortrait: { width: 65, height: 65, borderRadius: radius.pill, borderWidth: 1, borderStyle: "dashed",
    borderColor: palette.rim, alignItems: "center", justifyContent: "center", backgroundColor: palette.inset },
  seatName: { width: "100%", textAlign: "center", color: palette.ink, fontFamily: font.display, fontSize: 23, lineHeight: 25 },
  presence: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5,
    maxWidth: "100%", minHeight: 22, paddingHorizontal: space.xs, borderRadius: radius.pill, backgroundColor: "#070A0F8A" },
  presenceText: { flexShrink: 1 },
  dot: { width: 5, height: 5, borderRadius: radius.pill },
  offline: { opacity: 0.42 },
  sparkOrigin: { position: "absolute", top: "50%", left: "50%" },
  spark: { position: "absolute", width: 4, height: 4, backgroundColor: palette.accent },
  brightSpark: { width: 6, height: 6, backgroundColor: "#FFF1C8" },
  versusBadge: { position: "absolute", left: "50%", top: "50%", marginLeft: -19, marginTop: -13 },
  controls: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.sm },
  guestControls: { gap: space.sm },
  fullWidth: { width: "100%" },
  hint: { ...ui.micro, textAlign: "center", flexGrow: 1 },
  roomFooter: { ...ui.split, justifyContent: "flex-end", flexWrap: "wrap" },
});
