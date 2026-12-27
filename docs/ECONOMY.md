# CRICVERSE economy

## Match Coins

Solo Draft awards 40 Match Coins and 120 XP for a win, 20 Match Coins and 65 XP for a loss, and 30 Match Coins and 95 XP for a tie or draw. Private Rooms and public matchmaking both offer free entry and the three paid-in-game tiers below. Free matches award XP.

| Match Coins per seat | Winner receives | Winner's net gain |
| ---: | ---: | ---: |
| 100 | 200 | 100 |
| 250 | 500 | 250 |
| 500 | 1,000 | 500 |

Both players see the entry and payout before readying up. The server collects both entries when the host starts a ready room. It refunds both entries on a tie or draw and pays the pot to the other seat on surrender. Staked rooms give each seat one use of each of the four powers for the match and preserve each player's account inventory. Purchased and ad-funded Shop Coins stay in the Store. Wallets have no cash redemption. Previously created rooms retain their original settlement rules.

## Store

| Product ID | Contents |
| --- | --- |
| `cricverse_starter` | 2,000 Shop Coins plus two each of Reroll, Double Pick, Prime Time and Player Swap |
| `cricverse_draft_bundle` | 500 Shop Coins plus one each of Reroll, Double Pick, Prime Time and Player Swap |
| `cricverse_coins_500` | 500 Shop Coins |
| `cricverse_coins_2000` | 2,000 Shop Coins |
| `cricverse_reroll` | One Reroll |
| `cricverse_double` | One Double Pick |
| `cricverse_prime` | One Prime Time |
| `cricverse_swap` | One Player Swap |

Shop Coins also exchange for individual powers. Reroll costs 150, Double Pick costs 250, Prime Time costs 300 and Player Swap costs 200. Players start with one of each power independently of purchases. Real-money prices are set in the store dashboards and displayed in the player's currency. The starter bundle has fixed contents and can be purchased again.

RevenueCat receives native purchases through StoreKit on iOS and Google Play Billing on Android. Web checkout uses RevenueCat Billing with a connected Stripe account. Create the products above as consumables with the same product IDs on each platform. In Google Play, use a backward-compatible buy option and keep multi-quantity checkout disabled. Publish the web products in the current RevenueCat offering. Configure platform server notifications for refunds and RevenueCat's original-owner restore behavior. [Apple App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) · [Google Play payments rules](https://support.google.com/googleplay/android-developer/answer/9858738) · [RevenueCat consumables](https://www.revenuecat.com/docs/platform-resources/non-subscriptions) · [RevenueCat web products](https://www.revenuecat.com/docs/web/web-billing/product-setup)

Set the public SDK keys in the corresponding Expo builds with `EXPO_PUBLIC_REVENUECAT_IOS_KEY`, `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY` and `EXPO_PUBLIC_REVENUECAT_WEB_KEY`. Add the public HTTPS webhook at `/v1/economy/revenuecat`. Its Authorization header must match the server-only `CRICVERSE_REVENUECAT_AUTH` value, including any `Bearer ` prefix. Set `CRICVERSE_REVENUECAT_APPS` to comma-separated `APP_STORE:<app-id>,PLAY_STORE:<app-id>,RC_BILLING:<app-id>` entries. Use a separate staging database and set `CRICVERSE_REVENUECAT_ENVIRONMENT=SANDBOX` for marketplace tests. Production accepts production events by default. [RevenueCat webhook configuration](https://www.revenuecat.com/docs/integrations/webhooks)

Verified events grant each store transaction once and deliver the balance across devices. A refund reverses its Shop Coins and removes up to the number of powers still held. When refunded Shop Coins were already spent, the resulting shortfall is applied to future Shop Coin credits. Gameplay history remains available.

## Rewarded videos

The Home rocket opens an opt-in video worth 25 Shop Coins. A completed match offers a separate 50-Shop-Coin video, once per account and match. Accounts can collect five video rewards per UTC day. The server credits completed views using AdMob's signed server-side verification callback. Neither tapping the rocket nor tapping the advertiser grants the reward. [AdMob rewarded ads policy](https://support.google.com/admob/answer/7313578) · [AdMob callback verification](https://developers.google.com/admob/android/ssv)

Register the two native apps and set `CRICVERSE_ADMOB_ANDROID_APP_ID` and `CRICVERSE_ADMOB_IOS_APP_ID` in the build environment. Set the server's rewarded ad unit IDs in `CRICVERSE_ADMOB_ANDROID_HOME`, `CRICVERSE_ADMOB_ANDROID_POST_MATCH`, `CRICVERSE_ADMOB_IOS_HOME` and `CRICVERSE_ADMOB_IOS_POST_MATCH`. Configure each ad unit with the public HTTPS `/v1/economy/ads/admob` callback and matching reward copy. Preserve the signed query at the proxy and redact callback query strings from access logs. Publish the UMP consent messages and use registered test devices for verification. The game requests non-personalized ads and exposes native ad privacy options in Settings. Web currently supports the Store and online stakes.

## Deployment and verification

Apply [the economy migration](../supabase/migrations/202612270001_economy.sql) before deploying the API. Checkout requires a native development or release build on iOS and Android. The Store and native ad placements activate when their provider settings are present.

In staging, test a purchase, delayed and duplicate webhooks, a refund, a skipped video, an earned video and recovery after reopening the app. Confirm both players see the same saved result and each wallet settles only once after reconnect. Before distribution, complete the account-deletion flow, app privacy and store disclosures, regional age ratings and the third-party artwork permissions documented in the art direction. [Apple account deletion](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion/) · [Google Play account deletion](https://support.google.com/googleplay/android-developer/answer/13327111) · [Art direction](ART_DIRECTION.md)
