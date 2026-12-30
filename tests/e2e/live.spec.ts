import { expect, test } from "@playwright/test";
import { sell, sql, student } from "./helpers";

test("bids show live, maximums stay private, and the winner gets the item", async ({ browser }) => {
  const [seller, first, second] = await Promise.all([
    student(browser, "auctioneer"), student(browser, "early"), student(browser, "late"),
  ]);
  const path = await sell(seller.page, { title: "Film camera", auction: { start: "500", reserve: "900" } });
  const id = path.split("/")[2];

  const bid = async (page: typeof first.page, amount: string) => {
    await page.getByLabel(/maximum/).fill(amount);
    await page.getByRole("button", { name: /^Bid up to/ }).click();
  };
  await first.page.goto(path);
  await second.page.goto(path);
  await bid(first.page, "713");
  await expect(first.page.getByText("You're the highest bidder").first()).toBeVisible();

  // Nobody reloads from here on.
  await expect(seller.page.getByText("1 bid", { exact: true })).toBeVisible();
  await expect(second.page.getByText("1 bid", { exact: true })).toBeVisible();
  expect(await second.page.content()).not.toMatch(/\b713\b/);

  await bid(second.page, "1237");
  await expect(first.page.getByText("You've been outbid")).toBeVisible();
  await expect(seller.page.getByText("The seller's reserve is met")).toBeVisible();
  await expect(first.page.getByRole("link", { name: /Notifications.*unread/ })).toBeVisible();
  for (const page of [first.page, seller.page]) expect(await page.content()).not.toMatch(/\b1,?237\b/);

  sql(`update public.auctions set starts_at = now() - interval '2 days', original_ends_at = now() - interval '1 second',
    ends_at = now() - interval '1 second' where listing_id = '${id}'; select private.finalize_expired_auctions();`);
  await expect(second.page.getByText("You won this auction")).toBeVisible();
  await second.page.goto("/activity");
  await expect(second.page.getByRole("button", { name: "I received it" })).toBeVisible();
});

test("chat arrives live, and only the two people in it can read it", async ({ browser }) => {
  const [seller, buyer, stranger] = await Promise.all([
    student(browser, "chatty"), student(browser, "curious"), student(browser, "stranger"),
  ]);
  const path = await sell(seller.page, { title: "Badminton racquet" });
  await buyer.page.goto(path);
  await buyer.page.getByRole("button", { name: "Message seller" }).click();
  await buyer.page.waitForURL(/\/messages\/[0-9a-f-]{36}$/);
  const send = async (page: typeof buyer.page, text: string) => {
    await page.getByRole("textbox", { name: "Message", exact: true }).fill(text);
    await page.getByRole("button", { name: "Send", exact: true }).click();
  };
  await send(buyer.page, "Is this still available?");

  // The seller is on another page, and sees the count change by itself.
  await expect(seller.page.getByRole("link", { name: /Messages.*unread/ }).first()).toBeVisible();
  await seller.page.goto(new URL(buyer.page.url()).pathname);
  const log = (page: typeof buyer.page) => page.getByRole("log", { name: "Messages" });
  await expect(log(seller.page).getByText("Is this still available?")).toBeVisible();
  await send(seller.page, "Yes, it is.");
  await expect(log(buyer.page).getByText("Yes, it is.")).toHaveCount(1);
  await expect(log(seller.page).getByText("Yes, it is.")).toHaveCount(1);

  await stranger.page.goto(new URL(buyer.page.url()).pathname);
  await expect(stranger.page.getByText("Is this still available?")).toHaveCount(0);
});

test("a bid made while the live connection is still opening is not missed", async ({ browser }) => {
  const [seller, bidder, watcher] = await Promise.all([
    student(browser, "lister"), student(browser, "quick"), student(browser, "slow"),
  ]);
  const path = await sell(seller.page, { title: "Desk fan", auction: { start: "500" } });

  let connect = () => {};
  const allowed = new Promise<void>((resolve) => { connect = resolve; });
  await watcher.page.routeWebSocket(/\/realtime\//, async (socket) => {
    await allowed;
    socket.connectToServer();
  });
  await watcher.page.goto(path);
  await expect(watcher.page.getByText("No bids yet")).toBeVisible();

  await bidder.page.goto(path);
  await bidder.page.getByLabel(/maximum/).fill("600");
  await bidder.page.getByRole("button", { name: /^Bid up to/ }).click();
  await expect(bidder.page.getByText("You're the highest bidder").first()).toBeVisible();
  connect();
  await expect(watcher.page.getByText("1 bid", { exact: true })).toBeVisible();
});
