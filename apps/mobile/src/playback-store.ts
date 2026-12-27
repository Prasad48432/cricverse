import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

type PlaybackPreferences = {
  muted: boolean;
  toggleMute: () => void;
};

export const usePlaybackPreferences = create<PlaybackPreferences>()(persist((set) => ({
  muted: true,
  toggleMute: () => set((state) => ({ muted: !state.muted })),
}), {
  name: "cricverse-playback",
  storage: createJSONStorage(() => AsyncStorage),
  version: 1,
  migrate: (stored) => ({ muted: (stored as { muted?: boolean } | undefined)?.muted ?? true }),
  partialize: ({ muted }) => ({ muted }),
}));
