import { StyleSheet, View } from "react-native";

export function Pitch() {
  return (
    <View pointerEvents="none" style={pitch.field}>
      <View style={pitch.outer}>
        <View style={pitch.inner}>
          <View style={pitch.strip}>
            <View style={pitch.crease} />
            <View style={pitch.crease} />
          </View>
        </View>
      </View>
    </View>
  );
}

const pitch = StyleSheet.create({
  field: {
    position: "absolute", right: -24, top: -110, width: 470, height: 420,
    justifyContent: "center", alignItems: "center", transform: [{ rotate: "-26deg" }],
  },
  outer: {
    width: 390, height: 285, borderRadius: 195, borderWidth: 1, borderColor: "#4b6246",
    backgroundColor: "#1d3328", justifyContent: "center", alignItems: "center",
  },
  inner: {
    width: 300, height: 204, borderRadius: 150, borderWidth: 1, borderColor: "#58724d",
    backgroundColor: "#254334", justifyContent: "center", alignItems: "center",
  },
  strip: {
    width: 53, height: 119, backgroundColor: "#486147", borderWidth: 1, borderColor: "#748569",
    justifyContent: "space-between", paddingVertical: 15,
  },
  crease: { borderTopWidth: 1, borderColor: "#c5d3b5" },
});
