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

test("chat keeps its place, its focus and its layout on a phone", async ({ browser }) => {
  const [seller, buyer] = await Promise.all([student(browser, "typist"), student(browser, "phone")]);
  const path = await sell(seller.page, { title: "Guitar" });
  const { page } = buyer;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(path);
  await page.getByRole("button", { name: "Message seller" }).click();
  await page.waitForURL(/\/messages\/[0-9a-f-]{36}$/);
  await seller.page.goto(new URL(page.url()).pathname);

  const box = (p: typeof page) => p.getByRole("textbox", { name: "Message", exact: true });
  const send = (p: typeof page) => p.getByRole("button", { name: "Send", exact: true });
  const text = (p: typeof page, message: string) => p.getByRole("log", { name: "Messages" }).getByText(message);

  // A long link stays inside the box, and Send stays on the screen.
  await box(page).fill(`https://example.com/${"a1b2c3d4e5".repeat(15)}`);
  await expect(send(page)).toBeInViewport({ ratio: 1 });
  await send(page).click();
  await expect(box(page)).toBeFocused();
  for (let n = 1; n <= 12; n++) {
    await box(page).fill(`Line ${n}\nand more`);
    await box(page).press("Enter");
  }
  await expect(text(page, "Line 12")).toBeInViewport();

  // The screen gets shorter when the keyboard opens. The newest message stays in view.
  await page.setViewportSize({ width: 390, height: 500 });
  await expect(text(page, "Line 12")).toBeInViewport({ ratio: 1 });

  // Someone reading older messages is told about a new one and not moved.
  await page.getByRole("log", { name: "Messages" }).evaluate((log) => log.scrollTo({ top: 0 }));
  await expect(text(seller.page, "Line 12")).toBeVisible();
  await box(seller.page).fill("Are you there?");
  await box(seller.page).press("Enter");
  await page.getByRole("button", { name: "New message below" }).click();
  await expect(text(page, "Are you there?")).toBeInViewport({ ratio: 1 });
});

test("messages sent while the connection was lost appear when it returns", async ({ browser }) => {
  const [seller, buyer] = await Promise.all([student(browser, "steady"), student(browser, "tunnel")]);
  const path = await sell(seller.page, { title: "Umbrella" });
  const { page } = buyer;

  let restore = () => {};
  let allowed = Promise.resolve();
  let drop = async () => {};
  await page.routeWebSocket(/\/realtime\//, async (socket) => {
    await allowed;
    socket.connectToServer();
    drop = () => socket.close();
  });
  await page.goto(path);
  await page.getByRole("button", { name: "Message seller" }).click();
  await page.waitForURL(/\/messages\/[0-9a-f-]{36}$/);
  await seller.page.goto(new URL(page.url()).pathname);

  const say = async (message: string) => {
    await seller.page.getByRole("textbox", { name: "Message", exact: true }).fill(message);
    await seller.page.getByRole("button", { name: "Send", exact: true }).click();
  };
  const log = page.getByRole("log", { name: "Messages" });
  await say("Before the tunnel");
  await expect(log.getByText("Before the tunnel")).toBeVisible();

  allowed = new Promise((resolve) => { restore = resolve; });
  await drop();
  await say("In the tunnel");
  await expect(seller.page.getByText("In the tunnel").first()).toBeVisible();
  await page.waitForTimeout(1000);
  await expect(log.getByText("In the tunnel")).toHaveCount(0);
  restore();
  await expect(log.getByText("In the tunnel")).toHaveCount(1, { timeout: 15_000 });
});
