import Constants, { ExecutionEnvironment } from "expo-constants";
import { Platform } from "react-native";

import type { AdPlatform } from "./online";

export const rewardedPlatform: AdPlatform | null =
  Constants.executionEnvironment !== ExecutionEnvironment.StoreClient && (Platform.OS === "ios" || Platform.OS === "android") ?
    Platform.OS : null;

let consentRequested = false;
export async function prepareRewardedVideo() {
  if (!rewardedPlatform) return false;
  const sdk = await import("react-native-google-mobile-ads");
  if (!consentRequested) {
    await sdk.AdsConsent.gatherConsent();
    consentRequested = true;
  }
  if (!(await sdk.AdsConsent.getConsentInfo()).canRequestAds) return false;
  await sdk.default().initialize();
  return true;
}

export async function adPrivacyOptions() {
  if (!rewardedPlatform) return false;
  const { AdsConsent, AdsConsentPrivacyOptionsRequirementStatus } = await import("react-native-google-mobile-ads");
  if ((await AdsConsent.requestInfoUpdate()).privacyOptionsRequirementStatus !== AdsConsentPrivacyOptionsRequirementStatus.REQUIRED) {
    return false;
  }
  await AdsConsent.showPrivacyOptionsForm();
  return true;
}

export async function showRewardedVideo(unit: string, claim: string): Promise<boolean> {
  const { AdEventType, RewardedAd, RewardedAdEventType } = await import("react-native-google-mobile-ads");
  const ad = RewardedAd.createForAdRequest(unit, {
    requestNonPersonalizedAdsOnly: true,
    serverSideVerificationOptions: { userId: claim, customData: claim },
  });
  return new Promise((resolve, reject) => {
    let earned = false;
    let timer: ReturnType<typeof setTimeout>;
    let dismissed: ReturnType<typeof setTimeout> | undefined;
    function finish(error?: Error) {
      clearTimeout(timer);
      clearTimeout(dismissed);
      for (const unsubscribe of subscriptions) unsubscribe();
      if (error) reject(error);
      else resolve(earned);
    }
    const unavailable = () => finish(new Error("Rewarded video is unavailable. Try again later."));
    const subscriptions = [
      ad.addAdEventListener(RewardedAdEventType.LOADED, () => {
        clearTimeout(timer);
        timer = setTimeout(unavailable, 180_000);
        void ad.show().catch(unavailable);
      }),
      ad.addAdEventListener(RewardedAdEventType.EARNED_REWARD, () => { earned = true; }),
      ad.addAdEventListener(AdEventType.CLOSED, () => { dismissed = setTimeout(finish, 400); }),
      ad.addAdEventListener(AdEventType.ERROR, unavailable),
    ];
    timer = setTimeout(unavailable, 18_000);
    ad.load();
  });
}
