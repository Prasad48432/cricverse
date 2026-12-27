import type { PropsWithChildren, ReactNode } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { font, overlayElevation, palette, radius, space, type } from "./game-design";
import { Action, ui } from "./game-ui";
import { Finish, clippedSurface } from "./game-surface";

export function GameSheet({ title, visible = true, children, onClose, footer, controls, list, overlay }: PropsWithChildren<{
  title: string; visible?: boolean; onClose?: () => void; footer?: ReactNode; controls?: ReactNode; list?: ReactNode; overlay?: ReactNode;
}>) {
  return <Modal transparent visible={visible} animationType="slide" onRequestClose={() => onClose?.()}>
    <SafeAreaView style={styles.overlay}>
      {onClose && <Pressable onPress={onClose} style={StyleSheet.absoluteFill} accessible={false} focusable={false} />}
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.keyboard}>
        <View style={styles.sheetShadow} accessibilityViewIsModal>
          <View style={styles.sheet}>
            <Finish kind="sheet" />
            <View style={styles.masthead}>
              <View style={styles.grip} aria-hidden />
              <View style={styles.heading}>
                <Text accessibilityRole="header" style={[styles.title, ui.flex]} numberOfLines={2}>{title}</Text>
                {onClose && <Action label="Close" icon="close" variant="quiet" compact onPress={onClose} />}
              </View>
            </View>
            {controls && <View style={styles.controls}>{controls}</View>}
            {list ?? <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled"
              style={styles.body} contentContainerStyle={styles.content}>
              {children}
            </ScrollView>}
            {footer && <View style={styles.footer} testID="sheet-footer">
              {footer}
            </View>}
          </View>
        </View>
      </KeyboardAvoidingView>
      {overlay}
    </SafeAreaView>
  </Modal>;
}

export const sheetField = StyleSheet.create({
  input: { minHeight: 44, backgroundColor: palette.inset, borderColor: palette.line, borderWidth: 1,
    borderRadius: radius.md, paddingHorizontal: space.sm, color: palette.ink, fontFamily: font.body, fontSize: type.body },
}).input;

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: palette.backdrop, justifyContent: "flex-end" },
  keyboard: { flex: 1, justifyContent: "flex-end", paddingHorizontal: space.xs, paddingBottom: space.xs, pointerEvents: "box-none" },
  sheetShadow: { alignSelf: "center", width: "100%", maxWidth: 590, maxHeight: "92%", minHeight: 0, backgroundColor: palette.panel,
    borderRadius: radius.xl, ...overlayElevation },
  sheet: { flexShrink: 1, minHeight: 0, paddingBottom: space.sm, backgroundColor: palette.panel, borderWidth: 1,
    borderColor: palette.line, borderRadius: radius.xl, ...clippedSurface },
  masthead: { marginBottom: space.xs },
  grip: { alignSelf: "center", height: 3, width: 30, borderRadius: radius.pill, backgroundColor: palette.muted,
    marginTop: space.sm, marginBottom: space.xxs, opacity: 0.38 },
  heading: { ...ui.split, paddingHorizontal: space.md },
  title: { color: palette.ink, fontFamily: font.display, fontSize: 28 },
  controls: { paddingHorizontal: space.md, paddingBottom: space.xs, gap: space.xs },
  body: { flexGrow: 0, flexShrink: 1, minHeight: 0 },
  content: { paddingHorizontal: space.md, paddingBottom: space.sm, gap: space.xs },
  footer: { position: "relative", zIndex: 1, flexShrink: 0, backgroundColor: "#111820", paddingHorizontal: space.md,
    paddingTop: space.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.line },
});
