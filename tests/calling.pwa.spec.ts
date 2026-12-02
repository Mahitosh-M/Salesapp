import { test, expect } from "@playwright/test";
test("production PWA installs its shell and reopens offline without caching account data", async ({
  page,
  context,
}) => {
  await context.route(
    /googleapis\.com|cloudfunctions\.net|firebaseio\.com/,
    (route) => route.abort(),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Install app", exact: true }),
  ).toBeVisible();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const result = await page.evaluate(async () => {
    const manifest = await (await fetch("/manifest.webmanifest")).json();
    const sizes = [];
    for (const icon of manifest.icons.filter(
      (i: any) => i.type === "image/png",
    )) {
      const image = new Image();
      image.src = icon.src;
      await image.decode();
      sizes.push([image.naturalWidth, image.naturalHeight]);
    }
    const cache = await caches.open("salesapp-calling-shell-v2");
    return {
      display: manifest.display,
      scope: manifest.scope,
      sizes,
      keys: (await cache.keys()).map((r) => r.url),
      assetVary: (
        await cache.match(
          (await cache.keys()).find((r) => r.url.endsWith(".js"))!,
        )
      )?.headers.get("vary"),
    };
  });
  console.log("Cached static asset Vary header:", result.assetVary);
  expect(result.display).toBe("standalone");
  expect(result.scope).toBe("/");
  expect(result.sizes).toEqual([
    [192, 192],
    [512, 512],
  ]);
  expect(
    result.keys.some((k) => k.includes("/assets/") && k.endsWith(".js")),
  ).toBe(true);
  expect(result.keys.every((k) => k.startsWith("http://127.0.0.1:5196/"))).toBe(
    true,
  );
  expect(
    result.keys.some((k) => /googleapis|cloudfunctions|firestore/i.test(k)),
  ).toBe(false);
  await page.screenshot({
    path: "artifacts/calling-install-login.png",
    fullPage: true,
  });
  await context.setOffline(true);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(
    page.getByRole("heading", { name: "A clear next call.", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Install app", exact: true }),
  ).toBeVisible();
});
