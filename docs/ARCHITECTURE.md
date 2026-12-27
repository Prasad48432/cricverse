# Architecture

## Runtime

| Path | Responsibility |
| --- | --- |
| `apps/mobile` | Strict Expo Router app for Android, iOS and web. Home, format and mode selection, draft arena, automatic match presentation and results. |
| `apps/api` | FastAPI command API, deterministic rules, NumPy random source, and Polars/DuckDB historical processing. |
| `supabase/migrations` | PostgreSQL profile catalog, pool and profile migration with private schema and RLS. |
| `tests/web`, `.maestro`, `apps/api/tests` | Browser and native journeys, rules, persistence, sources and statistical checks. |

Expo SDK 58 uses React Native 0.88, React 19.3 and React Native Web 0.21. Install versioned native packages with Expo's resolver. TanStack Query caches server snapshots and account balances. Zustand stores replay preferences and session credentials. Reanimated drives the roulette, active-turn glow and delivery effects. The same round match field renders on Android, iOS and web. [Expo SDK compatibility](https://docs.expo.dev/versions/latest/) · [Expo Reanimated](https://docs.expo.dev/versions/latest/sdk/reanimated/)

## Local game command path

`GET /v1/formats` reports formats and draft modes admitted by data availability. `POST /v1/drafts` creates an account-owned CPU draft. The client reads snapshots and sends revision-checked commands under `/v1/drafts/{id}`. PostgreSQL locks the draft row while turns, CPU picks, powers and final settlement run. The server saves the chosen catalog and player-period keys, RNG state, result and account reward. Restoring a draft requires its original catalog version. SQLite holds earlier CPU and shared-device development drafts.

The final pick resolves the selected catalog records, generates both lineups and saves the authoritative deliveries and scorecards. The match endpoint serves the persisted result. The fixture lab remains on a development-only client route and IPL endpoints for engine inspection.

Compose serves versioned JSON from `CRICVERSE_CATALOG_DIR`, binds the API and PostgreSQL to loopback by default and creates the draft store at `CRICVERSE_DRAFT_STATE`. The catalog publisher can import artifacts into PostgreSQL idempotently.

## Online rooms and queue

The FastAPI account and room routes store credentials, independent seat membership, versioned draft state, action receipts, matches and rewards in the PostgreSQL online schema. An authenticated WebSocket sends canonical snapshots and presence updates. Manual and timed picks share the local rule engine. The [multiplayer specification](MULTIPLAYER.md) documents the live protocol, scopes and remaining deployment work.
