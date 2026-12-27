import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIsFocused, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Linking, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ApiError } from "../src/api";
import { CinematicLobby } from "../src/cinematic-lobby";
import { RewardedOffer, StakePicker, StoreSheet, useShopCatalog } from "../src/economy-ui";
import { LobbyBackdrop, useLobbyMotion } from "../src/lobby-atmosphere";
import { FORMATS, createDraft, getCurrentDraft, getFormats } from "../src/game-api";
import type { Format, Mode, Power } from "../src/game-api";
import { palette, space } from "../src/game-design";
import { FormatTile, GameSetup } from "../src/game-mode";
import type { OpponentChoice } from "../src/game-mode";
import { GameSheet, sheetField } from "../src/game-sheet";
import { Action, Alert, ui } from "../src/game-ui";
import { LobbyNavigation } from "../src/lobby-navigation";
import { NoticeToast } from "../src/notice-toast";
import { cancelSearch, createRoom, emptyWallet, findMatch, getInventory, getProfile, getRoom, getWallet, grantPower, joinRoom, register, roomExitNotice, signIn, signOut, updateEmail, updateProfile, useOnline, useRoomStream } from "../src/online";
import type { Credentials, EmailCredentials, Profile, Queue, RoomOptions, Session, Stake } from "../src/online";
import { PlaybackSettings } from "../src/playback-settings";
import { ProfileSheet } from "../src/profile-sheet";
import { useProgress } from "../src/progress";
import { adPrivacyOptions, rewardedPlatform } from "../src/rewarded-video";

const formats = Object.keys(FORMATS) as Format[];
const xpPerLevel = 300;

export default function GameHome() {
  const router = useRouter();
  const focused = useIsFocused();
  const cache = useQueryClient();
  const [format, setFormat] = useState<Format>("ipl");
  const [mode, setMode] = useState<Mode>("classic");
  const [opponent, setOpponent] = useState<OpponentChoice>("cpu");
  const [page, setPage] = useState<"format" | "mode" | "friends" | "stake" | "settings" | "profile" | "store" | null>(null);
  const [stake, setStake] = useState<Stake>(0);
  const [accountSheet, setAccountSheet] = useState<"register" | "sign-in" | null>("register");
  const [code, setCode] = useState("");
  const legacy = useProgress();
  const { guest, roomId, queued, hydrated, rememberRoom, forgetRoom, notice, setNotice, setQueued, saveGuest, clearGuest } = useOnline();
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => {
      if (useOnline.getState().notice === notice) setNotice(null);
    }, Math.max(0, notice.expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [notice, setNotice]);
  const profile = useQuery({ queryKey: ["profile", guest?.id], queryFn: ({ signal }) =>
    guest ? getProfile(guest, signal) : Promise.resolve(undefined), enabled: !!guest,
    retry: (count, error) => count < 2 && !(error instanceof ApiError && error.status === 401) });
  const wallet = useQuery({ queryKey: ["wallet", guest?.id], queryFn: ({ signal }) =>
    guest ? getWallet(guest, signal) : Promise.resolve(emptyWallet), enabled: !!guest });
  const inventory = useQuery({ queryKey: ["inventory", guest?.id], queryFn: ({ signal }) =>
    guest ? getInventory(guest, signal) : Promise.resolve(undefined), enabled: !!guest && page === "profile", staleTime: 0 });
  const grantInFlight = useRef(false);
  const grant = useMutation({
    mutationFn: ({ session, power }: { session: Session; power: Power; quantity: number }) => grantPower(session, power),
    onSuccess: async (saved, { session }) => {
      const queryKey = ["inventory", session.id];
      await cache.cancelQueries({ queryKey });
      cache.setQueryData(queryKey, saved);
    },
    onError: (_error, { session }) => cache.invalidateQueries({ queryKey: ["inventory", session.id] }),
    onSettled: () => { grantInFlight.current = false; },
  });
  const accountGrant = grant.variables?.session.id === guest?.id ? grant.variables : undefined;

  function addPower(power: Power) {
    if (grantInFlight.current || !guest || !inventory.data?.can_grant) return;
    grantInFlight.current = true;
    grant.mutate({ session: guest, power, quantity: inventory.data.quantities[power] });
  }

  const available = useQuery({ queryKey: ["formats"], queryFn: ({ signal }) => getFormats(signal) });
  const hasAccount = !!(profile.data?.email || profile.data?.username);
  const upgrading = !!guest && !!profile.data && !hasAccount;
  const signedIn = !!guest && hasAccount;
  const shop = useShopCatalog(signedIn && rewardedPlatform ? guest : null);
  const [privacyMessage, setPrivacyMessage] = useState("");
  const savedRoom = useQuery({ queryKey: ["saved-room", roomId, guest?.id],
    queryFn: ({ signal }) => getRoom(guest!, roomId!, signal), enabled: signedIn && !!roomId && page === "friends",
    refetchOnMount: "always", retry: false });
  const roomEnding = savedRoom.data?.ending?.kind;
  const missingRoom = savedRoom.error instanceof ApiError && savedRoom.error.status === 404;
  useEffect(() => {
    if (page !== "friends" || !roomId) return;
    if (savedRoom.data && (roomEnding === "closed" || roomEnding === "expired")) {
      forgetRoom(roomId);
      setNotice(roomExitNotice(roomEnding, savedRoom.data.seat));
    } else if (missingRoom) {
      forgetRoom(roomId);
      setNotice("This room is no longer available.");
    }
  }, [forgetRoom, missingRoom, page, roomEnding, roomId, savedRoom.data, setNotice]);
  const onboarding = hydrated && (upgrading || (!guest && accountSheet !== null));
  const current = useQuery({ queryKey: ["current-draft", guest?.id], queryFn: ({ signal }) =>
    guest ? getCurrentDraft(guest.token, signal) : Promise.resolve({ id: null }), enabled: signedIn });
  const activeDraft = current.data?.id;
  const stream = useRoomStream<Queue>(queued && signedIn ? "matchmaking" : null, guest);
  const found = stream.snapshot?.room_id;
  const totalCoins = wallet.data?.coins ?? 0;
  const totalXp = wallet.data?.xp ?? 0;
  const level = Math.floor(totalXp / xpPerLevel) + 1;
  const levelXp = totalXp % xpPerLevel;
  const supportedModes = available.data?.formats[format]?.modes;
  const ready = signedIn && !!supportedModes?.includes(mode);
  const options: RoomOptions = { format, mode, group_size: 1, stake };
  const canStake = totalCoins >= stake;

  function enterRoom(id: string) {
    setNotice(null);
    rememberRoom(id);
    setPage(null);
    router.push({ pathname: "/room/[id]", params: { id } });
  }
  useEffect(() => {
    if (queued && found) {
      rememberRoom(found);
      setPage(null);
      router.push({ pathname: "/room/[id]", params: { id: found } });
    }
  }, [found, queued, rememberRoom, router]);

  useEffect(() => {
    if (profile.error instanceof ApiError && profile.error.status === 401) {
      clearGuest();
      setPage(null);
      setAccountSheet("sign-in");
    }
  }, [clearGuest, profile.error]);

  const profileSave = useMutation({
    mutationFn: async (values: { name: string; avatar?: string | null }) => {
      if (!guest) throw new Error("Sign in to edit your profile.");
      return updateProfile(guest, values);
    },
    onSuccess: (saved) => {
      cache.setQueryData(["profile", saved.id], saved);
      setPage(null);
    },
  });
  const account = useMutation({
    mutationFn: ({ values, login }: { values: Credentials & Partial<Pick<Profile, "name" | "avatar">>; login: boolean }) => {
      if (login) return signIn(values);
      const legacyDrafts = [...legacy.settled.slice(-499), ...(legacy.activeDraft ? [legacy.activeDraft] : [])];
      return register({ ...values, ...(upgrading && { legacy_drafts: legacyDrafts }) }, upgrading ? guest : undefined);
    },
    onSuccess: ({ token, ...saved }) => {
      cache.setQueryData(["profile", saved.id], saved);
      saveGuest({ id: saved.id, token });
      void cache.invalidateQueries({ queryKey: ["wallet", saved.id] });
      void cache.invalidateQueries({ queryKey: ["current-draft", saved.id] });
      setPage(null);
      setAccountSheet(null);
    },
  });
  const emailSave = useMutation({
    mutationFn: (values: EmailCredentials) => {
      if (!guest) throw new Error("Sign in to change your email.");
      return updateEmail(guest, values);
    },
    onSuccess: (saved) => cache.setQueryData(["profile", saved.id], saved),
  });
  const logout = useMutation({
    mutationFn: async () => { if (guest) await signOut(guest); },
    onSuccess: () => {
      clearGuest();
      setPage(null);
      account.reset();
      setAccountSheet("sign-in");
    },
  });

  const play = useMutation({
    mutationFn: async () => {
      if (!guest || !signedIn) throw new Error("Sign in to start playing.");
      if (opponent === "private") { setPage("friends"); return; }
      if (opponent === "public") {
        const match = await findMatch(guest, options);
        if (match.room_id) enterRoom(match.room_id);
        else setQueued(true);
        return;
      }
      const draft = await createDraft({ format, mode, group_size: 1, opponent }, guest.token);
      cache.setQueryData(["draft", draft.id, guest.id], draft);
      cache.setQueryData(["current-draft", guest.id], { id: draft.id });
      setPage(null);
      router.push({ pathname: "/draft/[id]", params: { id: draft.id } });
    },
  });
  const rooms = useMutation({
    mutationFn: async (action: "create" | "join" | "cancel") => {
      if (!guest || !signedIn) throw new Error("Sign in to join a room.");
      const response = action === "create" ? await createRoom(guest, options) :
        action === "join" ? await joinRoom(guest, code) : await cancelSearch(guest);
      if (response.room_id) enterRoom(response.room_id);
      else setQueued(false);
    },
  });

  const playDisabled = !ready || queued || play.isPending;
  function selectFormat(item: Format, openSetup = false) {
    play.reset();
    setFormat(item);
    const modes = available.data?.formats[item]?.modes;
    if (!modes?.includes(mode)) setMode(modes?.[0] ?? "classic");
    if (openSetup) setPage("mode");
  }
  function openProfile() {
    if (signedIn) {
      profileSave.reset();
      emailSave.reset();
      logout.reset();
      if (!grantInFlight.current) grant.reset();
      setPage("profile");
    } else {
      account.reset();
      setPage(null);
      setAccountSheet("sign-in");
    }
  }

  const obscured = !!page || onboarding || queued;
  const moving = useLobbyMotion(!obscured);
  const toast = focused && notice && notice.expiresAt > Date.now() ? <NoticeToast notice={notice} /> : null;
  return <SafeAreaView style={ui.screen}>
    <LobbyBackdrop motion={moving} />
    <ScrollView style={styles.lobbyScroll} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false} testID="lobby-scroll">
      <CinematicLobby motion={moving} profile={profile.data} signedIn={signedIn}
        profileEnabled={hydrated && (!guest || signedIn)} level={level} xp={levelXp} coins={totalCoins}
        opponent={opponent} draftStyle={mode} onOpponent={setOpponent} format={format} available={available.data?.formats ?? {}}
        playDisabled={playDisabled} busy={play.isPending} onProfile={openProfile} onSettings={() => setPage("settings")}
        onFormat={selectFormat} onPlay={() => {
          if (opponent === "public") { play.reset(); setPage("stake"); }
          else play.mutate();
        }} onMode={() => { play.reset(); setPage("mode"); }}>
        {activeDraft && <View style={styles.resume}><Action label="Resume last draft" text="Resume draft" icon="next" iconAfter
          variant="quiet" compact onPress={() => router.push({ pathname: "/draft/[id]", params: { id: activeDraft } })} /></View>}
        {profile.isError && guest && <Action label="Retry profile" onPress={() => { void profile.refetch(); }} />}
        {available.isError && <Action label="Retry connection" onPress={() => { void available.refetch(); }} />}
        {play.isError && !page && <Alert>{play.error.message}</Alert>}
        {!obscured && signedIn && <RewardedOffer session={guest} placement="home" />}
      </CinematicLobby>
    </ScrollView>
    {!obscured && toast}
    <LobbyNavigation friends={page === "friends"} store={page === "store"} onHome={() => setPage(null)} onFriends={() => {
      if (signedIn) setPage("friends");
      else openProfile();
    }} onStore={() => { if (signedIn) setPage("store"); else openProfile(); }} />
    {page === "store" && signedIn && guest && <StoreSheet key={guest.id} session={guest}
      wallet={wallet.data ?? emptyWallet} onClose={() => setPage(null)} />}
    {page === "stake" && !queued && <GameSheet title="Online match entry" onClose={() => setPage(null)}>
      <StakePicker stake={stake} onChange={setStake} coins={totalCoins} />
      <Action label="Find a match" variant="primary" disabled={!canStake || play.isPending} onPress={() => play.mutate()} />
      {play.isError && <Alert>{play.error.message}</Alert>}
    </GameSheet>}
    {(page === "format" || page === "mode") && !queued && <GameSheet
      title={page === "format" ? "Choose a format" : "Game setup"} onClose={() => setPage(null)}
      footer={page === "mode" && <Action label={opponent === "private" ? "Open private rooms" : opponent === "public" ? "Find a match" : "Start draft"}
        variant="primary" disabled={!ready || play.isPending || (opponent === "public" && !canStake)} onPress={() => play.mutate()} />}>
      {page === "format" ? formats.map((item) => <FormatTile key={item} format={item}
        selected={item === format} disabled={!available.data?.formats[item]} onPress={() => selectFormat(item, true)} />) : <>
      <GameSetup format={format} mode={mode} opponent={opponent} profile={profile.data}
        supportedModes={supportedModes} changeFormat={() => setPage("format")} changeMode={setMode} changeOpponent={setOpponent} />
      {opponent === "public" && <StakePicker stake={stake} onChange={setStake} coins={totalCoins} />}
      {available.isSuccess && !supportedModes?.includes(mode) &&
        <Alert>This draft type needs more historical coverage.</Alert>}
      {play.isError && <Alert>{play.error.message}</Alert>}
      </>}
    </GameSheet>}
    {page === "friends" && !queued && <GameSheet title="Private rooms" onClose={() => setPage(null)} overlay={toast}>
      <Text style={ui.muted}>{FORMATS[format].label} · {mode === "classic" ? "Classic Draft" : "Role-Based Draft"}</Text>
      <StakePicker stake={stake} onChange={setStake} coins={totalCoins} />
      <Action label="Create private room" variant="primary" disabled={!hydrated || !ready || rooms.isPending || !canStake} onPress={() => rooms.mutate("create")} />
      <TextInput value={code} onChangeText={(text) => setCode(text.toUpperCase())} accessibilityLabel="Room code"
        autoCapitalize="characters" autoCorrect={false} placeholder="Six-character room code" placeholderTextColor={palette.muted} style={sheetField} maxLength={6} />
      <Action label="Join room" disabled={!signedIn || code.trim().length !== 6 || rooms.isPending} onPress={() => rooms.mutate("join")} />
      {roomId && !missingRoom && roomEnding !== "closed" && roomEnding !== "expired" &&
        <Action label="Resume room" variant="quiet" disabled={savedRoom.isFetching} onPress={() => enterRoom(roomId)} />}
      {rooms.isError && <Alert>{rooms.error.message}</Alert>}
    </GameSheet>}
    {queued && <GameSheet title="Finding a rival" onClose={() => { if (!rooms.isPending) rooms.mutate("cancel"); }}>
      <Text style={ui.muted}>{stream.status === "reconnecting" ? "Reconnecting to matchmaking…" : "Searching for a compatible human opponent."}</Text>
      <Action label="Cancel matchmaking" disabled={rooms.isPending} onPress={() => rooms.mutate("cancel")} />
      {rooms.isError && <Alert>{rooms.error.message}</Alert>}
    </GameSheet>}
    {page === "settings" && <GameSheet title="Settings" onClose={() => setPage(null)}>
      <PlaybackSettings />
      {rewardedPlatform && Object.keys(shop.data?.ads[rewardedPlatform] ?? {}).length > 0 &&
        <Action label="Ad privacy choices" compact onPress={() => {
          void adPrivacyOptions().then((shown) => setPrivacyMessage(shown ? "" : "No additional ad privacy choices are available."))
            .catch(() => setPrivacyMessage("Ad privacy choices are temporarily unavailable."));
        }} />}
      {!!privacyMessage && <Text style={ui.muted} accessibilityLiveRegion="polite">{privacyMessage}</Text>}
      <Text accessibilityRole="link" style={ui.muted} onPress={() => { void Linking.openURL("https://cricsheet.org/"); }}>Historical data by Cricsheet</Text>
      <Text accessibilityRole="link" style={ui.muted} onPress={() => { void Linking.openURL("https://opendatacommons.org/licenses/by/1-0/"); }}>ODC-BY 1.0</Text>
    </GameSheet>}
    {onboarding && <ProfileSheet key={guest?.id ?? accountSheet} profile={upgrading ? profile.data : undefined}
      pending={account.isPending || (upgrading && !legacy.hydrated)} error={account.error?.message}
      onClose={upgrading ? undefined : () => setAccountSheet(null)}
      account={{ submit: (values, login) => account.mutate({ values, login }), reset: account.reset, startAtSignIn: accountSheet === "sign-in" && !upgrading }} />}
    {!onboarding && page === "profile" && <ProfileSheet key={guest?.id} profile={profile.data}
      pending={profileSave.isPending} error={profileSave.error?.message} onClose={() => setPage(null)} onSave={profileSave.mutate}
      signOut={{ submit: logout.mutate, pending: logout.isPending, error: logout.error?.message }}
      inventory={{ data: inventory.data, error: inventory.error?.message ?? (accountGrant && grant.error?.message),
        pending: grant.isPending ? accountGrant : undefined, lastGrant: grant.isSuccess ? accountGrant : undefined,
        grant: addPower }}
      emailSettings={{ submit: emailSave.mutateAsync, pending: emailSave.isPending, error: emailSave.error?.message, reset: emailSave.reset }} />}
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  lobbyScroll: { flex: 1 },
  scroll: { flexGrow: 1, paddingTop: space.xs },
  resume: { alignSelf: "center" },
});
