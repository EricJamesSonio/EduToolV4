import { expect, test, type Page } from "@playwright/test";
import { login } from "../e2e/helpers";
import { openDialog } from "../e2e/admin-setup/shared";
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

async function exists(page: Page, name: string): Promise<boolean> {
  return page.getByText(name, { exact: true }).first().waitFor({ timeout: 8_000 }).then(() => true, () => false);
}

test("[A09] Grading scheme template", async ({ page }) => {
  await asAdmin(page, "/admin/grading-schemes");
  if (await exists(page, "E2E Scheme")) return;
  const dialog = page.locator('[data-slot="dialog-content"]');
  await openDialog(page, page.getByRole("button", { name: "New Template" }), dialog);
  await dialog.getByPlaceholder('e.g. "Standard Semester Scheme"').fill("E2E Scheme");
  await dialog.getByRole("combobox").filter({ hasText: "All departments" }).click();
  await page.getByRole("option", { name: "Junior High School", exact: true }).click();
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("E2E Scheme", { exact: true }).first()).toBeVisible();
});

test("[A10] Semester template", async ({ page }) => {
  await asAdmin(page, "/admin/semester-settings");
  if (await exists(page, "E2E Semester")) return;
  const dialog = page.locator('[data-slot="dialog-content"]');
  await openDialog(page, page.getByRole("button", { name: "New Template" }), dialog);
  await dialog.getByPlaceholder('e.g. "Standard 2-Semester"').fill("E2E Semester");
  await dialog.getByRole("combobox").click();
  await page.getByRole("option").filter({ hasText: "Junior High School" }).click();
  await dialog.getByRole("button", { name: "Create Template" }).click();
  await expect(page.getByText("Template created.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("E2E Semester", { exact: true }).first()).toBeVisible();
});