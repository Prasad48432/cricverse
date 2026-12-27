import { useEffect, useState } from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";

import { POWERS } from "./game-api";
import type { Draft, Power } from "./game-api";
import { font, layout, palette, radius, space } from "./game-design";
import { GameIcon } from "./game-icon";
import { SurfaceGlow, SurfaceLight, TactilePressable } from "./game-surface";
import { ui } from "./game-ui";
import type { PowerInventory, Seat } from "./online";

export const draftPowers: readonly Power[] = ["reroll", "double", "prime", "swap"];
const tokens: Record<Power, { color: string; image: number }> = {
  reroll: { color: palette.localText, image: require("../assets/powers/reroll.webp") },
  double: { color: "#F58AB4", image: require("../assets/powers/double_pick.webp") },
  prime: { color: "#F6D163", image: require("../assets/powers/prime.webp") },
  swap: { color: "#FFAA70", image: require("../assets/powers/swap.webp") },
};

export const powerColor = (power: Power) => tokens[power].color;

export function doublePickActive(draft: Draft, seat: Seat) {
  return draft.double_active ?? (!draft.powers[seat].includes("double") && !!draft.pool && draft.picks_due > 1);
}

export function PowerWash({ power, strong = false }: { power: Power; strong?: boolean }) {
  const color = powerColor(power);
  return <SurfaceLight axis="horizontal" stops={[[0, color, strong ? 0.30 : 0.21], [0.55, color, strong ? 0.17 : 0.11],
    [1, color, strong ? 0.1 : 0.05]]} />;
}

export function PowerFlash({ power }: { power: Power }) {
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.value = 0;
    progress.value = withTiming(1, { duration: 720, easing: Easing.out(Easing.cubic) });
    return () => cancelAnimation(progress);
  }, [power, progress]);
  const light = useAnimatedStyle(() => ({ opacity: Math.sin(progress.value * Math.PI) * 0.9,
    transform: [{ translateX: -22 + progress.value * 44 }] }));
  return <Animated.View style={[StyleSheet.absoluteFill, light]} pointerEvents="none" aria-hidden>
    <SurfaceGlow color={powerColor(power)} x={24} strength={0.55} />
  </Animated.View>;
}

export function PowerCue({ power, title = POWERS[power].title, caption, motion, secondary }: {
  power: Power; title?: string; caption?: string; motion: boolean; secondary?: Power;
}) {
  const color = powerColor(power);
  const glow = useSharedValue(1);
  useEffect(() => {
    glow.value = 1;
    if (motion) glow.value = withRepeat(withTiming(0.35, { duration: 1080, easing: Easing.inOut(Easing.sin) }), -1, true);
    return () => cancelAnimation(glow);
  }, [glow, motion, power]);
  const twinkle = useAnimatedStyle(() => ({ opacity: glow.value, transform: [{ translateY: 2 * (1 - glow.value) }] }));
  return <View style={styles.cue} testID={`power-cue-${power}`}>
    <Animated.View pointerEvents="none" aria-hidden style={[styles.sparkles, twinkle]}>
      <Svg width={64} height={38} viewBox="0 0 64 38">
        <Path d="M39 4l1.5 4.5L45 10l-4.5 1.5L39 16l-1.5-4.5L33 10l4.5-1.5zM54 19l1 3 3 1-3 1-1 3-1-3-3-1 3-1zM23 27l1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1z"
          fill={color} fillOpacity={0.78} />
      </Svg>
    </Animated.View>
    <PowerToken power={power} size={26} />
    <View style={styles.cueCopy} accessibilityLiveRegion="polite">
      <Text style={[styles.cueTitle, { color }]}>{title}</Text>
      {caption && <Text style={styles.cueCaption}>{caption}</Text>}
    </View>
    {secondary && <PowerToken power={secondary} size={23} />}
  </View>;
}

export function PowerToken({ power, size, inactive = false }: { power: Power; size: number; inactive?: boolean }) {
  return <Image source={tokens[power].image} resizeMode="contain" accessible={false} aria-hidden
    style={{ width: size, height: size, opacity: inactive ? 0.43 : 1 }} />;
}

export function DraftPowerDock({ draft, seat, locked, active, onPress }: {
  draft: Draft; seat: Seat; locked: boolean; active: Power | null; onPress: (power: Power) => void;
}) {
  const squad = draft.squads[seat];
  const ready = {
    reroll: !!draft.pool,
    double: !!draft.pool && draft.picks_due === 1 && squad.length < 10,
    prime: draft.offer.some((card) => card.prime_preview),
    swap: !!draft.pool && squad.length > 0,
  };
  return <View style={styles.dock} testID="draft-power-dock">{draftPowers.map((power) => {
    const unused = draft.powers[seat].includes(power);
    const remaining = draft.inventory?.[power] ?? Number(unused);
    const double = power === "double" && doublePickActive(draft, seat);
    const selected = active === power || double;
    const canCancel = double && !!draft.double_active;
    const disabled = locked || (!canCancel && (!remaining || !unused || !ready[power])) || (active === "swap" && power !== "swap");
    const status = selected ? "Active" : !unused && !!draft.inventory ? "Used this match" :
      !remaining ? "No inventory" : disabled ? "Unavailable now" : "Available";
    const color = powerColor(power);
    return <TactilePressable key={power} accessibilityRole="button"
      accessibilityLabel={POWERS[power].title}
      accessibilityHint={remaining + " owned. " + status + ". " + (canCancel ? "Tap to cancel. " : "") + POWERS[power].detail}
      accessibilityState={{ disabled, selected }} aria-pressed={selected} disabled={disabled} onPress={() => onPress(power)}
      style={styles.power}>
      <View style={styles.face}>
        <PowerToken power={power} size={43} inactive={disabled && !selected} />
        <Text style={[styles.count, { color: disabled && !selected ? palette.muted : color }]} aria-hidden>{remaining}</Text>
      </View>
      <Text style={[styles.label, selected && { color }]} numberOfLines={1}>{POWERS[power].title}</Text>
      <View style={styles.powerStatus}>
        {selected && <GameIcon name="check" size={10} color={color} />}
        <Text style={[styles.status, selected && { color, fontFamily: font.strong }]} numberOfLines={1}>{status}</Text>
      </View>
    </TactilePressable>;
  })}</View>;
}

export function DraftPowerInventory({ inventory, pending, lastGrant, onGrant }: {
  inventory: PowerInventory; pending?: { power: Power; quantity: number };
  lastGrant?: { power: Power }; onGrant: (power: Power) => void;
}) {
  const [confirmed, setConfirmed] = useState<typeof lastGrant>();
  useEffect(() => {
    if (!lastGrant) return;
    setConfirmed(lastGrant);
    const timer = setTimeout(() => setConfirmed(undefined), 1200);
    return () => clearTimeout(timer);
  }, [lastGrant]);

  return <>{draftPowers.map((power) => {
    const adding = pending?.power === power;
    const quantity = adding ? pending.quantity + 1 : inventory.quantities[power];
    const added = !pending && !!lastGrant && confirmed === lastGrant && confirmed.power === power;
    return <View key={power} style={styles.inventoryItem}>
      <PowerToken power={power} size={32} inactive={!quantity} />
      <View style={ui.flex}>
        <Text style={ui.text}>{POWERS[power].title}</Text>
        <Text style={ui.micro}>{POWERS[power].detail}</Text>
      </View>
      <Text style={[ui.number, added && styles.added]} testID={`power-quantity-${power}`}
        accessibilityLabel={`${quantity} owned`} aria-live="polite">{quantity}</Text>
      {inventory.can_grant && <TactilePressable accessibilityRole="button" accessibilityLabel={`Add 1 ${POWERS[power].title}`}
        accessibilityState={{ disabled: !!pending, busy: adding }} disabled={!!pending} onPress={() => onGrant(power)}
        style={styles.grantTouch}>
        <View style={[styles.grantIcon, !!pending && styles.grantPending, added && styles.grantAdded]}>
          <GameIcon name={added ? "check" : "plus"} size={15} color={palette.accent} />
        </View>
      </TactilePressable>}
    </View>;
  })}</>;
}

const styles = StyleSheet.create({
  dock: { flexDirection: "row", gap: space.xs },
  power: { flex: 1, minWidth: 0, minHeight: 68, gap: 1, paddingBottom: 2, paddingHorizontal: 2,
    justifyContent: "center", alignItems: "center", borderRadius: radius.md },
  face: { position: "relative" },
  count: { position: "absolute", right: -4, top: 0, minWidth: 16, paddingHorizontal: 3, lineHeight: 14,
    borderRadius: 8, borderWidth: 1, borderColor: palette.rim, backgroundColor: palette.bg,
    textAlign: "center", fontSize: 10, fontFamily: font.strong, fontVariant: ["tabular-nums"] },
  label: { color: palette.ink, fontFamily: font.strong, fontSize: 10 },
  powerStatus: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 2, minHeight: 12, maxWidth: "100%" },
  status: { color: palette.muted, fontFamily: font.body, fontSize: 9, flexShrink: 1 },
  cue: { flexDirection: "row", alignItems: "center", gap: space.xs, paddingVertical: 5, paddingLeft: space.xs,
    paddingRight: space.md },
  cueCopy: { flex: 1, minWidth: 0 },
  cueTitle: { fontFamily: font.display, fontSize: 16, lineHeight: 17 },
  cueCaption: { color: palette.ink, fontFamily: font.body, fontSize: 10, lineHeight: 13 },
  sparkles: { position: "absolute", top: 0, right: 3 },
  inventoryItem: { flexDirection: "row", alignItems: "center", minHeight: layout.touch, paddingVertical: 4, gap: space.sm },
  grantTouch: { width: layout.touch, minHeight: layout.touch, justifyContent: "center", alignItems: "flex-end" },
  grantIcon: { width: 28, height: 28, alignItems: "center", justifyContent: "center", borderRadius: radius.sm,
    backgroundColor: palette.goldInset, borderWidth: 1, borderColor: palette.rim },
  grantPending: { opacity: 0.55 },
  grantAdded: { borderColor: palette.accent },
  added: { color: palette.accent },
});
