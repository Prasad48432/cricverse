import AsyncStorage from "@react-native-async-storage/async-storage";
import { getRandomValues } from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { useEffect, useState } from "react";
import { AppState, Platform } from "react-native";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { ApiError, apiRoot, request } from "./api";
import type { Card, Command, Draft, DraftOptions, MatchResult, Pair, Power } from "./game-api";

export type Seat = 0 | 1;
export type Session = { id: string; token: string };
export type CompetitorProfile = { name: string; avatar: string | null };
export type Profile = CompetitorProfile & { id: string; username: string | null; email: string | null };
export type EmailCredentials = { email: string; password: string };
export type Credentials = EmailCredentials | { username: string; password: string };
export type Stake = 0 | 100 | 250 | 500;
export type RoomOptions = Pick<DraftOptions, "format" | "mode" | "requirements" | "group_size"> & { stake?: Stake };
type RoomEnding =
  | { kind: "closed" | "expired" }
  | { kind: "surrendered"; id: string; winner: Seat; stake?: Stake; rewards: Pair<MatchResult["rewards"][number]> };
export type Room = {
  id: string; code: string; seat: Seat; version: number; options: RoomOptions; server_time: number;
  members: (CompetitorProfile & { seat: Seat; connected: boolean })[];
  ready: Pair<boolean>;
  draft: Draft | null; result: MatchResult | null;
  ending?: RoomEnding | null; expires_at?: number | null;
};
export type Queue = { waiting: boolean; room_id: string | null };
export type RoomAction =
  | { kind: "ready"; ready: boolean }
  | { kind: "start" | "close" | "leave" | "surrender" }
  | { kind: "draft"; command: Command };

export type OnlineNotice = { message: string; expiresAt: number };

type OnlineProgress = {
  guest: Session | null; roomId: string | null; queued: boolean; hydrated: boolean;
  notice: OnlineNotice | null; setNotice: (notice: string | null) => void;
  saveGuest: (guest: Session) => void; clearGuest: () => void; rememberRoom: (roomId: string) => void; forgetRoom: (id: string) => void;
  setQueued: (queued: boolean) => void; ready: () => void;
};

export const useOnline = create<OnlineProgress>()(persist((set) => ({
  guest: null, roomId: null, queued: false, hydrated: false, notice: null,
  saveGuest: (guest) => set({ guest }),
  clearGuest: () => set({ guest: null, roomId: null, queued: false, notice: null }),
  rememberRoom: (roomId) => set({ roomId, queued: false }),
  forgetRoom: (id) => set((state) => state.roomId === id ? { roomId: null } : state),
  setNotice: (message) => set({ notice: message === null ? null : { message, expiresAt: Date.now() + 3900 } }),
  setQueued: (queued) => set({ queued }),
  ready: () => set({ hydrated: true }),
}), {
  name: "cricverse-online-guest",
  storage: createJSONStorage(() => Platform.OS === "web" ? AsyncStorage : {
    getItem: SecureStore.getItemAsync, setItem: SecureStore.setItemAsync, removeItem: SecureStore.deleteItemAsync,
  }),
  version: 1,
  migrate: (stored) => {
    const previous = stored as Pick<OnlineProgress, "guest" | "roomId" | "queued">;
    const { guest } = previous;
    return { ...previous, guest: guest && { id: guest.id, token: guest.token } };
  },
  partialize: ({ guest, roomId, queued }) => ({ guest, roomId, queued }),
  onRehydrateStorage: (initial) => (state) => (state ?? initial).ready(),
}));

function actionId() {
  const bytes = getRandomValues(new Uint8Array(16));
  bytes[6] = ((bytes[6] ?? 0) & 15) | 64;
  bytes[8] = ((bytes[8] ?? 0) & 63) | 128;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

function headers(guest: Session) {
  return { Authorization: "Bearer " + guest.token };
}

async function submit<T>(path: string, guest: Session, body: object) {
  const init = {
    method: "POST",
    headers: { ...headers(guest), "Content-Type": "application/json" },
    body: JSON.stringify({ ...body, action_id: actionId() }),
  };
  try {
    return await request<T>(path, init);
  } catch (error) {
    if (error instanceof ApiError && error.status < 500) throw error;
    return request<T>(path, init);
  }
}

type ProfileFields = { name: string; avatar?: string | null };
export const register = (values: Credentials & Partial<ProfileFields> & { legacy_drafts?: string[] }, legacy?: Session) =>
  request<Profile & Session>("/v1/accounts", {
    method: "POST", headers: { "Content-Type": "application/json", ...(legacy && headers(legacy)) },
    body: JSON.stringify(values),
  });
export const signIn = (values: Credentials) => request<Profile & Session>("/v1/sessions", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values),
});
export const signOut = (guest: Session) => request<void>("/v1/sessions/current", { method: "DELETE", headers: headers(guest) });
export const getProfile = (guest: Session, signal?: AbortSignal) =>
  request<Profile>("/v1/guests/me", { headers: headers(guest), signal });
export const updateProfile = (guest: Session, values: ProfileFields) => request<Profile>("/v1/guests/me", {
  method: "PUT", headers: { ...headers(guest), "Content-Type": "application/json" }, body: JSON.stringify(values),
});
export const updateEmail = (guest: Session, values: EmailCredentials) => request<Profile>("/v1/guests/me/email", {
  method: "PUT", headers: { ...headers(guest), "Content-Type": "application/json" }, body: JSON.stringify(values),
});

export const createRoom = (guest: Session, options: RoomOptions) =>
  submit<{ room_id: string }>("/v1/rooms", guest, { options });
export const joinRoom = (guest: Session, code: string) =>
  submit<{ room_id: string }>("/v1/rooms/join", guest, { code: code.trim() });
export const getRoom = (guest: Session, id: string, signal?: AbortSignal) =>
  request<Room>("/v1/rooms/" + id, { headers: headers(guest), signal });
export const roomExitNotice = (kind: "closed" | "expired", seat: Seat) => kind === "expired" ?
  "This room expired before the draft started." : seat === 0 ? "You closed the room." : "The host closed this room.";
export const findMatch = (guest: Session, options: RoomOptions) =>
  submit<{ room_id: string | null }>("/v1/matchmaking", guest, { options });
export const cancelSearch = (guest: Session) =>
  submit<{ room_id: string | null }>("/v1/matchmaking/cancel", guest, {});
export const roomAction = (guest: Session, room: Room, action: RoomAction) =>
  submit<{ room_id: string; version: number }>("/v1/rooms/" + room.id + "/actions", guest, { ...action, version: room.version });
export const roomSwaps = (guest: Session, room: Room, index: number, signal?: AbortSignal) =>
  request<Card[]>("/v1/rooms/" + room.id + "/swap/" + index, { headers: headers(guest), signal });
export type Wallet = { coins: number; xp: number; shop_coins: number };
export const emptyWallet: Wallet = { coins: 0, xp: 0, shop_coins: 0 };
export const getWallet = (guest: Session, signal?: AbortSignal) =>
  request<Wallet>("/v1/guests/wallet", { headers: headers(guest), signal });
export type ShopProduct = { id: string; title: string; coins: number; powers: Partial<Record<Power, number>> };
export type AdPlacement = "home" | "post_match";
export type AdPlatform = "android" | "ios";
export type ShopCatalog = {
  products: ShopProduct[]; purchases_enabled: boolean; power_prices: Record<Power, number>;
  ads: Record<AdPlatform, Partial<Record<AdPlacement, number>>>;
};
export const getShop = (guest: Session, signal?: AbortSignal) =>
  request<ShopCatalog>("/v1/economy/catalog", { headers: headers(guest), signal });
export const exchangePower = (guest: Session, power: Power) =>
  submit<{ wallet: Wallet; quantities: Record<Power, number> }>("/v1/economy/exchange", guest, { power });
export const createAdClaim = (guest: Session, platform: AdPlatform, placement: AdPlacement, match_id?: string) =>
  request<{ id: string; ad_unit: string }>("/v1/economy/ads/claims", {
    method: "POST", headers: { ...headers(guest), "Content-Type": "application/json" },
    body: JSON.stringify({ platform, placement, match_id }),
  });
export const getAdClaim = (guest: Session, id: string) =>
  request<{ credited: boolean; coins: number }>("/v1/economy/ads/claims/" + id, { headers: headers(guest) });
export type PowerInventory = { quantities: Record<Power, number>; can_grant: boolean };
export const getInventory = (guest: Session, signal?: AbortSignal) =>
  request<PowerInventory>("/v1/inventory", { headers: headers(guest), signal });
export const grantPower = (guest: Session, power: Power) =>
  submit<PowerInventory>("/v1/inventory/grants", guest, { power, quantity: 1 });

type StreamState = "connecting" | "live" | "reconnecting" | "unavailable";
export function useRoomStream<T extends Room | Queue>(channel: string | null, guest: Session | null) {
  const [snapshot, setSnapshot] = useState<T | null>(null);
  const [state, setState] = useState<StreamState>("connecting");
  useEffect(() => {
    if (!channel || !guest) return;
    let active = true;
    let socket: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let watchdog: ReturnType<typeof setTimeout> | null = null;
    let attempts = 0;
    let foreground = Platform.OS === "web" || AppState.currentState !== "background";
    setSnapshot(null);
    setState("connecting");
    const connect = () => {
      try {
        socket = new WebSocket(apiRoot().replace(/^http/, "ws") + "/v1/live/" + channel);
      } catch {
        setState("unavailable");
        return;
      }
      const current = socket;
      const arm = () => {
        if (watchdog) clearTimeout(watchdog);
        watchdog = setTimeout(() => current.close(), 11000);
      };
      arm();
      current.onopen = () => current.send(JSON.stringify({ token: guest.token }));
      current.onmessage = ({ data }) => {
        if (!active || socket !== current) return;
        arm();
        const envelope = JSON.parse(String(data)) as { type: "snapshot"; data: T } | { type: "heartbeat" };
        if (envelope.type !== "snapshot") return;
        attempts = 0;
        setSnapshot((previous) => previous && "version" in previous && "version" in envelope.data &&
          previous.version > envelope.data.version ? previous : envelope.data);
        setState("live");
      };
      current.onclose = ({ code }) => {
        if (!active || socket !== current) return;
        if (watchdog) clearTimeout(watchdog);
        if (code === 4401 || code === 4404) {
          setState("unavailable");
          return;
        }
        setState("reconnecting");
        retry = setTimeout(connect, Math.min(5000, 400 * 2 ** attempts++));
      };
    };
    const appState = Platform.OS === "web" ? undefined : AppState.addEventListener("change", (next) => {
      if (next === "background" && foreground) {
        foreground = false;
        if (retry) clearTimeout(retry);
        if (watchdog) clearTimeout(watchdog);
        const previous = socket;
        socket = null;
        previous?.close();
        setState("reconnecting");
      } else if (next === "active" && !foreground) {
        foreground = true;
        connect();
      }
    });
    if (foreground) connect();
    return () => {
      active = false;
      appState?.remove();
      if (retry) clearTimeout(retry);
      if (watchdog) clearTimeout(watchdog);
      socket?.close();
    };
  }, [channel, guest]);
  return { snapshot, status: state };
}
