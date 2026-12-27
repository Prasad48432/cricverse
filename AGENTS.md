# CRICVERSE contributor instructions

CRICVERSE is a competitive cricket drafting game. Choose a format, opponent and draft style, then spin historical pools and draft two custom XIs. The server finalizes the batting orders, keepers and bowling plans and simulates the match with the exact selected profiles.

- Keep home, format and mode selection, draft arena, automatic match presentation and result as the primary route. Keep fixture tooling behind the development route.
- Classic Draft shows the complete historical pool and checks primary-role limits and genuine bowling capacity for both XIs before accepting any pick. Only Role-Based Draft assigns role stages. Both styles use the same eligibility checks for picks and powers.
- Use the strict Expo workspace for Android, iOS and web. Keep server rules and historical processing in the Python package.
- Keep the CPU and human seats on the same eligibility, power and roster rules. Use the same command path for device, browser and CPU.
- Let the server own spins, draft legality, lineups, seeds and reward settlement. The final pick produces one persisted result. Online rooms use authenticated seats, PostgreSQL transactions, action IDs and a canonical WebSocket snapshot stream. Keep offers private to the active seat.
- Use the permanent broadcast palette and Barlow Condensed and Inter type families. Keep the remote XI at the top and the active local or authenticated XI at the bottom. Reuse the two reels, short-sleeved jersey kit, shared sheets and power icons.
- Treat [Design system](docs/DESIGN_SYSTEM.md), [Art direction](docs/ART_DIRECTION.md), [Motion](docs/MOTION_GUIDELINES.md), [Multiplayer](docs/MULTIPLAYER.md), and [Local testing](docs/LOCAL_TESTING.md) as the current implementation references.
- Preserve Cricsheet identities, source and catalog versions, exact selected period profiles, and attribution. Prime Time equips a qualifying observed profile with the corresponding observed kit team. Separate batting and bowling estimates, use observed batting-position priors, and distinguish modeled values from historical stats.
- Read the relevant specifications under `docs/`. Run relevant tests, check the two-client perspective and reconnect path for online changes, and record data coverage and device gaps when reporting completion.
