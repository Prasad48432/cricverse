# Simulation validation

## Selected Prime Time windows against held-out deliveries

Version 5 catalogs index direct observations inside each selected Prime Time window. The audit withheld match IDs divisible by five before selecting the prime windows and compiling the historical profiles. It measured log loss on held-out batter–bowler deliveries where the direct window evidence would change the distribution. Lower values are better.

| Format | Eligible deliveries | Profile-only | With direct Prime Time adjustment |
| --- | ---: | ---: | ---: |
| IPL | 30 | 1.55690 | 1.57004 |
| Test | 54,655 | 0.91211 | 0.91300 |
| ODI | 18,558 | 1.16966 | 1.17145 |
| T20I | 1,568 | 1.39108 | 1.39338 |

The production model keeps the profile-only estimates for Prime Time and displays qualifying direct evidence in the result. Regular same-period matchups still use their phase-specific adjustment. These measurements assess conditional delivery outcomes and provide limited evidence for individual custom-XI win probabilities. The IPL sample is especially small.

```powershell
.venv/Scripts/python scripts/validate_simulation.py --prime-calibration ipl --archive data/cache/ipl_json.zip
```

For the other formats, choose `test`, `odi`, or `t20i` and use the pinned archive in [Data sources](DATA_SOURCES.md).

## Fixed-pitch model against held-out IPL fixtures

The audit withheld every IPL match with a Cricsheet match ID divisible by five before rebuilding player profiles, phase baselines and head-to-head counts. Of the 247 withheld matches, 142 had a completed regulation result and two identifiable, eligible XIs in the training catalog. Each was replayed under the previous delivery model and the neutral-pitch model, with the recorded batting-first side and 80 paired seeds per fixture. Both models used the same training data. The real fixtures span different grounds and lineups may have used substitutions, while the simulator uses a neutral pitch and fixed XIs.

| First innings / match metric | Recorded | Previous model | Neutral-pitch model |
| --- | ---: | ---: | ---: |
| Mean runs | 167.97 | 166.35 | 165.08 |
| Mean wickets | 5.89 | 5.66 | 5.83 |
| Runs mean absolute error per fixture | — | 24.81 | 24.99 |
| Winner probability Brier score | — | 0.250 | 0.247 |

The neutral model was closer on average wickets and slightly better on the winner probability metric. First-innings run error increased slightly. The audit measures aggregate calibration across these fixtures. It does not validate the outcome of an individual custom XI matchup.

Three recorded matchups per international format ran with 80 seeds each using the full official catalogs. Mean first-innings runs were 338.76 in Test, 217.78 in ODI and 141.40 in T20I. The 240 simulated Tests included 36 draws. These are spot checks. International held-out calibration is pending.

```powershell
.venv/Scripts/python scripts/validate_simulation.py --held-out --archive data/cache/ipl_json.zip --seeds 80 --international-data data
```

## Previous catalog experiment

### What sent Sandeep Sharma up the order

Cricsheet ID `ce820073` was classified as a bowler in all 14 IPL seasons in the previous local catalog. Draft eligibility separately admitted any player with batting balls and no recorded opening innings to the middle-order role. More importantly, the lineup recommendation ranked all players after the openers by modeled batting value. Sandeep faced 0–15 balls per selected season and his batting probabilities were smoothed with 120 league-average deliveries per phase. That could put him ahead of established batters. The delivery sampler then combined that diluted batting profile with the bowler and league distributions in equal proportions, weakening the effect of sparse tail-end observations. The previous full draft request and seed for the reported 80 are unavailable. The fixed-XI audit reproduces 80+ scores under the old model.

The version 3 catalog distinguished primary role from eligibility and batting position. It built separate batting and bowling distributions from the exact selected profile. Sparse batting borrowed from the format and batting-position cohort. Lineup recommendations used observed batting positions first. Regulation deliveries applied the opponent's bowling distribution as an adjustment to the batter's smoothed probabilities.

### Paired IPL comparison

The harness used the same recorded XIs, seasons and seeds `0–499` with both catalog versions. The first batting side alternated by seed. The role breakdown uses the corrected primary roles for both runs. First-innings statistics count one innings per match. Individual figures use regulation innings with at least one ball faced. Bowling economy uses spells with at least one legal delivery.

| Historical fixture | Cricsheet match | Sandeep's old position | New position |
| --- | ---: | ---: | ---: |
| 2017 Kings XI Punjab v Mumbai Indians | 1082641 | 6 | 10 |
| 2020/21 Sunrisers Hyderabad v Mumbai Indians | 1216495 | 9 | 10 |
| 2023 Rajasthan Royals v Chennai Super Kings | 1359511 | 6 | 10 |
| 2025 Rajasthan Royals v Royal Challengers Bengaluru | 1473465 | 5 | 11 |

| Metric | Previous, 2,000 matches | Updated, 2,000 matches |
| --- | ---: | ---: |
| First innings runs, mean ± standard deviation | 173.56 ± 21.27 | 175.47 ± 28.18 |
| First innings runs, p10 / p50 / p90 | 148 / 174 / 200 | 141 / 177 / 209 |
| First innings wickets, mean ± standard deviation | 5.90 ± 2.27 | 5.78 ± 2.44 |
| Individual batting strike rate, mean ± standard deviation | 127.61 ± 70.80 | 124.45 ± 70.01 |
| Bowling runs per over, mean ± standard deviation | 8.57 ± 2.21 | 8.74 ± 2.39 |
| Specialist batters, runs per innings faced | 24.71 | 26.76 |
| Specialist bowlers, runs per innings faced | 15.80 | 8.07 |
| Specialist bowlers with 50+ | 386 / 8,855 (4.36%) | 41 / 4,310 (0.95%) |
| Specialist bowlers with 80+ | 23 / 8,855 | 1 / 4,310 |
| Sandeep's runs per innings faced | 17.17 | 4.71 |
| Sandeep with 50+ | 90 / 1,428 (6.30%) | 0 / 447 |
| Sandeep with 80+ | 10 / 1,428 | 0 / 447 |
| Sandeep's highest score | 96 | 29 |
| Results by runs / wickets / Super Over | 1,041 / 940 / 19 | 994 / 983 / 23 |
| Wins for first named XI / second named XI | 964 / 1,036 | 1,002 / 998 |

The archive contains 253 complete first innings from these seasons with mean 180.58 runs, standard deviation 30.81 and mean 6.00 wickets. The updated experiment is five runs below that observed mean. The observed comparison uses the seasons that also trained the player profiles, with a different mix of fixtures. It measures the direction and spread of the model change. Held-out calibration across competitions, venues and eras remains pending.

### International spot checks

The harness also replayed three recorded matchups per format over 100 seeds each. It used the most recent distinct matchups in the sampled catalogs that provided eleven recognized profiles, a keeper and five eligible bowlers per XI.

| Format | First innings runs, mean ± standard deviation | First innings wickets, mean | Outcomes in 300 matches |
| --- | ---: | ---: | --- |
| Test | 260.90 ± 107.93 | 9.62 | 89 innings wins, 110 by runs, 100 by wickets, 1 tie |
| ODI | 241.91 ± 63.02 | 7.63 | 148 by runs, 150 by wickets, 2 Super Overs |
| T20I | 147.80 ± 31.92 | 6.61 | 159 by runs, 136 by wickets, 5 Super Overs |

All three eligible Test matchups in this check featured Bangladesh. The Test draw path is exercised separately by the simulator's time-expiry regression, and the spot check recorded zero draws. Draw frequency and broader international calibration remain open.

### Reproduce the previous audit

Run from the repository root with both archived catalogs retained under `data/versions`. The catalog version also appears in each draft response and saved match.

```powershell
.venv/Scripts/python scripts/validate_simulation.py `
  --before data/versions/56422d2d639b0bebb48e33b5061cef4a7f1c5b85e9cec970d8a3e9b84ccd4dd7.json `
  --after data/versions/b8c502403648ab8cd929fdc5779e439a49e80b94894f740087087ca52a76de19.json
```

That earlier experiment used snapshots containing 1,243 IPL, 140 Test, 185 ODI and 650 T20I source matches. Bowling style, venue effects, weather, DLS and limited-overs substitutions are outside the current probability model. [Data sources and attribution](DATA_SOURCES.md)
