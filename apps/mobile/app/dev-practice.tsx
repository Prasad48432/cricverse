import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ActivityIndicator, Linking, ScrollView, Text, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { fetchCatalog, simulateFixture } from "../src/api";
import { Button } from "../src/button";
import { Pitch } from "../src/pitch";
import { Playback } from "../src/playback";
import { colors, styles } from "../src/theme";

export default function PracticeScreen() {
  if (!__DEV__) return null;
  return <DevelopmentPractice />;
}

function DevelopmentPractice() {
  const { width } = useWindowDimensions();
  const catalog = useQuery({ queryKey: ["ipl-catalog"], queryFn: ({ signal }) => fetchCatalog(signal) });
  const practice = useMutation({ mutationFn: simulateFixture });
  const [selectedPeriod, setPeriod] = useState<string>();
  const [first, setFirst] = useState<string>();
  const [second, setSecond] = useState<string>();
  const [picker, setPicker] = useState<"season" | "first" | "second">();
  const seasons = catalog.data?.seasons ?? [];
  const season = seasons.find((item) => item.period === selectedPeriod) ?? seasons[0];
  const firstTeam = first ?? season?.teams[0];
  const secondTeam = second && second !== firstTeam ? second : season?.teams.find((team) => team !== firstTeam);
  const source = catalog.data?.source;

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.shell}>
          <View style={styles.masthead}>
            <Text style={styles.wordmark} testID="wordmark">CRICVERSE</Text>
          </View>
          <View style={[styles.panel, styles.hero]}>
            {width >= 790 && <Pitch />}
            <View style={styles.heroCopy}>
              <Text style={styles.eyebrow}>IPL PRACTICE</Text>
              <Text accessibilityRole="header" style={[styles.heading, width >= 600 && styles.headingWide]}>The IPL archive</Text>
              <Text style={styles.body}>Pick a season and two franchises. Replay a simulated match built from historical ball-by-ball records.</Text>
            </View>
          </View>
          {catalog.isPending && <ActivityIndicator accessibilityLabel="Loading IPL archive" color={colors.accent} />}
          {catalog.isError && (
            <View style={styles.panel}>
              <Text style={styles.warning} accessibilityRole="alert">Couldn’t load the IPL archive.</Text>
              <Button label="Retry" onPress={() => { void catalog.refetch(); }} />
            </View>
          )}
          {catalog.isSuccess && !season && (
            <View style={styles.panel}>
              <Text style={styles.warning} accessibilityRole="alert">The server has no playable IPL seasons.</Text>
              <Button label="Refresh archive" onPress={() => { void catalog.refetch(); }} />
            </View>
          )}
          {practice.data && <Playback practice={practice.data} onClose={practice.reset} />}
          {season && !practice.data && (
            <View style={styles.panel}>
              <Text accessibilityRole="header" style={styles.eyebrow}>MATCH SETUP</Text>
              <View style={styles.columns}>
                <View style={styles.column}>
                  <Text style={styles.label}>Season</Text>
                  <Button label={season.period} expanded={picker === "season"}
                    onPress={() => setPicker(picker === "season" ? undefined : "season")} />
                </View>
              </View>
              {picker === "season" && (
                <View style={styles.row}>
                  {seasons.map((item) => (
                    <Button key={item.period} label={item.period} selected={item.period === season.period}
                      onPress={() => {
                        setPeriod(item.period);
                        setFirst(undefined);
                        setSecond(undefined);
                        setPicker(undefined);
                        practice.reset();
                      }} />
                  ))}
                </View>
              )}
              <View style={styles.columns}>
                <View style={styles.column}>
                  <Text style={styles.label}>Batting first</Text>
                  {firstTeam && <Button label={firstTeam} expanded={picker === "first"}
                    onPress={() => setPicker(picker === "first" ? undefined : "first")} />}
                </View>
                <View style={styles.column}>
                  <Text style={styles.label}>Chasing</Text>
                  {secondTeam && <Button label={secondTeam} expanded={picker === "second"}
                    onPress={() => setPicker(picker === "second" ? undefined : "second")} />}
                </View>
              </View>
              {(picker === "first" || picker === "second") && (
                <View style={styles.row}>
                  {season.teams.filter((team) => picker === "first" || team !== firstTeam).map((team) => (
                    <Button key={team} label={team} selected={team === (picker === "first" ? firstTeam : secondTeam)}
                      onPress={() => {
                        if (picker === "first") setFirst(team);
                        else setSecond(team);
                        setPicker(undefined);
                        practice.reset();
                      }} />
                  ))}
                </View>
              )}
              {practice.isError && <Text style={styles.warning} accessibilityRole="alert">{practice.error.message}</Text>}
              <Button
                primary label={practice.isPending ? "Simulating…" : "Simulate match"}
                disabled={practice.isPending || !firstTeam || !secondTeam}
                onPress={() => {
                  if (firstTeam && secondTeam) {
                    setPicker(undefined);
                    practice.mutate({ period: season.period, first: firstTeam, second: secondTeam });
                  }
                }}
              />
            </View>
          )}
          {source && (
            <View style={styles.row}>
              <Text accessibilityRole="link" style={styles.link} onPress={() => { void Linking.openURL(source.url); }}>
                Historical data by {source.name}
              </Text>
              <Text accessibilityRole="link" style={styles.link} onPress={() => { void Linking.openURL(source.license_url); }}>
                {source.license}
              </Text>
            </View>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
