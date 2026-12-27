import { useAudioPlayer } from "expo-audio";
import { useEffect, useMemo, useState } from "react";
import { Image, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Animated, { FadeIn, FadeInDown, FadeInUp, ZoomIn, useReducedMotion } from "react-native-reanimated";

import { ArenaField } from "./arena-field";
import { RewardedOffer } from "./economy-ui";
import { FORMATS } from "./game-api";
import type { ArenaBall, ArenaInnings, Card, MatchResult, Pair } from "./game-api";
import { Coin, PlayerPortrait, Portrait, Versus, VerticalShade, avatarSource } from "./game-art";
import { font, playMotion, radius, space } from "./game-design";
import { playerName } from "./draft-player";
import { Finish, SurfaceGlow, SurfaceLight, clippedSurface } from "./game-surface";
import { MatchLeaders } from "./match-leaders";
import type { CompetitorProfile, Seat, Session } from "./online";
import { Action, Heading, palette, ui } from "./game-ui";
import { usePlaybackPreferences } from "./playback-store";

const overs = (balls: number) => Math.floor(balls / 6) + "." + balls % 6;
const introMs = 1450;
const wideGround = require("../assets/dusk-ground.jpg");
const narrowGround = require("../assets/lobby-wicket.jpg");

function highlight(ball: ArenaBall, innings: ArenaInnings) {
  if (ball.dismissed) return "WICKET";
  if (ball.bat_runs === 6) return "SIX";
  if (ball.bat_runs === 4) return "FOUR";
  if (ball.index === innings.deliveries.length && innings.end === "declared") return "INNINGS DECLARED";
  if (ball.runs >= 50 && ball.runs % 50 < ball.bat_runs + ball.extras) return Math.floor(ball.runs / 50) * 50 + " UP";
  if (ball.extras) return ball.extras + " " + (ball.extra_kind ?? "extra").replace("_", " ");
  return ball.bat_runs ? ball.bat_runs + (ball.bat_runs === 1 ? " run" : " runs") : "Dot ball";
}

function highlights(innings: ArenaInnings) {
  const balls = innings.deliveries;
  if (balls.length <= 4) return balls;
  const selected = [balls[0]!, balls[balls.length - 1]!];
  const importance = (ball: ArenaBall) => ball.dismissed ? 9 : ball.bat_runs >= 4 ? ball.bat_runs : ball.extras ? 2 : 1;
  for (let section = 0; section < 3; section++) {
    const slice = balls.slice(1 + Math.floor((balls.length - 2) * section / 3),
      1 + Math.floor((balls.length - 2) * (section + 1) / 3));
    const standout = slice.reduce((best, ball) => importance(ball) >= importance(best) ? ball : best, slice[0]!);
    selected.push(standout);
  }
  return selected.sort((first, second) => first.index - second.index);
}

function margin(result: MatchResult["match"]): string {
  if (result.result === "draw") return "Match drawn";
  if (result.result === "tie") return "Match tied";
  if (result.result === "super_over") return result.winner + " won the Super Over";
  if (result.result === "innings") return result.winner + " won by an innings and " + result.margin + (result.margin === 1 ? " run" : " runs");
  const unit = result.margin === 1 ? result.result.slice(0, -1) : result.result;
  return result.winner + " won by " + result.margin + " " + unit;
}

function FinalScore({ innings, motion }: { innings: ArenaInnings[]; motion: boolean }) {
  const [offset, setOffset] = useState(motion ? 4 : 0);
  useEffect(() => {
    if (!motion) return;
    let remaining = 4;
    const timer = setInterval(() => {
      remaining -= 1;
      setOffset(remaining);
      if (remaining === 0) clearInterval(timer);
    }, 75);
    return () => clearInterval(timer);
  }, [motion]);
  const scores = innings.map((item) => {
    const frame = offset > 0 ? item.deliveries.at(-1 - offset) : undefined;
    return (frame?.runs ?? item.runs) + "/" + (frame?.wickets ?? item.wickets);
  });
  return <Text style={styles.score}>{scores.join(" · ") || "—"}</Text>;
}

function ScoreLine({ name, stats, header = false, note }: { name: string; stats: (string | number)[]; header?: boolean; note?: string }) {
  return <View style={[styles.scoreLine, header && styles.scoreLineHeader]}>
    <Text numberOfLines={1} style={[ui.flex, header ? styles.columnLabel : styles.rowName]}>{name}</Text>
    {note ? <Text style={ui.micro}>{note}</Text> : stats.map((value, index) =>
      <Text key={index} style={[styles.column, header ? styles.columnLabel : ui.number]}>{value}</Text>)}
  </View>;
}

function PlayingXIs({ result, squads, own, profiles }: {
  result: MatchResult; squads: Pair<Card[]>; own: Seat; profiles?: Pair<CompetitorProfile | undefined>;
}) {
  const muted = usePlaybackPreferences((state) => state.muted);
  const cue = useAudioPlayer(require("../assets/match-intro.wav"));
  useEffect(() => {
    if (muted) return;
    let active = true;
    cue.volume = 0.40;
    void cue.seekTo(0).then(() => { if (active) cue.play(); }).catch(() => undefined);
    return () => { active = false; cue.pause(); };
  }, [cue, muted]);
  function side(position: Seat) {
    const upper = position !== own;
    const color = upper ? palette.opponentText : palette.localText;
    const team = result.teams[position];
    const profile = profiles?.[position];
    const enter = (upper ? FadeInDown : FadeInUp).duration(360).delay(upper ? 70 : 150);
    const cards = new Map(squads[position].map((card) => [card.id, card]));
    const orders = [team.lineup.batting_order.slice(0, 6), team.lineup.batting_order.slice(6)];
    return <Animated.View entering={enter} style={[styles.comparisonTeam, { borderTopColor: color }]}
      testID={upper ? "intro-rival" : "intro-local"}>
      <SurfaceGlow color={color} x={upper ? 15 : 85} strength={0.19} />
      <View style={styles.introTitle}>
        <Portrait name={profile?.name ?? team.name} source={avatarSource(profile?.avatar)} size={35} color={color} />
        <View style={ui.flex}>
          <Text style={[styles.introTeam, { color }]} numberOfLines={1}>{team.name}</Text>
          <Text style={ui.micro} numberOfLines={1}>WK · {playerName({ id: team.lineup.keeper, name: result.players[team.lineup.keeper] ?? team.lineup.keeper })}</Text>
        </View>
      </View>
      {orders.map((order, row) => <View key={row} style={styles.introRow}>
        {order.map((id, index) => {
          const card = cards.get(id);
          const name = playerName({ id, name: result.players[id] ?? id });
          return <Animated.View key={id} entering={FadeInUp.duration(220).delay(160 + (index + row * 2) * 35)}
            style={styles.introPlayer} accessibilityLabel={name} testID="intro-player">
            <PlayerPortrait id={id} name={card?.name ?? result.players[id]} team={card?.kit_team ?? card?.team}
              format={result.format} size={34} owner={color} field />
            <Text style={styles.introSurname} numberOfLines={1}>{name.split(/\s+/).at(-1)}</Text>
          </Animated.View>;
        })}
      </View>)}
    </Animated.View>;
  }
  return <Animated.View entering={FadeIn.duration(220)} style={styles.intro} testID="match-comparison">
    <View style={StyleSheet.absoluteFill} pointerEvents="none" aria-hidden>
      <Image source={wideGround} style={styles.heroArt} resizeMode="cover" accessible={false} />
      <SurfaceLight stops={[[0, palette.bg, 0.74], [0.48, palette.bg, 0.52], [1, palette.bg, 0.93]]} />
    </View>
    <View style={ui.split}>
      <Heading color={palette.accent}>{FORMATS[result.format].label} · PLAYING XIs</Heading>
      {result.pitch && <Text style={ui.micro}>{result.pitch.name}</Text>}
    </View>
    {side(own === 0 ? 1 : 0)}
    <Animated.View entering={ZoomIn.duration(270).delay(250)} style={styles.introVersus}>
      <View style={styles.introRule} />
      <Versus size={52} />
      <View style={styles.introRule} />
    </Animated.View>
    {side(own)}
  </Animated.View>;
}

export function MatchArena({ result, local, replayInitially, onNew, squads, seat, profiles, session }: {
  result: MatchResult; local: boolean; replayInitially: boolean; onNew: () => void;
  squads: Pair<Card[]>; seat?: Seat; profiles?: Pair<CompetitorProfile | undefined>; session?: Session | null;
}) {
  const format = FORMATS[result.format];
  const compact = useWindowDimensions().width < 600;
  const innings = useMemo(() => [...result.match.innings, ...result.match.super_overs.flat()], [result]);
  const frames = useMemo(() => innings.flatMap((item, index) =>
    highlights(item).map((ball) => ({ ball, innings: item, index }))), [innings]);
  const progressionMs = Math.min(14_000, Math.max(4700, frames.length * 570));
  const duration = introMs + progressionMs;
  const reducedMotion = useReducedMotion();
  const replay = replayInitially && !reducedMotion;
  const [elapsed, setElapsed] = useState(0);
  const [skipped, setSkipped] = useState(false);
  const [roster, setRoster] = useState<Seat>(seat ?? 0);
  const comparing = replay && !skipped && elapsed < introMs;
  const complete = !replay || skipped || elapsed >= duration;
  const index = Math.max(0, Math.min(frames.length - 1, Math.floor((elapsed - introMs) * frames.length / progressionMs)));
  const frame = frames[index];
  const liveInnings = frame?.innings ?? innings[0];
  const periodIndex = frame?.index ?? 0;
  const name = (id: string) => playerName({ id, name: result.players[id] ?? id });
  const own = seat ?? 0;
  const order = [own === 0 ? 1 : 0, own] as const;

  useEffect(() => {
    if (!replay || skipped) return;
    const start = Date.now();
    const timer = setInterval(() => {
      const current = Date.now() - start;
      setElapsed(current);
      if (current >= duration) clearInterval(timer);
    }, 90);
    return () => clearInterval(timer);
  }, [duration, replay, skipped]);
  if (comparing) return <>
    <PlayingXIs result={result} own={own} squads={squads} profiles={profiles} />
    <Action label="Skip to result" variant="quiet" compact onPress={() => setSkipped(true)} />
  </>;

  if (complete) {
    const winner = result.match.winner;
    const reveal = replay && !skipped;
    const title = winner ? (local ? "Match won" : winner === result.teams[seat ?? 0].name ? "Victory" : "Defeat") :
      result.match.result === "draw" ? "Draw" : "Tie";
    const verdictColor = winner && (local || winner === result.teams[seat ?? 0].name) ? palette.accent : palette.ink;
    const playerOfMatch = squads.flat().find((card) => card.id === result.player_of_match);

    return <>
      <View style={styles.finalResult}>
        <View style={styles.hero} testID="result-hero">
          <View pointerEvents="none" style={StyleSheet.absoluteFill} aria-hidden>
            <Image source={compact ? narrowGround : wideGround} style={styles.heroArt} resizeMode="cover"
              accessible={false} testID="result-stadium" />
            <VerticalShade color={palette.bg} top={0.64} middle={0.57} bottom={1} bottomColor={palette.panel} />
          </View>
          <Heading color={palette.muted}>{format.label} · FINAL{result.pitch && " · " + result.pitch.name.toUpperCase()}</Heading>
          <Animated.Text entering={reveal ? FadeIn.duration(playMotion.reveal) : undefined} accessibilityRole="header"
            style={[styles.verdict, { color: verdictColor }]}>{title}</Animated.Text>
          <Text style={[ui.subtitle, styles.centered]} testID="match-margin">{margin(result.match)}</Text>
          <View style={styles.finalScore} testID="final-score">
            {order.map((index) => {
              const team = result.teams[index];
              return <View style={styles.finalTeam} key={index} testID={index === own ? "result-local" : "result-rival"}>
                <Portrait name={team.name} source={avatarSource(profiles?.[index]?.avatar)}
                  size={44} color={index === own ? palette.local : palette.opponent} />
                <Text style={[ui.text, styles.centered]}>{team.name}</Text>
                <FinalScore innings={innings.filter((item) => item.batting_team === team.name)} motion={reveal} />
              </View>;
            })}
            <View style={styles.resultVersus}><Versus size={34} /></View>
          </View>
        </View>
        <View style={styles.resultDetails}>
          <View style={styles.mvp}>
            <SurfaceLight axis="horizontal" stops={[[0, palette.accent, 0.18], [0.55, palette.accent, 0.08], [1, palette.accent, 0.02]]} />
            <PlayerPortrait id={result.player_of_match} name={playerOfMatch?.name ?? result.players[result.player_of_match]} size={45}
              team={playerOfMatch?.kit_team ?? playerOfMatch?.team} format={result.format} owner={palette.accent} />
            <View style={ui.flex}>
              <Text style={[ui.eyebrow, styles.honor]}>PLAYER OF THE MATCH</Text>
              <Text style={ui.subtitle}>{name(result.player_of_match)}</Text>
            </View>
          </View>
          <Animated.View entering={reveal ? FadeIn.delay(110).duration(200) : undefined} style={styles.rewards}>
            {result.rewards.filter((_, index) => seat === undefined || index === seat).map((reward) =>
              <View style={styles.reward} key={reward.team}>
                {local && <Text style={[ui.micro, ui.flex]} numberOfLines={1}>{reward.team}</Text>}
                {!!reward.coins && <><Coin /><Text style={ui.number}>+{reward.coins.toLocaleString()} Match Coins</Text></>}
                <Text style={ui.number}>+{reward.xp} XP</Text>
              </View>)}
            {!!result.stake && <Text style={[ui.muted, styles.centered]}>
              {result.stake} Match Coins entered · {winner ? "Winner takes the pot" : "Both entries returned"}
            </Text>}
          </Animated.View>
          {!local && <RewardedOffer session={session} placement="post_match" matchId={result.id} />}
          <Action label="Home" text="Back to lobby" icon="back" variant="quiet" compact onPress={onNew} />
        </View>
      </View>
      <MatchLeaders result={result} name={name} motion={reveal} />
      {result.historical_matchups && <View style={ui.panel}>
        <Text style={ui.subtitle}>Historical matchups</Text>
        <Text style={ui.muted}>{result.historical_matchups.samples ?
          `${result.historical_matchups.deliveries.toLocaleString()} observed deliveries across ${result.historical_matchups.samples} batter–bowler phase samples.` :
          "The selected player profiles supplied the estimates for this match."}</Text>
        {result.historical_matchups.leaders.map((item) =>
          <View key={`${item.batter}-${item.bowler}-${item.phase}`} style={styles.rosterLine}>
            <Text style={ui.text}>{name(item.batter)} vs {name(item.bowler)}</Text>
            <Text style={ui.micro}>{item.phase} · {item.deliveries} deliveries · {item.dismissals} bowler dismissals</Text>
          </View>)}
      </View>}
      <View style={styles.scorecards} testID="match-scorecards">
        <Text accessibilityRole="header" style={ui.title}>Scorecard</Text>
        {innings.map((item, index) => {
          const card = result.scorecards[index];
          const superOver = index >= result.match.innings.length;
          return <View style={styles.scorecard} key={index} testID="innings-scorecard">
            <View style={[ui.split, styles.inningsHeader]}>
              <Finish kind="sheet" />
              <View style={ui.flex}>
                <Text style={ui.eyebrow}>{superOver ? "SUPER OVER " + (1 + Math.floor((index - result.match.innings.length) / 2)) : "INNINGS " + (index + 1)}</Text>
                <Text style={ui.subtitle}>{item.batting_team}</Text>
              </View>
              <View style={styles.inningsTotal}>
                <Text style={[styles.score, styles.inningsScore]}>{item.runs}/{item.wickets}</Text>
                <Text style={ui.micro}>{overs(item.legal_balls)} overs</Text>
              </View>
            </View>
            {card && <>
              <ScoreLine name="Batting" stats={["R", "B", "4s", "6s"]} header />
              {card.batting.map((row) => <ScoreLine key={row.id} name={name(row.id)}
                stats={[row.runs + (row.out ? "" : "*"), row.balls, row.fours, row.sixes]}
                note={row.batted ? undefined : "Did not bat"} />)}
              <Text style={styles.extras}>Extras · {Object.entries(card.extras).map(([kind, runs]) => runs + " " + kind.replaceAll("_", " ")).join(" · ") || "0"}</Text>
              <ScoreLine name="Bowling" stats={["O", "R", "W"]} header />
              {card.bowling.map((row) => <ScoreLine key={row.id} name={name(row.id)}
                stats={[overs(row.balls), row.runs, row.wickets]} />)}
            </>}
          </View>;
        })}
      </View>
      <View style={ui.panel}>
        <Heading color={palette.muted}>Drafted XIs</Heading>
        <View style={styles.scoreboard}>{order.map((index) => <View key={index} style={ui.flex}>
          <Action label={result.teams[index].name} compact selected={roster === index} onPress={() => setRoster(index)} />
        </View>)}</View>
        {result.teams[roster].lineup.batting_order.map((id) => {
          const card = squads[roster].find((item) => item.id === id);
          return <View key={id} style={[ui.split, styles.rosterLine]}>
            <PlayerPortrait id={id} name={card?.name ?? result.players[id]} team={card?.kit_team ?? card?.team}
              format={result.format} size={35} />
            <Text style={[ui.text, ui.flex]}>{name(id)}</Text>
            <Text style={card?.prime ? styles.columnLabel : ui.micro}>{card?.period}{card?.prime && " · Prime"}</Text>
          </View>;
        })}
      </View>
    </>;
  }
  if (!liveInnings) return null;
  const ball = frame?.ball;
  const runs = ball?.runs ?? 0, wickets = ball?.wickets ?? 0, legal = ball?.legal_balls ?? 0;
  const regular = result.match.innings.length;
  const limit = periodIndex >= regular ? 1 : result.format === "odi" ? 50 : result.format === "test" ? null : 20;
  const ballsRemaining = limit === null ? 0 : limit * 6 - legal;
  const needed = liveInnings.target ? Math.max(liveInnings.target - runs, 0) : 0;
  const required = needed && ballsRemaining > 0 ? (needed * 6 / ballsRemaining).toFixed(2) : null;
  const label = ball ? highlight(ball, liveInnings) : "Opening delivery";
  const eventColor = ball?.dismissed ? palette.errorText : ball && ball.bat_runs >= 4 ? palette.accent : format.color;
  const gameProgress = (index + 1) / Math.max(frames.length, 1);
  return <View style={[ui.panel, styles.broadcast]} testID="match-progression">
    <View style={ui.split}>
      <Heading color={format.color}>{format.label} · {periodIndex >= regular ? "Super Over" : "Innings " + (periodIndex + 1)}</Heading>
      <Text style={[ui.micro, styles.feed]}>REPLAY</Text>
    </View>
    <View style={styles.scoreboard}>
      {order.map((position) => {
        const team = result.teams[position];
        const previous = innings.slice(0, periodIndex).filter((item) => item.batting_team === team.name);
        const active = liveInnings.batting_team === team.name;
        const scores = previous.map((item) => item.runs + "/" + item.wickets);
        if (active) scores.push(runs + "/" + wickets);
        const teamColor = position === own ? palette.localText : palette.opponentText;
        return <View style={[styles.teamScore, active && { borderTopColor: teamColor }]} key={team.name}
          testID={active ? "batting-score" : undefined}>
          {active && <SurfaceLight stops={[[0, teamColor, 0.18], [0.5, teamColor, 0.09], [1, teamColor, 0.03]]} />}
          <Text numberOfLines={1} style={[ui.text, { color: teamColor }]}>{team.name}</Text>
          <Text style={styles.score}>{scores.join(" & ") || "—"}</Text>
          <Text style={ui.micro}>{active ? overs(legal) + " overs · Batting" : "Fielding"}</Text>
        </View>;
      })}
    </View>
    <ArenaField delivery={periodIndex * 1_000 + (ball?.index ?? 0)} runs={(ball?.bat_runs ?? 0) + (ball?.extras ?? 0)}
      wicket={!!ball?.dismissed} motion color={eventColor} />
    <View style={[ui.split, styles.liveDelivery]}>
      <Animated.Text key={index} entering={FadeInUp.duration(220)} style={[styles.event, { color: eventColor }]}>{label}</Animated.Text>
      {liveInnings.target !== null && <Text style={[ui.micro, styles.chase]}>Target {liveInnings.target}{required && " · RRR " + required}</Text>}
    </View>
    {ball && <Text style={ui.muted}>{name(ball.striker)} batting · {name(ball.bowler)} bowling{ball.free_hit ? " · Free hit" : ""}</Text>}
    <View accessibilityLabel={Math.round(gameProgress * 100) + "% through match"} style={styles.track}>
      <View style={[styles.fill, { backgroundColor: format.color, width: gameProgress * 100 + "%" as `${number}%` }]} />
    </View>
    <Action label="Skip to result" variant="quiet" compact onPress={() => setSkipped(true)} />
  </View>;
}

const styles = StyleSheet.create({
  intro: { width: "100%", maxWidth: 590, alignSelf: "center", alignItems: "center", gap: space.xs,
    padding: space.md, backgroundColor: palette.inset, borderWidth: 1, borderColor: palette.rim,
    borderRadius: radius.lg, ...clippedSurface },
  finalResult: { backgroundColor: palette.panel, borderRadius: radius.lg, ...clippedSurface,
    borderWidth: 1, borderColor: palette.line, borderTopColor: palette.rim },
  hero: { alignItems: "center", gap: space.xs, paddingHorizontal: space.md, paddingTop: space.lg, overflow: "hidden" },
  heroArt: { width: "100%", height: "100%" },
  resultDetails: { gap: space.sm, paddingHorizontal: space.md, paddingTop: space.sm, paddingBottom: space.md },
  verdict: { fontFamily: font.display, fontSize: 62, lineHeight: 65 },
  centered: { textAlign: "center" },
  finalScore: { position: "relative", flexDirection: "row", alignItems: "flex-start", width: "100%", paddingVertical: space.sm, gap: space.xl },
  finalTeam: { flex: 1, minWidth: 0, alignItems: "center", gap: space.xs },
  resultVersus: { position: "absolute", left: "50%", top: "38%", marginLeft: -17 },
  mvp: { flexDirection: "row", alignItems: "center", gap: space.sm, alignSelf: "stretch", backgroundColor: palette.inset,
    padding: space.sm, borderRadius: radius.md, borderWidth: 1, borderColor: "#51442F", ...clippedSurface },
  honor: { fontSize: 9, marginBottom: 3 },
  scoreboard: { flexDirection: "row", gap: 8 },
  teamScore: { flex: 1, minWidth: 0, gap: 4, backgroundColor: palette.inset, borderRadius: radius.md, borderWidth: 1,
    borderColor: palette.line, padding: space.sm, ...clippedSurface },
  score: { color: palette.ink, fontFamily: font.display, fontSize: 33, lineHeight: 36, fontVariant: ["tabular-nums"], textAlign: "center" },
  inningsScore: { fontSize: 29, lineHeight: 31 },
  track: { height: 5, borderRadius: 3, backgroundColor: palette.line, overflow: "hidden" },
  fill: { height: "100%", borderRadius: 3 },
  comparisonTeam: { alignSelf: "stretch", alignItems: "center", gap: 4, padding: space.sm,
    borderRadius: radius.md, borderWidth: 1, borderColor: palette.line, backgroundColor: "rgba(10, 15, 23, 0.82)", ...clippedSurface },
  introTitle: { width: "100%", flexDirection: "row", alignItems: "center", gap: space.sm, paddingBottom: 4 },
  introTeam: { fontFamily: font.display, fontSize: 24, lineHeight: 25 },
  introRow: { width: "100%", flexDirection: "row", justifyContent: "center", gap: 2 },
  introPlayer: { flex: 1, minWidth: 0, maxWidth: 70, alignItems: "center" },
  introSurname: { width: "100%", textAlign: "center", color: palette.ink, fontFamily: font.announcement, fontSize: 11 },
  introVersus: { flexDirection: "row", alignItems: "center", alignSelf: "stretch", gap: space.sm },
  introRule: { flex: 1, height: 1, backgroundColor: palette.rim },
  rewards: { alignSelf: "stretch", gap: space.xs },
  reward: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.sm, padding: space.sm,
    backgroundColor: palette.goldInset, borderRadius: radius.sm },
  scorecards: { gap: space.sm },
  scorecard: { backgroundColor: palette.panel, borderRadius: radius.md, borderWidth: 1, borderColor: palette.line, overflow: "hidden" },
  inningsHeader: { padding: space.md, backgroundColor: palette.raised, overflow: "hidden" },
  inningsTotal: { alignItems: "flex-end" },
  scoreLine: { ...ui.row, alignItems: "center", gap: 3, minHeight: 33, paddingHorizontal: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth, borderColor: palette.line },
  scoreLineHeader: { backgroundColor: palette.inset, minHeight: 35 },
  column: { width: 36, textAlign: "right" },
  columnLabel: { color: palette.accent, fontFamily: font.strong, fontSize: 11 },
  rowName: { color: palette.ink, fontFamily: font.medium, fontSize: 12 },
  extras: { color: palette.muted, fontFamily: font.medium, fontSize: 11, padding: space.sm },
  rosterLine: { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: palette.line, paddingVertical: space.xs },
  liveDelivery: { minHeight: 35 },
  broadcast: { borderTopColor: palette.rim },
  event: { fontFamily: font.display, fontSize: 28, textTransform: "uppercase" },
  feed: { letterSpacing: 1.4 },
  chase: { backgroundColor: palette.raised, borderRadius: radius.pill, paddingVertical: space.xs, paddingHorizontal: space.sm },
});
