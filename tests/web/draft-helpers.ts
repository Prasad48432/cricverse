import type { Page } from "@playwright/test";
import { randomUUID } from "node:crypto";

export const testApi = process.env.CRICVERSE_TEST_API_URL ?? "http://localhost:8000";

export async function makeProfile(page: Page, name = "Test cricketer", photo = false) {
  const email = "player_" + randomUUID().replaceAll("-", "") + "@example.test";
  const password = "Local-test-password";
  await page.getByRole("textbox", { name: "Display name" }).fill(name);
  await page.getByRole("textbox", { name: "Email address" }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  if (photo) await addPhoto(page);
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByRole("button", { name: "Profile", exact: true }).waitFor();
  return { email, password };
}

export async function addPhoto(page: Page) {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add a photo" }).click();
  await (await chooser).setFiles({
    name: "avatar.png", mimeType: "image/png",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0uUAAAAASUVORK5CYII=", "base64"),
  });
  await page.getByRole("button", { name: "Remove photo" }).waitFor();
}

export async function pickPlayer(page: Page, spin = true) {
  if (spin) await page.getByRole("button", { name: "Spin historical pool" }).click();
  await page.getByTestId("player-row").getByRole("button", { name: /^Draft / })
    .and(page.locator(':not([aria-disabled="true"])')).first().click();
}
