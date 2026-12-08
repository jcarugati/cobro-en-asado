import { expect, test } from "@playwright/test";

// Path, page title (what a chat preview shows), and the banner the person who opens the link sees.
const shared = [
  ["/c/p/asado/71/452/202609", "Alguien cobra 71 kilos de asado. ¿Y vos?", "Alguien cobra 71 kilos de asado. ¿Y vos?"],
  ["/c/o/asado/60/452/202609", "Alguien cobra 60 kilos de asado a precio de su carnicería. ¿Y vos?", "Alguien cobra 60 kilos de asado a precio de su carnicería. ¿Y vos?"],
  ["/c/t/asado/161/71/201901/202609", "Alguien cobraba 161 kilos de asado en 2019. Hoy, 71. ¿Y vos?", "Alguien cobraba 161 kilos de asado en 2019. Hoy, 71. ¿Y vos?"],
  ["/c/a/6/201901/202609", "Un asado para 6 sale $83.806. ¿Y el tuyo?", "Te pasaron un asado para\u00a06. Armá el tuyo:"],
  ["/c/j/8/10/42/202609", "Alguien acertó 8 de 10. ¿Y vos?", "Alguien acertó 8 de 10. ¿Y vos?"],
] as const;

for (const [path, title, banner] of shared) {
  test(`${path} shows the shared result, with its card as the preview`, async ({ page, request }) => {
    expect((await page.goto(path))?.status()).toBe(200);
    await expect(page).toHaveTitle(title);
    await expect(page.locator(".shared")).toHaveText(banner);
    // Previews resolve against the production origin, so the card link must name it.
    const card = path.replace("/c/", "/card/");
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", `https://cobro-en-asado.vercel.app${card}`);
    const image = await request.get(card);
    expect(image.status()).toBe(200);
    expect(image.headers()["content-type"]).toBe("image/png");
    // A PNG's width and height sit at bytes 16 and 20.
    const png = await image.body();
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
  });
}

for (const path of ["/c/p/asado/071/452/202609", "/c/a/x", "/card/j/11/10/42/202609"]) {
  test(`${path} is not found`, async ({ page }) => {
    expect((await page.goto(path))?.status()).toBe(404);
  });
}

test("a bad link lands on the not-found page, which leads home", async ({ page }) => {
  await page.goto("/c/t/asado/161/71/202609/201901");
  await expect(page.getByText("Esta página no existe.")).toBeVisible();
  await page.getByRole("link", { name: "Ir al inicio" }).click();
  await expect(page).toHaveURL("/");
});
