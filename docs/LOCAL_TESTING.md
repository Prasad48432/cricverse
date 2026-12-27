# CRICVERSE local testing

From `D:\cricverse`, run `npm.cmd ci` after the dependency lockfile changes. The workspace needs Node 22.13 or higher, Docker with Compose, and the historical data artifacts described in [Data sources](DATA_SOURCES.md). For day-to-day use, run one of these commands.

| Command | What it does |
| --- | --- |
| `npm.cmd run dev` | Starts Docker and one Metro session for desktop web and Expo Go. |
| `npm.cmd run dev -- web` | Starts desktop web with a loopback-only API. |
| `npm.cmd run dev -- phone` | Starts Expo Go with LAN access. |
| `npm.cmd run dev:status` | Shows listeners, process IDs and Compose service health. |
| `npm.cmd run dev:stop` | Stops this workspace's Metro listeners and Compose services. PostgreSQL data stays in its volume. |

Expo runs in the current terminal. Open http://localhost:8081 for web and scan the printed QR with Expo Go. **Ctrl+C** stops Metro. The stop command also stops the API and database, including when Metro was started in a different terminal. The launcher applies the room, profile and account migrations to existing PostgreSQL volumes.

The development launcher enables self-grants for every signed-in player. Open **Profile → Power Inventory** and tap the `+` beside a power to add one. Set `CRICVERSE_DEV_POWER_GRANTS=0` before starting the launcher to test allowlist-only access.

| Port | Service |
| --- | --- |
| 8081 | Metro for desktop web and combined web plus Expo Go |
| 8083 | Metro when running Expo Go only |
| 8000 | FastAPI, including multiplayer WebSockets |
| 54322 | PostgreSQL from Windows. Compose services connect to `db:5432`. |

If Home shows **Retry connection**, check `Invoke-RestMethod http://127.0.0.1:8000/v1/formats` from Windows. In phone or combined mode, check the same endpoint at the Wi-Fi IPv4 address. If Expo picked a VPN or virtual network adapter, restart using `npm.cmd run dev -- both -LanIp 192.168.1.101`, substituting the current Wi-Fi IPv4 address.

Cursor's Python extension can run `.venv/Scripts/Activate.ps1` when you open a terminal. The `(cricverse)` prompt means the project's Python environment is active in that terminal. Use `deactivate` to leave it.

## Two independent browser clients

1. Open the app in two isolated browser profiles, or open one normal browser window and one private window.
2. Create a separate account in each browser and add a photo to each profile. In A choose Friends and Create private room.
3. In B choose Friends and enter A’s six-character room code. Each player marks ready, then A starts.
4. Check that the stadium covers the room hero and that the opponent portrait animates on arrival. Close B long enough for the presence lease to expire. A should show the dimmed portrait and reconnect indicator in the opponent's seat. Reopen B and start the draft. Each window places its own XI below the pitch. Spin from both windows and check that the spinner and opponent tile reveal their values together. Confirm from one seat and check the waiting state beneath the pitch while the other can still draft.
5. Refresh B during selection. Check that the pool, private offer, squads and deadline carry over. Continue until both XIs have eleven.
6. Disconnect one browser before the final pick. The connected client should reach the result automatically. Reconnect the other browser and compare the margins and scorecards. Both innings cards are visible on arrival.

## Physical device on the same LAN

Connect the phone to the same Wi-Fi and run `npm.cmd run dev` or `npm.cmd run dev -- phone`. Expo Go uses the host in its Metro manifest to reach port 8000. If Windows firewall blocks the connection, use the machine’s existing local network policy for port 8000 and the chosen Metro port. For a LAN **web browser**, include its origin in `CRICVERSE_WEB_ORIGINS` with the loopback web origins before starting combined mode.

Use Expo Go only on an SDK-compatible device. An Android development build can run with `npx.cmd expo run:android` with the Android SDK and a connected device. On macOS with Xcode the corresponding command is `npx expo run:ios`. Use the same reachable API URL for both. Check that the dusk stadium is visible on Home and the overhead field and creases are visible in the draft. Inspect a player with bundled artwork and a player with the fallback portrait on the field and in their profile sheets. Join the desktop browser’s room code on the phone and repeat the two-client checks. Native hardware verification is pending in this workspace.

## Automated checks

```powershell
.venv/Scripts/python -m pip install -r apps/api/requirements.lock
.venv/Scripts/python -m pip install --no-deps -e ./apps/api
$env:CRICVERSE_TEST_DRAFT_DATA=(Resolve-Path data).Path
$env:CRICVERSE_TEST_ARCHIVE=(Resolve-Path data/cache/ipl_json.zip).Path
$env:CRICVERSE_TEST_CATALOG=(Resolve-Path data/ipl.json).Path
$env:CRICVERSE_TEST_DATABASE_URL='postgresql://cricverse:local-dev-only@127.0.0.1:54322/cricverse'
.venv/Scripts/python -m pytest apps/api/tests
npm.cmd run typecheck
npx.cmd playwright install chromium
$env:CRICVERSE_WEB_REAL='1'
$env:CRICVERSE_EVIDENCE_DIR=(Join-Path $PWD 'docs/evidence/gameplay')
npm.cmd run test:web
```

Create the Python 3.13 environment first with `py -3.13 -m venv .venv` if needed. In `apps/mobile`, run `npx.cmd expo export --platform all` for bundle verification. The layout audit covers 360 × 800, 375 × 667, 390 × 844, 430 × 932, 768 × 1024 and 1440 × 900. It checks full-surface lighting, the field divider, portrait size and collar fit, keeper tags and the power dock. With the evidence variable set, it captures format and mode selection, stadium states, a player profile and all four role filters. A separate browser test captures the real last-pick animation and checks both Playing XIs. Two independent contexts verify the synchronized room result.

To run the browser checks alongside an existing development session, set `CRICVERSE_TEST_API_URL` to an isolated API endpoint and `CRICVERSE_TEST_WEB_PORT` to a free Metro port. Include that test web origin in the test API’s `CRICVERSE_WEB_ORIGINS`.

The [simulation validation](SIMULATION_VALIDATION.md) includes the command to reproduce the before-and-after IPL run using the archived and current catalog files.
