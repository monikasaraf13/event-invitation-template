import { chromium } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const browser = await chromium.launch({
  headless: true,
  ...(process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH }
    : {}),
});
const page = await browser.newPage();
const base = process.env.TEST_URL || "http://localhost:3000";
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await mkdir("../../work/qa", { recursive: true });
for (const width of [1440, 1280, 1024, 768, 430, 390]) {
  await page.setViewportSize({ width, height: 1000 });
  await page.goto(base);
  await page.evaluate(() => document.fonts.ready);
  await page.locator("footer").scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(350);
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
    false,
    `overflow ${width}`,
  );
  const audit = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  assert.deepEqual(
    audit.violations.map((v) => ({
      id: v.id,
      nodes: v.nodes.map((n) => n.target),
    })),
    [],
    `accessibility ${width}`,
  );
  await page.screenshot({ path: `../../work/qa/${width}.png`, fullPage: true });
  console.log(`Layout + accessibility ${width}: pass`);
}
await page.setViewportSize({ width: 390, height: 844 });
await page.getByRole("button", { name: "Открыть меню" }).click();
await page.locator('nav a[href="#agenda"]').click();
assert.equal(
  await page
    .getByRole("button", { name: "Открыть меню" })
    .getAttribute("aria-expanded"),
  "false",
);
const anchors = await page
  .locator('a[href^="#"]')
  .evaluateAll((as) => as.map((a) => a.getAttribute("href")));
for (const a of anchors) assert.ok(await page.locator(a).count(), a);
await page.getByRole("button", { name: /02 BIG DATA/ }).click();
await page.getByText("Данные, которые помогают").waitFor();
await page.locator("summary").first().click();
assert.ok(
  (await page.locator("details").first().getAttribute("open")) !== null,
);
await page.getByRole("button", { name: "Отправить заявку" }).click();
await page.getByText("Заполните поле").first().waitFor();
assert.equal(
  await page
    .locator("#firstName")
    .evaluate((el) => el === document.activeElement),
  true,
);
for (const [name, value] of Object.entries({
  firstName: "Анна",
  lastName: "Тест",
  company: "Тест",
  jobTitle: "Директор",
  email: "test@example.com",
  phone: "+998901234567",
}))
  await page.locator("#" + name).fill(value);
await page.locator('input[name="consent"]').check();
await page.route("**/api/registrations", (route) =>
  route.fulfill({
    status: 503,
    contentType: "application/json",
    body: JSON.stringify({
      message: "Не удалось сохранить заявку. Попробуйте позже.",
    }),
  }),
);
await page.getByRole("button", { name: "Отправить заявку" }).click();
await page.getByRole("alert").waitFor();
await page.unroute("**/api/registrations");
await page.route("**/api/registrations", async (route) => {
  await new Promise((r) => setTimeout(r, 500));
  await route.fulfill({
    status: 202,
    contentType: "application/json",
    body: '{"ok":true}',
  });
});
await page.getByRole("button", { name: "Отправить заявку" }).click();
assert.equal(
  await page.getByRole("button", { name: "Отправляем…" }).isDisabled(),
  true,
);
await page.getByText("ЗАЯВКА ПОЛУЧЕНА").waitFor();
await page.screenshot({ path: "../../work/qa/success.png" });
await page.emulateMedia({ reducedMotion: "reduce" });
assert.equal(
  await page
    .locator(".orbital")
    .evaluate((el) => getComputedStyle(el).animationName),
  "none",
);
assert.deepEqual(errors, []);
console.log(
  "Menu, anchors, ecosystem, FAQ, validation, error/loading/success, reduced motion: pass",
);
await browser.close();
