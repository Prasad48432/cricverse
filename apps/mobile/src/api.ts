import Constants from "expo-constants";
import { Platform } from "react-native";

export function apiRoot() {
  const configured = process.env.EXPO_PUBLIC_API_URL;
  if (configured) return configured.replace(/\/$/, "");
  const metroHost = Constants.expoConfig?.hostUri?.split(":")[0];
  if (Platform.OS === "web") {
    const host = typeof window === "undefined" ? "localhost" : window.location.hostname;
    return "http://" + host + ":8000";
  }
  if (metroHost && !["localhost", "127.0.0.1"].includes(metroHost)) return "http://" + metroHost + ":8000";
  if (__DEV__ && Platform.OS === "android" && metroHost) return "http://10.0.2.2:8000";
  if (__DEV__ && Platform.OS === "ios" && metroHost) return "http://" + metroHost + ":8000";
  throw new ApiError(503, "Configure EXPO_PUBLIC_API_URL to the reachable game server.");
}

export type Season = { period: string; teams: string[] };
export type Catalog = {
  version: string | null;
  seasons: Season[];
  source: { name: string; url: string; license: string; license_url: string } | null;
};

export type Fixture = { period: string; first: string; second: string };

export type Ball = {
  index: number;
  over: number;
  legal_balls: number;
  striker: string;
  bowler: string;
  bat_runs: number;
  extras: number;
  extra_kind: string | null;
  free_hit: boolean;
  dismissed: string | null;
  wicket_kind: string | null;
  runs: number;
  wickets: number;
};

export type Innings = {
  batting_team: string;
  bowling_team: string;
  runs: number;
  wickets: number;
  legal_balls: number;
  target: number | null;
  deliveries: Ball[];
};

export type Practice = {
  catalog_version: string;
  players: Record<string, string>;
  match: {
    rules_version: string;
    innings: [Innings, Innings];
    super_overs: [Innings, Innings][];
    winner: string | null;
    result: "runs" | "wickets" | "super_over" | "tie";
    margin: number | null;
  };
};

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(apiRoot() + path, init);
  if (!response.ok) {
    const body: { detail?: unknown } = await response.json().catch(() => ({}));
    throw new ApiError(response.status, typeof body.detail === "string" ? body.detail : "The server could not complete the request.");
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
}

export class ApiError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

export function fetchCatalog(signal: AbortSignal) {
  return request<Catalog>("/v1/ipl/catalog", { signal });
}

export function simulateFixture(fixture: Fixture) {
  return request<Practice>("/v1/ipl/practice", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(fixture),
  });
}
