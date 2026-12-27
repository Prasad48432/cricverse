# Historical data

Cricsheet supplies ball-by-ball JSON, recorded match participants, and stable identities via `info.registry.people`. Coverage varies by format and historical period, and Cricsheet publishes known gaps. The current draft cohort is men's cricket. Licensed photos, passport status, club lineage and historical role coverage need independent data. [Cricsheet downloads](https://cricsheet.org/downloads/) · [JSON schema](https://cricsheet.org/format/json/) · [Cricsheet Register](https://cricsheet.org/register/)

Cricsheet JSON and the register use ODC-BY 1.0. Preserve original notices, credit Cricsheet in the client and exports, and keep source hashes and transformation manifests. [Cricsheet licensing](https://cricsheet.org/licensing/) · [ODC-BY 1.0](https://opendatacommons.org/licenses/by/1-0/)

## Versioned build

1. Cache the official format ZIP, validate it and hash the input. Explicitly pin a local archive with `--archive`, `--archive-url` and optional `--sha256`. Keep source notices.
2. Separate format and cohort. Use the recorded source season for IPL and calendar periods beginning in years divisible by five for international cricket. Keep original country and franchise labels. Pool membership follows observed appearances. A playable historical pool has at least five qualified cards before picks.
3. Aggregate recorded batting and bowling counts. Count no-balls as balls faced and exclude wides. Express bowling economy per six legal balls. Exclude Super Overs and forfeited innings from standard observations.
4. Collect observed batting position, credited stumpings, bowling innings and legal balls by format and period. With fewer than three local batting innings, the model can borrow the format career median. Keeping uses a non-substitute stumping in the period or repeated keeping evidence in the same format for a player without substantial bowling workload in the period. Bowling capability requires 24 legal balls in IPL or T20I, 36 in ODI, or 48 in Test, and at least two bowling innings or twice the legal-ball minimum. Primary role is exclusive, with opener, middle order and limited-overs finisher as secondary attributes. Bowling style and most keeping catches are unavailable from these inputs.
5. Smooth batting toward format and phase cohorts for positions 1–6, 7–8 and 9 onward. Smooth bowling toward its phase and period baseline. For sparse phases, draw limited evidence from other phases of the same selected profile. Store sample and confidence separately from observed counts and estimated probabilities. Where observed rates are undefined, display an em dash.
6. Rank qualifying prime windows of up to three consecutive calendar years by era-relative role value. Require 300 faced or legal balls for the player's role, or 150 in T20I, with both samples for all-rounders. Prime Time replaces the modeled probabilities and observed counts together. The kit follows the most-observed team in the prime window when available. Model confidence and game roles are inferred from the data coverage.
7. Record head-to-head counts for ordinary runs and bowler-credited wickets. Key them by Cricsheet batter and bowler IDs, competition period and innings phase. Also aggregate counts for intersecting Prime Time and regular periods, or two intersecting Prime Time windows. Include matchup rows with at least 18 deliveries. These counts feed the simulation and are separate from player stats.
8. Emit content-hashed JSON. Before replacing an active catalog, retain the previous file at `data/versions/<version>.json` for persisted drafts. Publish versioned artifact, profile and pool rows into PostgreSQL in a single transaction when the deployment uses catalog publishing.

## Build the local catalog

Use the installed `cricverse-data` command for each format.

```powershell
cricverse-data build --format ipl --out data/ipl.json
cricverse-data build --format test --out data/test.json
cricverse-data build --format odi --out data/odi.json
cricverse-data build --format t20i --out data/t20i.json
```

The local version 5 catalogs were rebuilt from the pinned official ZIP responses. The pipeline verified the source digests, format, competition and Cricsheet identities. The active draft uses the men's cohort. The totals below describe these snapshots. Cricsheet publishes known gaps, so a player or match may be absent from an otherwise covered period. [Cricsheet match data and coverage](https://cricsheet.org/matches/)

| Format | Official archive | All matches | Men's matches |
| --- | --- | ---: | ---: |
| IPL | `ipl_json.zip` | 1,243 | 1,243 |
| Test | `tests_json.zip` | 930 | 906 |
| ODI | `odis_json.zip` | 3,261 | 2,641 |
| T20I | `t20s_json.zip` | 5,922 | 3,669 |

Archive URLs and SHA-256 digests are recorded in each catalog. Downloads may return an HTML challenge. In that case the builder fails explicitly, and `--archive`, `--archive-url` and `--sha256` can pin a previously verified ZIP. The previous mirror-based catalogs remain in `data/versions` for drafts that reference them.
