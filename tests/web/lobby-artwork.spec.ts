import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const formats = ["TEST", "ODI", "T20", "IPL"] as const;
const modes = [
  { title: "SOLO DRAFT", prefix: "solo", files: ["test", "t20", "odi", "ipl"] },
  { title: "PRIVATE ROOM", prefix: "private", files: ["test", "odi", "t20", "ipl"] },
  { title: "ONLINE DRAFT", prefix: "online", files: ["test", "odi", "t20", "ipl"] },
] as const;

async function openLobby(page: Page) {
  await page.route("**/v1/formats", (route) => route.fulfill({
    json: { formats: Object.fromEntries(["ipl", "test", "odi", "t20i"].map(
      (format) => [format, { modes: ["classic", "roles"], pools: 20 }],
    )) },
  }));
  await page.goto("/");
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByRole("button", { name: "Select IPL", exact: true })).toBeEnabled();
}

test("all twelve portraits share the same frame and mode controls", async ({ page }) => {
  await openLobby(page);
  const hero = page.getByTestId("lobby-hero");
  const frame = page.getByTestId("lobby-character-artwork");
  const photo = frame.locator("img");
  const previous = hero.getByRole("button", { name: "Previous mode" });
  const next = hero.getByRole("button", { name: "Next mode" });
  const [left, right, heroBounds] = await Promise.all([previous.boundingBox(), next.boundingBox(), hero.boundingBox()]);
  expect(left).not.toBeNull();
  expect(right).not.toBeNull();
  expect(heroBounds).not.toBeNull();
  expect(left!.width).toBeGreaterThanOrEqual(44);
  expect(left!.height).toBeGreaterThanOrEqual(44);
  expect(left!.y).toBe(right!.y);
  expect(left!.width).toBe(right!.width);
  expect(left!.height).toBe(right!.height);
  expect(left!.x - heroBounds!.x).toBeCloseTo(heroBounds!.x + heroBounds!.width - right!.x - right!.width, 1);
  const leftIcon = previous.locator("svg").last();
  const rightIcon = next.locator("svg").last();
  await expect(leftIcon).toHaveAttribute("width", "23");
  await expect(rightIcon).toHaveAttribute("width", "23");
  await expect(leftIcon.locator("path")).toHaveCount(1);
  await expect(rightIcon.locator("path")).toHaveCount(1);

  await expect(photo).toHaveJSProperty("naturalHeight", 1448);
  const frameLayout = () => frame.evaluate((node) => {
    const element = node as HTMLElement;
    return [element.offsetLeft, element.offsetTop, element.offsetWidth, element.offsetHeight];
  });
  const initialFrame = await frameLayout();
  for (const [modeIndex, mode] of modes.entries()) {
    if (modeIndex > 0) await next.click();
    await expect(hero.getByRole("heading", { name: mode.title })).toBeVisible();
    await expect(hero.getByRole("button", { name: mode.title, exact: true })).toHaveAttribute("aria-pressed", "true");
    for (const [formatIndex, format] of formats.entries()) {
      await page.getByRole("button", { name: "Select " + format, exact: true }).click();
      await expect(photo).toHaveAttribute("src", new RegExp(`lobby-${mode.prefix}-${mode.files[formatIndex]}\\.webp`));
      const onlineOdi = mode.prefix === "online" && format === "ODI";
      await expect(photo).toHaveJSProperty("naturalWidth", onlineOdi ? 1122 : 1086);
      await expect(photo).toHaveJSProperty("naturalHeight", onlineOdi ? 1402 : 1448);
      expect(await frameLayout()).toEqual(initialFrame);
    }
  }
  await previous.click();
  await expect(hero.getByRole("heading", { name: "PRIVATE ROOM" })).toBeVisible();
  await hero.getByRole("button", { name: "SOLO DRAFT", exact: true }).click();
  await expect(photo).toHaveAttribute("src", /lobby-solo-ipl/);
  await previous.click();
  await expect(photo).toHaveAttribute("src", /lobby-online-ipl/);
});

test("the current portrait stays painted while the replacement loads", async ({ page }) => {
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => { release = resolve; });
  await page.route(/lobby-solo-test\.webp/, async (route) => {
    await waiting;
    await route.continue();
  });
  try {
    await openLobby(page);
    const frame = page.getByTestId("lobby-character-artwork");
    const image = frame.locator("img");
    await expect(image).toHaveJSProperty("naturalWidth", 1086);
    await page.getByRole("button", { name: "Select TEST", exact: true }).click();
    await expect(image).toHaveAttribute("src", /lobby-solo-ipl/);
    await expect(frame).toHaveCSS("opacity", "1");
    release();
    await expect(image).toHaveAttribute("src", /lobby-solo-test/);
    await expect(frame).toHaveCSS("opacity", "1");

    await page.getByRole("button", { name: "Next mode" }).click();
    await page.getByRole("button", { name: "Select T20", exact: true }).click();
    await page.getByRole("button", { name: "Next mode" }).click();
    await page.getByRole("button", { name: "Select ODI", exact: true }).click();
    await expect(image).toHaveAttribute("src", /lobby-online-odi/);
    await expect(frame).toHaveCSS("opacity", "1");
  } finally {
    release();
  }
});

test("dust and feathered haze pause when a sheet obscures the lobby", async ({ page }) => {
  await openLobby(page);
  const dust = page.getByTestId("lobby-dust").locator(":scope > div");
  const haze = page.getByTestId("lobby-haze");
  const transform = () => haze.evaluate((node) => getComputedStyle(node).transform);
  await expect(dust).toHaveCount(20);
  await expect(haze.locator("radialGradient stop").last()).toHaveAttribute("stop-opacity", "0");
  await expect(haze.locator("ellipse")).toHaveCount(1);
  await expect(haze.locator("rect")).toHaveCount(0);
  const start = await transform();
  await expect.poll(transform).not.toBe(start);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  // Give the navigation and AppState effects a chance to pause before sampling.
  await page.waitForTimeout(140);
  const paused = await transform();
  await page.waitForTimeout(220);
  expect(await transform()).toBe(paused);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect.poll(transform).not.toBe(paused);
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForTimeout(140);
  const background = await transform();
  await page.waitForTimeout(220);
  expect(await transform()).toBe(background);
  await page.evaluate(() => {
    Reflect.deleteProperty(document, "visibilityState");
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(transform).not.toBe(background);
});
