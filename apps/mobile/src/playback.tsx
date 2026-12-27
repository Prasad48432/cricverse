import { useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";

import type { Ball, Innings, Practice } from "./api";
import { Button } from "./button";
import { styles } from "./theme";

const overs = (balls: number) => Math.floor(balls / 6) + "." + (balls % 6);

function deliveryLabel(ball: Ball, players: Practice["players"]) {
  const batter = players[ball.striker] ?? ball.striker;
  if (ball.dismissed) return batter + " · WICKET";
  if (ball.bat_runs === 4) return batter + " · FOUR";
  if (ball.bat_runs === 6) return batter + " · SIX";
  if (ball.extras) return batter + " · " + ball.extras + " " + (ball.extra_kind ?? "extra").replace("_", " ");
  return batter + " · " + (ball.bat_runs || "Dot ball");
}

function scorecard(innings: Innings, players: Practice["players"]) {
  const byBatter = new Map<string, { runs: number; balls: number; out: boolean }>();
  for (const ball of innings.deliveries) {
    const line = byBatter.get(ball.striker) ?? { runs: 0, balls: 0, out: false };
    line.runs += ball.bat_runs;
    if (ball.extra_kind !== "wide") line.balls++;
    line.out ||= Boolean(ball.dismissed);
    byBatter.set(ball.striker, line);
  }
  return [...byBatter].map(([id, line]) => (
    <View key={id} style={styles.scoreRow}>
      <Text style={[styles.body, styles.scoreName]}>{players[id] ?? id}</Text>
      <Text style={styles.label} accessibilityLabel={line.runs + " runs off " + line.balls + " balls" + (line.out ? ", out" : ", unbeaten")}>
        {line.runs}{line.out ? "" : "*"} ({line.balls})
      </Text>
    </View>
  ));
}

export function Playback({ practice, onClose }: { practice: Practice; onClose: () => void }) {
  const { match, players } = practice;
  const frames = useMemo(() => [...match.innings, ...match.super_overs.flat()].flatMap((innings, index) =>
    innings.deliveries.map((ball) => ({ innings, ball, inningsIndex: index }))), [match]);
  const [cursor, setCursor] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [showScorecard, setShowScorecard] = useState(false);
  const complete = cursor >= frames.length;
  const frame = frames[cursor];
  const innings = frame?.innings ?? match.innings[0];

  useEffect(() => {
    if (!playing || complete) return;
    const timeout = setTimeout(() => setCursor((index) => index + 1), 230);
    return () => clearTimeout(timeout);
  }, [complete, cursor, playing]);

  const margin = match.margin === 1 ? match.result.slice(0, -1) : match.result;
  const result = match.winner
    ? match.winner + " won " + (match.result === "super_over" ? "in the Super Over" : "by " + match.margin + " " + margin)
    : "Match tied";

  return (
    <View style={styles.panel} testID="playback">
      <Text style={styles.eyebrow}>{complete ? "MATCH RESULT" : (frame?.inningsIndex ?? 0) > 1 ? "SUPER OVER" : "BALL-BY-BALL REPLAY"}</Text>
      <Text accessibilityRole="header" style={styles.label}>
        {complete ? result : innings.batting_team + " batting"}
      </Text>
      {!complete && (
        <View style={styles.flow}>
          <Text style={styles.score}>{frame?.ball.runs ?? 0}/{frame?.ball.wickets ?? 0}</Text>
          <Text style={styles.body}>{overs(frame?.ball.legal_balls ?? 0)} overs{innings.target ? " · Target " + innings.target : ""}</Text>
          {frame && (
            <Animated.View key={cursor} entering={FadeIn.duration(150)}>
              <Text style={styles.label}>{deliveryLabel(frame.ball, players)}</Text>
            </Animated.View>
          )}
        </View>
      )}
      {complete && [...match.innings, ...match.super_overs.flat()].map((item, index) => (
        <View key={index} style={styles.scoreRow}>
          <Text style={[styles.label, styles.scoreName]}>{item.batting_team}{index > 1 ? " · SO " + Math.floor(index / 2) : ""}</Text>
          <Text style={styles.label}>{item.runs}/{item.wickets} ({overs(item.legal_balls)})</Text>
        </View>
      ))}
      <View style={styles.row}>
        {!complete && <Button label={playing ? "Pause" : "Play replay"} onPress={() => setPlaying(!playing)} />}
        {!complete && <Button label="Next ball" onPress={() => { setPlaying(false); setCursor(cursor + 1); }} />}
        {!complete && <Button label="Show result" onPress={() => { setPlaying(false); setCursor(frames.length); }} />}
        {complete && <Button label={showScorecard ? "Hide batting card" : "View batting card"} onPress={() => setShowScorecard(!showScorecard)} />}
        <Button label="New fixture" onPress={onClose} />
      </View>
      {complete && showScorecard && match.innings.map((item) => (
        <View key={item.batting_team} style={styles.flow}>
          <Text style={styles.eyebrow}>{item.batting_team}</Text>
          {scorecard(item, players)}
        </View>
      ))}
    </View>
  );
}
