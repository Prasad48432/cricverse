import { randomUUID } from "expo-crypto";

import type { Ball, Innings } from "./api";
import { ApiError, request } from "./api";
import { formatAccents } from "./game-design";

export const FORMATS = {
  test: { label: "TEST", rules: "Two innings · Five-day clock", color: formatAccents.test },
  odi: { label: "ODI", rules: "50 overs · 10 per bowler", color: formatAccents.odi },
  t20i: { label: "T20I", rules: "20 overs · International", color: formatAccents.t20i },
  ipl: { label: "IPL", rules: "20 overs · Franchise", color: formatAccents.ipl },
} as const;

export const ROLES = {
  opener: "Opening batter", middle: "Middle-order batter", keeper: "Wicketkeeper",
  all_rounder: "All-rounder", bowler: "Specialist bowler",
} as const;

export const POWERS = {
  reroll: { title: "Reroll", detail: "Spin a different eligible historical pool." },
  prime: { title: "Prime Time", detail: "Preview prime stats in this pool and draft one qualifying prime profile." },
  double: { title: "Double Pick", detail: "Take two players from this offer. Each XI still has 11 slots." },
  swap: { title: "Player Swap", detail: "Replace a player in your XI with an eligible player from this spin." },
} as const;

export type Format = keyof typeof FORMATS;
export type Role = keyof typeof ROLES;
export const PRIMARY_LABELS = { keeper: "WK", batter: "BAT", all_rounder: "AR", bowler: "BOWL" } as const;
export type PrimaryRole = keyof typeof PRIMARY_LABELS;
export type Power = keyof typeof POWERS;
export type Mode = "classic" | "roles";
export type Opponent = "cpu" | "local";
export type Pair<T> = [T, T];
export type Requirements = Record<Role, number>;
export const DEFAULT_ROLES: Requirements = { opener: 2, middle: 3, keeper: 1, all_rounder: 2, bowler: 3 };

type RawStats = { runs: number; balls: number; wickets: number; average: number | null; strike_rate: number | null };
export type Card = {
  id: string; name: string; team: string; period: string; original_period: string;
  kit_team?: string; primary_role: PrimaryRole; secondary_roles?: string[];
  batting_position?: number | null; bowling_style?: string | null;
  confidence?: { bat: number; bowl: number } | null;
  unavailable_reason?: string | null; partners?: string[];
  prime_preview?: Card | null;
  role: Role; roles: Role[]; matches: number; rating: number; rating_period: string;
  prime: boolean; prime_available: boolean; can_bowl: boolean;
  powers_used?: Power[];
  role_evidence: { stumpings?: number; batting_innings?: number; opening_innings?: number; bowling_innings?: number };
  stats: { bat: RawStats; bowl: RawStats & { economy: number | null } };
};

export function playerPrimaryRole(card: Pick<Card, "primary_role" | "role">): PrimaryRole {
  return card.primary_role ?? (card.role === "opener" || card.role === "middle" ? "batter" : card.role);
}
export type Pool = { team: string; period: string };
export type RoundParticipant = {
  status: "ready" | "selecting" | "confirmed" | "fulfilled" | "timed_out";
  pool: Pool | null; spin_number: number; fulfilled: boolean;
  reveal_at?: number | null;
};
export type Draft = {
  id: string; revision: number; format: Format; mode: Mode; opponent: Opponent; names: Pair<string>;
  squads: Pair<Card[]>; powers: Pair<Power[]>; turn: 0 | 1; stage: Role | null; picks_due: number;
  deadline: number; spin_number: number; pool: Pool | null; offer: Card[]; orbit: Pool[];
  requirements: Requirements; complete: boolean; finished: boolean; abandoned?: boolean;
  composition?: { limits: Record<PrimaryRole, [number, number]>; bowling: number } | null;
  round?: number; round_started?: number; round_seconds?: number; seat_revision?: number; server_time?: number;
  participants?: Pair<RoundParticipant>; inventory?: Record<Power, number> | null; double_active?: boolean;
  pick_intent?: string | null; notice?: string | null; needs_pool?: boolean;
};
export type DraftOptions = {
  format: Format; mode: Mode; opponent: Opponent; names?: Pair<string>;
  requirements?: Requirements; group_size: 1 | 2;
};
export type Command = {
  action: "spin" | "pick" | "cpu" | "timeout" | "intent" | "cancel_double" | "abandon" | Exclude<Power, "prime">;
  ids?: string[]; index?: number; player_id?: string; prime_id?: string; round?: number; seat_revision?: number;
};
export type Strategy = "balanced" | "attack" | "contain";
export type Lineup = { batting_order: string[]; captain: string; keeper: string; strategy: Strategy };
export type ArenaBall = Ball & { non_striker: string };
export type ArenaInnings = Omit<Innings, "deliveries"> & { end: string; deliveries: ArenaBall[]; clock_used: number };
export type Scorecard = {
  team: string;
  batting: { id: string; runs: number; balls: number; fours: number; sixes: number; out: boolean; batted: boolean }[];
  bowling: { id: string; balls: number; runs: number; wickets: number }[];
  extras: Record<string, number>;
};
export type MatchResult = {
  id: string; format: Format; players: Record<string, string>; teams: Pair<{ name: string; lineup: Lineup }>;
  stake?: number;
  historical_matchups?: {
    samples: number; deliveries: number;
    leaders: { batter: string; bowler: string; phase: string; deliveries: number; dismissals: number }[];
  };
  pitch?: { id: string; name: string };
  match: {
    rules_version: string; innings: ArenaInnings[]; super_overs: Pair<ArenaInnings>[];
    winner: string | null; result: "runs" | "wickets" | "super_over" | "tie" | "draw" | "innings"; margin: number | null;
  };
  scorecards: Scorecard[]; player_of_match: string;
  top_batting: { id: string; runs: number }[]; top_bowling: { id: string; wickets: number }[];
  rewards: { team: string; coins: number; xp: number }[];
};

const root = "/v1/drafts";
const authorization = (token?: string) => token ? { Authorization: "Bearer " + token } : undefined;
const json = (body: object, token?: string): RequestInit => ({
  method: "POST", headers: { "Content-Type": "application/json", ...authorization(token) }, body: JSON.stringify(body),
});

export function getFormats(signal?: AbortSignal) {
  return request<{ formats: Partial<Record<Format, { modes: Mode[]; pools: number }>> }>("/v1/formats", { signal });
}
export const createDraft = (options: DraftOptions, token?: string) => request<Draft>(root, json(options, token));
export const getCurrentDraft = (token: string, signal?: AbortSignal) =>
  request<{ id: string | null }>(root + "/current", { signal, headers: authorization(token) });
export const getDraft = (id: string, signal?: AbortSignal, token?: string) =>
  request<Draft>(root + "/" + id, { signal, headers: authorization(token) });
export async function act(draft: Draft, command: Command, token?: string) {
  const url = root + "/" + draft.id + "/actions";
  const init = json({ ...command, revision: draft.revision, action_id: randomUUID() }, token);
  try {
    return await request<Draft>(url, init);
  } catch (error) {
    if (!token || !draft.inventory || error instanceof ApiError && error.status < 500) throw error;
    return request<Draft>(url, init);
  }
}
export const getSwap = (id: string, index: number, signal?: AbortSignal, token?: string) =>
  request<Card[]>(root + "/" + id + "/swap/" + index, { signal, headers: authorization(token) });
export const getMatch = (id: string, signal?: AbortSignal, token?: string) =>
  request<MatchResult>(root + "/" + id + "/match", { signal, headers: authorization(token) });
