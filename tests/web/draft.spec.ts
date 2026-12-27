import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { addPhoto, makeProfile, pickPlayer, testApi } from "./draft-helpers";
import type { Card, Command, Draft, MatchResult } from "../../apps/mobile/src/game-api";

const enabled = process.env.CRICVERSE_WEB_REAL === "1";

test("the lobby exposes four formats and marks future tabs", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  await page.route("**/v1/formats", (route) => route.fulfill({
    json: { formats: Object.fromEntries(["ipl", "test", "odi", "t20i"].map(
      (format) => [format, { modes: ["classic", "roles"], pools: 20 }],
    )) },
  }));
  const profile = { id: "profile", name: "Test cricketer", username: null, email: "test@example.test", avatar: null };
  await page.route("**/v1/accounts", (route) => route.fulfill({ json: { ...profile, token: "test" } }));
  await page.route("**/v1/guests/me", (route) => route.fulfill({ json: profile }));
  await page.route("**/v1/guests/wallet", (route) => route.fulfill({ json: { coins: 40, xp: 450 } }));
  await page.route("**/v1/drafts/current", (route) => route.fulfill({ json: { id: null } }));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "SOLO DRAFT" })).toBeVisible();
  const stadium = page.getByTestId("lobby-stadium-image");
  await expect(stadium.locator("img")).toHaveJSProperty("naturalWidth", page.viewportSize()!.width < 680 ? 1024 : 1774);
  await expect(page.getByTestId("stadium-shade").locator("svg")).toHaveAttribute("preserveAspectRatio", "none");
  await makeProfile(page);
  const profileCard = page.getByTestId("lobby-profile");
  await expect(profileCard).toContainText("LV. 2");
  await expect(profileCard.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "150");
  for (const format of ["TEST", "ODI", "T20", "IPL"]) {
    await expect(page.getByRole("button", { name: "Select " + format, exact: true })).toBeInViewport({ ratio: 0.99 });
  }
  await expect(page.getByRole("button", { name: "Store · Coming soon" })).toBeDisabled();
  await page.getByRole("button", { name: "Mode", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Game setup", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  const dock = page.getByTestId("lobby-navigation");
  const tabs = dock.getByRole("button");
  const homeTab = tabs.nth(2);
  await expect(tabs).toHaveCount(5);
  await expect(homeTab).toHaveAccessibleName("Home");
  await expect(homeTab).toBeEnabled();
  const widths = await tabs.evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().width));
  for (const width of widths) expect(width).toBeCloseTo(widths[0]!, 0);
  const playFace = dock.getByTestId("lobby-home-face");
  const [face, bar] = await Promise.all([playFace.boundingBox(), dock.getByTestId("lobby-nav-surface").boundingBox()]);
  expect(face!.y).toBeLessThan(bar!.y);
  await page.getByRole("button", { name: "Next mode" }).click();
  await expect(page.getByRole("heading", { name: "PRIVATE ROOM" })).toBeVisible();
  await page.getByRole("button", { name: "Next mode" }).click();
  await expect(page.getByRole("heading", { name: "ONLINE DRAFT" })).toBeVisible();
  await page.getByRole("button", { name: "SOLO DRAFT", exact: true }).click();
  await page.getByRole("button", { name: "Mode", exact: true }).click();
  await page.getByRole("button", { name: "Change format" }).click();
  for (const format of ["TEST", "ODI", "T20", "IPL"]) {
    const tile = page.getByRole("button", { name: format, exact: true });
    await expect(tile).toBeInViewport({ ratio: 0.99 });
    const art = tile.getByTestId(/^format-art-/);
    const svg = art.locator("svg");
    await expect(svg.locator("defs")).toBeAttached();
    await expect(svg).toHaveAttribute("height", "89");
    await expect(svg).toHaveAttribute("preserveAspectRatio", "xMaxYMid meet");
    const [card, image, copy, chevron] = await Promise.all([tile.boundingBox(), art.boundingBox(), tile.getByTestId("format-copy").boundingBox(),
      tile.getByTestId("format-chevron").boundingBox()]);
    expect(card!.height).toBeCloseTo(91, 0);
    expect(image!.height).toBeCloseTo(89, 0);
    expect(copy!.x + copy!.width).toBeLessThan(image!.x);
    expect(image!.x + image!.width).toBeLessThan(chevron!.x);
  }
  await page.getByRole("button", { name: "IPL", exact: true }).click();
  const roleBased = page.getByRole("button", { name: "Role-Based Draft", exact: true });
  await roleBased.click();
  await expect(roleBased.getByTestId("mode-selected").locator("svg")).toBeVisible();
  await expect(page.getByRole("button", { name: "Classic Draft", exact: true }).getByTestId("mode-selected")).toHaveCount(0);
  await expect(roleBased).not.toContainText("✓");
  await expect(page.getByRole("heading", { name: "Game setup" })).toBeVisible();
  await expect(page.getByTestId("setup-xi")).toHaveText("Test cricketer's XI");
  await expect(page.getByRole("button", { name: "Draft settings" })).toHaveCount(0);
  await page.getByRole("button", { name: "Change format" }).click();
  await page.getByRole("button", { name: "ODI", exact: true }).click();
  await expect(page.getByRole("button", { name: "Change format" })).toContainText("ODI");
  await expect(roleBased).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Local Two-Player" })).toHaveCount(0);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Select IPL", exact: true }).click();
  await expect(page.getByRole("button", { name: "Select IPL", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Mode", exact: true }).click();
  await expect(page.getByRole("button", { name: "Change format" })).toContainText("IPL");
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.setViewportSize({ width: 320, height: 640 });
  await page.reload();
  await expect(page.getByRole("button", { name: "Settings", exact: true })).toBeInViewport({ ratio: 0.99 });
  await expect(page.getByRole("button", { name: "Profile", exact: true })).toBeInViewport({ ratio: 0.99 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  expect(errors).toEqual([]);
});

async function setup(page: Page, format: string, ...choices: string[]) {
  await page.getByRole("button", { name: "Select " + format, exact: true }).click();
  if (choices.length) {
    await page.getByRole("button", { name: "Mode", exact: true }).click();
    for (const choice of choices) await page.getByRole("button", { name: choice, exact: true }).click();
    await page.getByRole("button", { name: "Close", exact: true }).click();
  }
  await page.getByRole("button", { name: "Play", exact: true }).click();
}

test("authoritative reels, filtering, profile inspection, power state, and resume", async ({ page }) => {
  test.skip(!enabled, "Requires running historical game API.");
  await page.goto("/");
  await makeProfile(page);
  await setup(page, "T20");
  const command = page.waitForResponse("**/v1/drafts/**/actions");
  await page.getByRole("button", { name: "Spin historical pool" }).click();
  const snapshot = await (await command).json();
  await expect(page.getByRole("heading", { name: "Select players" })).toBeVisible();
  await expect(page.getByTestId("draw-result").getByText(snapshot.pool.team, { exact: true }).first()).toBeVisible();
  const url = page.url();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Home", exact: true }).click();
  await page.getByRole("button", { name: "Resume last draft" }).click();
  await expect(page).toHaveURL(url);
  await page.getByRole("textbox", { name: "Search players" }).fill("ZZZZZZ");
  await expect(page.getByText("No players match these filters.")).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Select players" })).toBeHidden();

  await expect(page.getByTestId("draft-power-dock")).toHaveCount(0);
  await page.getByRole("button", { name: "View players", exact: true }).click();
  const powerDock = page.getByTestId("sheet-footer").getByTestId("draft-power-dock");
  await powerDock.getByRole("button", { name: "Reroll", exact: true }).click();
  await expect(powerDock.getByRole("button", { name: "Reroll", exact: true })).toBeDisabled();
  const firstAvailable = page.getByTestId("player-row").filter({ has: page.locator('[aria-label^="Draft "]:not([aria-disabled="true"])') }).first();
  await firstAvailable.getByRole("button", { name: /^Inspect stats for / }).click();
  await expect(page.getByText(/matches · /)).toBeVisible();
  const pick = page.getByRole("button", { name: /^Draft / }).first();
  const name = (await pick.getAttribute("aria-label"))!.slice("Draft ".length);
  await pick.click();
  await expect(page.getByRole("heading", { name }).first()).toBeHidden();
  await expect(page.getByTestId("local-formation").getByTestId("power-badge-reroll")).toBeVisible();
  await expect(page.getByTestId("local-formation").getByRole("button", { name: name + ", " })).toBeVisible();
});

test("the CPU result and profile persist when signing in on another device", async ({ page, browser, baseURL }) => {
  test.skip(!enabled, "Requires running historical game API.");
  test.setTimeout(110_000);
  await page.goto("/");
  const credentials = await makeProfile(page, "ODI player", true);
  await setup(page, "ODI", "Role-Based Draft");
  await expect(page.getByTestId("active-competitor").getByText("ODI player's XI")).toBeVisible();
  await expect(page.getByTestId("active-competitor").getByTestId("profile-photo")).toBeVisible();
  const draftURL = page.url();
  await expect(page.getByText("Opening batter · 1 pick")).toBeVisible();
  await page.getByRole("button", { name: "Spin historical pool" }).click();
  await page.getByRole("button", { name: "Reroll", exact: true }).click();
  await expect(page.getByRole("button", { name: "Reroll", exact: true })).toBeDisabled();
  await pickPlayer(page, false);
  for (let round = 2; round <= 10; round++) await pickPlayer(page);
  const draftId = new URL(draftURL).pathname.split("/").at(-1);
  const matchPath = "/v1/drafts/" + draftId + "/match";
  const [matchResponse] = await Promise.all([
    page.waitForResponse((response) => new URL(response.url()).pathname === matchPath),
    pickPlayer(page),
  ]);
  expect(matchResponse.ok()).toBe(true);
  const result: MatchResult = await matchResponse.json();
  const inningsCount = result.match.innings.length + 2 * result.match.super_overs.length;
  await expect(page.getByTestId("innings-scorecard")).toHaveCount(inningsCount, { timeout: 12_000 });
  await expect(page.getByRole("button", { name: /Rematch|View scorecard|View card/ })).toHaveCount(0);
  await expect(page.getByText(/^\+\d+ XP$/)).toBeVisible();
  await page.getByRole("button", { name: "Home", exact: true }).last().click();
  await expect(page.getByTestId("local-coins").filter({ visible: true })).toHaveText(/^[1-9]\d*$/);
  await page.reload();
  await expect(page.getByTestId("local-coins").filter({ visible: true })).toHaveText(/^[1-9]\d*$/);
  const balance = await page.getByTestId("local-coins").textContent();
  const other = await browser.newContext({ baseURL });
  try {
    const restored = await other.newPage();
    await restored.goto("/");
    await restored.getByRole("button", { name: "Already have an account? Sign in" }).click();
    await restored.getByRole("textbox", { name: "Email or username" }).fill(credentials.email.toUpperCase());
    await restored.getByLabel("Password", { exact: true }).fill(credentials.password);
    await restored.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(restored.getByTestId("local-coins")).toHaveText(balance!);
    await expect(restored.getByRole("button", { name: "Profile", exact: true }).getByTestId("profile-photo")).toBeVisible();
    await restored.goto(draftURL);
    await expect(restored.getByTestId("innings-scorecard")).toHaveCount(inningsCount);
    await restored.getByRole("button", { name: "Home", exact: true }).last().click();
    await restored.getByRole("button", { name: "Settings", exact: true }).click();
    await expect(restored.getByRole("button", { name: "Sign out", exact: true })).toHaveCount(0);
    await restored.getByRole("button", { name: "Close", exact: true }).click();
    await restored.getByRole("button", { name: "Profile", exact: true }).click();
    await expect(restored.getByTestId("power-quantity-reroll")).toHaveText("0");
    const token = await restored.evaluate(() =>
      JSON.parse(localStorage.getItem("cricverse-online-guest")!).state.guest.token);
    const inventory = await restored.request.get(testApi + "/v1/inventory", {
      headers: { Authorization: "Bearer " + token },
    });
    expect(inventory.ok()).toBe(true);
    const { can_grant: canGrant } = await inventory.json();
    await expect(restored.getByRole("button", { name: "Add 1 Reroll" })).toHaveCount(Number(canGrant));
    await restored.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(restored.getByRole("heading", { name: "Sign in to CRICVERSE" })).toBeVisible();
    await restored.getByRole("button", { name: "Close", exact: true }).click();
    await restored.getByRole("button", { name: "Open sign-in", exact: true }).click();
    await expect(restored.getByRole("heading", { name: "Sign in to CRICVERSE" })).toBeVisible();
    await restored.goto(draftURL);
    await expect(restored.getByText("Sign in to open this draft")).toBeVisible();
    await restored.goto("/");
    await restored.getByRole("button", { name: "Already have an account? Sign in" }).click();
    await restored.getByRole("textbox", { name: "Email or username" }).fill(credentials.email);
    await restored.getByLabel("Password", { exact: true }).fill(credentials.password);
    await restored.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(restored.getByTestId("local-coins")).toHaveText(balance!);
  } finally { await other.close(); }
});

test("Double Pick restores an unfinished selection and commits two players for one charge", async ({ page }, info) => {
  test.skip(!enabled || info.project.name !== "desktop", "Account draft integration runs once.");
  test.setTimeout(75_000);
  await page.goto("/");
  await makeProfile(page, "Double Pick player");
  await setup(page, "IPL");
  await page.getByRole("button", { name: "Spin historical pool" }).click();
  await page.getByRole("button", { name: "Double Pick", exact: true }).click();
  await expect(page.getByTestId("power-cue-double")).toBeVisible({ timeout: 12_000 });
  const selectable = page.getByTestId("player-row").getByRole("button", { name: /^Select / })
    .and(page.locator(':not([aria-disabled="true"])'));
  const firstName = await selectable.first().getAttribute("aria-label");
  expect(firstName).toBeTruthy();
  const recorded = page.waitForResponse("**/v1/drafts/**/actions");
  await selectable.first().click();
  const pending: Draft = await (await recorded).json();
  expect(pending.pick_intent).toBeTruthy();
  expect(pending.inventory?.double).toBe(1);
  await page.reload();
  await expect(page.getByRole("button", { name: "Draft selected · 1/2" })).toBeDisabled();
  await selectable.and(page.locator(`[aria-label]:not([aria-label=${JSON.stringify(firstName)}])`)).first().click();
  const confirmed = page.waitForResponse("**/v1/drafts/**/actions");
  await page.getByRole("button", { name: "Draft selected · 2/2" }).click();
  const settled: Draft = await (await confirmed).json();
  expect(settled.inventory?.double).toBe(0);
  expect(settled.squads[0]).toHaveLength(2);
  expect(settled.squads[0].map((card) => card.powers_used)).toEqual([["double"], ["double"]]);
});

test("a profile can be renamed and its photo survives a reload", async ({ page }) => {
  test.skip(!enabled, "Requires the migrated PostgreSQL profile API.");
  await page.goto("/");
  const credentials = await makeProfile(page, "Original name");
  await page.getByRole("button", { name: "Profile", exact: true }).click();
  await page.getByRole("textbox", { name: "Display name" }).fill("Updated name");
  await addPhoto(page);
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Updated name", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText("Updated name", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Profile", exact: true }).click();
  await expect(page.getByRole("button", { name: "Change photo" })).toBeVisible();
  const savedCredential = await page.evaluate(() => JSON.parse(localStorage.getItem("cricverse-online-guest")!).state.guest);
  expect(Object.keys(savedCredential).sort()).toEqual(["id", "token"]);
  await page.getByRole("button", { name: "Remove photo" }).click();
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("heading", { name: "Profile" })).toBeHidden();
  await page.reload();
  await page.getByRole("button", { name: "Profile", exact: true }).click();
  await expect(page.getByRole("button", { name: "Add a photo" })).toBeVisible();
  await page.getByRole("button", { name: "Change email" }).click();
  const newEmail = "new-" + credentials.email;
  await page.getByRole("textbox", { name: "Email address" }).fill(newEmail);
  await page.getByLabel("Current password", { exact: true }).fill(credentials.password);
  await page.getByRole("button", { name: "Save email" }).click();
  await expect(page.getByText(newEmail, { exact: true })).toBeVisible();
});

test("the player sheet can swap from the current pool and draft a gold prime profile", async ({ page, request }, info) => {
  test.skip(!enabled || info.project.name !== "desktop", "Historical power integration runs once.");
  test.setTimeout(60_000);
  const api = testApi + "/v1/drafts";
  let draft: Draft = await (await request.post(api, { data: { format: "ipl", mode: "classic", opponent: "local" } })).json();
  const endpoint = api + "/" + draft.id;
  async function act(command: Command) {
    const response = await request.post(endpoint + "/actions", { data: { ...command, revision: draft.revision } });
    expect(response.ok()).toBe(true);
    draft = await response.json();
  }
  let swapIndex: number | undefined;
  let candidate: Card | undefined;
  for (let turn = 0; turn < 12; turn++) {
    await act({ action: "spin" });
    const primes = draft.offer.filter((card) => card.prime_preview);
    const squad = draft.squads[draft.turn];
    if (primes.length >= 2 && squad.length) {
      for (const [index, player] of squad.entries()) {
        if (player.team === draft.pool?.team && player.period === draft.pool.period) continue;
        const swaps: Card[] = await (await request.get(endpoint + "/swap/" + index)).json();
        candidate = swaps.find((card) => card.primary_role === player.primary_role && card.can_bowl === player.can_bowl);
        if (candidate) { swapIndex = index; break; }
      }
    }
    if (candidate) break;
    await act({ action: "pick", ids: [draft.offer.find((card) => !card.unavailable_reason)!.id] });
  }
  expect(candidate).toBeDefined();
  const outgoing = draft.squads[draft.turn][swapIndex!];
  const pool = draft.pool;
  await page.goto("/draft/" + draft.id);
  await page.getByRole("button", { name: "Player Swap", exact: true }).click();
  const swap = page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: "Player Swap" }) });
  const playerNames: Record<string, string> = require("../../apps/mobile/assets/player-names.json");
  const outgoingButton = swap.getByRole("button", { name: playerNames[outgoing.id] ?? outgoing.name, exact: true });
  await expect(outgoingButton.getByTestId(/^player-kit-(image|fallback)$/)).toBeVisible();
  await expect(outgoingButton.getByTestId(/^player-head(shot|-fallback)$/)).toBeVisible();
  await outgoingButton.click();
  await expect(swap.getByTestId("swap-outgoing")).toContainText(playerNames[outgoing.id] ?? outgoing.name);
  const incomingButton = swap.getByRole("button", { name: "Swap in " + (playerNames[candidate!.id] ?? candidate!.name), exact: true });
  await expect(incomingButton.getByTestId(/^player-kit-(image|fallback)$/)).toBeVisible({ timeout: 15_000 });
  const changed = page.waitForResponse(endpoint + "/actions");
  await incomingButton.click();
  const swapped: Draft = await (await changed).json();
  expect(swapped.pool).toEqual(pool);
  expect(swapped.turn).toBe(draft.turn);
  expect(swapped.squads[swapped.turn][swapIndex!].id).toBe(candidate!.id);
  expect(swapped.squads[swapped.turn][swapIndex!].powers_used).toContain("swap");
  const placement = candidate!.primary_role === "bowler" ? "bowlers" :
    candidate!.primary_role === "all_rounder" ? "all-rounders" : "batters";
  await expect(page.getByTestId("local-formation").getByTestId("formation-" + placement).getByTestId("power-badge-swap")).toHaveCount(1);
  await page.getByRole("button", { name: "Prime Time", exact: true }).click();
  const prime = swapped.offer.find((card) => card.prime_preview);
  expect(prime).toBeDefined();
  const name = playerNames[prime!.id] ?? prime!.name;
  const row = page.getByTestId("player-row").filter({ has: page.getByRole("button", { name: "Draft " + name, exact: true }) });
  await page.getByRole("textbox", { name: "Search players" }).fill(name);
  await expect(row.getByText(/· PRIME /)).toBeVisible();
  await row.getByRole("button", { name: "Inspect stats for " + name, exact: true }).click();
  await expect(page.getByTestId("pick-review")).toBeVisible();
  await expect(page.getByText(/Prime Time preview · Pool period/)).toBeVisible();
  await page.getByRole("button", { name: "Full statistics" }).click();
  await expect(page.getByRole("heading", { name: /Batting|Bowling|Keeping/ }).first()).toBeVisible();
  const picked = page.waitForResponse(endpoint + "/actions");
  await page.getByRole("button", { name: "Draft " + name, exact: true }).click();
  const next: Draft = await (await picked).json();
  expect(next.squads[swapped.turn].at(-1)).toMatchObject({
    id: prime!.id, prime: true, stats: prime!.prime_preview!.stats, kit_team: prime!.prime_preview!.kit_team, powers_used: ["prime"],
  });
  expect(next.powers[swapped.turn]).not.toContain("prime");
  await expect(page.getByTestId("draft-ground").getByTestId("power-badge-prime")).toBeVisible();
});
