import { Pressable, Text } from "react-native";

import { styles } from "./theme";

type Props = {
  label: string;
  onPress: () => void;
  primary?: boolean;
  disabled?: boolean;
  selected?: boolean;
  expanded?: boolean;
  testID?: string;
};

export function Button({ label, onPress, primary, disabled, selected, expanded, testID }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled, selected, expanded }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.button, primary && styles.primary, selected && styles.selected,
        expanded !== undefined && styles.disclosure,
        pressed && styles.pressed, disabled && styles.disabled,
      ]}
    >
      <Text style={[styles.label, styles.centered, primary && styles.primaryText]}>{label}</Text>
      {expanded !== undefined && <Text aria-hidden style={styles.body}>{expanded ? "▴" : "▾"}</Text>}
    </Pressable>
  );
}
