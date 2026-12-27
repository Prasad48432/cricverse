import { useEffect, useMemo, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import type { ReactNode } from "react";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";

import { PowerCue, PowerFlash, PowerWash, doublePickActive, powerColor } from "./draft-power";
import { PRIMARY_LABELS, playerPrimaryRole as primary } from "./game-api";
import type { Card, Draft, Format, PrimaryRole } from "./game-api";
import { PlayerPortrait, kitAccent } from "./game-art";
import { font, layout, palette, playMotion, radius, space, type } from "./game-design";
import { GameIcon } from "./game-icon";
import { GameSheet, sheetField } from "./game-sheet";
import { Finish, SurfaceLight, TactilePressable, clippedSurface } from "./game-surface";
import { Action, Alert, Heading, ui } from "./game-ui";
import { clockWarning, clockWarningColors, useClockPulse } from "./perimeter";

const names: Record<string, string> = require("../assets/player-names.json");
export const playerName = (card: Pick<Card, "id" | "name">) => names[card.id] ?? card.name;
const roles = Object.keys(PRIMARY_LABELS) as PrimaryRole[];
type Filter = "all" | PrimaryRole;
type Stat = [string, string];

const roleName = { keeper: "Wicketkeeper", batter: "Batter", all_rounder: "All-rounder", bowler: "Bowler" };
const roleFilters = { all: "All", keeper: "Keepers", batter: "Batters", all_rounder: "All-rounders", bowler: "Bowlers" };
const secondaryName: Record<string, string> = { opener: "Opener", middle: "Middle order", finisher: "Finisher" };
const shortReason: Record<string, string> = {
  "Insufficient remaining roster slots for required roles.": "Slots needed for other roles",
  "Required bowling options remaining.": "Bowling options needed",
  "This selection leaves too few eligible players to complete both XIs.": "Too few players to finish",
};
const rate = (value: number | null, digits = 1) => value === null ? "—" : value.toFixed(digits);

function summary(card: Card, format: Format): Stat[] {
  const { bat, bowl } = card.stats;
  const test = format === "test";
  const bowlRate: Stat = test ? ["Bowl SR", rate(bowl.strike_rate)] : ["Econ", rate(bowl.economy)];
  switch (primary(card)) {
    case "bowler": return [["Wkts", String(bowl.wickets)], ["Bowl avg", rate(bowl.average)], bowlRate];
    case "all_rounder": return [["Runs", String(bat.runs)], ["Wkts", String(bowl.wickets)], test ? ["Bowl avg", rate(bowl.average)] : bowlRate];
    case "keeper": return [["Runs", String(bat.runs)], ["Bat avg", rate(bat.average)], ["Stump", String(card.role_evidence.stumpings ?? 0)]];
    default: return [["Runs", String(bat.runs)], ["Bat avg", rate(bat.average)], test ? ["Inns", String(card.role_evidence.batting_innings ?? 0)] : ["Bat SR", rate(bat.strike_rate)]];
  }
}

function Stats({ stats, compact = false, dimmed = false }: { stats: Stat[]; compact?: boolean; dimmed?: boolean }) {
  return <View style={[compact ? styles.rowStats : styles.stats, dimmed && styles.dimmed]}>{stats.map(([label, value]) => <View key={label} style={compact ? styles.rowStat : styles.stat}>
    <Text numberOfLines={1} style={[ui.number, styles.statNumber]}>{value}</Text>
    <Text numberOfLines={1} style={styles.metric}>{label}</Text>
  </View>)}</View>;
}

export function PlayerProfile({ card, format, preview = false, review = false }: {
  card: Card; format: Format; preview?: boolean; review?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const [closing, setClosing] = useState(false);
  const animateStats = review;
  const statsOpacity = useSharedValue(review ? 0 : 1);
  const statsFade = useAnimatedStyle(() => ({ opacity: statsOpacity.value }));
  useEffect(() => {
    if (!review) return;
    const duration = expanded ? playMotion.reveal : 115;
    const opacity = expanded ? 1 : 0;
    statsOpacity.value = animateStats ? withTiming(opacity, { duration }) : opacity;
    if (!closing) return;
    // Keep the content in the scroll layout until it has faded to avoid drawing it over the picker.
    const timer = setTimeout(() => setClosing(false), animateStats ? duration : 0);
    return () => clearTimeout(timer);
  }, [animateStats, closing, expanded, review, statsOpacity]);
  const { bat, bowl } = card.stats;
  const evidence = card.role_evidence;
  const batting: Stat[] = [
    ["Runs", String(bat.runs)], ["Balls faced", String(bat.balls)], ["Dismissals", String(bat.wickets)],
    ["Average", rate(bat.average, 2)], ["Strike rate", rate(bat.strike_rate)],
  ];
  if (evidence.batting_innings !== undefined) batting.push(["Batting innings", String(evidence.batting_innings)]);
  if (card.batting_position != null) batting.push(["Typical position", String(card.batting_position)]);
  const details = !review || expanded || closing;
  const team = card.kit_team ?? card.team;
  const accent = card.prime ? palette.accent : kitAccent(team, format);
  return <View style={ui.stack} testID={review ? "pick-review" : undefined}>
    <View style={[styles.reviewHero, card.prime && styles.reviewPrime, { borderColor: accent + "66" }]}>
      <SurfaceLight axis="horizontal" stops={[[0, accent, 0.22], [0.5, accent, 0.10], [1, accent, 0.03]]} />
      <View style={[styles.playerMount, card.prime && { borderColor: powerColor("prime") }]}>
        {card.prime && <PowerWash power="prime" />}
        <PlayerPortrait id={card.id} name={card.name} team={team} format={format} size={92}
          owner={card.prime ? undefined : accent} background="transparent" />
      </View>
      <View style={[ui.flex, styles.profileCopy]}>
        <Text style={[ui.eyebrow, styles.reviewPeriod, { color: accent }]}>{card.period}</Text>
        <Text style={styles.collectibleTeam}>{team}</Text>
        <Text style={ui.micro}>{card.matches} matches · {roleName[primary(card)]}</Text>
        {!!card.secondary_roles?.length && <Text style={ui.micro}>{card.secondary_roles.map((role) => secondaryName[role] ?? role).join(" · ")}</Text>}
      </View>
    </View>
    {card.prime && <Text style={styles.gold}>{preview ? "Prime Time preview · Pool period " : "Prime Time equipped · Drafted in "}{card.original_period}</Text>}
    {review && <View style={styles.reviewMetrics}>{summary(card, format).map(([label, value]) =>
      <View style={styles.reviewMetric} key={label}>
        <Text style={styles.reviewValue} numberOfLines={1}>{value}</Text>
        <Text style={ui.micro}>{label}</Text>
      </View>)}</View>}
    {card.unavailable_reason && <Alert>{card.unavailable_reason}</Alert>}
    {review && <Pressable accessibilityRole="button" accessibilityState={{ expanded }} aria-expanded={expanded} accessibilityLabel="Full statistics"
      onPress={() => { setClosing(expanded && animateStats); setExpanded(!expanded); }} style={styles.disclosure}>
      <Text style={ui.micro}>Full statistics</Text>
      <View style={{ transform: [{ rotate: expanded ? "-90deg" : "90deg" }] }}><GameIcon name="next" size={16} color={palette.muted} /></View>
    </Pressable>}
    {details && <Animated.View style={[ui.stack, animateStats && statsFade]} aria-hidden={review && !expanded}
      accessibilityElementsHidden={review && !expanded} testID="player-profile-statistics">
      {bat.balls > 0 && <><Heading>Batting</Heading><Stats stats={batting} /></>}
      {bowl.balls > 0 && <><Heading>Bowling</Heading><Stats stats={[
        ["Wickets", String(bowl.wickets)], ["Legal balls", String(bowl.balls)], ["Runs conceded", String(bowl.runs)],
        ["Economy", rate(bowl.economy, 2)], ["Average", rate(bowl.average, 2)], ["Strike rate", rate(bowl.strike_rate)],
        ["Bowling innings", String(evidence.bowling_innings ?? "—")],
      ]} /></>}
      {primary(card) === "keeper" && <><Heading>Keeping</Heading><Stats stats={[["Stumpings", String(evidence.stumpings ?? 0)]]} /></>}
    </Animated.View>}
  </View>;
}

const sortOptions = {
  all: ["Matches", "Runs", "Wickets"], keeper: ["Runs", "Bat avg", "Stumpings"], batter: ["Runs", "Bat avg", "Bat SR"],
  all_rounder: ["Wickets", "Runs", "Bowl avg"], bowler: ["Wickets", "Bowl avg", "Economy"],
} as const;
function sortMetric(card: Card, field: string) {
  switch (field) {
    case "Runs": return card.stats.bat.runs;
    case "Wickets": return card.stats.bowl.wickets;
    case "Stumpings": return card.role_evidence.stumpings ?? 0;
    case "Bat avg": return card.stats.bat.average ?? -Infinity;
    case "Bat SR": return card.stats.bat.strike_rate ?? -Infinity;
    case "Bowl avg": return -(card.stats.bowl.average ?? Infinity);
    case "Bowl SR": return -(card.stats.bowl.strike_rate ?? Infinity);
    case "Economy": return -(card.stats.bowl.economy ?? Infinity);
    default: return card.matches;
  }
}
const rowHeight = 56;
const separatorHeight = StyleSheet.hairlineWidth;

function PlayerSeparator() {
  return <View style={styles.separator} />;
}

function OfferClock({ seconds }: { seconds: number }) {
  const warning = clockWarning(seconds);
  const pulse = useClockPulse(warning, seconds > 0);
  const feedback = useAnimatedStyle(() => ({ opacity: 0.68 + 0.32 * pulse.value }));
  return <Animated.Text style={[ui.number, warning && { color: clockWarningColors[warning] }, feedback]}
    accessibilityLabel={`${seconds} seconds remaining in this round`}>{seconds}s</Animated.Text>;
}

function OfferPill({ label, title, selected, onPress, role }: {
  label?: string; title: string; selected: boolean; onPress: () => void; role?: boolean;
}) {
  const face = <>
    {selected && <Finish kind="selected" />}
    <Text numberOfLines={1} style={[styles.filterText, selected && styles.activeText]}>{title}</Text>
  </>;
  return <TactilePressable accessibilityRole="button" accessibilityLabel={label ?? title}
    accessibilityState={{ selected }} aria-pressed={selected} onPress={onPress}
    style={role ? [styles.pill, { flex: 0.75 + title.length * 0.04 }, selected && styles.active] : styles.sortOption}>
    {role ? face : <View style={[styles.pill, styles.sortPill, selected && styles.active]}>{face}</View>}
  </TactilePressable>;
}

export function PlayerOffer({ draft, visible, locked, prime, powers, error, onClose, onPick, onIntent, onRecovery, seconds }: {
  draft: Draft; visible: boolean; locked: boolean; prime: boolean; powers: ReactNode;
  error?: string; onClose: () => void; onPick: (ids: string[], primeId?: string) => void;
  onIntent?: (id?: string) => void;
  onRecovery?: () => void;
  seconds?: number;
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState("Matches");
  const [detail, setDetail] = useState<string | null>(null);
  const [selection, setSelected] = useState<string[]>(() => draft.pick_intent ? [draft.pick_intent] : []);
  const selected = selection.filter((id) => draft.offer.some((card) => card.id === id && !card.unavailable_reason));
  const [confirmed, setConfirmed] = useState<string[]>([]);
  useEffect(() => {
    if (!draft.round) return;
    const first = draft.double_active ? draft.pick_intent : null;
    if (draft.picks_due > 1 && !draft.double_active) return;
    setSelected((previous) => first && previous[0] === first ? previous : first ? [first] : []);
  }, [draft.double_active, draft.pick_intent, draft.picks_due, draft.round]);
  const { height } = useWindowDimensions();
  const multi = draft.picks_due > 1;
  const double = doublePickActive(draft, draft.turn);
  const designated = prime ? selected.find((id) => draft.offer.find((card) => card.id === id)?.prime_preview) : undefined;
  const shown = useMemo(() => draft.offer.map((card) => prime && card.prime_preview && (!designated || card.id === designated)
    ? { ...card, ...card.prime_preview } : card), [designated, draft.offer, prime]);
  const sorting = draft.format === "test" && filter === "batter" ? ["Runs", "Bat avg"] :
    draft.format === "test" && filter === "bowler" ? ["Wickets", "Bowl avg", "Bowl SR"] : sortOptions[filter];
  const options = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return shown.filter((card) =>
      (filter === "all" || filter === primary(card)) &&
      (playerName(card) + " " + card.name).toLocaleLowerCase().includes(query))
      .sort((a, b) => sortMetric(b, sort) - sortMetric(a, sort) || b.matches - a.matches || playerName(a).localeCompare(playerName(b)));
  }, [shown, filter, search, sort]);
  const inspected = shown.find((card) => card.id === detail);
  const squad = draft.squads[draft.turn];
  const leadingPrime = prime ? options.find((card) => card.prime)?.id : undefined;

  function unavailable(card: Card) {
    if (card.unavailable_reason || selected.includes(card.id)) return card.unavailable_reason;
    if (prime && !designated && !card.prime_preview) return "No qualifying prime profile.";
    if (multi && selected.length === draft.picks_due) return "Deselect a player to change picks.";
    const first = selected[0];
    if (multi && first && card.partners && !card.partners.includes(first)) return "Cannot pair with your first pick.";
    return null;
  }

  function pick(ids: string[]) {
    const primeId = prime ? ids.find((id) => draft.offer.find((card) => card.id === id)?.prime_preview) : undefined;
    if (prime && !primeId) return;
    setConfirmed(ids);
    onPick(ids, primeId);
  }

  function select(card: Card) {
    if (!multi) pick([card.id]);
    else {
      const next = selected.includes(card.id) ? selected.filter((id) => id !== card.id) : [...selected, card.id];
      setSelected(next);
      if (draft.double_active && next[0] !== selected[0]) onIntent?.(next[0]);
      setDetail(null);
    }
  }

  const footer = inspected ? <View style={styles.reviewActions}>
    <Action label="Back to players" text="Players" icon="back" variant="quiet" compact onPress={() => setDetail(null)} />
    <View style={ui.flex}>
      <Action label={multi ? "Select " + playerName(inspected) : "Draft " + playerName(inspected)}
        text={multi ? selected.includes(inspected.id) ? "Remove selection" : "Select player" : inspected.prime ? "Draft prime" : "Confirm pick"}
        icon="check" variant="primary" accent={double ? powerColor("double") : inspected.prime ? powerColor("prime") : undefined}
        disabled={locked || !!unavailable(inspected)} onPress={() => select(inspected)} />
    </View>
  </View> : <View style={styles.offerDock}>
    {powers}
    {draft.needs_pool && <Action label="Draw another pool" icon="spin" variant="primary" disabled={locked} onPress={onRecovery} />}
    {multi && <Action label={`Draft selected · ${selected.length}/${draft.picks_due}`} variant="primary"
      accent={double ? powerColor("double") : undefined}
      disabled={locked || selected.length !== draft.picks_due || (prime && !designated)} onPress={() => pick(selected)} />}
  </View>;

  return <GameSheet title={inspected ? playerName(inspected) : "Select players"} visible={visible} onClose={onClose} footer={footer}
    controls={<>
      {!inspected && <>
        <View style={ui.split}>
          <Text style={[styles.scope, ui.flex]}>{draft.pool?.team} · {draft.pool?.period} <Text style={ui.micro}>· Historical stats</Text></Text>
          {seconds !== undefined && <OfferClock seconds={seconds} />}
        </View>
        {draft.notice && <Text style={ui.micro} accessibilityLiveRegion="polite">{draft.notice}</Text>}
        {(prime || double) && <PowerCue power={prime ? "prime" : "double"} motion={visible}
          secondary={prime && double ? "double" : undefined}
          caption={prime ? double ? "Choose two players. One can use their prime profile." : "Draft a gold player to use their prime profile." :
            "Choose two players from this draw."} />}
        <View style={styles.composition} testID="roster-composition">{roles.map((role) => {
          const count = squad.filter((card) => primary(card) === role).length;
          const limits = draft.composition?.limits[role];
          const met = !!limits && count >= limits[0] && count > 0;
          const fill = limits ? Math.min(100, 100 * count / Math.max(1, limits[1])) : 0;
          return <View key={role} style={styles.roleSlot}
            accessibilityLabel={`${roleName[role]}: ${count}${limits ? `, ${limits[0]} to ${limits[1]} required` : ""}`}>
            <Text style={styles.compositionLabel}>{PRIMARY_LABELS[role]}</Text>
            <Text style={styles.compositionCount}>{count}{limits && <Text style={ui.micro}> / {limits.join("–")}</Text>}</Text>
            {limits && <View style={styles.roleTrack} aria-hidden>
              <View style={[styles.roleFill, { width: `${fill}%`, backgroundColor: met ? palette.success : palette.local }]} />
            </View>}
          </View>;
        })}</View>
        {draft.composition && <Text style={ui.micro}>
          Bowling options <Text style={ui.number}>{squad.filter((card) => card.can_bowl && primary(card) !== "keeper").length}</Text>
          {" · Minimum " + draft.composition.bowling}
        </Text>}
        <View style={styles.searchBox}>
          <GameIcon name="search" color={palette.muted} size={16} />
          <TextInput value={search} onChangeText={setSearch} style={[sheetField, styles.search]} accessibilityLabel="Search players"
            placeholder="Search players" placeholderTextColor={palette.muted} returnKeyType="search" />
          {!!search && <Action label="Clear player search" icon="close" variant="quiet" compact onPress={() => setSearch("")} />}
        </View>
        <View style={styles.filters}>{(["all", ...roles] as const).map((role) =>
          <OfferPill key={role} title={roleFilters[role]} role selected={role === filter}
            onPress={() => { setFilter(role); setSort(sortOptions[role][0]); }} />
        )}</View>
        <View style={styles.sorting}><Text style={ui.eyebrow}>SORT</Text>{sorting.map((field) =>
          <OfferPill key={field} title={field} label={"Sort by " + field} selected={sort === field} onPress={() => setSort(field)} />
        )}</View>
      </>}
      {error && <Alert>{error}</Alert>}
    </>}
    list={inspected ? undefined : <FlatList data={options} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
      style={styles.list} contentContainerStyle={{ minHeight: Math.min(rowHeight, height * 0.44) }}
      keyExtractor={(item) => item.id} initialNumToRender={10}
      ItemSeparatorComponent={PlayerSeparator}
      getItemLayout={(_, index) => ({ length: rowHeight, offset: (rowHeight + separatorHeight) * index, index })}
      ListEmptyComponent={<Text style={[ui.muted, styles.empty]}>No players match these filters.</Text>}
      renderItem={({ item: card }) => {
        const name = playerName(card);
        const reason = unavailable(card);
        const marked = selected.includes(card.id) || locked && confirmed.includes(card.id);
        const role = primary(card);
        const rowPower = marked && double ? "double" : card.prime ? "prime" : marked ? "reroll" : undefined;
        const accent = rowPower ? powerColor(rowPower) : undefined;
        return <View style={styles.rowShell}>
          {rowPower && <>
            <PowerWash power={rowPower} strong={marked} />
            <View style={[styles.powerRowEdge, { backgroundColor: accent }]} aria-hidden />
            {visible && (marked || card.id === leadingPrime) && <PowerFlash power={rowPower} />}
          </>}
          <View testID="player-row" style={styles.row}>
            <Pressable accessibilityRole="button" accessibilityLabel={`Inspect stats for ${name}${reason ? ". " + reason : ""}`}
              onPress={() => setDetail(card.id)} style={styles.identity}>
              <View style={[styles.rowPortrait, reason && styles.dimmed]}>
                {card.prime && <PowerWash power="prime" strong />}
                <PlayerPortrait id={card.id} name={card.name} team={card.kit_team ?? card.team}
                  format={draft.format} size={36} background={card.prime ? "transparent" : undefined} />
                {card.prime && <View pointerEvents="none" style={styles.primePortraitRim} aria-hidden />}
              </View>
              <View style={ui.flex}>
                <Text style={[styles.name, reason && styles.nameMuted]} numberOfLines={2}>{name}</Text>
                <Text numberOfLines={1} style={[styles.metric, card.prime && styles.primeMetric, reason && styles.dimmed]}>{PRIMARY_LABELS[role]}
                  {card.prime ? " · PRIME " + card.period : card.secondary_roles?.[0] &&
                    " · " + (secondaryName[card.secondary_roles[0]] ?? card.secondary_roles[0])}</Text>
                {reason && <Text numberOfLines={1} style={styles.unavailable}>{shortReason[reason] ?? reason}</Text>}
              </View>
            </Pressable>
            <Stats compact dimmed={!!reason} stats={summary(card, draft.format)} />
            <TactilePressable accessibilityRole="button" accessibilityLabel={(multi ? "Select " : "Draft ") + name}
              accessibilityState={{ disabled: locked || !!reason, selected: marked }}
              disabled={locked || !!reason} onPress={() => select(card)} style={[styles.add, reason && styles.addDisabled]}>
              <View style={[styles.addFace, accent && { borderColor: accent }, reason && styles.lockFace]}>
                {!reason && (rowPower ? <PowerWash power={rowPower} strong /> : <Finish kind="selected" />)}
                <View>
                  <GameIcon name={marked ? "check" : reason ? "private" : "plus"} size={reason ? 15 : 18}
                    color={reason ? palette.opponentText : accent ?? palette.localText} />
                </View>
              </View>
            </TactilePressable>
          </View>
        </View>;
      }} />}
  >
    {inspected && <PlayerProfile key={inspected.id} card={{ ...inspected, unavailable_reason: unavailable(inspected) }}
      format={draft.format} preview={prime} review />}
  </GameSheet>;
}

const styles = StyleSheet.create({
  scope: { color: palette.ink, fontFamily: font.medium, fontSize: type.label },
  composition: { flexDirection: "row", gap: space.xs },
  roleSlot: { flex: 1, minWidth: 0, paddingVertical: 4, paddingHorizontal: space.xs, gap: 2,
    borderRadius: radius.sm, backgroundColor: palette.inset, borderWidth: StyleSheet.hairlineWidth, borderColor: palette.line },
  compositionLabel: { color: palette.muted, fontFamily: font.strong, fontSize: 9, lineHeight: 11, letterSpacing: 0.6 },
  compositionCount: { color: palette.ink, fontFamily: font.display, fontSize: 17, lineHeight: 17, fontVariant: ["tabular-nums"] },
  roleTrack: { height: 2, borderRadius: 1, backgroundColor: palette.raised, overflow: "hidden" },
  roleFill: { height: 2, borderRadius: 1 },
  searchBox: { minHeight: 44, flexDirection: "row", alignItems: "center", paddingLeft: space.sm, gap: space.xs,
    borderRadius: radius.md, borderWidth: 1, borderColor: palette.rim, backgroundColor: palette.inset },
  search: { flex: 1, minWidth: 0, borderWidth: 0, backgroundColor: "transparent", paddingLeft: 0 },
  filters: { flexDirection: "row", gap: 4 },
  pill: { minWidth: 0, minHeight: layout.touch, paddingHorizontal: 4, alignItems: "center", justifyContent: "center",
    borderRadius: radius.sm, borderWidth: 1, borderColor: palette.line, backgroundColor: palette.inset, ...clippedSurface },
  filterText: { fontFamily: font.medium, color: palette.muted, fontSize: 10, textAlign: "center" },
  active: { backgroundColor: palette.accentSurface, borderColor: palette.local },
  activeText: { color: palette.ink, fontFamily: font.strong },
  sorting: { flexDirection: "row", width: "100%", maxWidth: 300, gap: space.xs, alignItems: "center" },
  sortOption: { flex: 1, minWidth: 0, minHeight: layout.touch, justifyContent: "center" },
  sortPill: { minHeight: 32 },
  list: { flexGrow: 0, flexShrink: 1, borderTopWidth: 1, borderTopColor: palette.line, backgroundColor: palette.bg },
  empty: { padding: space.md },
  rowShell: { ...clippedSurface },
  row: { height: rowHeight, marginHorizontal: space.md, flexDirection: "row", alignItems: "center", gap: space.xxs },
  separator: { height: separatorHeight, marginHorizontal: space.md, backgroundColor: palette.line },
  powerRowEdge: { position: "absolute", top: 0, bottom: 0, left: 0, width: 2, opacity: 0.75 },
  rowPortrait: { borderRadius: radius.sm, ...clippedSurface },
  primePortraitRim: { ...StyleSheet.absoluteFill, borderRadius: radius.sm, borderWidth: 1, borderColor: "#927737" },
  dimmed: { opacity: 0.73 },
  nameMuted: { color: palette.muted },
  gold: { color: palette.accent, fontFamily: font.strong, fontSize: type.label },
  primeMetric: { color: palette.accent, fontFamily: font.strong },
  identity: { flexDirection: "row", flex: 1, minWidth: 0, alignItems: "center", gap: space.xs, height: "100%" },
  name: { color: palette.ink, fontFamily: font.strong, fontSize: 12, lineHeight: 14 },
  rowStats: { flexDirection: "row", width: 122, alignItems: "center" },
  rowStat: { flex: 1, alignItems: "center", justifyContent: "center" },
  stats: { flexDirection: "row", flexWrap: "wrap", backgroundColor: palette.inset, borderWidth: 1,
    borderColor: palette.line, borderRadius: radius.sm },
  stat: { width: "33.33%", paddingHorizontal: space.sm, paddingVertical: space.xs },
  statNumber: { fontSize: type.label },
  metric: { color: palette.muted, fontFamily: font.medium, fontSize: 9, lineHeight: 13 },
  unavailable: { color: palette.opponentText, fontFamily: font.medium, fontSize: 9, lineHeight: 12 },
  add: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: radius.sm },
  addDisabled: { opacity: 0.82 },
  addFace: { width: 32, height: 32, borderWidth: 1, borderColor: palette.local, borderRadius: radius.sm,
    alignItems: "center", justifyContent: "center", ...clippedSurface },
  lockFace: { backgroundColor: palette.inset, borderColor: palette.line },
  reviewHero: { flexDirection: "row", alignItems: "center", gap: space.md, borderRadius: radius.lg,
    ...clippedSurface, backgroundColor: palette.inset, borderWidth: 1, padding: space.sm },
  reviewPrime: { backgroundColor: palette.goldInset },
  playerMount: { alignSelf: "center", borderColor: palette.line, borderWidth: 1, borderRadius: radius.sm, backgroundColor: "#090B0E" },
  profileCopy: { gap: space.xxs },
  collectibleTeam: { color: palette.ink, fontFamily: font.display, fontSize: 24, lineHeight: 25 },
  reviewPeriod: { fontSize: 10, marginBottom: space.xxs },
  reviewMetrics: { flexDirection: "row", gap: space.xs },
  reviewMetric: { flex: 1, minWidth: 0, alignItems: "center", backgroundColor: palette.inset, borderColor: palette.line,
    borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.xxs, paddingVertical: space.xs },
  reviewValue: { color: palette.ink, fontFamily: font.display, fontVariant: ["tabular-nums"], fontSize: 25 },
  disclosure: { ...ui.split, minHeight: 44, paddingHorizontal: space.sm, borderBottomWidth: 1, borderColor: palette.line },
  reviewActions: { flexDirection: "row", alignItems: "center", gap: space.xs },
  offerDock: { gap: space.xs },
});
