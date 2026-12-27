import { Text } from "react-native";

import { palette } from "./game-design";
import { GameSheet } from "./game-sheet";
import { Action, Alert, ui } from "./game-ui";

export function ExitConfirmation({ title, detail, pending, disabled, error, onCancel, onConfirm }: {
  title: string; detail: string; pending: boolean; disabled?: boolean; error?: string;
  onCancel: () => void; onConfirm: () => void;
}) {
  return <GameSheet title={title + "?"} onClose={pending ? undefined : onCancel}
    footer={<Action label={"Confirm " + title.toLowerCase()} text={pending ? "Submitting…" : title}
      accent={palette.errorText} disabled={pending || disabled} onPress={onConfirm} />}>
    <Text style={ui.text}>{detail}</Text>
    {error && <Alert>{error}</Alert>}
    <Action label="Cancel" variant="quiet" disabled={pending} onPress={onCancel} />
  </GameSheet>;
}
