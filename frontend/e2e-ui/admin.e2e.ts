import { expect, test, type Page } from "@playwright/test";
import {
  login,
  pickDate,
  uniqueEmail,
  uniqueName,
  uniqueStudentNumber,
  uniqueUsername,
  waitForToast,
} from "../e2e/helpers";
import { openDialog } from "../e2e/admin-setup/shared";
import { need, resetState, saveState } from "./state";
import steps from "./steps.json";

const title = (id: string): string => `[${id}] ${steps.find((s) => s.id === id)?.title ?? id}`;
const dialogOf = (page: Page) => page.locator('[data-slot="dialog-content"]').last();

async function asAdmin(page: Page): Promise<void> {
  const email = need("adminEmail", "A01");
  const password = need("adminPassword", "A01");
  const prompt = page.getByRole("dialog").filter({ hasText: "Set up your school profile" });
  await page.addLocatorHandler(prompt, async () => {
    await prompt.getByRole("button", { name: "Maybe later" }).click();
  });
  await login(page, email, password, "/admin/dashboard");
}

test.describe("Admin flow", () => {
  test.describe.configure({ mode: "serial" });

  test(title("A01"), async ({ page }) => {
    resetState();
    await login(
      page,
      process.env.E2E_PLATFORM_EMAIL ?? "platform@edutool.dev",
      process.env.E2E_PLATFORM_PASSWORD ?? "platform123",
      "/platform",
    );
    await page.goto("/platform/admins");
    await page.getByRole("button", { name: "Create Admin" }).click();
    const email = uniqueEmail("e2e.admin");
    await page.locator("#create-fullname").fill("E2E Admin");
    await page.locator("#create-email").fill(email);
    await page.getByRole("button", { name: "Create Account" }).click();
    await expect(page.getByText("Admin account created")).toBeVisible();
    const password = (await dialogOf(page).locator(".font-mono").innerText()).trim();
    saveState({ adminEmail: email, adminPassword: password });
    await page.getByRole("button", { name: "Done" }).click();
  });

  test(title("A02"), async ({ page }) => {
    await asAdmin(page);
    await dialogOf(page).getByRole("button", { name: "Create Organization" }).click();
    const name = uniqueName("E2E Org");
    await page.locator("#org-name").fill(name);
    await page.locator("#org-desc").fill("Created by the E2E admin flow");
    await dialogOf(page).getByRole("button", { name: "Create Organization" }).click();
    await waitForToast(page, "Organization created!");
    saveState({ orgName: name });
  });

  test(title("A03"), async ({ page }) => {
    need("orgName", "A02");
    await asAdmin(page);
    await page.goto("/admin/organization");
    await page.getByRole("button", { name: "Set Extension" }).first().click();
    const extension = `${uniqueUsername("e2eorg")}.edu`;
    await page.getByPlaceholder("example.com").fill(extension);
    await page.getByRole("button", { name: "Continue" }).click();
    await dialogOf(page).getByRole("button", { name: "Set Extension" }).click();
    await waitForToast(page, "Email extension saved successfully.");
    saveState({ extension });
  });

  test(title("A04"), async ({ page }) => {
    need("orgName", "A02");
    await asAdmin(page);
    await page.goto("/admin/data-seeder");
    const department = page.getByRole("button", { name: "Junior High School", exact: true });
    const edit = page.getByRole("button", { name: "Edit", exact: true });
    await expect(department.or(edit).first()).toBeVisible();
    if (await edit.isVisible()) await edit.click();
    if ((await department.getAttribute("aria-pressed")) !== "true") await department.click();

    await page.getByRole("tab", { name: "Levels & Sections" }).click();
    const levels = page.locator("button[aria-expanded]").filter({ hasText: /\d+ sec \u00b7 \d+ subj/ });
    if ((await levels.count()) === 0) {
      await page.getByRole("button", { name: /^Add .+/ }).click();
    }
    const level = levels.first();
    if ((await level.getAttribute("aria-expanded")) !== "true") await level.click();
    const section = page.getByPlaceholder("e.g. Section C");
    await section.fill(uniqueName("Section"));
    await section.press("Enter");

    await page.getByRole("tab", { name: "Subjects", exact: true }).click();
    const subject = page.getByPlaceholder("e.g. Mathematics");
    await subject.fill(uniqueName("Mathematics"));
    await subject.press("Enter");

    await page.getByRole("button", { name: "Save Configuration" }).click();
    await waitForToast(page, "Configuration saved.");
  });

  test(title("A05"), async ({ page }) => {
    need("orgName", "A02");
    await asAdmin(page);
    await page.goto("/admin/school-years");
    const dialog = dialogOf(page);
    await openDialog(page, page.getByRole("button", { name: "New School Year" }), dialog);

    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const end = new Date(start.getFullYear(), start.getMonth() + 11, 28);
    const month = (d: Date): string => d.toLocaleString("en-US", { month: "short" });
    const empty = dialog.getByRole("button").filter({ hasText: "Select date" });

    await pickDate(page, empty.first(), start.getFullYear(), month(start), start.getDate());
    await pickDate(page, empty, end.getFullYear(), month(end), end.getDate());
    await dialog.getByRole("button", { name: "Create", exact: true }).click();

    const name = `SY ${start.getFullYear()}-${end.getFullYear()}`;
    await expect(page.getByText("School year created").first()).toBeVisible();
    const later = page.getByRole("button", { name: "Maybe later" });
    if (await later.isVisible()) await later.click();
    await expect(page.getByText(name).first()).toBeVisible();
  });

  test(title("A06"), async ({ page }) => {
    need("extension", "A03");
    await asAdmin(page);
    await page.goto("/admin/educators");
    await openDialog(page, page.getByRole("button", { name: "New Educator" }), dialogOf(page));
    await page.locator("#edu-fullname").fill(uniqueName("Edu"));
    await page.locator("#edu-email").fill(uniqueUsername("e2eedu"));
    await page.getByRole("button", { name: "Create Account" }).click();
    await expect(page.getByText("Educator account created", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Done" }).click();
  });

  test(title("A07"), async ({ page }) => {
    need("extension", "A03");
    await asAdmin(page);
    await page.goto("/admin/students");
    await openDialog(page, page.getByRole("button", { name: "New Student" }), dialogOf(page));
    await page.getByPlaceholder("e.g. Juan Dela Cruz").fill(uniqueName("Student"));
    await page.getByPlaceholder("e.g. juandelacruz").fill(uniqueUsername("stu"));
    await page.getByPlaceholder("e.g. STU-2024-001").fill(uniqueStudentNumber("STU"));
    await page.getByRole("button", { name: "Create Student" }).click();
    await expect(page.getByText("Student account created", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Done" }).click();
  });

  test(title("A08"), async ({ page }) => {
    need("orgName", "A02");
    await asAdmin(page);
    await page.goto("/admin/grading-scales");
    const dialog = dialogOf(page);
    await openDialog(page, page.getByRole("button", { name: "New Scale" }), dialog);
    await dialog.getByPlaceholder("e.g. Standard Grading Scale").fill(uniqueName("E2E Scale"));
    await dialog.getByRole("combobox").click();
    await page.getByRole("option", { name: "Junior High School", exact: true }).click();
    await dialog.getByRole("button", { name: "Create Scale" }).click();
    await waitForToast(page, "Grading scale created.");
  });
});