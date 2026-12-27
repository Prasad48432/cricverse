# CRICVERSE game interface

This records the previous design pass. The current standards are in [Design system](DESIGN_SYSTEM.md), [Art direction](ART_DIRECTION.md) and [Motion](MOTION_GUIDELINES.md).

The interface takes its cues from cricket broadcasts. Deep charcoal and muted turf green frame the game, warm off-white carries the primary information, and a pale yellow-green marks calls to action and the first XI. Clay identifies the second XI. Home uses an image of a floodlit cricket ground. The Draft Arena uses a two-dimensional ground with a boundary, a central wicket strip and creases.

## Home

The top strip holds the wordmark, device-local level, coins and XP. A stadium banner leads into the format, opponent and draft-type choices. Format rules follow the selected format. The main action opens the draft, with resume available when the device has a saved game. Team names, role requirements and grouped picks sit under Draft settings. Friend rooms, matchmaking, rankings and data attribution appear below the game setup.

## Draft Arena

The active team and role or draft type lead the screen. The draft count tracks confirmed players across both XIs, and the small timer shows the server deadline. The first XI occupies the left side of the ground, the second XI the right. Players fill eleven spots per side in draft order. Tap a player marker to open their historical profile or tap the team heading to open roster and role progress.

The historical draw and player rail sit directly under the ground. Club or country and year or era always come from the server. Swipe the rail or use its navigation buttons. Cards show the player's observed team, period and three role-specific statistics. The rating is modeled. The Stats sheet gives the observed sample size, additional role evidence and applicable batting, bowling and keeping figures. It identifies the original draft period when Prime Time has equipped another profile.

Reroll, Double Pick and Time Machine issue their command directly. Prime Time and Player Swap open a target sheet. The controls show ready, selected, unavailable and used states, and a failed command preserves the server's availability. The same arena serves both local seats, with controls locked during a CPU turn.

The mobile layout uses a compact ground and a horizontally scrollable offer. At 760 points the ground gains more breathing room, the rail shows wider cards, and the revealed draw shares a row with rail navigation. Home places opponent and draft type side by side from 700 points.

## Tokens and components

| Area | Shared implementation |
| --- | --- |
| Colors | `palette` in `game-design.ts` defines backgrounds, panels, text, action and team colors, error, and pitch geometry. Active teams also use written turn labels and XI progress. |
| Spacing and corners | `space` uses 3, 6, 10, 14, 20, 28 and 40 points. `radius` uses 6, 10, 16 and 24 points plus a pill. |
| Type | `type` defines 11–14 point metadata and body labels, 15–22 point controls and section labels, and 32–46 point headings. Turn titles and the wide hero have dedicated display sizes. Counts, ratings and the timer use tabular figures. |
| Buttons | `Action` provides primary, secondary and quiet treatments, with selected, disabled, pressed and disclosure states. Standard actions use a minimum 44-point height. |
| Panels | `ui.panel` is a bordered information surface, `ui.tray` groups draft actions, and `DraftSheet` presents inspection and target selection. Elevation is reserved for sheets. |
| Player variants | `PlayerCard` is the available or selected offer card, `GroundPlayer` is the compact XI marker, and `PlayerProfile` presents detailed historical stats. |
| Motion | `playMotion` defines the eased draw, offer reveal and confirmed placement. See the current [motion guidelines](MOTION_GUIDELINES.md). |

## Before and after

| Before | Now | Why |
| --- | --- | --- |
| Oversized format cards, boxed setup sections and a profile panel inside the hero | Compact profile strip, stadium banner, grouped choices and a single main action | Bring the complete game setup into the opening phone view. |
| Separate roster panels around the draw | Two XIs share a cricket ground with seat colors, slots and a shared status line | Make the head-to-head draft and roster progress visible at a glance. |
| Offer cards packed with stats and inline expanded content | Three role-specific stats, a modeled rating and a focused inspection sheet | Keep choices comparable without reflowing the offer rail. |
| General outline buttons for powers | Secondary icon controls with availability and used states | Keep the historical draw and player decisions prominent. |
| Roulette motion and roster text updates | Eased draw, short offer reveal and server-confirmed player placement | Make each selection visibly build its XI. |

## Artwork

The built-in image generation tool created `apps/mobile/assets/dusk-ground.jpg`. The app uses it as a static background.

> Photorealistic sports editorial background for the home hero of an original premium cricket mobile game. Ultra-wide art direction, landscape image. Viewed from a low stand across an atmospheric oval cricket ground in blue hour, a clearly visible natural tan cricket wicket strip, faint white crease lines and muted green outfield in the center-right, layered stands and subtle distant floodlights in the upper right. Build the image around the cricket venue, with the brightest detail on the right, and deliberately quiet, deep navy shadows across the left half for off-white UI copy. Restrained soft film grain, clean contemporary cricket broadcast photography, natural desaturated colors, cinematic but understated. Empty field, no people, no text, no marks, no branding, no graphic overlays. Maintain recognizable field detail in the central crop on a wide mobile banner.
