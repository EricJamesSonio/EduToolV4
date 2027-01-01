import { expect, test, type Page } from "@playwright/test";
import { login } from "../e2e/helpers";
import { activeAdmin } from "./state";

async function asAdmin(page: Page, path: string): Promise<void> {
  const admin = activeAdmin();
  const profile = page.getByRole("dialog").filter({ hasText: "Set up your school profile" });
  await page.addLocatorHandler(profile, async () => {
    await profile.getByRole("button", { name: "Maybe later" }).click();
  });
  await page.goto("/login");
  await login(page, admin.email, admin.password, "/admin/dashboard");
  await page.goto(path);
  await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => undefined);
}

async function pickYear(page: Page): Promise<void> {
  await page.getByRole("button", { name: /SY \d{4}-\d{4}/ }).first().click();
  await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => undefined);
}

test("[A11] Seed the school year", async ({ page }) => {
  test.setTimeout(300_000);
  await asAdmin(page, "/admin/data-seeder?mode=seed");
  await pickYear(page);
  const empty = page.getByText(/This school year has no data yet/);
  const needsSeed = await empty.waitFor({ timeout: 8_000 }).then(() => true, () => false);
  if (!needsSeed) return;
  await page.getByRole("button", { name: "Select All", exact: true }).first().click();
  await page.getByRole("button", { name: "Apply Seed" }).click();
  await expect(page.getByText(/Seed completed/).first()).toBeVisible({ timeout: 240_000 });
  await page.reload();
  await pickYear(page);
  await expect(empty).toHaveCount(0);
});

test("[A12] Default grading scheme", async ({ page }) => {
  await asAdmin(page, "/admin/grading-schemes");
  const row = page.getByRole("row").filter({ hasText: "Junior High School" }).first();
  await expect(row).toBeVisible();
  if ((await row.getByText("E2E Scheme", { exact: true }).count()) > 0) return;
  await row.getByRole("button", { name: /^(Assign|Change)$/ }).click();
  const dialog = page.locator('[data-slot="dialog-content"]');
  await dialog.getByRole("combobox").click();
  await page.getByRole("option").filter({ hasText: "E2E Scheme" }).click();
  await dialog.getByRole("button", { name: "Yes, Assign" }).click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await expect(row.getByText("E2E Scheme", { exact: true })).toBeVisible();
});