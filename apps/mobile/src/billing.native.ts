import Constants, { ExecutionEnvironment } from "expo-constants";
import { Platform } from "react-native";
import Purchases, { PRODUCT_CATEGORY } from "react-native-purchases";

type Checkout = { price: string; buy: () => Promise<boolean> };
const key = Platform.OS === "ios" ? process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY : process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY;
export const billingAvailable = Boolean(key) && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;

export async function listCheckouts(account: string, ids: string[]): Promise<Record<string, Checkout>> {
  if (!key || !billingAvailable) return {};
  if (!await Purchases.isConfigured()) Purchases.configure({ apiKey: key, appUserID: account });
  if (await Purchases.getAppUserID() !== account) await Purchases.logIn(account);
  const products = await Purchases.getProducts(ids, PRODUCT_CATEGORY.NON_SUBSCRIPTION);
  return Object.fromEntries(products.map((product) => [product.identifier, { price: product.priceString, async buy() {
    if (await Purchases.getAppUserID() !== account) throw new Error("Open the store again for this account.");
    try {
      await Purchases.purchaseStoreProduct(product);
      return true;
    } catch (error) {
      if (typeof error === "object" && error !== null && "userCancelled" in error && error.userCancelled) return false;
      throw error;
    }
  } }]));
}
