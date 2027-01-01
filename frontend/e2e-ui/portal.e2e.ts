import { expect, test, type Page } from "@playwright/test";
import { login } from "../e2e/helpers";
import { read } from "./state";
import steps from "./steps.json";

async function openFromMenu(page: Page, role: string, link: string, path: string): Promise<void> {
  const registry = read();
  const account = registry.accounts.find((a) => a.role === role && a.owner === registry.active && a.password);
  if (!account) throw new Error(`No ${role} account with a saved password. Run the tests again to set it up.`);
  await page.addLocatorHandler(page.getByRole("dialog"), async () => {
    await page.keyboard.press("Escape");
  });
  await page.goto("/login");
  await page.locator("#email").waitFor({ timeout: 30_000 });
  await login(page, account.email, account.password, `/${role}/classes`);
  await page.getByRole("link", { name: link, exact: true }).first().click();
  await expect(page).toHaveURL(new RegExp(`${path}$`));
  await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => undefined);
  await expect(page.getByText(/Application error|Something went wrong/)).toHaveCount(0);
}

for (const step of steps.filter((s) => s.role !== "admin")) {
  test(`[${step.id}] ${step.title}`, async ({ page }) => {
    await openFromMenu(page, step.role, String(step.link), String(step.path));
  });
}