import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

type Progress = {
  settled: string[];
  activeDraft: string | null;
  hydrated: boolean;
  finishHydration: () => void;
};

export const useProgress = create<Progress>()(persist((set) => ({
  settled: [], activeDraft: null, hydrated: false,
  finishHydration: () => set({ hydrated: true }),
}), {
  name: "cricverse-local-progress",
  storage: createJSONStorage(() => AsyncStorage),
  partialize: ({ settled, activeDraft }) => ({ settled, activeDraft }),
  onRehydrateStorage: (initial) => (state) => (state ?? initial).finishHydration(),
}));
