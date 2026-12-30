import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { expect, type Browser, type Page } from "@playwright/test";

const MAIL = process.env.E2E_MAIL_URL!;
const DATABASE = process.env.E2E_DB_CONTAINER!;

/** Runs SQL as the database owner, for what a student cannot do, such as moving time. */
export function sql(query: string) {
  return execFileSync("docker", ["exec", "-i", DATABASE, "psql", "-U", "postgres", "-qAt", "-v", "ON_ERROR_STOP=1"], { input: query })
    .toString().trim();
}

async function codeFor(email: string) {
  let code = "";
  await expect.poll(async () => {
    const reply = await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`);
    const { messages } = await reply.json() as { messages: { Subject: string }[] };
    code = messages[0]?.Subject.match(/\d{6}/)?.[0] ?? "";
    return code;
  }, { message: `a code for ${email}` }).not.toBe("");
  return code;
}

export async function askForCode(page: Page, email: string) {
  await page.getByLabel("College email").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
}

export async function signIn(page: Page, email: string) {
  await askForCode(page, email);
  await page.getByLabel("6-digit code").fill(await codeFor(email));
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

/** A new student in a browser of their own. The name is unique to this test. */
export async function student(browser: Browser, name: string) {
  const page = await (await browser.newContext()).newPage();
  const id = randomUUID().slice(0, 8);
  const email = `${name}.${id}@college.edu`;
  await page.goto("/login");
  await signIn(page, email);
  await expect(page.getByRole("link", { name: "Your profile" })).toBeVisible();
  return { page, email, name: `${name}.${id}` };
}

export type Item = { title: string; price?: string; auction?: { start: string; reserve?: string }; photo?: Buffer };

/** Sells an item through the form and returns its address. */
export async function sell(page: Page, { title, price = "1000", auction, photo }: Item) {
  await page.goto("/sell");
  if (photo) {
    await page.getByLabel("Add photos").setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: photo });
    await expect(page.getByRole("img", { name: "Photo 1" })).toBeVisible();
  }
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Category").selectOption("electronics");
  await page.getByLabel("Condition").selectOption("good");
  await page.getByLabel("Description").fill("Works well and comes with its box.");
  if (auction) {
    await page.getByRole("radio", { name: /Auction/ }).check();
    await page.getByLabel("Starting price").fill(auction.start);
    await page.getByLabel("Bid step").fill("50");
    if (auction.reserve) await page.getByLabel("Reserve price (optional)").fill(auction.reserve);
  } else {
    await page.getByRole("textbox", { name: "Price", exact: true }).fill(price);
  }
  await page.getByRole("button", { name: "Publish" }).click();
  await page.waitForURL(/\/listings\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
  return new URL(page.url()).pathname;
}
