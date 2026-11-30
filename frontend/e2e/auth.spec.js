import { expect, test } from "@playwright/test";
import { loginAs, waitForApp } from "./helpers.js";

// Справжні форми Supabase Auth з підміненими відповідями: мережа назовні не потрібна
async function openAuth(page) {
  const cfg = await (await page.request.get("/api/config")).json();
  await page.route("**/api/config", (r) => r.fulfill({ json: { ...cfg, mode: "supabase" } }));
  await page.route("https://supabase.test/auth/v1/settings", (r) => r.fulfill({ json: { external: { google: true } } }));
  await page.goto("/login");
  await waitForApp(page);
}
const fits = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
const shot = (page, name) => page.screenshot({ path: test.info().outputPath(`${name}.png`), fullPage: true });

for (const [width, height] of [[320, 568], [390, 844], [1440, 900]]) {
  test(`вхід і реєстрація на ${width}px: перемикач, вимоги до пароля, код із листа`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openAuth(page);
    await expect(page.getByRole("heading", { name: "З поверненням" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Продовжити з Google" })).toBeVisible();
    // менше 16px — iPhone наближає сторінку під час введення
    expect(await page.getByLabel("Email").evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(16);
    await fits(page); await shot(page, "signin");

    await page.getByRole("button", { name: "Реєстрація", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Створити акаунт" })).toBeVisible();
    await expect(page.getByText("Містить цифру")).toHaveCount(0);
    await fits(page); await shot(page, "signup");
    await page.getByLabel("Ім'я та прізвище").fill("Олена Коваль");
    await page.getByLabel("Email").fill("olena@gmial.com");
    await page.getByLabel("Пароль", { exact: true }).click();
    await page.getByRole("button", { name: "olena@gmail.com" }).click();
    await page.getByLabel("Пароль", { exact: true }).fill("abc");
    await page.getByRole("button", { name: "Створити акаунт" }).click();
    await expect(page.getByText("Містить цифру")).toBeVisible();
    await fits(page); await shot(page, "rules");

    let body;
    await page.route("https://supabase.test/auth/v1/signup**", (r) => { body = r.request().postDataJSON(); return r.fulfill({ json: { id: "u", email: body.email, identities: [{ id: "1" }] } }); });
    await page.getByLabel("Пароль", { exact: true }).fill("Дуже-надійний7");
    await page.getByRole("button", { name: "Створити акаунт" }).click();
    await expect(page.getByRole("heading", { name: "Підтвердіть пошту" })).toBeVisible();
    expect(body.email).toBe("olena@gmail.com");
    await page.route("https://supabase.test/auth/v1/verify**", (r) => r.fulfill({ status: 403, json: { code: "otp_expired", msg: "Token has expired or is invalid" } }));
    await page.getByLabel(/Код підтвердження/).pressSequentially("123");
    await fits(page); await shot(page, "code");
    await page.getByLabel(/Код підтвердження/).fill("123456");
    await expect(page.getByRole("alert")).toContainText("Код неправильний");
  });
}

test("неправильний пароль і відновлення", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openAuth(page);
  await page.route("https://supabase.test/auth/v1/token**", (r) => r.fulfill({ status: 400, json: { code: "invalid_credentials", msg: "Invalid login credentials" } }));
  await page.getByLabel("Email").fill("a@gmail.com");
  await page.getByLabel("Пароль", { exact: true }).fill("x");
  await page.getByRole("button", { name: "Увійти", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Неправильний email або пароль");
  await page.getByRole("button", { name: "Забули пароль?" }).click();
  await expect(page.getByRole("heading", { name: "Відновлення пароля" })).toBeVisible();
  await page.getByRole("button", { name: "Назад" }).click();
  await expect(page.getByRole("heading", { name: "З поверненням" })).toBeVisible();
});

for (const scheme of ["light", "dark"]) {
  test(`онбординг на телефоні, тема ${scheme}`, async ({ page, request }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.setViewportSize({ width: 360, height: 740 });
    await page.route("**/api/me", async (r) => {
      if (r.request().method() !== "GET") return r.continue();
      const me = await (await r.fetch()).json();
      return r.fulfill({ json: { ...me, memberships: me.memberships.map((m) => ({ ...m, onboarded: false })) } });
    });
    await loginAs(page, request, "Олена", "/onboarding");
    await expect(page.getByRole("heading", { name: "Оберіть університет" })).toBeVisible();
    await page.getByRole("radio", { name: /Політех/ }).click();
    await fits(page); await shot(page, `onb1-${scheme}`);
    await page.getByRole("button", { name: "Далі" }).click();
    await expect(page.getByRole("heading", { name: "Навчальний контекст" })).toBeVisible();
    await fits(page); await shot(page, `onb2-${scheme}`);
    if (scheme === "dark") { // курс обирається дотиком; не зберігаємо, щоб не змінити демо-дані
      await page.getByText("3", { exact: true }).click();
      await expect(page.getByRole("radio", { name: "3", exact: true })).toBeChecked();
      return;
    }
    await page.getByRole("button", { name: "Далі" }).click();
    await expect(page.getByRole("heading", { name: "Підпишіться на предмети" })).toBeVisible();
    await fits(page); await shot(page, "onb3");
  });
}

test("з увімкненою анімацією панель і поля видно й ними можна користуватися", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 390, height: 844 });
  await openAuth(page);
  await page.getByRole("button", { name: "Реєстрація", exact: true }).click();
  await page.getByLabel("Ім'я та прізвище").fill("Олена");
  await page.waitForTimeout(900);
  const b = page.getByRole("button", { name: "Створити акаунт" });
  expect(await b.evaluate((e) => [getComputedStyle(e).opacity, e.offsetHeight])).toEqual(["1", 54]);
  await fits(page); await shot(page, "motion");
});
