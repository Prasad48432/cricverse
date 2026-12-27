import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, View } from "react-native";

import { DraftArena } from "../../src/draft-arena";
import { getDraft, getMatch } from "../../src/game-api";
import type { Draft } from "../../src/game-api";
import { playMotion } from "../../src/game-design";
import { Action, Alert, Header, Shell, palette, ui } from "../../src/game-ui";
import { MatchArena } from "../../src/match-arena";
import { emptyWallet, getProfile, getWallet, useOnline } from "../../src/online";

export default function GameDraft() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const cache = useQueryClient();
  const { guest, hydrated, setNotice } = useOnline();
  const [animateMatch, setAnimateMatch] = useState(false);
  const [placingFinal, setPlacingFinal] = useState<string | null>(null);
  const placementTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previousDraft = useRef<Draft | undefined>(undefined);
  useEffect(() => () => {
    if (placementTimer.current) clearTimeout(placementTimer.current);
  }, []);
  const profile = useQuery({ queryKey: ["profile", guest?.id], queryFn: ({ signal }) =>
    guest ? getProfile(guest, signal) : Promise.resolve(undefined), enabled: !!guest });
  const wallet = useQuery({ queryKey: ["wallet", guest?.id], queryFn: ({ signal }) =>
      guest ? getWallet(guest, signal) : Promise.resolve(emptyWallet), enabled: !!guest });
  const query = useQuery({ queryKey: ["draft", id, guest?.id], queryFn: ({ signal }) =>
    getDraft(id, signal, guest?.token).then((next) => {
      const current = cache.getQueryData<Draft>(["draft", id, guest?.id]);
      return current && current.revision > next.revision ? current : next;
    }), enabled: !!id && hydrated,
    refetchInterval: ({ state }) => state.data?.inventory && !state.data.complete && !state.data.abandoned ? 700 : false });
  const draft = query.data;
  useEffect(() => {
    if (!draft?.abandoned) return;
    if (guest?.id) {
      const currentKey = ["current-draft", guest.id];
      cache.setQueryData<{ id: string | null }>(currentKey, (saved) => saved?.id === draft.id ? { id: null } : saved);
      void cache.invalidateQueries({ queryKey: currentKey });
    }
    setNotice("You left the draft. No XP or coins earned.");
    router.dismissTo("/");
  }, [cache, draft?.abandoned, draft?.id, guest?.id, router, setNotice]);
  const result = useQuery({
    queryKey: ["match", id, guest?.id], queryFn: ({ signal }) => getMatch(id, signal, guest?.token), enabled: draft?.finished === true,
  });
  useEffect(() => {
    const previous = previousDraft.current;
    previousDraft.current = draft;
    if (previous?.id === draft?.id && previous && !previous.complete && draft?.complete) {
      setAnimateMatch(true);
      setPlacingFinal(draft.id);
      if (placementTimer.current) clearTimeout(placementTimer.current);
      placementTimer.current = setTimeout(() => setPlacingFinal(null), playMotion.placement + 60);
    }
  }, [draft]);
  useEffect(() => {
    if (draft?.finished && guest) {
      void cache.invalidateQueries({ queryKey: ["wallet", guest.id] });
      void cache.invalidateQueries({ queryKey: ["current-draft", guest.id] });
    }
  }, [cache, draft?.finished, guest]);
  const finalArrival = previousDraft.current?.id === draft?.id && previousDraft.current?.complete === false;
  const inArena = !!draft && !draft.abandoned && (!draft.complete || (placingFinal === draft.id || finalArrival));
  return <Shell focused={inArena}>
    {!inArena && <Header>{!result.data && <Action label="Home" variant="quiet" compact onPress={() => router.dismissTo("/")} />}</Header>}
    {query.isError && <View style={ui.panel}><Alert>{query.error.message}</Alert><Action label="Try again" onPress={() => { void query.refetch(); }} /></View>}
    {!draft && query.isPending && <ActivityIndicator accessibilityLabel="Loading draft" color={palette.accent} />}
    {draft && <>
      {inArena && <DraftArena key={draft.id} draft={draft} coins={wallet.data?.coins ?? 0}
        session={guest} profiles={draft.opponent === "cpu" ? [profile.data, undefined] : undefined}
        onBack={() => router.dismissTo("/")} />}
      {!inArena && draft.complete && result.isPending && <ActivityIndicator accessibilityLabel="Preparing match" color={palette.accent} />}
      {result.isError && <Alert>{result.error.message}</Alert>}
      {!inArena && draft.finished && result.data && <MatchArena key={result.data.id} result={result.data} squads={draft.squads}
        profiles={draft.opponent === "cpu" ? [profile.data, undefined] : undefined}
        local={draft.opponent === "local"} replayInitially={animateMatch} session={guest}
        onNew={() => router.dismissTo("/")} />}
    </>}
  </Shell>;
}
