import { useId, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { Defs, LinearGradient, Path, Pattern, Rect, Stop } from "react-native-svg";

import type { MatchResult } from "./game-api";
import { font, palette, playMotion, radius, space } from "./game-design";
import { SurfaceLayer, TactilePressable, surfacePlane } from "./game-surface";
import { Action, ui } from "./game-ui";

const plotHeight = 102;

function figure(value: number, metric: "runs" | "wickets") {
  return value + " " + (value === 1 ? metric.slice(0, -1) : metric);
}

function BarFace({ color, selected }: { color: string; selected: boolean }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "") + "-bar";
  return <SurfaceLayer>
    <Defs>
      <LinearGradient id={id} x1="0%" y1="0%" x2="0%" y2="100%">
        <Stop offset="0" stopColor={color} stopOpacity={selected ? 0.96 : 0.50} />
        <Stop offset="1" stopColor={color} stopOpacity={selected ? 0.42 : 0.16} />
      </LinearGradient>
      <Pattern id={id + "-hatch"} width={6} height={6} patternUnits="userSpaceOnUse">
        <Path d="M-1 1 1-1M0 6 6 0M5 7 7 5" stroke={palette.ink} strokeWidth={0.65} opacity={0.20} />
      </Pattern>
    </Defs>
    <Rect width={surfacePlane} height={surfacePlane} fill={`url(#${id})`} />
    <Rect width={surfacePlane} height={surfacePlane} fill={`url(#${id}-hatch)`} />
  </SurfaceLayer>;
}

export function MatchLeaders({ result, name, motion }: {
  result: MatchResult; name: (id: string) => string; motion: boolean;
}) {
  const [metric, setMetric] = useState<"runs" | "wickets">("runs");
  const [selectedId, setSelectedId] = useState<string>();
  const runs = metric === "runs";
  const batting = result.top_batting ?? [];
  const bowling = result.top_bowling ?? [];
  const leaders = runs
    ? batting.map((row) => ({ id: row.id, value: row.runs }))
    : bowling.map((row) => ({ id: row.id, value: row.wickets }));
  const selected = leaders.find((row) => row.id === selectedId) ?? leaders[0];
  if (!batting.length && !bowling.length) return null;

  const maximum = Math.max(0, ...leaders.map((row) => row.value));
  const step = Math.max(1, Math.ceil(maximum / (runs ? 20 : 2)) * (runs ? 10 : 1));
  const ceiling = step * 2;
  const accent = runs ? palette.accent : palette.localText;

  return <View style={[ui.panel, styles.panel]} testID="match-leaders">
    <View style={styles.heading}>
      <Text accessibilityRole="header" style={styles.title}>Match leaders</Text>
      <View style={styles.switch}>
        <Action label="Runs" compact selected={runs} onPress={() => { setSelectedId(undefined); setMetric("runs"); }} />
        <Action label="Wickets" compact selected={!runs} onPress={() => { setSelectedId(undefined); setMetric("wickets"); }} />
      </View>
    </View>
    {selected ? <>
      <View style={styles.insight} accessibilityLiveRegion="polite">
        <Text style={[ui.text, ui.flex]} numberOfLines={1}>{name(selected.id)}</Text>
        <Text style={[ui.number, { color: accent }]} testID="leader-stat">{figure(selected.value, metric)}</Text>
      </View>
      <View style={styles.plot}>
        <View style={styles.axis} aria-hidden>
          {[ceiling, step, 0].map((value) => <Text style={styles.tick} key={value}>{value}</Text>)}
        </View>
        <View style={styles.series}>
          <View pointerEvents="none" style={styles.grid} aria-hidden>
            {[0, 1, 2].map((line) => <View style={styles.gridline} key={line} />)}
          </View>
          {leaders.map((row, index) => {
            const active = selected.id === row.id;
            const player = name(row.id);
            return <TactilePressable style={styles.column} key={row.id} accessibilityRole="button"
              accessibilityLabel={player + ", " + figure(row.value, metric)} accessibilityState={{ selected: active }}
              onPress={() => setSelectedId(row.id)}>
              <View style={styles.barTrack}>
                <Animated.View key={metric + row.id}
                  entering={motion ? FadeInDown.delay(index * 24).duration(playMotion.reveal).withInitialValues({ transform: [{ translateY: 6 }] }) : undefined}
                  style={[styles.bar, { height: row.value / ceiling * plotHeight }, active && { borderColor: accent },
                    row.value === 0 && styles.zero]}>
                  <BarFace color={accent} selected={active} />
                </Animated.View>
              </View>
              <Text numberOfLines={1} style={[styles.category, active && styles.categorySelected]}>{player.split(" ").at(-1)}</Text>
            </TactilePressable>;
          })}
        </View>
      </View>
    </> : <Text style={ui.muted}>{runs ? "No batting figures available." : "No bowlers took a wicket."}</Text>}
  </View>;
}

const styles = StyleSheet.create({
  panel: { padding: space.sm, backgroundColor: palette.inset },
  heading: { ...ui.split, flexWrap: "wrap" },
  title: { color: palette.ink, fontFamily: font.announcement, fontSize: 24 },
  switch: { flexDirection: "row", gap: 3 },
  insight: { ...ui.split, paddingHorizontal: space.sm, paddingVertical: space.xs, backgroundColor: palette.raised,
    borderRadius: radius.sm, borderWidth: 1, borderTopColor: palette.rim, borderColor: palette.line },
  plot: { flexDirection: "row", gap: space.xs, paddingTop: space.xs },
  axis: { height: plotHeight, justifyContent: "space-between", alignItems: "flex-end", minWidth: 22 },
  tick: { ...ui.micro, fontSize: 10, fontVariant: ["tabular-nums"] },
  series: { flex: 1, minWidth: 0, flexDirection: "row", gap: 3 },
  grid: { ...StyleSheet.absoluteFill, height: plotHeight, justifyContent: "space-between" },
  gridline: { height: StyleSheet.hairlineWidth, backgroundColor: palette.line },
  column: { flex: 1, minWidth: 0, gap: space.xxs },
  barTrack: { height: plotHeight, alignItems: "center", justifyContent: "flex-end" },
  bar: { width: "72%", maxWidth: 70, overflow: "hidden", borderTopLeftRadius: 5, borderTopRightRadius: 5,
    borderWidth: 1, borderColor: palette.rim },
  zero: { borderWidth: 0 },
  category: { color: palette.muted, fontFamily: font.medium, fontSize: 10, textAlign: "center" },
  categorySelected: { color: palette.ink },
});
