import { expect, test } from "@playwright/test";

test("turns a typed pay into kilos and shares it without sending anything first", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  // The page promises the number goes nowhere: from here on, only static code may load.
  const sent: string[] = [];
  page.on("request", (request) => {
    if (!new URL(request.url()).pathname.startsWith("/_next/static/")) sent.push(request.url());
  });

  const pay = page.getByLabel("¿Cuánto te cae en la cuenta por mes?");
  await pay.fill("1200000");
  await expect(pay).toHaveValue("1.200.000");
  await expect(page.locator(".result .sr-only")).toHaveText("Cobrás 71 kilos de asado.");

  // Headless Chromium cannot share files, so the tap falls back to copying the link.
  await page.getByRole("button", { name: "Compartir" }).click();
  await page.getByRole("button", { name: "Copiar link" }).click();
  await expect(page.getByText("Link copiado")).toBeVisible();
  expect(sent).toEqual([]);

  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(new URL(link).pathname).toBe("/c/p/asado/71/452/202609");
  await page.goto(link);
  await expect(page.getByText("Alguien cobra 71 kilos de asado. ¿Y vos?")).toBeVisible();
});
