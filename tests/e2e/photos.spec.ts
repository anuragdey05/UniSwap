import { expect, test, type Page } from "@playwright/test";
import { sell, sql, student } from "./helpers";

/** A photo larger than the limit on each side, so that it has to be made smaller. */
async function drawPhoto(page: Page) {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 2400;
    canvas.height = 1200;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#1b6";
    context.fillRect(0, 0, 2400, 1200);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  return Buffer.from(base64, "base64");
}

const shown = (page: Page, name: RegExp) => page.getByRole("img", { name })
  .evaluate(async (img: HTMLImageElement) => { await img.decode(); return [img.naturalWidth, img.naturalHeight]; });

test("a photo is made smaller, reaches other students, and stays private", async ({ browser, request }) => {
  const [seller, buyer] = await Promise.all([student(browser, "photographer"), student(browser, "viewer")]);
  const path = await sell(seller.page, { title: "Green camera", photo: await drawPhoto(seller.page) });

  await buyer.page.goto(path);
  expect(await shown(buyer.page, /Green camera/)).toEqual([1600, 800]);

  const url = new URL((await buyer.page.getByRole("img", { name: /Green camera/ }).getAttribute("src"))!);
  expect((await request.get(url.toString())).headers()["content-type"]).toBe("image/webp");
  expect((await request.get(url.origin + url.pathname)).status(), "the link without its signature").toBe(403);
  expect((await request.post("/api/photos", { data: { type: "image/webp", bytes: 10 } })).status()).toBe(401);
});

test("the server refuses other file types and large files", async ({ browser }) => {
  const { page } = await student(browser, "uploader");
  const ask = (type: string, bytes: number) => page.request.post("/api/photos", { data: { type, bytes } });
  expect((await ask("text/html", 10)).status()).toBe(400);
  expect((await ask("image/webp", 3 * 1024 * 1024)).status()).toBe(400);

  const { upload } = await (await ask("image/webp", 4)).json();
  const put = (data: string) => page.request.put(upload.url, { headers: upload.headers, data });
  expect((await put("too long")).status(), "a different size from the one signed").toBe(403);
  expect((await put("four")).status()).toBe(200);
});

test("the clean-up deletes unused photos and keeps the ones on listings", async ({ browser, request }) => {
  const { page } = await student(browser, "forgetful");
  const listing = await sell(page, { title: "Kept photo", photo: await drawPhoto(page) });
  const { path, upload, url } = await (await page.request.post("/api/photos", { data: { type: "image/webp", bytes: 4 } })).json();
  await page.request.put(upload.url, { headers: upload.headers, data: "four" });

  const clean = () => request.get("/api/cron/photos", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
  expect((await clean()).status()).toBe(200);
  expect((await request.get(url)).status(), "a new upload is left alone").toBe(200);

  sql(`update public.photo_uploads set created_at = now() - interval '2 days'
    where split_part(storage_path, '/', 2) = '${path.split("/")[1]}'`);
  expect((await clean()).status()).toBe(200);
  expect((await request.get(url)).status()).toBe(404);
  await page.goto(listing);
  expect(await shown(page, /Kept photo/)).toEqual([1600, 800]);
});

test("a browser that cannot write WebP, such as Safari, uploads a JPEG", async ({ browser, request }) => {
  const { page } = await student(browser, "iphone");
  const photo = await drawPhoto(page);
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (done, type, quality) {
      original.call(this, done, type === "image/webp" ? "image/png" : type, quality);
    };
  });
  await sell(page, { title: "Phone stand", photo });
  const url = (await page.getByRole("img", { name: /Phone stand/ }).getAttribute("src"))!;
  expect(new URL(url).pathname).toMatch(/\.jpg$/);
  expect((await request.get(url)).headers()["content-type"]).toBe("image/jpeg");
});
