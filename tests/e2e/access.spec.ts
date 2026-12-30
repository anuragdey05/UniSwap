import { expect, test } from "@playwright/test";
import { askForCode, sell, signIn, sql, student } from "./helpers";

test("a signed-out visitor returns to the page they wanted after signing in", async ({ page }) => {
  await page.goto("/saved");
  await expect(page).toHaveURL(/\/login\?next=%2Fsaved$/);
  await signIn(page, `returning.${Date.now()}@college.edu`);
  await expect(page).toHaveURL(/\/saved$/);
  await page.getByRole("link", { name: "Your profile" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/saved");
  await expect(page).toHaveURL(/\/login/);
});

test("an outsider cannot join, in the form or behind it", async ({ page, request }) => {
  await page.goto("/login");
  await askForCode(page, "someone@gmail.com");
  await expect(page.getByText("Use your college email")).toBeVisible();

  const reply = await request.post(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/otp`, {
    headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY! },
    data: { email: "someone@gmail.com", create_user: true },
  });
  expect(reply.ok()).toBe(false);
  expect(sql("select count(*) from auth.users where email = 'someone@gmail.com'")).toBe("0");
});

test("a wrong code is refused", async ({ page }) => {
  await page.goto("/login");
  await askForCode(page, `wrong.${Date.now()}@college.edu`);
  await page.getByLabel("6-digit code").fill("000000");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("That code is wrong or has expired")).toBeVisible();
});

test("a draft stays with its seller, and only its seller can edit a listing", async ({ browser }) => {
  const [seller, other] = await Promise.all([student(browser, "drafter"), student(browser, "peeker")]);
  const path = await sell(seller.page, { title: "Desk lamp" });
  await other.page.goto(`${path}/edit`);
  await expect(other.page.getByLabel("Title")).toHaveCount(0);
  sql(`update public.listings set status = 'draft' where id = '${path.split("/")[2]}'`);
  await other.page.goto(path);
  await expect(other.page.getByRole("heading", { name: "Desk lamp" })).toHaveCount(0);
});

test("the photo clean-up needs its secret", async ({ request }) => {
  expect((await request.get("/api/cron/photos")).status()).toBe(401);
  expect((await request.get("/api/cron/photos", { headers: { authorization: "Bearer wrong" } })).status()).toBe(401);
});
