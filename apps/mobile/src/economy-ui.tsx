import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Rocket from "lucide-react-native/icons/rocket";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import Animated, { cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";

import { billingAvailable, listCheckouts } from "./billing";
import { PowerToken, draftPowers } from "./draft-power";
import { POWERS } from "./game-api";
import type { Power } from "./game-api";
import { Coin } from "./game-art";
import { palette, radius, space } from "./game-design";
import { GameSheet } from "./game-sheet";
import { Finish, TactilePressable, clippedSurface } from "./game-surface";
import { Action, Alert, Heading, ui } from "./game-ui";
import { createAdClaim, exchangePower, getAdClaim, getShop, useOnline } from "./online";
import type { AdPlacement, Session, Stake, Wallet } from "./online";
import { prepareRewardedVideo, rewardedPlatform, showRewardedVideo } from "./rewarded-video";

const stakes = [0, 100, 250, 500] as const;
const number = (value: number) => value.toLocaleString();
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function StakePicker({ stake, onChange, coins }: { stake: Stake; onChange: (value: Stake) => void; coins: number }) {
  return <View style={styles.group}>
    <Text style={ui.eyebrow}>MATCH COIN ENTRY</Text>
    <View style={styles.choices}>
      {stakes.map((value) => <Action key={value} label={value ? `Stake ${value} Match Coins` : "Free match"}
        text={value ? String(value) : "Free"} selected={stake === value} compact onPress={() => onChange(value)} />)}
    </View>
    <Text style={ui.muted}>{stake ? `Each player enters with ${stake}. Winner receives ${number(stake * 2)}. ` : "Free entry. "}
      {number(coins)} Match Coins available. Earn them in Solo Draft.</Text>
  </View>;
}

export function useShopCatalog(session?: Session | null) {
  return useQuery({
    queryKey: ["shop", session?.id], queryFn: ({ signal }) => getShop(session!, signal),
    enabled: !!session, staleTime: 60_000,
  });
}

export function StoreSheet({ session, wallet, onClose }: { session: Session; wallet: Wallet; onClose: () => void }) {
  const cache = useQueryClient();
  const shop = useShopCatalog(session);
  const [submitted, setSubmitted] = useState(0);
  const pendingRef = useRef(false);
  const checkout = useQuery({
    queryKey: ["shop-prices", session.id, shop.data?.products.map((product) => product.id)],
    queryFn: () => listCheckouts(session.id, shop.data?.products.map((product) => product.id) ?? []),
    enabled: billingAvailable && shop.data?.purchases_enabled === true,
    staleTime: 0, retry: false,
  });
  const action = useMutation({
    mutationFn: async ({ product, power }: { product?: string; power?: Power }) => {
      if (useOnline.getState().guest?.id !== session.id) throw new Error("Open the store again for this account.");
      if (power) {
        await exchangePower(session, power);
        await Promise.all([cache.invalidateQueries({ queryKey: ["wallet", session.id] }),
          cache.invalidateQueries({ queryKey: ["inventory", session.id] })]);
        return false;
      }
      const offer = checkout.data?.[product ?? ""];
      if (!offer) throw new Error("This purchase is unavailable.");
      return offer.buy();
    },
    onSuccess: (paid) => { if (paid) setSubmitted((count) => count + 1); },
    onSettled: () => { pendingRef.current = false; },
  });
  function submit(item: { product?: string; power?: Power }) {
    if (pendingRef.current) return;
    pendingRef.current = true;
    action.mutate(item);
  }
  useEffect(() => { void cache.invalidateQueries({ queryKey: ["wallet", session.id] }); }, [cache, session.id]);
  useEffect(() => {
    if (!submitted) return;
    let remaining = 20;
    const timer = setInterval(() => {
      void cache.invalidateQueries({ queryKey: ["wallet", session.id] });
      void cache.invalidateQueries({ queryKey: ["inventory", session.id] });
      if (--remaining === 0) clearInterval(timer);
    }, 3_000);
    return () => clearInterval(timer);
  }, [cache, session.id, submitted]);
  return <GameSheet title="Store" onClose={action.isPending ? undefined : onClose}>
    <View style={[styles.balance, clippedSurface]}>
      <Finish kind="graphite" />
      <Coin />
      <Text style={ui.number}>{number(wallet.shop_coins ?? 0)} Shop Coins</Text>
      <Text style={ui.muted}>{number(wallet.coins)} Match Coins</Text>
    </View>
    <Text style={ui.muted}>Shop Coins buy draft powers. Play Solo Draft to earn Match Coins.</Text>
    {shop.isPending && <ActivityIndicator color={palette.accent} accessibilityLabel="Loading store" />}
    {shop.isError && <Alert>{shop.error.message}</Alert>}
    {submitted > 0 && <Text style={ui.muted} accessibilityLiveRegion="polite">Purchase submitted. Your balance updates after store confirmation.</Text>}
    {action.isError && <Alert>{action.error.message}</Alert>}
    {shop.data && <>
      <Heading color={palette.accent}>COINS AND BUNDLES</Heading>
      {shop.data.products.filter((item) => item.coins > 0).map((item) => {
        const price = checkout.data?.[item.id]?.price;
        const bundled = draftPowers.filter((power) => item.powers[power]);
        return <View key={item.id} style={[ui.panel, clippedSurface, bundled.length > 0 && styles.starter]}>
          {bundled.length > 0 && <Finish kind="sheet" />}
          <Text style={ui.subtitle}>{item.title}</Text>
          {bundled.length > 0 && <>
            <Text style={ui.number}>{number(item.coins)} Shop Coins</Text>
            <View style={styles.choices}>{bundled.map((power) => <PowerToken key={power} power={power} size={34} />)}</View>
            <Text style={ui.muted}>{bundled.map((power) => `${item.powers[power]}× ${POWERS[power].title}`).join(" · ")}</Text>
          </>}
          {price && <Action label={`Buy ${item.title} for ${price}`} text={price}
            variant={bundled.length ? "feature" : "secondary"} disabled={action.isPending} onPress={() => submit({ product: item.id })} />}
        </View>;
      })}
      {!Object.keys(checkout.data ?? {}).length && <Text style={ui.muted}>
        {checkout.isFetching ? "Loading store prices…" : "Money purchases are currently unavailable."}
      </Text>}
      {checkout.isError && <Action label="Reload prices" compact onPress={() => { void checkout.refetch(); }} />}
      <Heading color={palette.accent}>DRAFT POWERS</Heading>
      {draftPowers.map((power) => {
        const product = shop.data.products.find((item) => !item.coins && item.powers[power]);
        const price = product && checkout.data?.[product.id]?.price;
        const coins = shop.data.power_prices[power];
        return <View key={power} style={ui.panel}>
          <View style={styles.choices}><PowerToken power={power} size={28} /><Text style={ui.subtitle}>{POWERS[power].title}</Text></View>
          <Text style={ui.muted}>{POWERS[power].detail}</Text>
          <View style={styles.choices}>
            <Action label={`Exchange ${coins} Shop Coins for ${POWERS[power].title}`} text={`${coins} Shop Coins`} compact
              disabled={action.isPending || (wallet.shop_coins ?? 0) < coins} onPress={() => submit({ power })} />
            {price && product && <Action label={`Buy ${POWERS[power].title} for ${price}`} text={price} compact
              disabled={action.isPending} onPress={() => submit({ product: product.id })} />}
          </View>
        </View>;
      })}
    </>}
  </GameSheet>;
}

function RewardRocket() {
  const reduced = useReducedMotion();
  const offset = useSharedValue(0);
  useEffect(() => {
    if (!reduced) offset.value = withRepeat(withTiming(3, { duration: 950 }), -1, true);
    return () => cancelAnimation(offset);
  }, [offset, reduced]);
  const animated = useAnimatedStyle(() => ({ transform: [{ translateY: -offset.value }, { translateX: offset.value }] }));
  return <Animated.View style={animated} aria-hidden><Rocket size={22} color={palette.accent} /></Animated.View>;
}

export function RewardedOffer({ session, placement, matchId }: { session?: Session | null; placement: AdPlacement; matchId?: string }) {
  const shop = useShopCatalog(rewardedPlatform ? session : null);
  const cache = useQueryClient();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const pendingRef = useRef(false);
  const coins = rewardedPlatform && shop.data?.ads[rewardedPlatform][placement];
  const action = useMutation({
    mutationFn: async (account: Session) => {
      if (!rewardedPlatform || !await prepareRewardedVideo()) throw new Error("Rewarded videos are unavailable.");
      if (useOnline.getState().guest?.id !== account.id) throw new Error("Sign in again for this reward.");
      const claim = await createAdClaim(account, rewardedPlatform, placement, matchId);
      if (!await showRewardedVideo(claim.ad_unit, claim.id)) return "Video closed.";
      for (let attempt = 0; attempt < 12; attempt++) {
        const reward = await getAdClaim(account, claim.id).catch(() => undefined);
        if (reward?.credited) return `+${reward.coins} Shop Coins added.`;
        await wait(2_000);
      }
      return "Reward pending. Your balance updates after verification.";
    },
    onSuccess: (status) => { setOpen(false); setMessage(status); },
    onSettled: (_data, _error, account) => {
      pendingRef.current = false;
      void cache.invalidateQueries({ queryKey: ["wallet", account.id] });
    },
  });
  if (!coins || !session) return null;
  const label = `Watch an ad for ${coins} Shop Coins`;
  return <View style={styles.group}>
    {placement === "home" ? <TactilePressable accessibilityRole="button" accessibilityLabel={label}
      style={[styles.rocket, clippedSurface]} onPress={() => { action.reset(); setOpen(true); }}>
      <Finish kind="graphite" /><RewardRocket /><Text style={ui.text}>{label}</Text>
    </TactilePressable> : <Action label={label} onPress={() => { action.reset(); setOpen(true); }} />}
    {!!message && <Text style={ui.muted} accessibilityLiveRegion="polite">{message}</Text>}
    {open && <GameSheet title="Rewarded video" onClose={action.isPending ? undefined : () => setOpen(false)}>
      <Text style={ui.text}>Complete the video to earn {coins} Shop Coins.</Text>
      {action.isError && <Alert>{action.error.message}</Alert>}
      <Action label={action.isPending ? "Checking video reward…" : "Watch ad"} variant="primary" disabled={action.isPending}
        onPress={() => {
          if (pendingRef.current) return;
          pendingRef.current = true;
          setMessage("");
          action.mutate(session);
        }} />
      {!action.isPending && <Action label="Skip" variant="quiet" onPress={() => setOpen(false)} />}
    </GameSheet>}
  </View>;
}

const styles = StyleSheet.create({
  group: { gap: space.xs },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: space.xs },
  starter: { borderColor: palette.accent },
  balance: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.sm, padding: space.sm,
    borderRadius: radius.md, backgroundColor: palette.raised },
  rocket: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.sm,
    padding: space.xs, borderWidth: 1, borderColor: palette.rim, borderRadius: radius.lg, backgroundColor: palette.inset },
});
