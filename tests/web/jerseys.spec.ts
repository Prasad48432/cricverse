import { expect, test } from "@playwright/test";

import type { Draft } from "../../apps/mobile/src/game-api";
import { makeProfile, testApi } from "./draft-helpers";

const cases = [
  { format: "test", alias: " R.S.A. ", asset: "south-africa-test", missing: "Scotland",
    player: { id: "a343262c", name: "Joe Root (historical)" }, portrait: "joe-root",
    unmatched: { id: "missing-headshot", name: "Fallback preview" } },
  { format: "odi", alias: "United States of America", asset: "united-states-limited", missing: "Kenya",
    player: { id: "legacy-anderson", name: "J. M. ANDERSON" }, portrait: "james-anderson",
    unmatched: { id: "legacy-akram", name: "Wasim Akram" } },
  { format: "t20i", alias: " U.S.A. ", asset: "united-states-limited", missing: "Costa Rica",
    player: { id: "legacy-morkel", name: "Morné Morkel" }, portrait: "morne-morkel",
    unmatched: { id: "1a8f879b", name: "Mujeeb-ur-Rehman" } },
  { format: "ipl", alias: " Royal Challengers Bengaluru ", asset: "bangalore", missing: "Gujarat Lions",
    player: { id: "legacy-hetmyer", name: "Shimron Hetmeyer" }, portrait: "shimron-hetmyer",
    unmatched: { id: "5b2acc3f", name: "Shahid Afridi" } },
] as const;

for (const { format, alias, asset, missing, player, portrait, unmatched } of cases) {
  test(`${format} uses bundled headshots and jerseys in offers, details and the stadium`, async ({ page, request }) => {
    test.skip(process.env.CRICVERSE_WEB_REAL !== "1", "Requires running historical game API.");
    test.setTimeout(45_000);
    const api = testApi + "/v1/drafts";
    const created = await request.post(api, { data: { format, mode: "classic", opponent: "local" } });
    expect(created.ok()).toBeTruthy();
    const initial: Draft = await created.json();
    const drawn = await request.post(`${api}/${initial.id}/actions`, {
      data: { action: "spin", revision: initial.revision },
    });
    expect(drawn.ok()).toBeTruthy();
    const draft: Draft = await drawn.json();
    const [first, second] = draft.offer;
    expect(first?.team).toBe(draft.pool?.team);
    const selected = { ...first!, ...player, kit_team: alias };
    const fallback = { ...second!, ...unmatched, kit_team: missing };
    await page.goto("/");
    await makeProfile(page);
    let preview = { ...draft, offer: [selected, fallback] };
    await page.route(`**/v1/drafts/${draft.id}`, (route) =>
      route.fulfill({ json: { ...preview, deadline: Date.now() / 1000 + 74 } }),
    );
    await page.goto("/draft/" + draft.id);
    const selectedRow = page.getByTestId("player-row").filter({ hasText: selected.name });
    const jersey = new RegExp(asset + "\\.");
    const headshot = new RegExp(portrait + "\\.");
    await expect(selectedRow.getByTestId("player-kit-image").locator("img")).toHaveAttribute("src", jersey, { timeout: 12_000 });
    await expect(selectedRow.getByTestId("player-headshot").locator("img")).toHaveAttribute("src", headshot);
    const fallbackRow = page.getByTestId("player-row").filter({ hasText: fallback.name });
    await expect(fallbackRow.getByTestId("player-kit-fallback").locator("img")).toHaveAttribute("src", /default-jersey/);
    await expect(fallbackRow.getByTestId("player-head-fallback").locator("img")).toHaveAttribute("src", /default-headshot/);
    await selectedRow.getByRole("button", { name: /^Inspect stats for / }).click();
    const details = page.getByRole("dialog");
    const detailKit = details.getByTestId("player-kit-image").locator("img");
    const detailHead = details.getByTestId("player-headshot").locator("img");
    await expect(detailKit).toHaveAttribute("src", jersey);
    await expect.poll(() => detailKit.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBeGreaterThanOrEqual(332);
    await expect(detailHead).toHaveAttribute("src", headshot);
    await expect(detailHead).toHaveJSProperty("naturalWidth", 105);
    await expect(detailHead).toHaveJSProperty("naturalHeight", 147);
    preview = { ...draft, pool: null, offer: [], squads: [[selected, fallback], []] };
    await page.reload();
    const stadium = page.getByTestId("draft-ground");
    const kit = stadium.getByTestId("player-kit-image");
    const head = stadium.getByTestId("player-headshot");
    await expect(kit.locator("img")).toHaveAttribute("src", jersey);
    await expect(head.locator("img")).toHaveAttribute("src", headshot);
    await expect(stadium.getByTestId("player-kit-fallback").locator("img")).toHaveAttribute("src", /default-jersey/);
    await expect(stadium.getByTestId("player-head-fallback").locator("img")).toHaveAttribute("src", /default-headshot/);
    const [shirt, face] = await Promise.all([kit.boundingBox(), head.boundingBox()]);
    expect(face!.x + face!.width / 2).toBeCloseTo(shirt!.x + shirt!.width / 2, 0);
    expect(face!.y + face!.height - shirt!.y).toBeGreaterThan(shirt!.height * 0.6);
  });
}
