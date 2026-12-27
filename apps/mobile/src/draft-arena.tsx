import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAudioPlayer } from "expo-audio";
import * as Haptics from "expo-haptics";
import { useCallback, useEffect, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Animated, { Easing, FadeIn, cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withTiming } from "react-native-reanimated";

import { ApiError } from "./api";
import { DraftGround } from "./draft-ground";
import { PlayerOffer, PlayerProfile, playerName } from "./draft-player";
import { DraftPowerDock, PowerToken, draftPowers } from "./draft-power";
import { DraftReels, OpponentReels, useDrawReveal } from "./draft-reels";
import { DraftSpin } from "./draft-spin";
import { DraftSwap } from "./draft-swap";
import { ExitConfirmation } from "./exit-confirmation";
import { FORMATS, POWERS, ROLES, act, getSwap } from "./game-api";
import type { Card, Command, Draft, Pair } from "./game-api";
import { Coin, Portrait, avatarSource } from "./game-art";
import { GameIcon } from "./game-icon";
import { font, layout, palette, playMotion, radius, space } from "./game-design";
import { GameSheet } from "./game-sheet";
import { SurfaceGlow, SurfaceLight, clippedSurface } from "./game-surface";
import { Action, Alert, ui } from "./game-ui";
import type { CompetitorProfile, PowerInventory, Seat, Session } from "./online";
import { usePlaybackPreferences } from "./playback-store";
import { PlaybackSettings } from "./playback-settings";
import { Perimeter, clockWarning, clockWarningColors } from "./perimeter";

type OnlineArena = {
  stake?: number;
  seat: Seat; locked: boolean; awaitingSnapshot: boolean; serverTime: number; rivalOffline: boolean;
  send: (command: Command) => Promise<void>;
  surrender: () => Promise<void>;
  swaps: (index: number, signal?: AbortSignal) => Promise<Card[]>;
};

function Competitor({ draft, seat, local, profile, clockOffset, offline, drawing }: {
  draft: Draft; seat: Seat; local: Seat; profile?: CompetitorProfile;
  clockOffset: number; offline?: boolean; drawing?: boolean;
}) {
  const isLocal = seat === local;
  const color = isLocal ? palette.local : palette.opponent;
  const light = isLocal ? palette.localText : palette.opponentText;
  const participant = draft.participants?.[seat];
  const active = (participant ? !participant.fulfilled : draft.turn === seat) && !draft.complete;
  const label = offline ? "Reconnecting" : participant?.status === "timed_out" ? "Auto-picked" :
    participant?.fulfilled ? "Pick secured" : drawing ? "Reels in motion" : participant?.pool ? "Choose your player" : "Ready to spin";
  const pulse = useSharedValue(0);
  useEffect(() => {
    if (!active || offline) return;
    pulse.value = withRepeat(withTiming(1, { duration: 1350, easing: Easing.inOut(Easing.sin) }), -1, true);
    return () => { cancelAnimation(pulse); pulse.value = 0; };
  }, [active, offline, pulse]);
  const glow = useAnimatedStyle(() => ({ opacity: 0.35 + pulse.value * 0.65 }));
  const picks = draft.squads[seat].length;
  return <View testID={active && isLocal ? "active-competitor" : isLocal ? "local-competitor" : "rival-competitor"}
    style={[styles.competitor, active && !offline && { borderColor: color + "8C" }]}>
    <SurfaceLight stops={[[0, "#1C2531"], [0.55, palette.inset], [1, palette.inset]]} />
    {!offline && <Animated.View style={[styles.turnGlow, active && glow]} pointerEvents="none" aria-hidden>
      <SurfaceGlow color={color} x={12} y={15} strength={active ? 0.44 : 0.19} />
    </Animated.View>}
    <View style={[styles.identity, offline && styles.offline]}>
      <View style={[styles.portraitFrame, { borderColor: offline ? palette.rim : color }]}>
        <Portrait name={profile?.name ?? draft.names[seat]} source={avatarSource(profile?.avatar)} size={29} color={color} />
      </View>
      <View style={styles.identityCopy}>
        <Text style={[styles.seatLabel, { color: light }]}>{isLocal ? "YOUR XI" : "OPPONENT"}</Text>
        <Text style={styles.teamName} numberOfLines={1}>{draft.names[seat]}</Text>
      </View>
    </View>
    <View style={[styles.rosterProgress, offline && styles.offline]} accessibilityLabel={picks + " of 11 players drafted"}>
      <View style={styles.segments} aria-hidden>{Array.from({ length: 11 }, (_, index) =>
        <View key={index} style={[styles.segment, index < picks && { backgroundColor: light }]} />)}</View>
      <Text style={styles.progress} numberOfLines={1}>{picks}/11</Text>
    </View>
    {!isLocal && participant ? <>
      <OpponentReels participant={participant} clockOffset={clockOffset} format={draft.format} offline={!!offline} />
      {offline && <View style={[styles.cardStatus, styles.offlineStatus]} accessibilityLiveRegion="polite">
        <GameIcon name="offline" size={12} color={light} /><Text style={[styles.cardStatusText, { color: light }]}>Reconnecting</Text>
      </View>}
    </> : participant && <View style={styles.cardStatus} accessibilityLiveRegion="polite">
      <View style={styles.statusIcon} aria-hidden>
        <GameIcon name={offline ? "offline" : draft.complete || participant.fulfilled ? "check" : "target"} size={14} color={light} />
      </View>
      <Text style={styles.cardStatusText} numberOfLines={2}>{draft.complete ? "XI complete" : label}</Text>
    </View>}
  </View>;
}

function Waiting({ covered, offline }: { covered: boolean; offline: boolean }) {
  const phase = useSharedValue(0);
  useEffect(() => {
    if (offline) return;
    phase.value = withRepeat(withTiming(1, { duration: 1280, easing: Easing.inOut(Easing.sin) }), -1);
    return () => cancelAnimation(phase);
  }, [offline, phase]);
  const first = useAnimatedStyle(() => ({ opacity: 0.3 + 0.7 * Math.pow(1 - phase.value, 2) }));
  const middle = useAnimatedStyle(() => ({ opacity: 0.3 + 0.7 * Math.sin(phase.value * Math.PI) }));
  const last = useAnimatedStyle(() => ({ opacity: 0.3 + 0.7 * phase.value ** 2 }));
  return <Animated.View entering={FadeIn.duration(220)} style={styles.waiting} testID="round-waiting" accessibilityLiveRegion="polite">
    <SurfaceLight axis="horizontal" stops={[[0, palette.accentSurface], [0.58, palette.inset], [1, palette.inset]]} />
    <View style={styles.waitIcon}><GameIcon name="check" size={19} color={palette.success} /></View>
    <View style={ui.flex}>
      <Text style={styles.waitLabel}>{offline ? "Opponent reconnecting" : "Waiting for opponent"}</Text>
      <Text style={styles.waitDetail}>{covered ? "Your extra pick covers this round" : "Your pick is locked in"}</Text>
    </View>
    {offline ? <GameIcon name="offline" size={16} color={palette.opponentText} /> :
      <View style={styles.waitDots} aria-hidden>
        <Animated.View style={[styles.waitDot, first]} /><Animated.View style={[styles.waitDot, middle]} />
        <Animated.View style={[styles.waitDot, last]} />
      </View>}
  </Animated.View>;
}

export function DraftArena({ draft, coins, onBack, online, profiles, session }: {
  draft: Draft; coins: number; onBack: () => void; online?: OnlineArena;
  profiles?: Pair<CompetitorProfile | undefined>; session?: Session | null;
}) {
  const client = useQueryClient();
  const { height } = useWindowDimensions();
  const shortViewport = height < 740;
  const simultaneous = draft.round !== undefined;
  const cpu = draft.opponent === "cpu" && (simultaneous ? !draft.participants?.[1].fulfilled : draft.turn === 1);
  const local = online?.seat ?? (draft.opponent === "local" ? draft.turn : 0);
  const rival = local === 0 ? 1 : 0;
  const muted = usePlaybackPreferences((state) => state.muted);
  const audio = useAudioPlayer(require("../assets/reel-spin.wav"));
  const pickAudio = useAudioPlayer(require("../assets/pick-confirmed.wav"));
  const serverTime = online?.serverTime ?? draft.server_time;
  const accountId = session?.id;
  const quantities = draft.inventory;
  const stake = online?.stake ?? 0;
  useEffect(() => {
    if (!accountId || !quantities || stake) return;
    client.setQueryData<PowerInventory>(["inventory", accountId], (cached) =>
      cached && draftPowers.some((power) => cached.quantities[power] !== quantities[power])
        ? { ...cached, quantities } : cached);
  }, [accountId, client, quantities, stake]);
  const [clockOffset, setClockOffset] = useState(() => serverTime === undefined ? 0 : serverTime - Date.now() / 1000);
  const [seconds, setSeconds] = useState(() => Math.max(0, Math.ceil(draft.deadline - Date.now() / 1000 - clockOffset)));
  const [closedOffer, setClosedOffer] = useState<number | null>(null);
  const [swapOpen, setSwapOpen] = useState(false);
  const [swapIndex, setSwapIndex] = useState<number | null>(null);
  const [primeSpin, setPrimeSpin] = useState<number | null>(null);
  const [detail, setDetail] = useState<Card | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const previous = useRef(draft.squads);
  const savedOffer = useRef<Draft | null>(null);
  const [arrivals, setArrivals] = useState<Set<string>>(new Set());
  const incoming = draft.squads.flat().filter((card) =>
    !previous.current.some((squad) => squad.some((old) => old.id === card.id)));
  const arrivalTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const soundTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (arrivalTimer.current) clearTimeout(arrivalTimer.current);
    if (soundTimer.current) clearTimeout(soundTimer.current);
  }, []);
  useEffect(() => {
    const arriving = draft.squads.flat().filter((card) =>
      !previous.current.some((squad) => squad.some((old) => old.id === card.id)));
    previous.current = draft.squads;
    if (arriving.length) {
      if (arrivalTimer.current) clearTimeout(arrivalTimer.current);
      setArrivals(new Set(arriving.map((card) => card.id)));
      arrivalTimer.current = setTimeout(() => setArrivals(new Set()), playMotion.placement + 60);
    }
    if (arriving.length && !muted) {
      if (soundTimer.current) clearTimeout(soundTimer.current);
      soundTimer.current = setTimeout(() => {
        pickAudio.volume = 0.62;
        if (!usePlaybackPreferences.getState().muted) {
          void pickAudio.seekTo(0).then(() => pickAudio.play()).catch(() => undefined);
        }
      }, 310);
    }
  }, [draft.squads, muted, pickAudio]);

  const participant = draft.participants?.[local];
  const canAct = participant ? !participant.fulfilled : !cpu && (!online || online.seat === draft.turn);
  const revealAt = participant?.reveal_at;
  const remaining = useDrawReveal(!!draft.pool, draft.spin_number, revealAt, clockOffset);
  const spinning = remaining > 0;
  const reducedMotion = useReducedMotion();
  const [shineSpin, setShineSpin] = useState<number | null>(null);
  // Keep the offer available promptly if the client wakes after the shared reveal.
  const shineWindow = typeof revealAt === "number"
    ? Math.min(playMotion.reelShine, Math.max(0, (revealAt - clockOffset) * 1000 + playMotion.reelShine - Date.now()))
    : playMotion.reelShine;
  const reelShining = !spinning && shineSpin === draft.spin_number && !!draft.pool &&
    canAct && seconds > 5 && !reducedMotion && shineWindow > 0;
  useEffect(() => {
    if (spinning && !reducedMotion) {
      setShineSpin(draft.spin_number);
    } else if (reelShining) {
      const timer = setTimeout(() => setShineSpin(null), shineWindow);
      return () => clearTimeout(timer);
    } else if (shineSpin !== null) {
      setShineSpin(null);
    }
  }, [draft.spin_number, reducedMotion, reelShining, shineSpin, shineWindow, spinning]);
  const wasSpinning = useRef(false);
  useEffect(() => {
    if (wasSpinning.current && !spinning && canAct && draft.pool && Platform.OS !== "web") {
      void Haptics.selectionAsync().catch(() => undefined);
    }
    wasSpinning.current = spinning;
  }, [canAct, draft.pool, spinning]);
  const expired = seconds === 0;
  const swaps = useQuery({
    queryKey: ["swap", draft.id, draft.revision, swapIndex, online?.seat],
    queryFn: ({ signal }) => online ? online.swaps(swapIndex ?? 0, signal) : getSwap(draft.id, swapIndex ?? 0, signal, session?.token),
    enabled: canAct && swapOpen && swapIndex !== null,
  });
  const { mutate: sendAction, isPending, variables, error, reset } = useMutation({
    mutationFn: async (command: Command) => {
      if (online) return command.action === "abandon" ? online.surrender() : online.send(command);
      const updated = await act(draft, command, session?.token);
      client.setQueryData<Draft>(["draft", draft.id, session?.id], (previous) =>
        previous && previous.revision > updated.revision ? previous : updated);
      if (session && updated.inventory) void client.invalidateQueries({ queryKey: ["inventory", session.id] });
    },
    onSuccess: () => {
      setSwapIndex(null);
      setSwapOpen(false);
    },
    onError: (failure) => {
      if (!online && failure instanceof ApiError && failure.status === 409) {
        void client.invalidateQueries({ queryKey: ["draft", draft.id, session?.id] });
      }
    },
  });
  const mutate = useCallback((command: Command) => sendAction(command.action === "cpu" ? command :
    { ...command, round: draft.round, seat_revision: draft.seat_revision }), [draft.round, draft.seat_revision, sendAction]);
  useEffect(() => {
    const update = () => setSeconds(Math.max(0, Math.ceil(draft.deadline - Date.now() / 1000 - clockOffset)));
    update();
    const tick = setInterval(update, 125);
    return () => clearInterval(tick);
  }, [clockOffset, draft.deadline]);
  useEffect(() => {
    if (serverTime !== undefined) {
      const offset = serverTime - Date.now() / 1000;
      setClockOffset((previous) => offset > previous + 0.125 ? offset : previous);
    }
  }, [serverTime]);
  useEffect(() => {
    if (!spinning || muted) return;
    let active = true;
    audio.volume = 0.62;
    void audio.seekTo(0).then(() => { if (active) audio.play(); }).catch(() => undefined);
    return () => { active = false; audio.pause(); };
  }, [audio, draft.spin_number, muted, spinning]);
  const isOnline = !!online;
  useEffect(() => {
    if (isOnline || simultaneous && !!draft.inventory || draft.complete || isPending || error || (!cpu && !expired)) return;
    if (!simultaneous && spinning) return;
    const step = setTimeout(() => mutate({ action: expired && simultaneous || !cpu ? "timeout" : "cpu" }),
      cpu && !expired ? (simultaneous ? 120 : playMotion.round) : 0);
    return () => clearTimeout(step);
  }, [cpu, draft.complete, draft.inventory, draft.revision, error, expired, isOnline, isPending, mutate, simultaneous, spinning]);
  useEffect(() => {
    setSwapOpen(false);
    setPrimeSpin(null);
    setSwapIndex(null);
    setDetail(null);
    reset();
  }, [draft.turn, draft.round, reset]);

  const locked = !canAct || isPending || spinning || reelShining || expired || draft.complete || !!online?.locked;
  const full = draft.squads.every((squad) => squad.length === 11);
  const offerOpen = !draft.complete && canAct && !spinning && !reelShining && draft.offer.length > 0 && closedOffer !== draft.spin_number
    && !swapOpen && !detail && !showSettings && !confirmExit;
  const offer = offerOpen ? draft : savedOffer.current;
  useEffect(() => {
    if (offerOpen) savedOffer.current = draft;
  }, [draft, offerOpen]);
  const squad = draft.squads[draft.turn];
  const stage = draft.stage ? ROLES[draft.stage] : draft.mode === "classic" ? "Classic Draft" : "Role-Based Draft";
  const activeLabel = full ? "XIs COMPLETE" : simultaneous ? `ROUND ${draft.round}/11` :
    cpu ? "CPU IS DRAFTING" : canAct ? "YOUR PICK" : "RIVAL PICK";
  const spinPending = (isPending || !!online?.awaitingSnapshot) && variables?.action === "spin";
  const exitLabel = online ? "Surrender" : "Leave draft";
  const prime = primeSpin === draft.spin_number && draft.powers[local].includes("prime")
    && draft.offer.some((card) => card.prime_preview);
  const powerDock = <DraftPowerDock draft={draft} seat={local} locked={locked || !!draft.needs_pool} active={swapOpen ? "swap" : prime ? "prime" : null}
    onPress={(power) => {
      reset();
      if (power === "prime") {
        setPrimeSpin(prime ? null : draft.spin_number);
        setClosedOffer(null);
        setSwapOpen(false);
      } else if (power === "swap") {
        setSwapIndex(null);
        setClosedOffer(null);
        setSwapOpen(!swapOpen);
      } else {
        setPrimeSpin(null);
        mutate({ action: power === "double" && draft.double_active ? "cancel_double" : power });
      }
    }} />;
  const spinAction = !full && (participant?.fulfilled ? <Waiting covered={participant.status === "fulfilled"} offline={!!online?.rivalOffline} /> :
    !canAct ? <Action label={"Waiting for " + draft.names[draft.turn]} disabled /> :
    !draft.pool || draft.needs_pool || spinning || spinPending ?
      <DraftSpin pending={spinPending} remaining={remaining} recovery={draft.needs_pool} disabled={locked}
        onPress={() => mutate({ action: "spin" })} /> :
      <Action label="View players" variant="primary" icon="next" text="View players" iconAfter
        disabled={locked} onPress={() => setClosedOffer(null)} />);
  const warning = clockWarning(seconds);
  const clockColor = warning ? clockWarningColors[warning] : palette.localText;

  return <View style={styles.arena}>
    <View style={styles.top}>
      <Pressable accessibilityRole="button" accessibilityLabel="Home" onPress={onBack} style={styles.iconButton}>
        <GameIcon name="back" size={20} />
      </Pressable>
      <Text accessibilityRole="header" style={styles.format} accessibilityLabel="Draft Arena">{FORMATS[draft.format].label} DRAFT</Text>
      <View style={styles.topRight}>
        <View style={styles.wallet}><Coin size={16} /><Text style={ui.number}>{coins}</Text></View>
        <Pressable accessibilityRole="button" accessibilityLabel="Arena settings" onPress={() => setShowSettings(true)} style={styles.iconButton}>
          <GameIcon name="settings" size={18} />
        </Pressable>
      </View>
    </View>
    <View style={styles.versus}>
      <Competitor draft={draft} seat={local} local={local} profile={profiles?.[local]} clockOffset={clockOffset} drawing={spinning || spinPending} />
      <View style={[styles.center, (full || !simultaneous) && styles.staticClock]} testID="turn-clock">
        {!full && simultaneous && <Perimeter color={clockColor} radius={radius.md} motion={seconds > 0}
          deadline={draft.deadline} duration={draft.round_seconds ?? 75} offset={clockOffset} warning={warning} />}
        <Text accessibilityLabel={full ? "Draft complete" : seconds + " seconds remaining"}
          style={[styles.timer, warning && !full && { color: clockColor }]}>
          {full ? "Final" : String(seconds).padStart(2, "0")}
        </Text>
        {!full && <Text style={styles.timerUnit} aria-hidden>SEC</Text>}
      </View>
      <Competitor draft={draft} seat={rival} local={local} profile={profiles?.[rival]} clockOffset={clockOffset} offline={online?.rivalOffline} />
    </View>
    <View style={ui.split}>
      <Text style={[styles.turn, !canAct && { color: palette.opponentText }]} accessibilityLiveRegion="polite">{activeLabel}</Text>
      <Text style={ui.micro}>{stage}{full || !canAct ? "" : ` · ${draft.picks_due} ${draft.picks_due === 1 ? "pick" : "picks"}`}</Text>
    </View>
    <DraftReels draft={draft} remaining={remaining} haptics={canAct} shining={reelShining} awaiting={spinPending && !draft.pool} />
    {shortViewport && !participant?.fulfilled && spinAction}
    <DraftGround draft={draft} local={local} arriving={incoming.length ? new Set(incoming.map((card) => card.id)) : arrivals}
      onPlayer={(card) => setDetail(card)} />
    {!full && <>
      {(!shortViewport || participant?.fulfilled) && spinAction}
      {error && !offerOpen && !swapOpen && !confirmExit && <Alert>{error.message}</Alert>}
      {error && cpu && !draft.inventory && !online && <Action label="Continue CPU turn" onPress={() => mutate({ action: "cpu" })} disabled={isPending} />}
      {error && !online && !draft.inventory && expired && <Action label="Auto-pick expired turn" onPress={() => mutate({ action: "timeout" })} disabled={isPending} />}
      {(online || draft.opponent === "cpu") && <View style={styles.exit}>
        <Action label={exitLabel} text={exitLabel} variant="quiet" icon={online ? "flag" : "exit"} compact
          disabled={isPending || !!online?.locked} onPress={() => { reset(); setConfirmExit(true); }} />
      </View>}
    </>}
    {!full && confirmExit && <ExitConfirmation title={exitLabel} pending={isPending && variables?.action === "abandon"}
      disabled={isPending || !!online?.locked} error={variables?.action === "abandon" ? error?.message : undefined}
      detail={stake ? `Your opponent will win the draft and receive the ${(stake * 2).toLocaleString()} Match Coin pot.` :
        online ? "Your opponent will win the draft. You’ll earn no XP or coins." : "This draft will end. You’ll earn no XP or coins."}
      onCancel={() => { reset(); setConfirmExit(false); }} onConfirm={() => mutate({ action: "abandon" })} />}
    {showSettings && <GameSheet title="Arena settings" onClose={() => setShowSettings(false)}>
      <PlaybackSettings />
      {draftPowers.map((power) => {
        const unused = draft.powers[local].includes(power);
        const owned = draft.inventory?.[power] ?? Number(unused);
        return <View style={styles.guide} key={power}>
          <PowerToken power={power} size={26} inactive={!unused || owned === 0} />
          <View style={ui.flex}><Text style={ui.text}>{POWERS[power].title}</Text>
            <Text style={ui.muted}>{POWERS[power].detail}</Text>
            <Text style={ui.micro}>{owned} owned{!unused ? " · Used this match" : ""}</Text>
          </View>
        </View>;
      })}
    </GameSheet>}
    {detail && <GameSheet title={playerName(detail)} onClose={() => setDetail(null)}><PlayerProfile card={detail} format={draft.format} /></GameSheet>}
    {offer && <PlayerOffer key={offer.turn + ":" + offer.spin_number + ":" + (simultaneous ? offer.round : offer.picks_due)} draft={offer} visible={offerOpen} locked={locked || !offerOpen}
      prime={prime} powers={offerOpen ? powerDock : undefined} error={error?.message} onClose={() => setClosedOffer(draft.spin_number)}
      seconds={offerOpen && simultaneous ? seconds : undefined}
      onIntent={(player_id) => mutate({ action: "intent", player_id })}
      onRecovery={() => mutate({ action: "spin" })}
      onPick={(ids, prime_id) => mutate({ action: "pick", ids, prime_id })} />}
    {swapOpen && <DraftSwap format={draft.format} pool={draft.pool} roster={squad} index={swapIndex}
      candidates={swaps.data} pending={swaps.isPending} error={error?.message ?? swaps.error?.message} locked={locked}
      footer={powerDock} onClose={() => setSwapOpen(false)} onOutgoing={setSwapIndex}
      onIncoming={(id) => { if (swapIndex !== null) mutate({ action: "swap", index: swapIndex, player_id: id }); }} />}
  </View>;
}

const styles = StyleSheet.create({
  arena: { gap: space.xs, width: "100%", maxWidth: layout.arenaMax, alignSelf: "center" },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.xs, minHeight: 44 },
  topRight: { flexDirection: "row", alignItems: "center", gap: space.xxs },
  iconButton: { width: 42, height: 44, alignItems: "center", justifyContent: "center" },
  format: { flex: 1, color: palette.ink, fontFamily: font.display, fontSize: 24, textAlign: "center", letterSpacing: 1 },
  wallet: { flexDirection: "row", alignItems: "center", gap: space.xxs },
  versus: { flexDirection: "row", alignItems: "stretch", gap: space.xs },
  competitor: { ...ui.flex, backgroundColor: palette.inset, borderWidth: 1, borderColor: palette.line,
    borderRadius: radius.lg, ...clippedSurface },
  identity: { flexDirection: "row", alignItems: "center", gap: 7, paddingTop: 8, paddingHorizontal: 8 },
  identityCopy: { ...ui.flex, justifyContent: "center", gap: 1 },
  portraitFrame: { padding: 2, borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, backgroundColor: palette.inset },
  turnGlow: StyleSheet.absoluteFill,
  seatLabel: { fontSize: 8, lineHeight: 11, letterSpacing: 0.75, fontFamily: font.strong },
  teamName: { fontSize: 17, lineHeight: 20, color: palette.ink, fontFamily: font.display },
  rosterProgress: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 8, paddingVertical: 6 },
  progress: { ...ui.number, color: palette.muted, fontSize: 9, lineHeight: 12 },
  segments: { flex: 1, flexDirection: "row", gap: 2 },
  segment: { flex: 1, height: 3, backgroundColor: palette.rim, borderRadius: 1 },
  cardStatus: { flex: 1, minHeight: 40, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 8,
    backgroundColor: "#080D1460" },
  statusIcon: { width: 23, height: 23, alignItems: "center", justifyContent: "center",
    borderRadius: radius.pill, backgroundColor: "#6391C71F" },
  cardStatusText: { flexShrink: 1, color: palette.muted, fontSize: 11, lineHeight: 15, fontFamily: font.medium },
  offline: { opacity: 0.45 },
  offlineStatus: { flex: 0, minHeight: 24 },
  center: { alignSelf: "center", minWidth: 53, minHeight: 58, alignItems: "center", justifyContent: "center",
    borderRadius: radius.md, backgroundColor: palette.inset, ...clippedSurface },
  staticClock: { borderWidth: 1, borderColor: palette.line },
  timer: { fontSize: 28, lineHeight: 30, color: palette.ink, fontFamily: font.display, fontVariant: ["tabular-nums"] },
  timerUnit: { fontFamily: font.strong, color: palette.muted, fontSize: 8, letterSpacing: 1.5 },
  waiting: { minHeight: 58, borderRadius: radius.lg, paddingHorizontal: space.sm, paddingVertical: 7,
    flexDirection: "row", alignItems: "center", gap: space.sm, borderWidth: 1, borderColor: palette.line,
    borderLeftColor: palette.local, backgroundColor: palette.inset, ...clippedSurface },
  waitIcon: { width: 36, height: 36, borderRadius: radius.md, borderWidth: 1, borderColor: "#7BD9A95C",
    backgroundColor: "#102821", alignItems: "center", justifyContent: "center" },
  waitLabel: { color: palette.ink, fontFamily: font.display, fontSize: 21, lineHeight: 23 },
  waitDetail: { color: palette.muted, fontFamily: font.body, fontSize: 10, lineHeight: 14 },
  waitDots: { flexDirection: "row", gap: 4, paddingHorizontal: 3 },
  waitDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: palette.localText },
  turn: { color: palette.localText, fontFamily: font.strong, fontSize: 10, letterSpacing: 1.15 },
  guide: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingVertical: space.xs },
  exit: { alignSelf: "center" },
});
