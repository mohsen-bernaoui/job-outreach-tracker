import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const MAIL = "http://localhost:4725/api/v1";

async function noSeriousViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
}

async function demo(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Try the demo" }).click();
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
}

test("a campaign sends real mail and the opt-out link works", async ({ page, request }) => {
  await demo(page);
  await page.getByRole("link", { name: "Companies" }).click();
  await page.getByRole("checkbox", { name: "Select Northwind Labs" }).check();
  await page.getByRole("checkbox", { name: "Select Blue Harbor Software" }).check();
  await page.getByLabel("Campaign name").fill("First round");
  await page.getByRole("button", { name: "Create campaign" }).click();
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.getByText("2 of 2 sent")).toBeVisible({ timeout: 40_000 });

  const inbox = await (await request.get(`${MAIL}/messages`)).json();
  const mail = inbox.messages.find((m: any) => m.To[0].Address === "jobs@northwind-labs.example.com");
  const { Text } = await (await request.get(`${MAIL}/message/${mail.ID}`)).json();
  expect(Text).toContain("Northwind Labs");

  await page.goto(/http:\/\/localhost:4700\/api\/t\/unsubscribe\/[\w-]+/.exec(Text)![0]);
  await page.getByRole("button", { name: "Do not contact me again" }).click();
  await expect(page.getByRole("heading", { name: "Done" })).toBeVisible();
  await page.goto("/companies");
  await expect(page.getByRole("row", { name: /Northwind Labs/ })).toContainText("Do not contact");
});

for (const width of [1280, 360]) {
  test(`every page passes axe and fits at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    await noSeriousViolations(page);
    await demo(page);
    for (const path of ["/", "/companies", "/templates", "/campaigns", "/settings"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.getByText("Loading…")).toHaveCount(0);
      await noSeriousViolations(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(0);
    }
  });
}
