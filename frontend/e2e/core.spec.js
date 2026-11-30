import { expect, test } from "@playwright/test";
import { api, loginAs, waitForApp } from "./helpers.js";

async function firstTaskId(request, user) {
  const r = await api(request, user, "GET", "/subjects/db/tasks?kind=lab");
  return (await r.json()).items[0].id;
}

test.describe("Вхід і навігація", () => {
  test("після входу — головна з дедлайнами, у меню один пункт «Предмети»", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "Увійти", exact: true }).click();
    await waitForApp(page);
    await expect(page.getByRole("heading", { name: "Демо-режим" })).toBeVisible();
    await page.getByText("Олена Коваль").click();
    await expect(page.getByRole("heading", { name: /Найближчі дедлайни/ })).toBeVisible();
    await expect(page.getByRole("heading", { name: /Нещодавно опубліковані|Популярні матеріали/ })).toBeVisible();
    const nav = page.getByRole("navigation", { name: "Основна навігація" });
    for (const item of ["Головна", "Предмети", "Мої подання", "AI", "Збережене", "Повідомлення", "Сповіщення", "Профіль"]) {
      await expect(nav.getByRole("link", { name: new RegExp(`^${item}(,|$)`) })).toBeVisible();
    }
    await expect(nav.getByRole("link", { name: /^Матеріали/ })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: /^Запитання/ })).toHaveCount(0);
    // Довільних публічних дописів більше немає
    await expect(page.getByRole("button", { name: /Створити/ })).toHaveCount(0);
  });

  test("основні сторінки відкриваються без помилок, старі маршрути ведуть до предметів", async ({ page, request }) => {
    test.setTimeout(120_000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const olena = await loginAs(page, request, "Олена");
    const pages = [
      ["/subjects", "Предмети"], ["/submissions", "Мої подання"], ["/saved", "Збережене"],
      ["/notifications", "Сповіщення"], ["/messages", "Повідомлення"], ["/settings", "Налаштування"], ["/ai", "SOON"],
      [`/tasks/${await firstTaskId(request, olena)}`, "Проєктування ER-моделі"],
    ];
    for (const [path, heading] of pages) {
      await page.goto(path);
      await expect(page.getByRole("heading", { name: heading, exact: true }).first()).toBeVisible();
    }
    for (const old of ["/materials", "/questions"]) {
      await page.goto(old);
      await expect(page).toHaveURL(/\/subjects$/);
    }
    expect(errors).toEqual([]);
  });

  test("вкладка розділу предмета зберігається в URL і переживає повернення назад", async ({ page, request }) => {
    await loginAs(page, request, "Олена", "/subjects/db");
    await page.getByRole("tab", { name: /Практичні/ }).click();
    await expect(page).toHaveURL(/tab=practical/);
    await page.getByRole("link", { name: /Реляційна алгебра/ }).click();
    await expect(page).toHaveURL(/\/tasks\//);
    await page.goBack();
    await expect(page.getByRole("tab", { name: /Практичні/ })).toHaveAttribute("aria-selected", "true");
  });
});

test.describe("Юридичні сторінки", () => {
  test("публічна оферта доступна без входу: ціни, повернення, реквізити", async ({ page }) => {
    await page.goto("/offer");
    await expect(page.getByRole("heading", { name: "Публічна оферта" })).toBeVisible();
    await expect(page.getByText(/Одна генерація — 47/)).toBeVisible();
    await expect(page.getByRole("heading", { name: "5. Повернення коштів" })).toBeVisible();
    // реквізитів у тестовому оточенні немає — замість них чесне повідомлення
    await expect(page.getByText(/Реквізити продавця буде опубліковано/)).toBeVisible();
    await expect(page).toHaveTitle(/Публічна оферта/);
    await page.getByRole("link", { name: "Конфіденційність" }).click();
    await expect(page.getByText(/monobank/).first()).toBeVisible();
  });
});

test.describe("Публічна оболонка сайту", () => {
  test("лендинг: готовий HTML для пошуковиків, розмітка, після входу — застосунок", async ({ page, request }) => {
    const html = await (await request.get("/")).text();
    expect(html.match(/<h1.*?<\/h1>/s)[0].replace(/<[^>]+>/g, "")).toBe("UniPars — взаємодопомога студентів ЛНУ");
    expect(html).toContain('<link rel="canonical" href="https://unipars.org/" />');
    const ld = JSON.parse(html.match(/application\/ld\+json">(.*?)<\/script>/s)[1]);
    expect(ld["@graph"].map((x) => x["@type"])).toEqual(["Organization", "WebSite", "FAQPage"]);
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("UniPars");
    await expect(page.getByText("Що таке UniPars?")).toBeVisible();
    await page.goto("/subjects");
    await waitForApp(page);
    await expect(page.getByRole("heading", { name: "Демо-режим" })).toBeVisible();
    await loginAs(page, request, "Олена", "/");
    await expect(page.getByRole("heading", { name: /Найближчі дедлайни/ })).toBeVisible();
    await page.goto("/login");
    await expect(page).toHaveURL(/\/$/);
  });

  test("404 без входу: зрозуміла сторінка, noindex, шлях на головну", async ({ page }) => {
    await page.goto("/nema/takoi-storinky");
    await expect(page.getByRole("heading", { name: "Сторінку не знайдено" })).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex");
    await page.getByRole("link", { name: "На головну" }).click();
    await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
    await expect(page).toHaveTitle("UniPars — платформа взаємодопомоги студентів");
  });

  test("прев'ю посилань, robots і sitemap віддаються, заголовок сторінки змінюється", async ({ page, request }) => {
    const html = await (await request.get("/")).text();
    expect(html).toContain('property="og:image" content="https://unipars.org/og.png"');
    expect((await request.get("/og.png")).headers()["content-type"]).toContain("image/png");
    expect(await (await request.get("/robots.txt")).text()).toContain("Sitemap: https://unipars.org/sitemap.xml");
    expect(await (await request.get("/sitemap.xml")).text()).toContain("<loc>https://unipars.org/offer</loc>");
    await loginAs(page, request, "Олена", "/notifications");
    await expect(page).toHaveTitle("Сповіщення — UniPars");
  });
});

test.describe("Повернення коштів", () => {
  test("адміністратор платформи повертає невикористані генерації, студент бачить повернення", async ({ page, request }) => {
    // студент купує 2 генерації (тестова оплата)
    await loginAs(page, request, "Максим", "/billing");
    await page.getByRole("button", { name: /Купити 1 за/ }).click();
    await page.getByRole("button", { name: /Оплатити 47/ }).click();
    await expect(page).toHaveURL(/\/billing\/return\//);
    // адміністратор платформи: Керування → Оплати → Повернути
    await loginAs(page, request, "Тарас", "/admin?tab=payments");
    await page.getByRole("button", { name: "Повернути кошти: Максим Бойко" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Повернення коштів" });
    await expect(dialog.getByText("До повернення: 47 ₴")).toBeVisible();
    await dialog.getByPlaceholder(/запит студента/).fill("запит студента в підтримку");
    await dialog.getByRole("button", { name: "Повернути" }).click();
    await expect(page.getByText(/47 ₴ — повернено/).first()).toBeVisible();
    // студент: генерацію списано, в історії — повернення, прийшло сповіщення
    await loginAs(page, request, "Максим", "/billing");
    await expect(page.getByText("Повернено 47 ₴").first()).toBeVisible();
  });

  test("студент і адміністратор університету не бачать вкладки «Оплати»", async ({ page, request }) => {
    await loginAs(page, request, "Андрій", "/admin");
    await expect(page.getByRole("tab", { name: "Учасники" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Оплати" })).toHaveCount(0);
  });
});

test.describe("Права доступу", () => {
  test("студент іншого університету не бачить завдання й питання", async ({ page, request }) => {
    const olena = await loginAs(page, request, "Олена");
    const id = await firstTaskId(request, olena);
    await loginAs(page, request, "Софія", `/tasks/${id}`);
    await expect(page.getByText(/не є учасником|не знайдено/i).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Подати свій варіант" })).toHaveCount(0);
  });

  test("пункт «Керування» бачить лише адміністрація, черга подань відкривається першою", async ({ page, request }) => {
    await loginAs(page, request, "Олена");
    await expect(page.getByRole("link", { name: /^Керування/ })).toHaveCount(0);
    await loginAs(page, request, "Андрій");
    await page.getByRole("link", { name: /^Керування/ }).first().click();
    await expect(page.getByRole("heading", { name: "Керування університетом" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Подання" })).toHaveAttribute("aria-selected", "true");
    await page.getByRole("tab", { name: "Розподіл" }).click();
    await expect(page.getByText("normalization-3nf.pdf")).toBeVisible();
    await page.getByRole("tab", { name: "Учасники" }).click();
    await expect(page.locator("#main").getByText("Олена Коваль")).toBeVisible();
  });

  test("поки AI не запущено — сторінка під склом із SOON, кнопки AI заблоковані", async ({ page, request }) => {
    await loginAs(page, request, "Олена", "/ai");
    await expect(page.getByText("SOON", { exact: true }).first()).toBeVisible();
    await expect(page.getByRole("heading", { name: "Чим допомогти з навчанням?" })).toHaveCount(0);
    await page.goto("/subjects/algo?tab=questions");
    await page.locator("#main li a").first().click();
    await expect(page.getByLabel("AI — незабаром").first()).toBeVisible();
  });
});

test.describe("Новини", () => {
  test("без новин блок «Новини» лишається з повідомленням «Наразі новин немає»", async ({ page, request }) => {
    await page.route("**/api/news**", (r) => r.fulfill({ status: 503, body: "{}" }));
    await loginAs(page, request, "Олена");
    const rail = page.getByRole("complementary", { name: "Допоміжна панель" });
    await expect(rail.getByRole("heading", { name: "Новини" })).toBeVisible();
    await expect(rail.getByText("Наразі новин немає")).toBeVisible();
  });

  test("на вузькому екрані новини стоять між дедлайнами й добіркою матеріалів", async ({ page, request }) => {
    await page.setViewportSize({ width: 1024, height: 900 });
    await loginAs(page, request, "Олена");
    const headings = await page.locator("#main h2").allTextContents();
    const i = (re) => headings.findIndex((h) => re.test(h));
    expect(i(/Найближчі дедлайни/)).toBeGreaterThanOrEqual(0);
    expect(i(/Найближчі дедлайни/)).toBeLessThan(i(/^Новини$/));
    expect(i(/^Новини$/)).toBeLessThan(i(/Нещодавно опубліковані|Популярні матеріали/));
  });
});

test.describe("Адаптивність", () => {
  for (const width of [360, 390, 768, 1024, 1440]) {
    test(`ширина ${width}px: без горизонтальної прокрутки на ключових сторінках`, async ({ page, request }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width, height: 900 });
      const andrii = await loginAs(page, request, "Андрій");
      const task = await firstTaskId(request, andrii);
      for (const path of ["/", "/subjects", "/subjects/db", "/subjects/db?tab=questions", `/tasks/${task}`, "/submissions", "/admin", "/admin?tab=assign"]) {
        await page.goto(path);
        await page.waitForLoadState("networkidle");
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `горизонтальна прокрутка на ${path} (${width}px)`).toBeLessThanOrEqual(0);
      }
      await page.goto(`/tasks/${task}`);
      await page.getByRole("button", { name: "Подати свій варіант" }).first().click();
      const box = await page.getByRole("dialog", { name: "Подати свій варіант" }).boundingBox();
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      if (width < 768) await expect(page.getByRole("navigation", { name: "Нижня навігація" })).toBeVisible();
    });
  }
});
