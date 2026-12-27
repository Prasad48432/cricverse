import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";

import { DraftArena } from "../../src/draft-arena";
import { ExitConfirmation } from "../../src/exit-confirmation";
import type { Pair } from "../../src/game-api";
import { palette, playMotion } from "../../src/game-design";
import { GameIcon } from "../../src/game-icon";
import { Action, Alert, Header, Heading, Shell, ui } from "../../src/game-ui";
import { RoomLobby } from "../../src/room-lobby";
import { MatchArena } from "../../src/match-arena";
import { emptyWallet, getWallet, roomAction, roomExitNotice, roomSwaps, useOnline, useRoomStream } from "../../src/online";
import type { Room, RoomAction } from "../../src/online";

export default function GameRoom() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <RoomSession key={id} id={id} />;
}

function RoomSession({ id }: { id: string }) {
  const router = useRouter();
  const client = useQueryClient();
  const { guest, hydrated, rememberRoom, forgetRoom, setNotice } = useOnline();
  const [acknowledged, setAcknowledged] = useState(0);
  const [settled, setSettled] = useState<string | null>(null);
  const [confirmExit, setConfirmExit] = useState(false);
  const wasDrafting = useRef<string | null>(null);
  const { snapshot: room, status } = useRoomStream<Room>(id ? "rooms/" + id : null, guest);
  const wallet = useQuery({
    queryKey: ["wallet", guest?.id], queryFn: ({ signal }) =>
      guest ? getWallet(guest, signal) : Promise.resolve(emptyWallet), enabled: !!guest,
  });
  const ending = room?.ending;
  const surrender = ending?.kind === "surrendered" ? ending : null;
  const resultId = room?.result?.id;
  const settlementId = resultId ?? surrender?.id;
  const guestId = guest?.id;
  const enteredStakedRoom = !!room?.options.stake && !!room.draft;
  useEffect(() => {
    if (room?.id && (!ending || ending.kind === "surrendered")) rememberRoom(room.id);
  }, [ending?.kind, rememberRoom, room?.id]);
  useEffect(() => {
    if (settlementId || enteredStakedRoom) void client.invalidateQueries({ queryKey: ["wallet", guestId] });
  }, [client, enteredStakedRoom, guestId, settlementId]);
  useEffect(() => {
    if (room && (ending?.kind === "closed" || ending?.kind === "expired")) {
      forgetRoom(id);
      setNotice(roomExitNotice(ending.kind, room.seat));
      router.dismissTo("/");
    } else if (status === "unavailable") {
      forgetRoom(id);
    }
  }, [ending?.kind, forgetRoom, id, room, router, setNotice, status]);
  const draft = room?.draft;
  const [presenting, setPresenting] = useState<string | null>(null);
  useEffect(() => {
    if (resultId && wasDrafting.current === resultId) setPresenting(resultId);
  }, [resultId]);
  const finalPlacement = !!draft && draft.complete && wasDrafting.current === draft.id && draft.id !== settled;
  useEffect(() => {
    if (draft && !draft.complete) wasDrafting.current = draft.id;
  }, [draft]);
  useEffect(() => {
    if (!finalPlacement) return;
    const timer = setTimeout(() => setSettled(draft.id), playMotion.placement + 60);
    return () => clearTimeout(timer);
  }, [draft?.id, finalPlacement]);
  const inArena = !!draft && (!draft.complete || finalPlacement);
  const locked = !room || !guest || !!ending || status !== "live" || room.version < acknowledged;
  const home = () => router.dismissTo("/");

  async function send(action: RoomAction) {
    if (!room || !guest || locked) throw new Error("Wait for the room to reconnect.");
    const receipt = await roomAction(guest, room, action);
    setAcknowledged(receipt.version);
  }
  const action = useMutation({
    mutationFn: send,
    onSuccess: (_, command) => {
      if (command.kind === "leave") {
        forgetRoom(id);
        setNotice("You left the room.");
        home();
      }
    },
  });
  const pending = action.isPending || locked;

  if (!room || !guest || status === "unavailable") return <Shell focused>
    <Header><Action label="Home" compact onPress={home} /></Header>
    {(hydrated && !guest || status === "unavailable") ? <Alert>Room unavailable to this account.</Alert> :
      <ActivityIndicator accessibilityLabel="Connecting to room" color={palette.accent} />}
  </Shell>;

  if (surrender) {
    const won = surrender.winner === room.seat;
    const reward = surrender.rewards[room.seat];
    return <Shell focused>
      <Header />
      <View style={ui.panel} testID="surrender-result">
        <GameIcon name={won ? "trophy" : "flag"} size={30} color={won ? palette.accent : palette.muted} />
        <Heading color={won ? palette.accent : palette.ink}>{won ? "You won by surrender" : "You surrendered"}</Heading>
        <Text style={ui.text}>{won ? "Your opponent surrendered the draft." : surrender.rewards[surrender.winner].team + " wins the draft."}</Text>
        <Text style={ui.muted}>+{reward.coins.toLocaleString()} Match Coins · +{reward.xp} XP</Text>
        <Action label="Back to home" variant="primary" onPress={() => { forgetRoom(id); home(); }} />
      </View>
    </Shell>;
  }
  if (ending) return null;

  const profiles: Pair<Room["members"][number] | undefined> = [
    room.members.find((member) => member.seat === 0), room.members.find((member) => member.seat === 1),
  ];
  return <Shell focused={inArena || !draft}>
    {!inArena && <Header>{!room.result && <Action label="Home" variant="quiet" compact onPress={home} />}</Header>}
    {status !== "live" && <Alert>Reconnecting to the room…</Alert>}
    {action.isError && !confirmExit && <Alert>{action.error.message}</Alert>}
    {!draft && <RoomLobby room={room} live={status === "live"} pending={pending}
      onReady={() => action.mutate({ kind: "ready", ready: !room.ready[room.seat] })}
      onStart={() => action.mutate({ kind: "start" })}
      onExit={() => { action.reset(); setConfirmExit(true); }} />}
    {!draft && confirmExit && <ExitConfirmation title={room.seat === 0 ? "Close room" : "Leave room"}
      detail={room.seat === 0 ? "The room code will stop working and anyone who joined will be sent home." :
        "You’ll free up your seat. You can rejoin with the code while the room is open and a seat is available."}
      pending={action.isPending} disabled={locked} error={action.error?.message}
      onCancel={() => { action.reset(); setConfirmExit(false); }}
      onConfirm={() => action.mutate({ kind: room.seat === 0 ? "close" : "leave" })} />}
    {draft && inArena && <DraftArena key={draft.id} draft={draft} coins={wallet.data?.coins ?? 0} onBack={home}
      profiles={profiles} session={guest}
      online={{ seat: room.seat, locked, awaitingSnapshot: status === "live" && room.version < acknowledged,
        stake: room.options.stake,
        serverTime: room.server_time,
        rivalOffline: profiles[room.seat === 0 ? 1 : 0]?.connected === false,
        send: (command) => send({ kind: "draft", command }),
        surrender: () => send({ kind: "surrender" }),
        swaps: (index, signal) => roomSwaps(guest, room, index, signal),
      }} />}
    {room.result && draft && !inArena && <MatchArena key={room.result.id} result={room.result} squads={draft.squads}
      local={false} seat={room.seat} profiles={profiles} session={guest}
      replayInitially={presenting === room.result.id || wasDrafting.current === room.result.id}
      onNew={() => { forgetRoom(id); home(); }} />}
  </Shell>;
}
