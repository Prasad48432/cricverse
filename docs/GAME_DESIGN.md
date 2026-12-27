# Game design

## Match loop

Home offers a swipeable carousel for Solo Draft, Private Room and Online Draft alongside compact Test, ODI, T20 International and IPL choices. Play uses the displayed settings. Mode opens the draft-style and opponent configuration. Friends also opens private rooms directly.

Each game starts with two empty custom XIs. The server pins one catalog and creates a draw sequence and match seed. In each of eleven numbered rounds, both unfulfilled seats can spin for a historical country and five-year period, or a franchise and source season in IPL. Each seat receives a private offer and can see the rival's public reel result. Both seats share one 75-second deadline. On expiry the server fills outstanding picks from legal offers and draws a valid fallback pool when necessary. The player list prioritizes historical statistics, with search, primary-role filters and role-specific sort fields. Inspection shows the selected profile, sample and any unavailable reason.

International drafts draw from the format's country allowlist in `draft_teams.py` and the catalog's observed pools. Each draw shuffles countries, then checks that country's shuffled historical periods for a legal offer. A period needs at least five qualified cards before roster checks. Existing picks remain linked to their original catalog, and an outstanding offer from an excluded country is cleared when an in-progress draft resumes.

Classic Draft permits one regular pick per round in any role order. Its complete pool remains visible, including drafted or unavailable players. Each player occupies one primary role. The default XI contains 1–2 wicketkeepers, 3–5 batters, 1–4 all-rounders, and 3–5 bowlers. It needs five evidenced bowling options in addition to the keeper. The same identity can occupy only one slot across both XIs. A matching check reserves enough distinct identities to complete both teams under the configured format and draft-style rules.

Role-Based Draft defaults to two openers, three middle-order batters, one keeper, two all-rounders and three specialist bowlers. Settings can change staged requirements and enable grouped picks. When historical availability prevents a legal grouped offer, the server falls back to one selection. Double Pick validates pairs under the active rules. An unsuccessful pool change, Double Pick or Swap leaves the relevant power available.

## Powers

An account's persistent balance determines available powers, with one successful use of each per match. A failed action leaves the balance intact. The computer uses separate match inventory.

| Power | Effect |
| --- | --- |
| Reroll | Spin a different valid country/period or franchise/season. |
| Prime Time | Preview all qualifying players in the revealed offer with their observed prime-window stats and kits. Drafting one prime player consumes the power. The pick retains the pool identity and assigned role, and the prime profile preserves required bowling or keeping eligibility. |
| Double Pick | Select two players from one revealed offer where roster space and stage rules allow. Commit both to spend the power. The extra selection fulfils the next round for that seat. When the activation times out, a legal staged first pick can become the regular pick. |
| Player Swap | Replace a player in your XI with an eligible player from the current spin. The swap preserves assigned role slots, roster feasibility and the regular pick from that pool. |

The computer receives the same draws and performs the same validated actions. Its heuristic considers modeled quality, keeping, opening and bowling depth, then uses powers when the candidate improvement or offer quality meets its thresholds.

## Lineups and match

The final pick automatically finalizes both batting orders, keepers, captains and bowling plans and persists one match. A short XI comparison and event-driven progression precede the verdict. The rival XI renders above the local XI. Tap a jersey to inspect its exact profile. The result shows both scores, margin, player of the match and rewards. Every innings scorecard appears by default. A team selector below the scorecard shows the two drafted XIs. See the [design system](DESIGN_SYSTEM.md) and [motion specification](MOTION_GUIDELINES.md).
