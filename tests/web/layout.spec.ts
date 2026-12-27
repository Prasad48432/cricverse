import { expect, test } from "@playwright/test";
import type { Locator } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { makeProfile, testApi } from "./draft-helpers";
import type { Card } from "../../apps/mobile/src/game-api";

const viewports = [
  { width: 360, height: 800 }, { width: 375, height: 667 }, { width: 390, height: 844 }, { width: 430, height: 932 },
  { width: 768, height: 1024 }, { width: 1440, height: 900 },
];

async function expectSurfaceCoverage(parent: Locator, lighting = parent.getByTestId("surface-light").first()) {
  const [surface, gradient] = await Promise.all([parent.boundingBox(), lighting.locator("svg").boundingBox()]);
  expect(surface).not.toBeNull();
  expect(gradient).not.toBeNull();
  expect(Math.abs(gradient!.x - surface!.x)).toBeLessThanOrEqual(1.5);
  expect(Math.abs(gradient!.y - surface!.y)).toBeLessThanOrEqual(1.5);
  expect(Math.abs(gradient!.x + gradient!.width - surface!.x - surface!.width)).toBeLessThanOrEqual(1.5);
  expect(Math.abs(gradient!.y + gradient!.height - surface!.y - surface!.height)).toBeLessThanOrEqual(1.5);
  await expect(lighting).toHaveCSS("pointer-events", "none");
}

test("both complete XI formations fit across phone and desktop viewports", async ({ browser, baseURL, request }, info) => {
  test.skip(process.env.CRICVERSE_WEB_REAL !== "1" || info.project.name !== "desktop", "Shared layout audit uses the real API once.");
  test.setTimeout(120_000);
  const api = testApi + "/v1/drafts";
  const create = await request.post(api, { data: { format: "ipl", mode: "classic", opponent: "local", group_size: 1,
    names: ["Pavilion Cricket Club XI", "Boundary Cricket Club XI"] } });
  let draft = await create.json();
  const empty = draft;
  async function act(payload: object) {
    const response = await request.post(api + "/" + draft.id + "/actions", { data: { ...payload, revision: draft.revision } });
    expect(response.ok()).toBe(true);
    draft = await response.json();
  }
  await act({ action: "spin" });
  let offer = draft;
  let partial = draft;
  for (let turn = 0; turn < 22; turn++) {
    if (turn !== 0) {
      await act({ action: "spin" });
      if (new Set(draft.offer.map((card: { primary_role: string }) => card.primary_role)).size === 4) offer = draft;
    }
    await act({ action: "pick", ids: [draft.offer.find((card: { unavailable_reason: string | null }) => !card.unavailable_reason).id] });
    if (turn === 10) partial = draft;
  }
  expect(draft.complete).toBe(true);
  const directory = process.env.CRICVERSE_EVIDENCE_DIR;
  if (directory) await mkdir(directory, { recursive: true });

  for (const viewport of viewports) {
    const context = await browser.newContext({ baseURL, viewport });
    try {
      const page = await context.newPage();
      const key = viewport.width + "x" + viewport.height;
      await page.goto("/");
      await makeProfile(page);
      await expect(page.getByRole("button", { name: "Play", exact: true })).toBeEnabled();
      const lobby = page.getByTestId("lobby-scroll");
      const dock = page.getByTestId("lobby-navigation");
      const tiles = page.getByRole("button", { name: /^Select (TEST|ODI|T20|IPL)$/ });
      await expect(tiles).toHaveCount(4);
      await expect(page.getByTestId("lobby-profile")).toBeInViewport({ ratio: 0.99 });
      await expect(dock).toBeInViewport({ ratio: 0.99 });
      await expect(dock.getByRole("button")).toHaveCount(5);
      const play = await page.getByRole("button", { name: "Play", exact: true }).boundingBox();
      expect(play!.width).toBeGreaterThanOrEqual(44);
      expect(await dock.getByRole("button").nth(2).getAttribute("aria-label")).toBe("Home");
      expect(await lobby.evaluate((node) => node.scrollHeight - node.clientHeight)).toBeLessThanOrEqual(1);
      const tileBounds = await Promise.all([0, 1, 2, 3].map((index) => tiles.nth(index).boundingBox()));
      expect(tileBounds[0]!.y).toBeCloseTo(tileBounds[1]!.y, 0);
      expect(tileBounds[2]!.y).toBeCloseTo(tileBounds[3]!.y, 0);
      expect(tileBounds[2]!.y).toBeCloseTo(tileBounds[0]!.y, 0);
      const dockTop = (await dock.boundingBox())!.y;
      expect(tileBounds[3]!.y + tileBounds[3]!.height).toBeLessThan(dockTop);
      await expectSurfaceCoverage(page.getByRole("button", { name: "Play", exact: true }));
      await expectSurfaceCoverage(page.getByRole("button", { name: "Mode", exact: true }));
      if (directory && (viewport.width === 390 || viewport.width === 1440)) {
        await page.screenshot({ path: join(directory, "lobby-" + key + ".png") });
        await page.getByRole("button", { name: "Mode", exact: true }).click();
        await page.getByRole("button", { name: "Change format" }).click();
        await expect(page.getByRole("heading", { name: "Choose a format" })).toBeVisible();
        await page.screenshot({ path: join(directory, "format-" + key + ".png") });
        await page.getByRole("button", { name: "IPL", exact: true }).click();
        await expect(page.getByRole("heading", { name: "Game setup" })).toBeVisible();
        await page.screenshot({ path: join(directory, "mode-" + key + ".png") });
      }
      let preview = { ...empty, id: draft.id, deadline: Date.now() / 1000 + 74 };
      await page.route("**/v1/drafts/" + draft.id, (route) => route.fulfill({ json: preview }));
      await page.goto("/draft/" + draft.id);
      const ground = page.getByTestId("draft-ground");
      await expect(ground).toBeVisible();
      await expect(ground.getByTestId("draft-stadium-image").locator("img")).toHaveJSProperty("naturalWidth", 1354);
      const readSlots = () => ground.getByTestId(/^jersey-/).evaluateAll((nodes) => nodes.map((node) => {
        const { left, right, top, bottom } = node.getBoundingClientRect();
        const frame = node.closest('[data-testid="draft-ground"]')!.getBoundingClientRect();
        return { left: left - frame.left, right: right - frame.left, top: top - frame.top, bottom: bottom - frame.top };
      }));
      expect(await readSlots()).toHaveLength(22);
      await expect(ground.getByTestId("empty-player-portrait")).toHaveCount(22);
      await expect(ground.getByTestId("stadium-divider")).toBeVisible();
      await expect(page.getByTestId("draft-power-dock")).toHaveCount(0);
      await expect(page.getByTestId("turn-clock")).toBeInViewport();
      await expect(page.getByTestId("active-competitor")).toBeVisible();
      await expectSurfaceCoverage(page.getByTestId("active-competitor"));
      if (directory && viewport.width === 390) await page.screenshot({ path: join(directory, "stadium-empty-" + key + ".png") });

      preview = { ...partial, id: draft.id, deadline: Date.now() / 1000 + 74 };
      await page.reload();
      await expect(ground.getByRole("button")).toHaveCount(11);
      expect(await readSlots()).toHaveLength(22);
      if (directory && viewport.width === 390) await page.screenshot({ path: join(directory, "stadium-partial-" + key + ".png") });

      // Hold the last-pick transition frame. The separate playback test uses the real transition.
      const [first, second] = draft.squads;
      const battingRow = (card: Card) => ["batter", "keeper"].includes(card.primary_role);
      const [reference, unknown] = first.filter(battingRow) as Card[];
      const illustrated = { ...reference, id: "c4487b84", name: "AB de Villiers", team: "Delhi Daredevils", kit_team: "Mumbai Indians",
        powers_used: ["double"] };
      const fallbackPlayer = { ...unknown, id: "missing-headshot", name: "Unmapped Player", kit_team: "Gujarat Lions" };
      const roster = (first as Card[]).map((card) => card.id === reference.id ? illustrated : card.id === unknown.id ? fallbackPlayer : card);
      preview = { ...draft, turn: 1, squads: [roster, second],
        complete: false, finished: false, deadline: Date.now() / 1000 + 74 };
      await page.reload();
      await expect(ground.getByRole("button")).toHaveCount(22);
      await expect(ground.getByTestId("field-keeper")).toHaveCount(
        [...roster, ...second].filter((card: Card) => card.primary_role === "keeper").length);
      for (const [label, squad] of [["rival", roster], ["local", second]] as const) {
        const formation = ground.getByTestId(label + "-formation");
        await expect(formation.getByTestId("formation-batters").getByRole("button")).toHaveCount(squad.filter(battingRow).length);
        await expect(formation.getByTestId("formation-all-rounders").getByRole("button")).toHaveCount(
          squad.filter((card: Card) => card.primary_role === "all_rounder").length);
        await expect(formation.getByTestId("formation-bowlers").getByRole("button")).toHaveCount(
          squad.filter((card: Card) => card.primary_role === "bowler").length);
      }
      const occupied = ground.getByTestId("jersey-top-batters-0");
      const head = occupied.getByTestId("player-headshot");
      const kit = occupied.getByTestId("player-kit-image");
      await expect(head).toBeVisible();
      await expect(head.locator("img")).toHaveAttribute("src", /ab-de-villiers/);
      await expect(kit).toBeVisible();
      const badge = (await occupied.getByTestId("power-badge-double").boundingBox())!;
      const portrait = (await occupied.getByTestId("drafted-player-portrait").boundingBox())!;
      expect(badge.x).toBeGreaterThan(portrait.x + portrait.width / 2);
      expect(badge.y).toBeLessThan(portrait.y + portrait.height / 3);
      await expect(head.locator("img")).toHaveJSProperty("naturalWidth", 105);
      await expect(kit.locator("img")).toHaveAttribute("src", /mumbai/);
      await expect(kit.locator("img")).toHaveJSProperty("naturalWidth", 332);
      const fallback = ground.getByTestId("jersey-top-batters-1");
      const defaultHead = fallback.getByTestId("player-head-fallback");
      const defaultKit = fallback.getByTestId("player-kit-fallback");
      await expect(defaultHead.locator("img")).toHaveAttribute("src", /default-headshot/);
      await expect(defaultHead.locator("img")).toHaveJSProperty("naturalWidth", 105);
      await expect(defaultKit.locator("img")).toHaveAttribute("src", /default-jersey/);
      await expect(defaultKit.locator("img")).toHaveJSProperty("naturalWidth", 332);
      const kitBox = (await kit.boundingBox())!;
      const fallbackKit = (await defaultKit.boundingBox())!;
      expect(fallbackKit.width).toBeCloseTo(kitBox.width, 0);
      expect(fallbackKit.height).toBeCloseTo(kitBox.height, 0);
      const headBox = (await head.boundingBox())!;
      const fallbackHead = (await defaultHead.boundingBox())!;
      expect(headBox.x + headBox.width / 2).toBeCloseTo(kitBox.x + kitBox.width / 2, 0);
      expect(headBox.height).toBeGreaterThanOrEqual(27);
      expect(headBox.y + headBox.height - kitBox.y).toBeGreaterThan(kitBox.height * 0.6);
      expect(fallbackHead.y + fallbackHead.height - fallbackKit.y).toBeGreaterThan(fallbackKit.height * 0.6);
      const bowlerHeads = await ground.getByTestId("formation-bowlers").locator('[data-testid^="player-head"]').evaluateAll(
        (heads) => heads.map((node) => node.getBoundingClientRect().height),
      );
      expect(Math.min(...bowlerHeads)).toBeGreaterThanOrEqual(24);
      const slots = await readSlots();
      expect(slots).toHaveLength(22);
      const box = (await ground.boundingBox())!;
      const divider = (await ground.getByTestId("stadium-divider").boundingBox())!;
      const roles = ["bowlers", "all-rounders", "batters"];
      const rows = await Promise.all(["rival", "local"].map(async (side) => Promise.all(roles.map(async (role) => {
        const row = ground.getByTestId(side + "-formation").getByTestId("formation-" + role);
        const positions = await row.getByTestId(/^jersey-/).evaluateAll((nodes) => nodes.map((node) => {
          const { left, right, top, bottom } = node.getBoundingClientRect();
          return { left, right, top, bottom };
        }));
        const first = positions[0]!;
        const last = positions.at(-1)!;
        expect(Math.abs((first.left + last.right) / 2 - (box.x + box.width / 2))).toBeLessThan(1.5);
        if (side === "rival") expect(first.bottom).toBeLessThanOrEqual(divider.y + 0.1);
        else expect(first.top).toBeGreaterThanOrEqual(divider.y + divider.height - 0.1);
        const center = (first.top + first.bottom) / 2;
        if (role === "batters") {
          expect(Math.abs(center - (box.y + box.height / 2))).toBeLessThan(box.height * 0.125);
        }
        return center;
      }))));
      expect(rows[0]![0]).toBeLessThan(rows[0]![1]!);
      expect(rows[0]![1]).toBeLessThan(rows[0]![2]!);
      expect(rows[1]![0]).toBeGreaterThan(rows[1]![1]!);
      expect(rows[1]![1]).toBeGreaterThan(rows[1]![2]!);
      roles.forEach((_, index) =>
        expect(Math.abs((rows[0]![index]! + rows[1]![index]!) / 2 - (box.y + box.height / 2))).toBeLessThan(1.5));
      for (const [index, slot] of slots.entries()) {
        expect(slot.left).toBeGreaterThanOrEqual(-1);
        expect(slot.right).toBeLessThanOrEqual(box.width + 1);
        expect(slot.top).toBeGreaterThanOrEqual(-1);
        expect(slot.bottom).toBeLessThanOrEqual(box.height + 1);
        const turfX = Math.max(Math.abs(slot.left / box.width - 0.5), Math.abs(slot.right / box.width - 0.5));
        const turfY = Math.max(Math.abs(slot.top / box.height - 0.5), Math.abs(slot.bottom / box.height - 0.5));
        expect((turfX / 0.464) ** 2 + (turfY / 0.44) ** 2).toBeLessThanOrEqual(1);
        for (const other of slots.slice(index + 1)) {
          expect(slot.left < other.right - 1 && other.left < slot.right - 1 &&
            slot.top < other.bottom - 1 && other.top < slot.bottom - 1).toBe(false);
        }
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
      if (directory) await page.screenshot({ path: join(directory, "arena-" + key + ".png") });
      if (viewport.width === 390) {
        await occupied.getByRole("button", { name: /^AB de Villiers,/ }).click();
        await expect(page.getByRole("heading", { name: "AB de Villiers", exact: true })).toBeVisible();
        const sheetHead = (await page.getByRole("dialog").getByTestId("player-headshot").boundingBox())!;
        const sheetKit = (await page.getByRole("dialog").getByTestId("player-kit-image").boundingBox())!;
        expect(sheetHead.y + sheetHead.height - sheetKit.y).toBeGreaterThan(sheetKit.height * 0.6);
        if (directory) await page.screenshot({ path: join(directory, "player-profile-" + key + ".png") });
        await page.getByRole("button", { name: "Close", exact: true }).click();
        preview = { ...preview, mode: "roles", squads: [[{ ...illustrated, primary_role: "all_rounder", role: "opener" }], second] };
        await page.reload();
        const rival = ground.getByTestId("rival-formation");
        const allRounders = rival.getByTestId("formation-all-rounders");
        await expect(allRounders.getByRole("button", { name: /^AB de Villiers,/ })).toBeVisible();
        const filledBust = (await allRounders.getByTestId("drafted-player-portrait").boundingBox())!;
        const emptyBust = (await allRounders.getByTestId("empty-player-portrait").first().boundingBox())!;
        expect(emptyBust.y).toBeCloseTo(filledBust.y, 0);
        expect(emptyBust.width).toBeCloseTo(filledBust.width, 0);
        expect(emptyBust.height).toBeCloseTo(filledBust.height, 0);
        await expect(rival.getByTestId("formation-batters").getByRole("button")).toHaveCount(0);
        await expect(rival.getByTestId("field-keeper-preview")).toHaveText("WK");
        expect(await readSlots()).toHaveLength(22);
      }

      const blocked = [...offer.offer].sort((a: Card, b: Card) => b.matches - a.matches)[0] as Card;
      preview = { ...offer, id: draft.id, deadline: Date.now() / 1000 + 75,
        offer: offer.offer.map((card: Card) => card.id === blocked.id ? { ...card, unavailable_reason: "Already drafted." } : card) };
      await page.reload();
      await expect(page.getByRole("heading", { name: "Select players" })).toBeVisible();
      await expect(page.getByRole("textbox", { name: "Search players" })).toBeInViewport();
      await expect(page.getByRole("button", { name: /^Inspect stats for / }).first()).toBeInViewport();
      const sortFaces = await page.getByRole("button", { name: /^Sort by / }).evaluateAll((buttons) =>
        buttons.map((button) => {
          const face = button.firstElementChild!.getBoundingClientRect();
          return [face.width, face.height];
        }));
      expect(sortFaces).toHaveLength(3);
      for (const [width, height] of sortFaces) {
        expect(width).toBeCloseTo(sortFaces[0][0], 0);
        expect(height).toBe(32);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
      if (directory && viewport.width === 390) await page.screenshot({ path: join(directory, "offer-" + key + ".png") });
      if (viewport.width === 390) {
        const unavailable = page.getByTestId("player-row").filter({ hasText: "Already drafted." }).first();
        await expect(unavailable).toBeVisible();
        const draftButton = unavailable.getByRole("button", { name: /^Draft / });
        await expect(draftButton).toBeDisabled();
        expect(await unavailable.evaluate((row) => getComputedStyle(row.children[1]).opacity)).toBe("0.73");
      }
      const powerDock = page.getByTestId("sheet-footer").getByTestId("draft-power-dock");
      await expect(powerDock.getByRole("button")).toHaveCount(4);
      await expect(powerDock.getByRole("button", { name: "Prime Time", exact: true })).toBeInViewport();
      for (const role of ["Keepers", "Batters", "All-rounders", "Bowlers"]) {
        await page.getByRole("button", { name: role, exact: true }).click();
        await expect(page.getByTestId("player-row").first()).toBeVisible();
        const rows = await page.getByTestId("player-row").evaluateAll((nodes) => nodes.map((row) => {
          const stats = row.children[1].getBoundingClientRect();
          const bounds = row.getBoundingClientRect();
          const style = getComputedStyle(row);
          return { y: bounds.top, height: bounds.height, statsLeft: stats.left - bounds.left, statsWidth: stats.width,
            fits: row.scrollWidth <= row.clientWidth + 1, border: style.borderTopWidth, padding: style.paddingLeft };
        }));
        for (const [index, row] of rows.entries()) {
          expect(row).toMatchObject({ height: 56, statsLeft: rows[0].statsLeft, statsWidth: 122,
            fits: true, border: "0px", padding: "0px" });
          if (index > 0) expect(row.y - rows[index - 1].y).toBe(57);
        }
        if (directory && viewport.width === 390) await page.screenshot({ path: join(directory, "players-" + role.toLowerCase() + ".png") });
      }
    } finally { await context.close(); }
  }
});

test("the real final pick animates into a scorecard without match controls", async ({ browser, baseURL, request }, info) => {
  test.skip(process.env.CRICVERSE_WEB_REAL !== "1" || info.project.name !== "desktop", "Uses the real API once.");
  test.setTimeout(60_000);
  const api = testApi + "/v1/drafts";
  let draft = await (await request.post(api, { data: { format: "ipl", mode: "classic", opponent: "local" } })).json();
  const endpoint = api + "/" + draft.id + "/actions";
  for (let turn = 0; turn < 22; turn++) {
    draft = await (await request.post(endpoint, { data: { action: "spin", revision: draft.revision } })).json();
    if (turn === 21) break;
    draft = await (await request.post(endpoint, { data: { action: "pick", revision: draft.revision,
      ids: [draft.offer.find((card: { unavailable_reason: string | null }) => !card.unavailable_reason).id] } })).json();
  }
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
  try {
    await context.addInitScript(() => {
      localStorage.setItem("cricverse-playback", JSON.stringify({ state: { muted: false }, version: 1 }));
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        const playback = play.call(this);
        const cue = this.src.includes("pick-confirmed") ? "pickSound" : this.src.includes("match-intro") ? "introSound" : null;
        return cue ? playback.then(() => { document.documentElement.dataset[cue] = "played"; }) : playback;
      };
    });
    const page = await context.newPage();
    const directory = process.env.CRICVERSE_EVIDENCE_DIR;
    if (directory) await mkdir(directory, { recursive: true });
    await page.goto("/draft/" + draft.id);
    const available = page.getByTestId("player-row").filter({
      has: page.getByRole("button", { name: /^Draft / }).and(page.locator(':not([aria-disabled="true"])')),
    }).first();
    await available.getByRole("button", { name: /^Inspect stats for / }).click();
    await expect(page.getByTestId("pick-review")).toBeVisible();
    await expectSurfaceCoverage(page.getByTestId("pick-review").locator(":scope > div").first());
    await expectSurfaceCoverage(page.getByRole("button", { name: /^Draft / }));
    await page.getByRole("button", { name: "Full statistics" }).click();
    await expect(page.getByRole("button", { name: "Full statistics" })).toHaveAttribute("aria-expanded", "true");
    const details = page.getByTestId("player-profile-statistics");
    await expect(details).toBeVisible();
    await page.getByRole("button", { name: "Full statistics" }).click();
    await expect(details).toHaveCount(0);
    if (directory) await page.screenshot({ path: join(directory, "jersey-confirmation.png") });
    await page.getByRole("button", { name: /^Draft / }).click();
    const reveal = page.getByTestId("jersey-reveal");
    await expect(reveal).toBeAttached();
    await expect.poll(() => reveal.evaluate((node) => Number(getComputedStyle(node).opacity), undefined, { timeout: 500 }),
      { intervals: [25, 45], timeout: 1100 }).toBeGreaterThan(0.35);
    if (directory) {
      await expect(page.getByRole("heading", { name: "Select players" })).toBeHidden();
      await page.screenshot({ path: join(directory, "jersey-selection.png") });
    }
    await expect(page.locator("html")).toHaveAttribute("data-pick-sound", "played");
    await expect(page.getByTestId("match-comparison")).toBeVisible();
    for (const side of ["rival", "local"]) {
      const lineup = page.getByTestId("intro-" + side);
      await expect(lineup.getByTestId("intro-player")).toHaveCount(11);
      await expect(lineup.locator('[data-testid^="player-head"]')).toHaveCount(11);
      await expect(lineup.getByText(/^WK · /)).toBeAttached();
    }
    await expect(page.locator("html")).toHaveAttribute("data-intro-sound", "played");
    if (directory) {
      await page.waitForTimeout(270);
      await page.screenshot({ path: join(directory, "match-comparison.png") });
    }
    await expect(page.getByTestId("match-progression")).toBeVisible();
    await expectSurfaceCoverage(page.getByTestId("batting-score"));
    const boundary = (await page.getByTestId("match-boundary").boundingBox())!;
    expect(boundary.width).toBeCloseTo(boundary.height);
    if (directory) await page.screenshot({ path: join(directory, "match-progression.png") });
    await expect(page.getByTestId("final-score")).toBeVisible({ timeout: 8000 });
    await expect(page.getByRole("button", { name: /Lock lineup|Start Match|Next ball|Skip to result/ })).toHaveCount(0);
    const result = await (await request.get(api + "/" + draft.id + "/match")).json();
    await expect(page.getByTestId("innings-scorecard")).toHaveCount(result.match.innings.length + 2 * result.match.super_overs.length);
    for (const innings of result.match.innings) {
      await expect(page.getByTestId("final-score")).toContainText(innings.runs + "/" + innings.wickets);
    }
    if (directory) {
      await page.waitForTimeout(500);
      await page.screenshot({ path: join(directory, "final-result.png") });
    }
    const leaders = page.getByTestId("match-leaders");
    const figure = leaders.getByTestId("leader-stat");
    const leadingRuns = result.top_batting[0].runs;
    await expect(figure).toHaveText(leadingRuns + (leadingRuns === 1 ? " run" : " runs"));
    if (result.top_batting.length > 1) {
      await leaders.getByRole("button", { name: /, \d+ runs?$/ }).nth(1).click();
      const runs = result.top_batting[1].runs;
      await expect(figure).toHaveText(runs + (runs === 1 ? " run" : " runs"));
    }
    await leaders.getByRole("button", { name: "Wickets", exact: true }).click();
    const wickets = result.top_bowling[0].wickets;
    await expect(figure).toHaveText(wickets + (wickets === 1 ? " wicket" : " wickets"));
    if (directory) {
      await leaders.scrollIntoViewIfNeeded();
      await leaders.screenshot({ path: join(directory, "match-leaders.png"), animations: "disabled" });
    }
  } finally { await context.close(); }
});
