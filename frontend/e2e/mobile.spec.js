import { devices, expect, test } from "@playwright/test";
import { api, loginAs, waitForApp } from "./helpers.js";

// Телефон: нічого не смикається, не вилазить за екран, у кнопки легко влучити
const { defaultBrowserType, ...phone } = devices["Pixel 7"];
test.use({ ...phone, reducedMotion: "no-preference" });

const PAGES = ["/", "/subjects", "/subjects/db", "task", "/submissions", "/billing", "/messages", "/notifications", "/saved", "/settings", "/u/me", "/u/me?tab=reports", "/ai", "/offer"];

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.__shifts = [];
    new PerformanceObserver((l) => l.getEntries().forEach((e) => {
      if (!e.hadRecentInput) window.__shifts.push({ v: e.value, at: Math.round(e.startTime), who: (e.sources || []).slice(0, 3).map((s) => (s.node?.className?.toString?.() || s.node?.nodeName || "?").slice(0, 60)) });
    })).observe({ type: "layout-shift", buffered: true });
  });
});

for (const path of PAGES) {
  test(`телефон ${path}: без зсувів, горизонтальної прокрутки й дрібних кнопок`, async ({ page, request }) => {
    const olena = await loginAs(page, request, "Олена");
    const url = path === "task" ? `/tasks/${(await (await api(request, olena, "GET", "/subjects/db/tasks?kind=lab")).json()).items[0].id}` : path;
    await page.goto(url);
    await waitForApp(page);
    await page.waitForTimeout(1500);
    const r = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - innerWidth,
      cls: window.__shifts.reduce((s, x) => s + x.v, 0),
      shifts: window.__shifts.filter((x) => x.v > 0.01),
      zoom: [...document.querySelectorAll("input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea, select")].filter((e) => e.offsetParent && parseFloat(getComputedStyle(e).fontSize) < 16).length,
      small: [...document.querySelectorAll("button, nav a")].filter((e) => e.offsetParent && !e.closest(".sr-only")).map((e) => [e, e.getBoundingClientRect()]).filter(([, b]) => b.width && (b.height < 36)).map(([e, b]) => `${(e.getAttribute("aria-label") || e.textContent).trim().slice(0, 24)} ${Math.round(b.height)}`),
    }));
    await page.screenshot({ path: test.info().outputPath("page.png") });
    expect(r, JSON.stringify(r)).toMatchObject({ overflow: 0, zoom: 0, small: [] });
    expect(r.cls, JSON.stringify(r.shifts)).toBeLessThan(0.05);
  });
}

test("прокрутка: заголовок сторінки лишається вгорі й нічого його не закриває", async ({ page, request }) => {
  await loginAs(page, request, "Олена", "/billing");
  await page.evaluate(() => document.querySelector("#main > div").style.setProperty("min-height", "3000px"));
  await page.evaluate(() => scrollTo(0, 900));
  const h1 = page.getByRole("heading", { name: "Генерації", level: 1 });
  expect(await h1.evaluate((e) => { const b = e.getBoundingClientRect(); return document.elementFromPoint(b.left + 5, b.top + b.height / 2) === e; })).toBe(true);
});

test("нічого не лежить поверх кнопки «Подати свій варіант»; вікно відкривається аркушем знизу", async ({ page, request }) => {
  const olena = await loginAs(page, request, "Олена");
  const id = (await (await api(request, olena, "GET", "/subjects/db/tasks?kind=lab")).json()).items[0].id;
  await page.goto(`/tasks/${id}`);
  await waitForApp(page);
  expect(await page.locator("canvas").count()).toBe(0);
  await page.getByRole("button", { name: "Подати свій варіант" }).first().click();
  const d = page.getByRole("dialog", { name: "Подати свій варіант" });
  await page.waitForTimeout(500);
  const b = await d.boundingBox();
  const vp = page.viewportSize();
  expect([b.x, Math.round(b.width), Math.round(b.y + b.height)]).toEqual([0, vp.width, vp.height]);
  expect(await page.evaluate(() => getComputedStyle(document.body).overflowY)).toBe("hidden");
  await page.screenshot({ path: test.info().outputPath("dialog.png") });
});

test("меню телефона: усі розділи, налаштування, фон не прокручується", async ({ page, request }) => {
  await loginAs(page, request, "Олена", "/");
  await page.getByRole("button", { name: "Відкрити меню" }).click();
  const m = page.getByRole("dialog", { name: "Меню" });
  for (const n of ["Головна", "AI", "Збережене", "Налаштування"]) await expect(m.getByRole("link", { name: new RegExp(`^${n}`) })).toBeVisible();
  expect(await page.evaluate(() => getComputedStyle(document.body).overflowY)).toBe("hidden");
  await page.screenshot({ path: test.info().outputPath("menu.png") });
  await m.getByRole("link", { name: "Налаштування" }).click();
  await expect(page).toHaveURL(/settings/);
  await expect(m).toHaveCount(0);
});

test("реєстрація не стрибає: пізня відповідь про Google, помилка, вимоги до пароля", async ({ page }) => {
  const cfg = await (await page.request.get("/api/config")).json();
  await page.route("**/api/config", (r) => r.fulfill({ json: { ...cfg, mode: "supabase" } }));
  await page.route("https://supabase.test/auth/v1/settings", async (r) => { await new Promise((ok) => setTimeout(ok, 1500)); return r.fulfill({ json: { external: { google: true } } }); });
  await page.goto("/login");
  await waitForApp(page);
  const email = page.getByLabel("Email");
  await email.waitFor();
  await page.waitForTimeout(1000);
  const before = (await email.boundingBox()).y;
  await page.getByRole("button", { name: "Продовжити з Google" }).waitFor();
  expect(Math.abs((await email.boundingBox()).y - before)).toBeLessThan(2);
  expect(await page.evaluate(() => window.__shifts.reduce((s, x) => s + x.v, 0))).toBeLessThan(0.05);
  // помилка не має повторно запускати появу полів
  await page.getByRole("button", { name: "Увійти", exact: true }).click();
  expect(await email.evaluate((e) => getComputedStyle(e.closest("form").firstElementChild).opacity)).toBe("1");
});

for (const width of [320, 360, 412]) {
  test(`лендинг ${width}px: усе в межах екрана, розділи з'являються, кнопки ведуть на вхід`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await page.goto("/");
    const cta = page.getByRole("link", { name: "Приєднатися безкоштовно" }).first();
    await expect(cta).toBeVisible();
    await page.waitForTimeout(1500);
    const r = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - innerWidth,
      h1: Math.max(...[...document.querySelectorAll(".lp h1, .lp h1 span")].map((e) => e.getBoundingClientRect().right)) <= innerWidth,
      // слово заголовка не ширше за екран (сторінка обрізає зайве, тому overflow цього не бачить)
      words: [...document.querySelectorAll(".lp h1, .lp h2, .lp h3, .lp .lp-cta")].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent),
      cls: window.__shifts.reduce((s, x) => s + x.v, 0),
    }));
    expect(r, JSON.stringify(r)).toMatchObject({ overflow: 0, h1: true, words: [] });
    expect(r.cls).toBeLessThan(0.1);
    await expect(page.locator(".lp-bar")).toBeHidden();
    await page.locator("#l-sections").scrollIntoViewIfNeeded();
    await page.evaluate(() => scrollBy(0, 500));
    await expect(page.locator(".lp-bar a")).toBeInViewport();
    for (const s of ["#l-steps", "#l-faq", ".lp-final"]) {
      await page.locator(s).scrollIntoViewIfNeeded();
      await expect(page.locator(s)).not.toHaveClass(/lp-wait/);
    }
    await page.evaluate(() => scrollTo(0, 0));
    await cta.evaluate((e) => e.click()); // кнопка підстрибує — звичайний клік чекав би на спокій
    await expect(page).toHaveURL(/\/login$/);
  });
}

test("лендинг: React підхоплює анімації готового HTML, а не починає їх знову", async ({ page }) => {
  await page.route(/assets\/index-.*\.js/, async (route) => { await new Promise((r) => setTimeout(r, 1500)); await route.continue(); });
  await page.goto("/", { waitUntil: "load" });
  await expect.poll(() => page.locator(".lp").getAttribute("style")).toContain("--lead");
  const r = await page.evaluate(() => ({ lead: parseFloat(getComputedStyle(document.querySelector(".lp")).getPropertyValue("--lead")), h1: getComputedStyle(document.querySelector(".lp h1")).opacity }));
  expect(r.lead).toBeLessThan(-500);
  expect(r.h1).toBe("1");
});
