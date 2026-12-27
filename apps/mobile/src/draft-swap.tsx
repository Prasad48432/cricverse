import type { ReactNode } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import type { Card, Format, Pool } from "./game-api";
import { ROLES } from "./game-api";
import { PlayerPortrait } from "./game-art";
import { font, palette, radius, space } from "./game-design";
import { GameIcon } from "./game-icon";
import { GameSheet } from "./game-sheet";
import { TactilePressable, clippedSurface } from "./game-surface";
import { Action, Alert, ui } from "./game-ui";
import { playerName } from "./draft-player";
import { PowerCue, PowerWash, powerColor } from "./draft-power";

const swapColor = powerColor("swap");

function SwapIdentity({ card, format, size }: { card: Card; format: Format; size: number }) {
  return <>
    <PlayerPortrait id={card.id} name={card.name} team={card.kit_team ?? card.team} format={format} size={size} />
    <View style={styles.identity}>
      <Text style={styles.name} numberOfLines={2}>{playerName(card)}</Text>
      <Text style={ui.micro} numberOfLines={1}>{ROLES[card.role]}</Text>
    </View>
  </>;
}

export function DraftSwap({ format, pool, roster, index, candidates, pending, error, locked,
  footer, onClose, onOutgoing, onIncoming }: {
  format: Format; pool: Pool | null; roster: Card[]; index: number | null; candidates?: Card[];
  pending: boolean; error?: string; locked: boolean; footer: ReactNode;
  onClose: () => void; onOutgoing: (index: number | null) => void; onIncoming: (id: string) => void;
}) {
  const outgoing = index === null ? undefined : roster[index];
  return <GameSheet title="Player Swap" onClose={onClose} footer={footer} controls={<>
    <PowerCue power="swap" motion title={outgoing ? "Choose a replacement" : "Choose who leaves your XI"} />
    {outgoing && <View style={styles.outgoing} testID="swap-outgoing">
      <PowerWash power="swap" />
      <View style={styles.outLabel}><Text style={styles.direction}>OUT</Text></View>
      <SwapIdentity card={outgoing} format={format} size={43} />
      <Action label="Change outgoing player" text="Change" variant="quiet" compact disabled={locked} onPress={() => onOutgoing(null)} />
    </View>}
    {error && <Alert>{error}</Alert>}
  </>}>
    {outgoing ? <>
      <View style={styles.pool}>
        <Text style={[ui.eyebrow, styles.direction]}>IN FROM THIS SPIN</Text>
        {pool && <Text style={ui.micro}>{pool.team} · {pool.period}</Text>}
      </View>
      {pending && <ActivityIndicator accessibilityLabel="Finding replacements" color={swapColor} />}
      {candidates?.length === 0 && <Text style={ui.muted}>No eligible replacement in this pool.</Text>}
      <View style={styles.incoming} testID="swap-incoming">
        {candidates?.map((card) => <TactilePressable key={card.id} accessibilityRole="button"
          accessibilityLabel={`Swap in ${playerName(card)}`} accessibilityState={{ disabled: locked }} disabled={locked}
          onPress={() => onIncoming(card.id)} style={[styles.candidate, locked && ui.disabled]}>
          <SwapIdentity card={card} format={format} size={45} />
          <View style={styles.swapIn} aria-hidden>
            <Text style={styles.swapInText}>Swap in</Text>
            <GameIcon name="next" size={14} color={swapColor} />
          </View>
        </TactilePressable>)}
      </View>
    </> : <View style={styles.roster} testID="swap-roster">
      {roster.map((card, position) => <TactilePressable key={card.id} accessibilityRole="button"
        accessibilityLabel={playerName(card)} accessibilityHint="Choose as the outgoing player"
        accessibilityState={{ disabled: locked }} disabled={locked} onPress={() => onOutgoing(position)}
        style={[styles.candidate, styles.rosterCard, roster.length === 1 && styles.singleRosterCard, locked && ui.disabled]}>
        <SwapIdentity card={card} format={format} size={38} />
      </TactilePressable>)}
    </View>}
  </GameSheet>;
}

const styles = StyleSheet.create({
  roster: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: space.xs },
  rosterCard: { width: "48.5%", minHeight: 57 },
  singleRosterCard: { width: "100%" },
  candidate: { flexDirection: "row", alignItems: "center", gap: space.xs, padding: space.xs,
    backgroundColor: palette.inset, borderWidth: StyleSheet.hairlineWidth, borderColor: palette.line, borderRadius: radius.md },
  identity: { flex: 1, minWidth: 0, gap: 2 },
  name: { color: palette.ink, fontFamily: font.strong, fontSize: 12, lineHeight: 14 },
  outgoing: { flexDirection: "row", alignItems: "center", gap: space.xs, padding: space.xs,
    backgroundColor: palette.inset, borderRadius: radius.md, ...clippedSurface },
  outLabel: { alignSelf: "center", paddingVertical: 3, paddingHorizontal: 4, borderRadius: radius.sm, backgroundColor: palette.bg },
  direction: { color: swapColor, fontFamily: font.strong, fontSize: 10, letterSpacing: 0.6 },
  pool: { gap: 2, paddingTop: space.xxs },
  incoming: { gap: space.xs },
  swapIn: { flexDirection: "row", alignItems: "center", gap: 2, paddingVertical: space.xs, paddingHorizontal: space.xxs },
  swapInText: { color: swapColor, fontFamily: font.strong, fontSize: 11 },
});
