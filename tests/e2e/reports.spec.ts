import { expect, test } from "@playwright/test";
import { sell, sql, student } from "./helpers";

const makeAdmin = (email: string) =>
  sql(`update public.profiles set role = 'admin' where user_id = (select id from auth.users where email = '${email}')`);

test("a reported deal is paused until an admin decides it", async ({ browser }) => {
  const [seller, buyer, admin] = await Promise.all([student(browser, "noshow"), student(browser, "waiter"), student(browser, "admin")]);
  const title = `Kettle ${Date.now()}`;
  const path = await sell(seller.page, { title });
  await buyer.page.goto(path);
  await buyer.page.getByRole("button", { name: "Buy now" }).click();
  await buyer.page.getByRole("button", { name: "Buy for ₹1,000" }).click();
  await buyer.page.waitForURL("**/activity");

  await buyer.page.getByRole("button", { name: "Report a problem" }).click();
  await buyer.page.getByLabel("What is wrong?").selectOption("no_show");
  await buyer.page.getByLabel("Details (optional)").fill("Waited for an hour.");
  await buyer.page.getByRole("button", { name: "Send report" }).click();
  await expect(buyer.page.getByText("Under review")).toBeVisible();

  // A student is turned away, and the same person gets in once they are an admin.
  await admin.page.goto("/admin/reports");
  await expect(admin.page.getByText("This isn't here any more")).toBeVisible();
  await expect(admin.page.getByRole("link", { name: "Reports" })).toHaveCount(0);
  makeAdmin(admin.email);
  await admin.page.goto("/");
  await admin.page.getByRole("link", { name: "Reports" }).click();

  const report = admin.page.getByRole("article").filter({ hasText: title });
  await expect(report).toContainText("Waited for an hour.");
  await expect(report).toContainText(seller.name);
  await report.getByRole("button", { name: "Cancel the deal" }).click();
  await admin.page.getByRole("dialog").getByRole("button", { name: "Cancel the deal" }).click();
  await expect(report).toHaveCount(0);
  await admin.page.getByRole("link", { name: "Acted on" }).click();
  await expect(report).toBeVisible();

  await buyer.page.reload();
  await expect(buyer.page.getByText("Cancelled")).toBeVisible();
});

test("an admin can't decide, or look into, a report about themselves", async ({ browser }) => {
  const [accused, reporter, other] = await Promise.all([student(browser, "accused"), student(browser, "reporter"), student(browser, "second")]);
  makeAdmin(accused.email);
  makeAdmin(other.email);
  const title = `Poster ${Date.now()}`;
  const path = await sell(accused.page, { title });
  await reporter.page.goto(path);
  await reporter.page.getByRole("button", { name: "Report this listing" }).click();
  await reporter.page.getByLabel("What is wrong?").selectOption("misleading");
  await reporter.page.getByLabel("Details (optional)").fill("Torn in half.");
  await reporter.page.getByRole("button", { name: "Send report" }).click();
  await expect(reporter.page.getByText("Report sent to the campus admins")).toBeVisible();

  await accused.page.goto("/admin/reports");
  const own = accused.page.getByRole("article").filter({ hasText: title });
  await expect(own).toContainText("Another admin has to decide it.");
  await expect(own.getByRole("button")).toHaveCount(0);
  expect(await accused.page.content()).not.toContain("Torn in half.");
  expect(await accused.page.content()).not.toContain(reporter.name);

  await other.page.goto("/admin/reports");
  const theirs = other.page.getByRole("article").filter({ hasText: title });
  await theirs.getByRole("button", { name: "Remove listing" }).click();
  await other.page.getByRole("dialog").getByRole("button", { name: "Remove listing" }).click();
  await expect(theirs).toHaveCount(0);
  await reporter.page.goto(path);
  await expect(reporter.page.getByRole("heading", { name: title })).toHaveCount(0);
});
