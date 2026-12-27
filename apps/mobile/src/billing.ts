export type Checkout = { price: string; buy: () => Promise<boolean> };
const key = process.env.EXPO_PUBLIC_REVENUECAT_WEB_KEY;
export const billingAvailable = Boolean(key);

export async function listCheckouts(account: string, ids: string[]): Promise<Record<string, Checkout>> {
  if (!key) return {};
  const { Purchases, ErrorCode, PurchasesError } = await import("@revenuecat/purchases-js");
  const billing = Purchases.isConfigured() ? Purchases.getSharedInstance() : Purchases.configure({ apiKey: key, appUserId: account });
  if (billing.getAppUserId() !== account) await billing.changeUser(account);
  const offerings = await billing.getOfferings();
  return Object.fromEntries((offerings.current?.availablePackages ?? []).flatMap((item) => {
    const product = item.webBillingProduct;
    if (!ids.includes(product.identifier)) return [];
    return [[product.identifier, { price: product.price.formattedPrice, async buy() {
      if (billing.getAppUserId() !== account) throw new Error("Open the store again for this account.");
      try {
        await billing.purchase({ rcPackage: item });
        return true;
      } catch (error) {
        if (error instanceof PurchasesError && error.errorCode === ErrorCode.UserCancelledError) return false;
        throw error;
      }
    } }]];
  }));
}
