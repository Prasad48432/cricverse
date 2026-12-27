# CRICVERSE art direction

The lobby layers ground-level cricket artwork, independent character cutouts, drifting mist and metallic highlights. The draft uses an illustrated overhead ground with a central wicket and an oval turf boundary. The two roster formations sit on opposite halves of the ground, with the innermost rows extending over the pitch. Match replay uses a round, top-down field and an event-driven ball marker. Wide lobbies use panoramic cricket artwork.

| Asset | Implementation |
| --- | --- |
| Portrait lobby | `apps/mobile/assets/lobby-wicket.jpg` frames the lobby hero under a navy contrast gradient |
| Wide lobby and private room | `apps/mobile/assets/dusk-ground.jpg` fills the wide lobby backdrop and the private-room hero. The room sizes the image to the measured hero and crops to cover. |
| Lobby characters | `apps/mobile/assets/home-page/` contains 12 supplied transparent WebP portraits. The registry in `lobby-artwork.tsx` selects by format and opponent. Eleven originals are 1086 × 1448 and the Online ODI portrait is 1122 × 1402. |
| Result header | The portrait wicket on narrow screens and the panoramic stadium on wide screens, each filling the full header beneath the contrast gradient |
| Draft stadium | `apps/mobile/assets/arena-overhead.jpg` with the seating masked at the turf boundary |
| Draft powers | Supplied transparent WebP artwork in `apps/mobile/assets/powers/` for the dock, activation cues, inventory and roster badges |
| Jerseys | `game-jerseys.ts` selects bundled artwork for 14 IPL franchises, 12 Test nations and 20 limited-overs nations. ODI and T20I share the same kits. Players on teams without a format-specific kit use the supplied grey jersey. |
| Empty portrait | Muted head and short-sleeved bust at the same scale as a drafted portrait |
| Ownership | Blue or copper outline applied independently of jersey colors |
| Player portraits | `PlayerPortrait` centers the head and extends the neck behind the jersey collar. Field portraits use a taller crop to give the face more room. Players without a bundled headshot use the supplied helmeted portrait. |
| Format tiles | Four original transparent SVG illustrations in `apps/mobile/assets/formats/`. TEST depicts a front-foot defense, ODI a cover drive, T20 a lofted six and IPL a pull shot. The card supplies the ambient light. |
| Interface art | Shaded navigation silhouettes, original coin, wicket and versus marks, embossed draft power tokens and Lucide controls and selection marks. [Lucide](https://lucide.dev/) |
| Sound | Synthesized reel, pick confirmation and Playing XIs cues in `apps/mobile/assets/` |

Register transparent heads by Cricsheet ID in `game-headshots.ts`. The international additions also resolve through verified, normalized names and aliases when the ID is unavailable in the registry. The bundled CricketVectors headshots are centered to a 105 × 147 crop, with the jersey collar layered over the lower neck. The selected format and observed team choose the shared kit, including a prime window's most-observed team when available. Each IPL franchise illustration represents the team across its seasons. Historical kit aliases resolve to the same artwork, and Gujarat Lions uses the default jersey. The 114 expanded display labels were linked through the Register's Cricinfo key and a unique English Wikidata label. [Cricsheet Register](https://cricsheet.org/register/) · [Pinned Register mirror](https://github.com/aadi-jn/indian-premier-league/blob/2210d56413c742e858ec746f3f54945b9d823429/data/base/people.parquet) · [Wikidata identity property](https://www.wikidata.org/wiki/Property:P2697)

The [CREX portrait manifest](crex-headshots.json) records source URLs, profile pages, Cricsheet IDs, pixel hashes and bundled PNG hashes for 128 of the 150 unique player portraits. The original 22 portraits and the separate default are listed below. The CDN delivered transparent WebP at the supplied PNG URLs. The 50 international additions were verified against the named image on each supplied CREX profile and converted proportionally to the shared transparent PNG crop. The supplied format priorities are descriptive metadata.

The Wasim Akram and Shahid Afridi portraits require their verified Cricsheet IDs because other players share those names. The supplied Mujeeb Ur Rehman spelling corresponds to a different Cricsheet identity and is excluded from the Afghanistan player's aliases. The manifest records these conflicts. [Cricsheet Register](https://cricsheet.org/register/)

Confirm permission to bundle and redistribute the third-party artwork before production distribution. CREX's terms restrict reproduction, modification, commercial use and distribution of platform materials. [CREX terms and conditions](https://crex.com/terms-and-conditions)

The 32 international kits came from the supplied CricketVectors CDN URLs. The CDN served transparent WebP, so the bundled files under `apps/mobile/assets/cricket-vectors/jerseys/` are PNG encodings of the decoded artwork at its original dimensions. Country artwork is shared across historical periods. [CREX international teams](https://crex.com/rankings/men/teams/t20)

| Format | Solo Draft | Private Room | Online Draft |
| --- | --- | --- | --- |
| Test | Sachin Tendulkar | James Anderson and Stuart Broad | Virat Kohli and James Anderson |
| ODI | Virat Kohli | Sachin Tendulkar and Virender Sehwag | Sachin Tendulkar and Brett Lee |
| T20 | Rohit Sharma | Rohit Sharma and Suryakumar Yadav | Virat Kohli and Jos Buttler |
| IPL | MS Dhoni | Virat Kohli and AB de Villiers | MS Dhoni and Rohit Sharma |

The Solo ODI portrait of Virat Kohli is supplied as `lobby-solo-t20.webp`. The Solo T20 portrait of Rohit Sharma is supplied as `lobby-solo-odi.webp`. The files retain their supplied filenames.

| Supplied headshots | Supplied jerseys |
| --- | --- |
| [Shubman Gill](https://cricketvectors.akamaized.net/players/org/O5.png) | [India T20](https://cricketvectors.akamaized.net/jersey/limited/org/O.png) |
| [Virat Kohli](https://cricketvectors.akamaized.net/players/org/4I.png) | [Royal Challengers Bangalore](https://cricketvectors.akamaized.net/jersey/limited/org/K.png) |
| [Shreyas Iyer](https://cricketvectors.akamaized.net/players/org/B1.png) | [Gujarat Titans](https://cricketvectors.akamaized.net/jersey/limited/org/KB.png) |
| [Rishabh Pant](https://cricketvectors.akamaized.net/players/org/CL.png) | [Punjab Kings](https://cricketvectors.akamaized.net/jersey/limited/org/I.png) |
| [KL Rahul](https://cricketvectors.akamaized.net/players/org/AK.png) | [Delhi Capitals](https://cricketvectors.akamaized.net/jersey/limited/org/H.png) |
| [MS Dhoni](https://cricketvectors.akamaized.net/players/org/JO.png) | [Chennai Super Kings](https://cricketvectors.akamaized.net/jersey/limited/org/G.png) |
| [David Warner](https://cricketvectors.akamaized.net/players/org/4O.png) | [Mumbai Indians](https://cricketvectors.akamaized.net/jersey/limited/org/F.png) |
| [Mohammed Siraj](https://cricketvectors.akamaized.net/players/org/E1.png) | [Kolkata Knight Riders](https://cricketvectors.akamaized.net/jersey/limited/org/J.png) |
| [Ishan Kishan](https://cricketvectors.akamaized.net/players/org/CM.png) | [Sunrisers Hyderabad](https://cricketvectors.akamaized.net/jersey/limited/org/L.png) |
| [Rohit Sharma](https://cricketvectors.akamaized.net/players/org/2X.png) | [Rajasthan Royals](https://cricketvectors.akamaized.net/jersey/limited/org/M.png) |
| [Jos Buttler](https://cricketvectors.akamaized.net/players/org/8J.png) | [Deccan Chargers](https://cricketvectors.akamaized.net/jersey/limited/org/AC.png) |
| [Travis Head](https://cricketvectors.akamaized.net/players/org/9O.png) | [Lucknow Super Giants](https://cricketvectors.akamaized.net/jersey/limited/org/KC.png) |
| [Abhishek Sharma](https://cricketvectors.akamaized.net/players/org/1DH.png) | [Kochi Tuskers Kerala](https://cricketvectors.akamaized.net/jersey/limited/org/AE.png) |
| [Jasprit Bumrah](https://cricketvectors.akamaized.net/players/org/AJ.png) | [Pune Warriors India](https://cricketvectors.akamaized.net/jersey/limited/org/AD.png) |
| [Marco Jansen](https://cricketvectors.akamaized.net/players/org/2OR.png) | [Rising Pune Supergiant](https://cricketvectors.akamaized.net/jersey/limited/org/AG.png) |
| [Kagiso Rabada](https://cricketvectors.akamaized.net/players/org/B4.png) | [Default jersey](https://cricketvectors.akamaized.net/jersey/limited/org/AF.png) |
| [Mitchell Starc](https://cricketvectors.akamaized.net/players/org/8G.png) | |
| [Rashid Khan](https://cricketvectors.akamaized.net/players/org/CE.png) | |
| [Mitchell Santner](https://cricketvectors.akamaized.net/players/org/BR.png) | |
| [Adam Zampa](https://cricketvectors.akamaized.net/players/org/9I.png) | |
| [Pat Cummins](https://cricketvectors.akamaized.net/players/org/8F.png) | |
| [Josh Hazlewood](https://cricketvectors.akamaized.net/players/org/95.png) | |
| [Default headshot](https://cricketvectors.akamaized.net/players/org/2X6.png) | |

## Artwork prompts

The overhead draft illustration and portrait lobby artwork were created with the built-in image generation tool and encoded as JPEGs for the app. The wide lobby asset and prompt appear in the [previous design record](UI_DESIGN.md).

**Draft stadium**

> Create an original landscape 7:6 raster background illustration for CRICVERSE, a premium cricket draft game. Use the user's clean oval cricket pitch inspiration only for its simple geometry. True orthographic bird’s-eye view, exactly from straight above, with perfect bilateral symmetry. Fit an entire gently oval cricket ground with long axis horizontal and a modest 4% margin at the sides and top/bottom. A narrow, subdued slate-navy stadium seating rim frames the entire oval, beyond it plain deep midnight navy #080F1C. Inside, a broad, dark forest-green outfield with alternating subtle vertical mowing stripes, a thin soft sage oval boundary rope, and a small centered muted tan wicket vertically oriented with single accurate white crease markings at its ends (tan pitch about 9% image width and 23% image height). Field and stadium are horizontally and vertically centered. Keep the greens rich and readable but subdued enough for small bright player icons and white surnames drawn over most of the outfield by the app. Crisp polished editorial game illustration, restrained flat colors, subtle matte surface texture, no perspective lighting, no floodlight glare, no extra markings, no objects, no people, no text, no logo, no UI, no watermark. Fill the image with the field illustration composition, using navy in the corners.

**Lobby wicket**

> Portrait 2:3 photorealistic full-screen home lobby background for an original cricket video game. Camera low behind a real cricket wicket on the edge of the outfield, the pitch running away to center right, with three fine wooden stumps and believable white cricket creases in the midground. Floodlit dusk cricket stadium, elegant sweeping grandstands, strong spatial depth, thin warm sunset on the horizon, deep blue and desaturated green below. The upper third is mostly deep readable blue twilight sky for light game UI copy, the lower third falls into cool navy shaded grass. Rich professional sports broadcast photography with a little restrained grain. Predominantly navy and realistic turf, muted copper details. No players or faces, no branding, no graphic overlays, no text.
