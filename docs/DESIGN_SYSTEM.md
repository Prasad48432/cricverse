# CRICVERSE design system

The lobby, draft, match and result screens use the same cricket broadcast identity. Major announcements use Barlow Condensed SemiBold or Bold. Inter Regular, Medium and SemiBold cover player names, controls, statistics and metadata. Timers, scores, rate columns, balances and XP use tabular figures.

| Token | Color | Use |
| --- | --- | --- |
| Background | `#080B10` | Safe areas and screen canvas |
| Recessed surface | `#0D1118` | Reel windows, inputs and scorecard rows |
| Surface | `#14191F` | Sheets and score surfaces |
| Selected surface | `#1D3553` | Selected players and choices |
| Elevated surface | `#20262F` | Secondary controls and scorecard headers |
| Text | `#F5F7FA` | Headlines, player names and figures |
| Secondary text | `#9BAAC0` | Supporting labels |
| Border | `#303943` | Dividers and control boundaries |
| Metallic rim | `#55616D` | Secondary outlines and dividers |
| Silver | `#BFC3C9` | Metal highlights and neutral collectible trim |
| Local competitor | `#6391C7` | Jersey outlines and seat highlights |
| Rival | `#C38A58` | Rival jersey outlines and seat highlights |
| Cricket field | `#284C39` | Turf fallback underneath the arena artwork |
| Gold | `#D4B477` | Coins, badges, key figures and victory |
| Success | `#7BD9A9` | Confirmed status |
| Error | `#C95F65` | Error status, with a lighter text shade for contrast |

`game-design.ts` defines the palette, surface finishes, format accents, 3/6/10/14/20/28/40-point spacing scale, radius scale, type sizes and motion. `game-ui.tsx` provides actions, panels, headings and status feedback. Use graphite for secondary controls, broadcast blue for game actions, and gold with dark text for the lobby's Play and format actions. `game-surface.tsx` anchors directional lighting and soft glows to the full inner surface and provides spring press feedback. The sheet uses a clipped inner surface and a separate elevated shell. Format artwork shares the card's background and lighting.

The stadium extends behind the compact profile header, mode carousel, Play and Mode controls, and four inline format choices. Solo Draft, Private Room and Online Draft use distinct character artwork and lighting. The profile header shows the account photo, balance, level and XP progress. Home anchors the center of the five-item dock. On smaller screens or with enlarged text, content scrolls above the dock. Play launches with the selected format, draft style and opponent. Mode opens setup, including the illustrated Change format picker. Friends opens private rooms directly. Profile includes photo, display name, power inventory, sign-in details and sign-out. The same account portraits appear in Match Found, the arena competitor cards and the result header. Interface controls use shared Lucide icons. The lobby dock uses shaded silhouettes.

The private room places the code and copy or share action inside the full-bleed stadium hero. Both equally sized player cards show a portrait, name and presence. The opponent's portrait fades in on arrival and dims while their connection is absent. Ready and start controls sit together beneath the seats.

The Store uses the shared sheet, gold for the starter bundle and the same four power tokens as the draft. It shows the two wallet balances and prices from the active storefront. Online entry shows the Match Coin cost and the winner's payout before players ready up. Rewarded videos use a labeled Home rocket and a result action, with a choice to watch or skip in the shared sheet.

The arena caps its composition at 430 points on wide screens. The rival XI is in the top half and the local XI is in the bottom half. Both formations place bowlers in the outer row, all-rounders in the middle row and batters and keepers along the wicket. Each row centers independently. A dotted field line and VS emblem divide the two XIs. Drafted positions use the player's primary role and observed kit, with a surname below and compact power tokens at the upper right. Empty positions use a bust silhouette with the same portrait bounds. Wicketkeepers carry a WK marker, including the assigned keeper slot in Role-Based Draft. Equal-width competitor cards flank the shared deadline, showing names and eleven-segment progress. The local card displays pick status. The opponent card groups the public team name, jersey and period. The waiting card sits beneath the ground with a checkmark and round status. Short viewports keep the spin control above the ground. The local reels use an inset drum with blue team and gold period trim.

Use `GameSheet` for focused choices. The selection header holds the pool, composition, search, role filters and a compact group of equal-width sort controls. The footer docks the four power tokens, their counts and any grouped confirmation below the virtualized player list. Classic composition shows role limits and the evidenced bowling count. Each 56-point player row aligns three labeled historical metrics beside the name and role. Hairline dividers separate consecutive rows. Unavailable rows use a lock and keep the rule explanation inspectable. Player profiles use trim from the observed kit team when mapped and gold for Prime Time. The Playing XIs reveal shows both drafted lineups, their portraits and the server-selected keepers against a floodlit ground. Match results lead with the verdict, scores, player of the match and rewards. The Match leaders chart uses persisted batting and bowling totals from regulation innings. Every innings scorecard and the drafted team rosters follow it.

Composition tiles group each role count and its limits with a short count marker. Full-width highlights use the active power's color. Prime Time profiles retain their observed jerseys, with a gold frame in the offer. Player Swap shows the outgoing XI with portraits and jerseys, then keeps the selected outgoing player above the eligible incoming players. The opponent's public draw groups the jersey, team name and period in a single tile.

Arena seat cards and shared sheets use a quiet outline around the whole surface. The four power icons sit directly on the sheet footer with inventory counts. Active powers use a colored label and a checkmark. Room and draft exit notices appear in a transient overlay above the content.
