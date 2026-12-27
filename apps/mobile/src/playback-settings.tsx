import { StyleSheet, Switch, Text, View } from "react-native";

import { palette, space } from "./game-design";
import { ui } from "./game-ui";
import { usePlaybackPreferences } from "./playback-store";

export function PlaybackSettings() {
  const { muted, toggleMute } = usePlaybackPreferences();
  return <View style={styles.setting}>
    <View style={ui.flex}>
      <Text style={ui.text}>Mute arena sound</Text>
      <Text style={ui.micro}>Silence the reels and pick confirmation.</Text>
    </View>
    <Switch accessibilityLabel="Mute arena sound" value={muted} onValueChange={toggleMute}
      trackColor={{ true: palette.local, false: palette.line }} />
  </View>;
}

const styles = StyleSheet.create({
  setting: { ...ui.split, gap: space.sm, paddingVertical: space.xs },
});
