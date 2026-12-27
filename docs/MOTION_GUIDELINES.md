# CRICVERSE motion

Use immediate control feedback and reserve movement for a change in game state. Confirmed picks and revealed historical pools drive the arena’s motion. Server snapshots can always be rendered as a stable scene.

| Event | Treatment |
| --- | --- |
| Lobby | Format or opponent changes decode the next portrait before crossfading from the current one. The title animates on opponent changes. Twenty rising particles, slight floodlight variation and feathered haze run while the foreground lobby is visible. The enabled Play button has a drifting gold halo, a gleam across the face and brief sparkles. Dust and haze resume from their paused positions. |
| Private room | The incoming rival fades up into their seat while gold sparks spread from the portrait. The match heading fades in. The rival portrait dims on disconnect and the card shows their reconnect status. |
| Shared controls | Spring feedback briefly compresses presses. Native dock selection can give a light haptic. |
| Spin input | The control uses a metallic blue face and two reel indicators. Pressing it turns the icon and lights the indicators. The progress strip sweeps toward the server reveal as the reels accelerate and settle. Reduced motion keeps the busy state static. |
| Team and era reels | Cylindrical faces move top to bottom through a fixed center window. The two values settle together at the server's reveal timestamp, with adjacent values dimmed and softened. A single light sweep passes across the local reels before the player sheet opens. Urgent turns and reduced-motion mode open the sheet at reveal. Private rooms allow 2.45 seconds so the snapshot can reach both seats and solo play allows 1.83 seconds. The opponent tile shows a compact spinner until that same timestamp. |
| Player sheet | Platform slide. The active offer remains mounted as it closes so the underlying stadium receives the jersey placement. |
| Power activation | The sheet gives active powers their own colors. A brief light sweep marks activation and selected players. The active power cue has a slow sparkle while the sheet is visible. |
| Jersey placement | A pending select mark gives immediate feedback. On confirmation, the empty bust fades, the portrait lifts into place and a ring and sparkles clear within 960 ms. Blue marks the local pick and copper marks the rival pick. A short sound plays once per confirmed pick or swap when sound is enabled. |
| Active round | Both unfulfilled seat cards glow. A single thin timer outline drains clockwise against the shared deadline. The clock and selection-sheet time pulse in yellow for 6–10 seconds and pulse faster in red for 1–5 seconds. |
| Round transition | A fulfilled seat sees a confirmation check and three animated dots in the waiting card. After the final placement, the 1.45-second introduction reveals both XIs with staggered portraits, a center VS mark and a short cue if sound is enabled. The replay shows the first and last delivery of each innings, with wickets and boundaries prioritized in between. Wickets and boundaries briefly animate an impact ring. Players can skip to the result, and reduced motion opens the score directly. |
| Result | The verdict fades in, the scores tick through their last simulated deliveries, and rewards appear once the verdict is visible. A fresh reconnect to a finished result opens the score directly. |
| Match leaders | Switching the statistic brings in the bars with a short stagger. Selecting a player highlights the bar and updates the figure above the plot. |

Room and draft exit toasts fade away after about four seconds.

Home and arena settings expose a persistent Mute arena sound switch. Sound starts muted. The active native seat receives light, rate-limited haptic ticks on the team reel and a tick at the final stop. The shared draw reveal controls presentation. Draft legality and the round deadline remain server-owned.
