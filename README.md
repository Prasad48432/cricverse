# CRICVERSE

Draft a custom cricket XI through historical nation-and-era or franchise-and-season spins. Play the computer, invite a friend to a private room, or queue for a human rival. Finish both XIs and watch the server's match play out automatically.

## Run locally

Requires Node.js 22.13 or higher, Python 3.13 for the data builder, and Docker with Compose. Run commands from the repository root.

```powershell
npm.cmd ci
npm.cmd run dev
```

The Windows launcher starts Docker, applies the room and profile migrations, and runs Expo for desktop web and Expo Go. Open http://localhost:8081 or scan the terminal's QR code. See [Local testing](docs/LOCAL_TESTING.md) for platform selection, status, shutdown and the two-client walkthrough. A fresh data setup follows [Data sources](docs/DATA_SOURCES.md).

## Verify

```powershell
py -3.13 -m venv .venv
.venv/Scripts/python -m pip install -r apps/api/requirements.lock
.venv/Scripts/python -m pip install --no-deps -e ./apps/api
.venv/Scripts/python -m pytest apps/api/tests
npm run typecheck
npx playwright install chromium
npm run test:web
```

On macOS or Linux, use `python3.13` and `.venv/bin`. Set `CRICVERSE_TEST_DRAFT_DATA` to the catalog directory to run the real-data draft matrix. Set `CRICVERSE_WEB_REAL=1` with the running API to run the complete browser flows. Set `CRICVERSE_TEST_DATABASE_URL` to the PostgreSQL connection for profile publication tests. Bundle all three targets from `apps/mobile` with `npx expo export --platform all`. Run `maestro test .maestro` with an installed development build, a device or simulator, and a reachable API.

## Specifications

- [Game design](docs/GAME_DESIGN.md)
- [Design system](docs/DESIGN_SYSTEM.md)
- [Art direction](docs/ART_DIRECTION.md)
- [Motion](docs/MOTION_GUIDELINES.md)
- [Multiplayer](docs/MULTIPLAYER.md)
- [Local testing](docs/LOCAL_TESTING.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Data sources and attribution](docs/DATA_SOURCES.md)
- [Simulation](docs/SIMULATION.md)
- [Simulation validation](docs/SIMULATION_VALIDATION.md)
- [Store, rewarded ads and match entries](docs/ECONOMY.md)
- [Roadmap](docs/ROADMAP.md)
