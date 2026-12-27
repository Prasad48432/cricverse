# Simulation specification

## Custom-team contract

The server automatically simulates the 22 selected player profiles after the final legal pick. The persisted input pins the catalog version, original player-period keys, optional prime windows, bowling strategy and seed. Batting orders use observed typical positions and batting ability. The server chooses an evidenced keeper and starts from five historically qualified bowlers. In limited overs it trades over assignments across phases and can use spare qualified bowlers when the phase estimate improves, while honoring format quotas and alternating bowlers between overs. A seeded draw chooses the side batting first. Progression and scorecards both read the authoritative deliveries.

New drafts use `neutral-v1`, a fixed neutral pitch shared by both XIs in every game. Each format has its own regulation-delivery baseline across grounds, with no venue, weather, toss or home-side pitch modifiers. The selected batter's smoothed phase distribution sets the probabilities of dots, scoring shots and bowler-credited dismissals. The selected bowler adjusts those outcomes relative to their period or Prime Time window, tempered by an exponent of 0.55. Wides and no-balls draw on the bowler profile, while byes and leg byes draw on the neutral baseline. A regular-period matchup uses head-to-head evidence in the same recorded period and phase. A sample of 18 or more qualifying deliveries can modify the estimate, with the direct sample's influence capped at 35%. For Prime Time, the model uses the selected player profiles and the result can display the observed matchup within the overlapping windows. Held-out delivery testing favored leaving Prime Time matchup counts out of win calculations. Overall game rating plays no part in delivery sampling.

NumPy PCG64 samples the resulting delivery probabilities using the saved seed. The same setup and seed produce the same result under the same rules version, including upsets and exceptional innings. The engine models completed-run parity, wickets, extras, free hits in limited overs, targets and innings boundaries. It simplifies wickets on extras, non-striker run-outs and boundary overthrows. [NumPy PCG64](https://numpy.org/doc/stable/reference/random/bit_generators/pcg64.html)

New scored chases stop at the required run when the result comes from completed runs. The modeled boundary receives its full allowance. A single wide or no-ball penalty can complete the target before additional runs are credited. Outcomes treat scoring shots of four and six, four byes or leg byes, and five wides as boundary events. The scoring distinction applies to regulation innings and Super Overs. [ICC playing conditions](https://www.icc-cricket.com/about/cricket/rules-and-regulations/playing-conditions)

| Mode | Match rules |
| --- | --- |
| IPL | One innings per side, 20 overs, four per bowler, regulation chase and Super Overs. |
| T20I | One innings per side, 20 overs, four per bowler, international delivery profiles and Super Overs. |
| ODI | One innings per side, 50 overs, ten per bowler, ODI phase profiles and Super Overs. |
| Test | Up to two innings per side with a five-day clock, no per-bowler limit, declarations, follow-on, fourth-innings chase, innings victory, tie and draw. |

The overs are six legal balls and a bowler cannot bowl consecutive overs. Limited-overs Super Overs allow six legal balls and two wickets per side. The chasing side bats first in the first Super Over. New drafts select eligible batters and bowlers by death-phase ability. Repeated Super Overs reverse order, exclude dismissed batters and require a change of bowler. For bounded local replay, five unresolved rounds produce a tie. [ICC playing conditions](https://www.icc-cricket.com/about/cricket/rules-and-regulations/playing-conditions) · [IPL playing conditions](https://www.iplt20.com/playing-conditions)

Test time starts at 2,700 ball-equivalent units. Delivery attempts, wicket delays and innings breaks consume time. Captains' tactics set declaration thresholds at over breaks and whether a first-innings lead of at least 200 can trigger a follow-on. A completed fourth innings can result in a tie. At time expiration, an unresolved match is a draw. Sessions, weather, DLS, substitutions, IPL Impact Player, ball changes, and venue and pitch evolution are future realism work. The Test clock is a gameplay approximation and the short formats use uninterrupted rulesets.

The presentation samples highlights from the server result and shows the direct historical samples used by the match model. Visual ball paths illustrate scoring events. [Simulation validation](SIMULATION_VALIDATION.md) records the paired IPL run, archive coverage and remaining calibration gaps.
