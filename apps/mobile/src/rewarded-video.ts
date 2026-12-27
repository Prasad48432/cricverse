import type { AdPlatform } from "./online";

export const rewardedPlatform: AdPlatform | null = null;
export async function prepareRewardedVideo() { return false; }
export async function adPrivacyOptions() { return false; }
export async function showRewardedVideo(_unit: string, _claim: string): Promise<boolean> {
  return false;
}
