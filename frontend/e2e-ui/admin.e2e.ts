import { expect, test, type Page } from "@playwright/test";
import { login, pickDate, uniqueUsername } from "../e2e/helpers";
import { openDialog } from "../e2e/admin-setup/shared";
import { activeAdmin, read, save, write, type Account, type Role } from "./state";
import steps from "./steps.json";

const title = (id: string): string => `[${id}] ${steps.find((s) => s.id === id)?.title ?? id}`;
const dialogOf = (page: Page) => page.locator('[data-slot="dialog-content"]').last();
const rowOf = (page: Page, text: string | RegExp) => page.getByRole("row").filter({ hasText: text });

async function signIn(page: Page, email: string, password: string, path: string): Promise<void> {
  await page.goto("/login");
  await page.locator("#email").waitFor({ timeout: 30_000 });
  await login(page, email, password, path);
}

async function canSignIn(page: Page, email: string, password: string): Promise<boolean> {
  await page.goto("/login");
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  return page.waitForURL("**/admin/dashboard", { timeout: 10_000 }).then(() => true, () => false);
}

async function asPlatform(page: Page): Promise<void> {
  await signIn(page, process.env.E2E_PLATFORM_EMAIL ?? "platform@edutool.dev", process.env.E2E_PLATFORM_PASSWORD ?? "platform123", "/platform");
  await page.goto("/platform/admins");
}

async function asAdmin(page: Page, path: string): Promise<void> {
  const admin = activeAdmin();
  const profile = page.getByRole("dialog").filter({ hasText: "Set up your school profile" });
  await page.addLocatorHandler(profile, async () => {
    await profile.getByRole("button", { name: "Maybe later" }).click();
  });
  const welcome = page.getByRole("dialog").filter({ hasText: "Welcome, Admin!" });
  await page.addLocatorHandler(welcome, async () => {
    await welcome.getByRole("button", { name: "Not now" }).click();
  });
  await signIn(page, admin.email, admin.password, "/admin/dashboard");
  await page.goto(path);
  await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => undefined);
}

async function findAdmin(page: Page, email: string): Promise<boolean> {
  await page.getByPlaceholder("Search by name or email...").fill(email);
  return rowOf(page, email).first().waitFor({ timeout: 8_000 }).then(() => true, () => false);
}

async function createAdmin(page: Page, email: string): Promise<string | null> {
  await page.getByRole("button", { name: "Create Admin" }).click();
  await page.locator("#create-fullname").fill("E2E Admin");
  await page.locator("#create-email").fill(email);
  await page.getByRole("button", { name: "Create Account" }).click();
  const created = page.getByText("Admin account created");
  const exists = page.getByText(/may already be in use/i);
  await expect(created.or(exists).first()).toBeVisible();
  if (await created.isVisible()) {
    return (await dialogOf(page).locator(".select-all").innerText()).trim();
  }
  await dialogOf(page).getByRole("button", { name: "Cancel" }).click();
  return null;
}

async function resetFromRow(page: Page, text: string | RegExp): Promise<string> {
  await rowOf(page, text).getByRole("button", { name: "Reset Password" }).click();
  await dialogOf(page).getByRole("button", { name: "Reset Password" }).click();
  await expect(page.getByText("Password reset successfully").first()).toBeVisible();
  return (await dialogOf(page).locator(".select-all").innerText()).trim();
}

async function seedPeople(page: Page, role: Exclude<Role, "admin">, count: number): Promise<void> {
  const owner = activeAdmin().email;
  const tag = /admin(\d+)@/.exec(owner)?.[1] ?? "0";
  const label = role === "student" ? "Student" : "Educator";
  test.setTimeout(60_000 + count * 30_000);
  await asAdmin(page, `/admin/${role}s`);

  for (let n = 1; n <= count; n += 1) {
    await test.step(`${label} ${n} of ${count}`, async () => {
      const name = `E2E ${label} ${tag}-${n}`;
      const username = `e2e${role}${tag}x${n}`;
      const exact = new RegExp(`${name}(?!\\d)`);
      const known = read().accounts.find((a) => a.owner === owner && a.name === name);
      await page.getByPlaceholder(/Search by name or/).fill(name);
      const row = rowOf(page, exact);
      const found = await row.first().waitFor({ timeout: 5_000 }).then(() => true, () => false);

      if (found) {
        if (!known?.password || known.email.endsWith("(existing)")) {
          const email = /[\w.+-]+@[\w-]+(\.[\w-]+)+/.exec(await row.first().innerText())?.[0];
          if (!email) throw new Error(`No email shown in the row for ${name}.`);
          const password = await resetFromRow(page, exact);
          if (known) write({ ...read(), accounts: read().accounts.filter((a) => a.email !== known.email) });
          save({ role, name, email, password, owner });
          await page.keyboard.press("Escape");
          await expect(page.locator('[data-slot="dialog-content"]')).toHaveCount(0);
        }
        console.log(`reused ${name}`);
        return;
      }

      await openDialog(page, page.getByRole("button", { name: `New ${label}` }), dialogOf(page));
      if (role === "student") {
        await page.getByPlaceholder("e.g. Juan Dela Cruz").fill(name);
        await page.getByPlaceholder("e.g. juandelacruz").fill(username);
        await page.getByPlaceholder("e.g. STU-2024-001").fill(`STU-${tag}-${n}`);
        await page.getByRole("button", { name: "Create Student" }).click();
      } else {
        await page.locator("#edu-fullname").fill(name);
        await page.locator("#edu-email").fill(username);
        await page.getByRole("button", { name: "Create Account" }).click();
      }
      const created = page.getByText(`${label} account created`, { exact: true });
      const exists = page.getByText(/already exists|already be in use/i).first();
      await expect(created.or(exists).first()).toBeVisible();
      if (!(await created.isVisible())) {
        await dialogOf(page).getByRole("button", { name: "Cancel" }).click();
        await expect(page.locator('[data-slot="dialog-content"]')).toHaveCount(0);
        console.log(`skipped ${name}, it already exists`);
        return;
      }
      const email = (await dialogOf(page).getByText(/@/).first().innerText()).trim();
      const password = (await dialogOf(page).locator(".select-all").innerText()).trim();
      save({ role, name, email, password, owner });
      await dialogOf(page).getByRole("button", { name: "Done" }).click();
      await expect(page.locator('[data-slot="dialog-content"]')).toHaveCount(0);
      console.log(`created ${name}`);
    });
  }
}

test.describe("Admin flow", () => {
  test.describe.configure({ mode: "serial" });

  test(title("A01"), async ({ page }) => {
    const registry = read();
    let n = 1;
    let email = registry.active || `e2e.admin${n}@test.local`;
    const saved = registry.accounts.find((a) => a.email === email)?.password ?? "";
    if (!registry.fresh && saved && (await canSignIn(page, email, saved))) {
      write({ ...registry, active: email });
      console.log(`reused ${email}, skipped seeding`);
      return;
    }

    await asPlatform(page);
    let exists = await findAdmin(page, email);
    let password = "";
    for (;;) {
      if (!exists) {
        password = (await createAdmin(page, email)) ?? "";
        if (password) break;
        exists = true;
      }
      if (!registry.fresh) break;
      n += 1;
      email = `e2e.admin${n}@test.local`;
      exists = await findAdmin(page, email);
    }

    const created = Boolean(password);
    if (created) {
      registry.accounts = registry.accounts.filter((a) => a.owner !== email);
    } else {
      if (!(await findAdmin(page, email))) {
        throw new Error(`${email} already exists but is not in the admin list. Click New test admin on the Accounts page.`);
      }
      password = await resetFromRow(page, email);
    }
    write({ ...registry, active: email, fresh: false });
    save({ role: "admin", name: email.split("@")[0], email, password, owner: email });
    console.log(`${created ? "created" : "reused"} ${email}`);
  });

  test(title("A02"), async ({ page }) => {
    await asAdmin(page, "/admin/organization");
    const existing = page.getByText("Email Extension", { exact: true });
    const field = page.locator("#org-name");
    await expect(existing.or(field).first()).toBeVisible();
    if (await existing.isVisible()) return;
    await field.fill(`E2E Org ${activeAdmin().name}`);
    await page.getByRole("button", { name: "Create Organization", exact: true }).click();
    await expect(existing).toBeVisible();
  });

  test(title("A03"), async ({ page }) => {
    await asAdmin(page, "/admin/organization");
    await expect(page.getByText("Email Extension", { exact: true })).toBeVisible();
    if (!(await page.getByText("No extension set").isVisible())) return;
    await page.getByRole("button", { name: "Set Extension" }).click();
    await page.getByPlaceholder("example.com").fill(`${uniqueUsername("e2eorg")}.edu`);
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Set Extension", exact: true }).last().click();
    await expect(page.getByText("Email extension saved successfully.")).toBeVisible();
  });

  test(title("A04"), async ({ page }) => {
    await asAdmin(page, "/admin/data-seeder");
    const department = page.getByRole("button", { name: "Junior High School", exact: true });
    const edit = page.getByRole("button", { name: "Edit", exact: true });
    await expect(department.or(edit).first()).toBeVisible();
    if (await edit.isVisible()) return;
    await department.click();
    await page.getByRole("button", { name: "Save Configuration" }).click();
    await expect(page.getByText("Configuration saved.").first()).toBeVisible();
  });

  test(title("A05"), async ({ page }) => {
    await asAdmin(page, "/admin/school-years");
    const existing = page.getByText(/SY \d{4}-\d{4}/);
    await expect(existing.or(page.getByText("No school years yet")).first()).toBeVisible();
    if ((await existing.count()) > 0) return;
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
    await expect(page.getByText("School year created").first()).toBeVisible();
  });

  test(title("A06"), async ({ page }) => {
    await seedPeople(page, "educator", Number(process.env.E2E_EDUCATORS ?? 1));
  });

  test(title("A07"), async ({ page }) => {
    await seedPeople(page, "student", Number(process.env.E2E_STUDENTS ?? 1));
  });

  test(title("A08"), async ({ page }) => {
    await asAdmin(page, "/admin/grading-scales");
    if ((await page.getByText("E2E Scale").count()) > 0) return;
    const dialog = dialogOf(page);
    await openDialog(page, page.getByRole("button", { name: "New Scale" }), dialog);
    await dialog.getByPlaceholder("e.g. Standard Grading Scale").fill("E2E Scale");
    await dialog.getByRole("combobox").click();
    await page.getByRole("option", { name: "Junior High School", exact: true }).click();
    await dialog.getByRole("button", { name: "Create Scale" }).click();
    await expect(page.getByText("Grading scale created.")).toBeVisible();
  });
});

for (const action of ["reset", "delete"] as const) {
  const id = action === "reset" ? "R01" : "D01";

  test(`[${id}] ${action} test account`, async ({ page }) => {
    const target: Account | undefined = read().accounts.find((a) => a.email === process.env.E2E_TARGET);
    test.skip(!target, "No account selected");
    if (!target) return;
    const registry = read();

    if (target.role === "admin") {
      await asPlatform(page);
      await findAdmin(page, target.email);
      if (action === "reset") {
        save({ ...target, password: await resetFromRow(page, target.email) });
        return;
      }
      await rowOf(page, target.email).getByRole("button", { name: "Block", exact: true }).click();
      await dialogOf(page).getByRole("button", { name: "Block", exact: true }).click();
      await expect(page.getByText("Admin blocked.")).toBeVisible();
    } else if (action === "reset" || target.role === "educator") {
      write({ ...registry, active: target.owner });
      await asAdmin(page, `/admin/${target.role}s`);
      await page.getByPlaceholder(/Search by name or/).fill(target.name);
      await expect(rowOf(page, target.name)).toHaveCount(1);
      if (action === "reset") {
        const password = await resetFromRow(page, target.name);
        write(registry);
        save({ ...target, password });
        return;
      }
      await rowOf(page, target.name).getByRole("button", { name: "Delete" }).click();
      await dialogOf(page).getByRole("button", { name: "Delete Educator" }).click();
      await expect(rowOf(page, target.name)).toHaveCount(0);
    }

    registry.accounts = registry.accounts.filter((a) => a.email !== target.email);
    write({ ...registry, active: registry.active === target.email ? "" : registry.active });
  });
}