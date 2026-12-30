import { expect, test } from "@playwright/test";
import { sell, student } from "./helpers";

test("find an item, save it, buy it, hand it over and review the seller", async ({ browser }) => {
  const [seller, buyer] = await Promise.all([student(browser, "seller"), student(browser, "buyer")]);
  const title = `Calculator ${Date.now()}`;
  const path = await sell(seller.page, { title, price: "650" });

  const { page } = buyer;
  await page.goto("/");
  await page.getByRole("searchbox", { name: "Search listings" }).fill(title);
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: `Save ${title}` }).click();
  await expect(page.getByRole("button", { name: `Save ${title}` })).toHaveAttribute("aria-pressed", "true");
  await page.goto("/saved");
  await page.getByRole("link", { name: title }).click();
  await page.waitForURL(`**${path}`);

  await page.getByRole("button", { name: "Buy now" }).click();
  await page.getByRole("button", { name: "Buy for ₹650" }).click();
  await page.waitForURL("**/activity");
  await page.getByRole("button", { name: "I received it" }).click();
  await page.getByRole("button", { name: "Yes, I received it" }).click();
  await expect(page.getByText(/You confirmed\. Waiting for/)).toBeVisible();

  await seller.page.goto("/activity?view=selling");
  await seller.page.getByRole("button", { name: "I handed over it" }).or(seller.page.getByRole("button", { name: /^I handed/ })).first().click();
  await seller.page.getByRole("button", { name: /^Yes, I handed/ }).click();
  await expect(seller.page.getByRole("button", { name: "Leave a review" })).toBeVisible();

  await page.reload();
  await page.getByRole("button", { name: "Leave a review" }).click();
  await page.getByRole("radio", { name: "5 out of 5" }).check({ force: true });
  await page.getByLabel(/What went well/).fill("Quick and friendly.");
  await page.getByRole("button", { name: "Post review" }).click();
  await expect(page.getByRole("button", { name: "Leave a review" })).toHaveCount(0);

  await page.goto(path);
  await expect(page.getByText("This item has been sold.")).toBeVisible();
  await page.getByRole("link", { name: seller.name }).click();
  await expect(page.getByText("Quick and friendly.")).toBeVisible();
});

test("an offer, a counter-offer and a sale at the agreed price", async ({ browser }) => {
  const [seller, buyer] = await Promise.all([student(browser, "asker"), student(browser, "haggler")]);
  const path = await sell(seller.page, { title: "Study table", price: "2000" });

  await buyer.page.goto(path);
  await buyer.page.getByRole("button", { name: "Make an offer" }).click();
  await buyer.page.getByLabel("Your offer").fill("1500");
  await buyer.page.getByRole("button", { name: "Send offer" }).click();
  await expect(buyer.page.getByRole("button", { name: "Withdraw offer" })).toBeVisible();

  await seller.page.goto(path);
  await seller.page.getByRole("button", { name: "Counter" }).click();
  await seller.page.getByLabel("Your price").fill("1800");
  await seller.page.getByRole("button", { name: "Send counter-offer" }).click();
  await expect(seller.page.getByRole("button", { name: "Withdraw offer" })).toBeVisible();

  await buyer.page.reload();
  await expect(buyer.page.getByText("The seller asks for").first()).toBeVisible();
  await buyer.page.getByRole("button", { name: "Accept ₹1,800" }).click();
  await expect(buyer.page.getByText("This item is reserved for a buyer.")).toBeVisible();
  await buyer.page.goto("/activity");
  await expect(buyer.page.getByText("₹1,800").first()).toBeVisible();
});
