import { devices, expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { makeProfile, pickPlayer, testApi as root } from "./draft-helpers";

const enabled = process.env.CRICVERSE_WEB_REAL === "1";
type Snapshot = {
  id: string; version: number; seat: number; draft: {
    id: string; deadline: number; round: number; seat_revision: number; offer: { id: string }[]; squads: [{ id: string }[], { id: string }[]];
  };
  result: { id: string; match: unknown; scorecards: unknown };
};

async function token(page: Page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem("cricverse-online-guest") ?? "{}").state.guest.token as string);
}

async function snapshot(page: Page) {
  const response = await page.request.get(root + "/v1/rooms/" + page.url().split("/").at(-1), {
    headers: { Authorization: "Bearer " + await token(page) },
  });
  expect(response.ok()).toBeTruthy();
  return await response.json() as Snapshot;
}

for (const format of ["IPL", "T20"] as const) test(`${format} accounts draft, reconnect and share the same scorecard`, async ({ browser, baseURL }, info) => {
  test.skip(!enabled || info.project.name !== "desktop", "Full two-context integration runs once.");
  test.setTimeout(220_000);
  const a = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
  const phone = browser.browserType().name() === "webkit" ? devices["iPhone 15"] : devices["Pixel 7"];
  const b = await browser.newContext({ baseURL, ...phone });
  const evidence = process.env.CRICVERSE_EVIDENCE_DIR;
  try {
    const [host, guest] = await Promise.all([a.newPage(), b.newPage()]);
    for (const [page, alias] of [[host, "Pavilion XI"], [guest, "Boundary XI"]] as const) {
      await page.goto("/");
      await makeProfile(page, alias, true);
      await page.getByRole("button", { name: "Select " + format, exact: true }).click();
      await page.getByRole("button", { name: "Friends", exact: true }).click();
    }
    await host.getByRole("button", { name: "Create private room" }).click();
    const code = await host.getByTestId("room-code").textContent();
    await expect(host.getByTestId("room-rival-seat")).toContainText("Waiting for a rival");
    await guest.getByRole("textbox", { name: "Room code" }).fill(code!);
    await guest.getByRole("button", { name: "Join room", exact: true }).click();
    await expect(host.getByRole("heading", { name: "MATCH FOUND" })).toBeVisible();
    await expect(guest.getByRole("heading", { name: "MATCH FOUND" })).toBeVisible();
    const guestRoom = guest.url();
    await expect(host.getByTestId("room-join-sparkles")).toHaveCount(1);
    for (const page of [host, guest]) {
      const stadium = page.getByTestId("room-stadium");
      await expect(stadium.locator("img")).toHaveJSProperty("naturalWidth", 1774);
      const image = (await stadium.boundingBox())!;
      const hero = (await page.getByTestId("room-hero").boundingBox())!;
      expect(Math.abs(image.width - hero.width)).toBeLessThanOrEqual(2);
      expect(Math.abs(image.height - hero.height)).toBeLessThanOrEqual(2);
    }
    await guest.goto("about:blank");
    const rivalSeat = host.getByTestId("room-rival-seat");
    await expect(rivalSeat.getByText("Reconnecting", { exact: true })).toBeVisible({ timeout: 17_000 });
    await expect(host.getByText("The server clock continues", { exact: false })).toHaveCount(0);
    await guest.goto(guestRoom);
    await expect(rivalSeat.getByText("Reconnecting", { exact: true })).toHaveCount(0, { timeout: 12_000 });
    if (evidence) {
      await mkdir(evidence, { recursive: true });
      await guest.screenshot({ path: join(evidence, "private-room.png"), scale: "css" });
    }
    await expect(host.getByTestId("profile-photo").filter({ visible: true })).toHaveCount(2);
    await expect(guest.getByTestId("profile-photo").filter({ visible: true })).toHaveCount(2);
    await Promise.all([host, guest].map((page) => page.getByRole("button", { name: "Ready", exact: true }).click()));
    await host.getByRole("button", { name: "Start draft" }).click();
    await expect(host.getByTestId("local-formation")).toHaveAttribute("aria-label", "Bottom roster, Pavilion XI");
    await expect(guest.getByTestId("local-formation")).toHaveAttribute("aria-label", "Bottom roster, Boundary XI");
    await expect(guest.getByTestId("rival-formation")).toHaveAttribute("aria-label", "Top roster, Pavilion XI");
    await expect(host.getByTestId("profile-photo").filter({ visible: true })).toHaveCount(2);
    await expect(guest.getByTestId("profile-photo").filter({ visible: true })).toHaveCount(2);
    await expect(guest.getByTestId("draft-ground").getByTestId(/^jersey-/)).toHaveCount(22);
    const first = await snapshot(host);
    const response = await requestAction(guest, first, { kind: "draft", command: { action: "spin" } });
    expect(response.status()).toBe(409);
    const outsider = await browser.newContext();
    try {
      const stranger = await (await outsider.request.post(root + "/v1/accounts", { data: {
        name: "Third XI", username: "third_" + randomUUID().slice(0, 8), password: "Local-test-password",
      } })).json();
      const denied = await outsider.request.get(root + "/v1/rooms/" + first.id, { headers: { Authorization: "Bearer " + stranger.token } });
      expect(denied.status()).toBe(404);
    } finally { await outsider.close(); }
    const reveals = [[host, "draw-result", "Your spin "], [guest, "opponent-reels", "Opponent spin "]] as const;
    await Promise.all(reveals.map(([page, id, label]) => page.evaluate(([testId, prefix]) => {
      const reel = document.querySelector(`[data-testid="${testId}"]`)!;
      const observer = new MutationObserver(() => {
        const status = reel.getAttribute("aria-label") ?? "";
        if (status.endsWith("reels spinning")) reel.setAttribute("data-observed-spin", "true");
        if (status.startsWith(prefix)) {
          reel.setAttribute("data-observed-reveal", String(Date.now()));
          reel.setAttribute("data-observed-shines", String(reel.querySelectorAll('[data-testid="reel-shine"]').length));
          observer.disconnect();
        }
      });
      observer.observe(reel, { attributes: true, attributeFilter: ["aria-label"] });
    }, [id, label] as const)));
    await host.getByRole("button", { name: "Spin historical pool" }).click();
    const [ownReveal, rivalReveal] = await Promise.all(reveals.map(async ([page, id, prefix]) => {
      const reel = page.getByTestId(id);
      await expect(reel).toHaveAttribute("data-observed-reveal", /^\d+$/, { timeout: 12_000 });
      return {
        at: Number(await reel.getAttribute("data-observed-reveal")),
        pool: (await reel.getAttribute("aria-label"))!.slice(prefix.length),
        spun: await reel.getAttribute("data-observed-spin") === "true",
      };
    }));
    expect(ownReveal.pool).toBe(rivalReveal.pool);
    expect(ownReveal.spun).toBe(true);
    await expect(host.getByTestId("draw-result")).toHaveAttribute("data-observed-shines", "2");
    await expect(guest.getByTestId("opponent-reels")).toHaveAttribute("data-observed-shines", "0");
    expect(rivalReveal.at - ownReveal.at).toBeGreaterThan(-550);
    if (browser.browserType().name() === "chromium" || rivalReveal.spun) {
      expect(rivalReveal.spun).toBe(true);
      expect(rivalReveal.at - ownReveal.at).toBeLessThan(550);
    }
    await expect(host.getByRole("heading", { name: "Select players" })).toBeVisible();
    expect((await snapshot(guest)).draft.offer).toHaveLength(0);
    await host.getByRole("button", { name: "Close", exact: true }).click();
    const atDraw = await snapshot(host);
    const reroll = { kind: "draft", command: { action: "reroll", round: atDraw.draft.round,
      seat_revision: atDraw.draft.seat_revision }, action_id: randomUUID() };
    const receipt = await requestAction(host, atDraw, reroll);
    expect(receipt.ok()).toBeTruthy();
    const retry = await requestAction(host, atDraw, reroll);
    expect(await retry.json()).toEqual(await receipt.json());
    const conflict = await requestAction(host, atDraw, { ...reroll, command: { action: "spin" } });
    expect(conflict.status()).toBe(409);
    await expect(guest.getByTestId("opponent-reels")).toHaveAttribute("aria-label", /^Opponent spin /);
    await pickPlayer(host, false);
    await expect(host.getByTestId("round-waiting")).toBeVisible();
    if (format === "T20") {
      const localKit = host.getByTestId("local-formation").getByTestId("player-kit-image").locator("img");
      const rivalKit = guest.getByTestId("rival-formation").getByTestId("player-kit-image").locator("img");
      await expect(localKit).toHaveAttribute("src", /-limited/);
      await expect(rivalKit).toHaveAttribute("src", (await localKit.getAttribute("src"))!);
    }
    if (evidence) await host.screenshot({ path: join(evidence, "draft-waiting.png"), scale: "css" });
    await guest.getByRole("button", { name: "Spin historical pool" }).click();
    await expect(guest.getByRole("heading", { name: "Select players" })).toBeVisible();
    await expect(host.getByTestId("local-formation").getByTestId("power-badge-reroll")).toBeVisible();
    await expect(guest.getByTestId("rival-formation").getByTestId("power-badge-reroll")).toBeVisible();
    const beforeRefresh = await snapshot(guest);
    await guest.reload();
    await expect(guest.getByRole("heading", { name: "Select players" })).toBeVisible();
    await guest.getByRole("button", { name: "Close", exact: true }).click();
    await expect(guest.getByTestId("profile-photo").filter({ visible: true })).toHaveCount(2);
    await expect(guest.getByTestId("rival-formation").getByTestId("power-badge-reroll")).toBeVisible();
    const resumed = await snapshot(guest);
    expect(resumed.draft.deadline).toBe(beforeRefresh.draft.deadline);
    expect(resumed.draft.squads).toEqual(beforeRefresh.draft.squads);
    await guest.getByRole("button", { name: "View players" }).click();
    await pickPlayer(guest, false);
    for (let round = 2; round <= 11; round++) {
      await Promise.all([host, guest].map((page) => page.getByRole("button", { name: "Spin historical pool" }).click()));
      await Promise.all([host, guest].map((page) => expect(page.getByRole("heading", { name: "Select players" })).toBeVisible()));
      await pickPlayer(host, false);
      await expect(host.getByTestId("round-waiting")).toBeVisible();
      if (round === 11) await a.setOffline(true);
      await pickPlayer(guest, false);
    }
    await expect(guest.getByTestId("match-margin")).toBeVisible({ timeout: 12_000 });
    const completed = await snapshot(guest);
    expect(completed.draft.squads.map((side) => side.length)).toEqual([11, 11]);
    expect(new Set(completed.draft.squads.flat().map((card) => card.id)).size).toBe(22);
    await a.setOffline(false);
    await host.reload();
    await expect(host.getByTestId("match-margin")).toBeVisible();
    await expect(guest.getByTestId("match-margin")).toHaveText((await host.getByTestId("match-margin").textContent())!);
    for (const [page, own, rival, imageWidth] of [[host, "Pavilion XI", "Boundary XI", 1774],
      [guest, "Boundary XI", "Pavilion XI", 1024]] as const) {
      await expect(page.getByTestId("result-local")).toContainText(own);
      await expect(page.getByTestId("result-rival")).toContainText(rival);
      await expect(page.getByTestId("result-hero").getByTestId("profile-photo")).toHaveCount(2);
      const artwork = page.getByTestId("result-stadium");
      await expect(artwork.locator("img")).toHaveJSProperty("naturalWidth", imageWidth);
      const image = (await artwork.boundingBox())!;
      const hero = (await page.getByTestId("result-hero").boundingBox())!;
      expect(image.width).toBeCloseTo(hero.width, 0);
      expect(image.height).toBeCloseTo(hero.height, 0);
      expect(image.x).toBeCloseTo(hero.x, 0);
    }
    const [finalA, finalB] = await Promise.all([snapshot(host), snapshot(guest)]);
    expect(finalA.result).toEqual(finalB.result);
    if (evidence) {
      await mkdir(evidence, { recursive: true });
      await guest.screenshot({ path: join(evidence, "multiplayer-result.png"), scale: "css" });
    }
    const savedWallet = await wallet(guest);
    expect(savedWallet.coins).toBe(0);
    expect(savedWallet.xp).toBeGreaterThan(0);
    await guest.reload();
    await expect(guest.getByTestId("match-margin")).toBeVisible();
    expect(await wallet(guest)).toEqual(savedWallet);
    await expect(host.getByTestId("match-scorecards")).toBeVisible();
    await expect(guest.getByTestId("match-scorecards")).toHaveText((await host.getByTestId("match-scorecards").textContent())!);
    if (format === "T20") {
      const roster = guest.getByRole("heading", { name: "Drafted XIs" }).locator("..");
      await expect(roster.getByTestId("player-kit-image").locator("img[src*='-limited']")).toHaveCount(11);
    }
  } finally { await Promise.all([a.close(), b.close()]); }
});

test("public queue waits for compatible humans and supports cancellation", async ({ browser, baseURL }, info) => {
  test.skip(!enabled || info.project.name !== "desktop", "Queue integration runs once.");
  test.setTimeout(45_000);
  const contexts = await Promise.all([0, 1, 2].map(() => browser.newContext({ baseURL })));
  try {
    const [first, different, second] = await Promise.all(contexts.map((context) => context.newPage())) as [Page, Page, Page];
    for (const [page, format] of [[first, "T20"], [different, "TEST"], [second, "T20"]] as const) {
      await page.goto("/");
      await makeProfile(page, format + " fan");
      await page.getByRole("button", { name: "Select " + format, exact: true }).click();
      await page.getByRole("button", { name: "Mode", exact: true }).click();
      await page.getByRole("button", { name: "Online matchmaking", exact: true }).click();
      await page.getByRole("button", { name: "Find a match" }).click();
      await expect(page.getByRole("heading", { name: page === second ? "MATCH FOUND" : "Finding a rival" })).toBeVisible();
    }
    await expect(first.getByRole("heading", { name: "MATCH FOUND" })).toBeVisible();
    expect(first.url()).toEqual(second.url());
    await expect(different.getByRole("heading", { name: "Finding a rival" })).toBeVisible();
    await different.getByRole("button", { name: "Cancel matchmaking" }).click();
    await expect(different.getByRole("button", { name: "Play", exact: true })).toBeEnabled();
  } finally { await Promise.all(contexts.map((context) => context.close())); }
});

test("the Store shows the starter bundle and earned-only room entries", async ({ page }) => {
  test.skip(!enabled, "Economy screens use the real API.");
  await page.goto("/");
  await makeProfile(page, "Economy XI");
  await page.getByRole("button", { name: "Store", exact: true }).click();
  await expect(page.getByText("Starter bundle", { exact: true })).toBeVisible();
  await expect(page.getByText("2× Reroll · 2× Double Pick · 2× Prime Time · 2× Player Swap")).toBeVisible();
  await expect(page.getByRole("button", { name: "Exchange 150 Shop Coins for Reroll" })).toBeDisabled();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Friends", exact: true }).click();
  await page.getByRole("button", { name: "Stake 500 Match Coins", exact: true }).click();
  await expect(page.getByText(/Winner receives 1,000/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Create private room" })).toBeDisabled();
  await page.getByRole("button", { name: "Free match", exact: true }).click();
  await expect(page.getByRole("button", { name: "Create private room" })).toBeEnabled();
});

async function requestAction(page: Page, room: Snapshot, body: object) {
  return page.request.post(root + "/v1/rooms/" + room.id + "/actions", {
    headers: { Authorization: "Bearer " + await token(page) },
    data: { version: room.version, action_id: randomUUID(), ...body },
  });
}

async function wallet(page: Page) {
  return (await page.request.get(root + "/v1/guests/wallet", {
    headers: { Authorization: "Bearer " + await token(page) },
  })).json() as Promise<{ coins: number; xp: number; shop_coins: number }>;
}

test("private room exits, reconnect and explicit surrender", async ({ browser, baseURL }, info) => {
  test.skip(!enabled || info.project.name !== "desktop", "Two-context integration runs once.");
  test.setTimeout(115_000);
  const contexts = await Promise.all([
    browser.newContext({ baseURL }),
    browser.newContext({ baseURL, ...devices["Pixel 7"] }),
  ]);
  try {
    const [host, rival] = await Promise.all(contexts.map((context) => context.newPage())) as [Page, Page];
    const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
    const friends = (page: Page) => button(page, "Friends").click();
    const joinRoom = async (code: string) => {
      await friends(rival);
      await rival.getByRole("textbox", { name: "Room code" }).fill(code);
      await button(rival, "Join room").click();
    };
    const resume = async (page: Page) => {
      await friends(page);
      await button(page, "Resume room").click();
    };
    const confirm = async (page: Page, label: string) => {
      await button(page, label).click();
      await button(page, "Confirm " + label.toLowerCase()).click();
    };
    await Promise.all([host, rival].map(async (page, index) => {
      await page.goto("/");
      await makeProfile(page, index ? "Visiting XI" : "Home XI");
    }));
    await friends(host);
    await button(host, "Create private room").click();
    const code = (await host.getByTestId("room-code").textContent())!;
    await expect(host.getByText(/^Expires /)).toBeVisible();
    await button(host, "Home").first().click();
    await resume(host);
    await expect(host.getByTestId("room-code")).toHaveText(code);
    await joinRoom(code);
    await button(rival, "Ready").click();
    await expect(button(rival, "Unready")).toBeVisible();
    await confirm(rival, "Leave room");
    await expect(rival.getByText("You left the room.")).toBeVisible();
    await expect(host.getByTestId("room-rival-seat")).toContainText("Waiting for a rival");
    await joinRoom(code);
    await expect(button(rival, "Ready")).toBeEnabled();
    await confirm(host, "Close room");
    await expect(rival.getByTestId("notice-toast").getByRole("status")).toHaveText("The host closed this room.");
    await expect(rival).toHaveURL("/");
    await friends(rival);
    await expect(button(rival, "Resume room")).toHaveCount(0);
    await rival.getByRole("textbox", { name: "Room code" }).fill(code);
    await button(rival, "Join room").click();
    await expect(rival.getByText("This room is closed or has ended")).toBeVisible();
    await button(rival, "Close").click();

    await friends(host);
    await button(host, "Create private room").click();
    await joinRoom((await host.getByTestId("room-code").textContent())!);
    await Promise.all([host, rival].map((page) => button(page, "Ready").click()));
    await expect(button(host, "Start draft")).toBeEnabled();
    await button(rival, "Home").first().click();
    await expect(host.getByTestId("room-rival-seat")).toContainText("Reconnecting", { timeout: 17_000 });
    await expect(button(host, "Start draft")).toBeDisabled();
    const start = await requestAction(host, await snapshot(host), { kind: "start" });
    expect(start.status()).toBe(409);
    await resume(rival);
    await button(host, "Start draft").click();
    await expect(host.getByTestId("local-formation")).toHaveAttribute("aria-label", "Bottom roster, Home XI");
    await expect(rival.getByTestId("rival-formation")).toHaveAttribute("aria-label", "Top roster, Home XI");
    const spin = host.getByTestId("draft-spin");
    await expect(spin).toContainText("SPIN THE REELS");
    await button(host, "Spin historical pool").click();
    await expect(spin).toContainText("REELS IN MOTION");
    await expect(spin).toBeDisabled();
    const evidence = process.env.CRICVERSE_EVIDENCE_DIR;
    if (evidence) {
      await mkdir(evidence, { recursive: true });
      await spin.screenshot({ path: join(evidence, "draft-spin.png"), scale: "css", animations: "allow" });
    }
    await expect(host.getByRole("heading", { name: "Select players" })).toBeVisible({ timeout: 15_000 });
    await button(host, "Close").click();
    await button(rival, "Home").click();
    await expect(host.getByTestId("rival-competitor")).toContainText("Reconnecting", { timeout: 17_000 });
    expect((await snapshot(host)).result).toBeNull();
    expect(await wallet(host)).toEqual({ coins: 0, xp: 0, shop_coins: 0 });
    await resume(rival);
    await expect(rival.getByTestId("local-formation")).toHaveAttribute("aria-label", "Bottom roster, Visiting XI");
    await confirm(rival, "Surrender");
    await expect(host.getByTestId("surrender-result")).toContainText("You won by surrender");
    await expect(rival.getByTestId("surrender-result")).toContainText("You surrendered");
    await expect(rival.getByTestId("surrender-result")).toContainText("+0 Match Coins · +0 XP");
    expect(await wallet(host)).toEqual({ coins: 0, xp: 120, shop_coins: 0 });
    expect(await wallet(rival)).toEqual({ coins: 0, xp: 0, shop_coins: 0 });
    await host.reload();
    await expect(host.getByTestId("surrender-result")).toContainText("You won by surrender");
    expect(await wallet(host)).toEqual({ coins: 0, xp: 120, shop_coins: 0 });
  } finally { await Promise.all(contexts.map((context) => context.close())); }
});

test("leaving a CPU draft removes Resume draft and pays no rewards", async ({ page }) => {
  test.skip(!enabled, "CPU draft uses the real API.");
  await page.goto("/");
  await makeProfile(page);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  const leave = page.getByRole("button", { name: "Leave draft", exact: true });
  await leave.click();
  await expect(page.getByText("This draft will end. You’ll earn no XP or coins.")).toBeVisible();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Draft Arena" })).toBeVisible();
  await leave.click();
  await page.getByRole("button", { name: "Confirm leave draft", exact: true }).click();
  const toast = page.getByTestId("notice-toast");
  await expect(toast.getByRole("status")).toHaveText("You left the draft. No XP or coins earned.");
  await expect(page.getByRole("button", { name: "Resume last draft" })).toHaveCount(0);
  expect(await wallet(page)).toEqual({ coins: 0, xp: 0, shop_coins: 0 });
  await expect(toast).toHaveCount(0, { timeout: 6000 });
  await page.reload();
  await expect(page.getByRole("button", { name: "Resume last draft" })).toHaveCount(0);
});
