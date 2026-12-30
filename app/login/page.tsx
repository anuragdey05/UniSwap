import type { Metadata } from "next";
import { connection } from "next/server";
import { AuthPanel } from "./auth-panel";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage() {
  // Read the college domain when the page is opened, not when the app was built.
  await connection();
  const allowedDomain = process.env.ALLOWED_COLLEGE_DOMAIN ?? "college.edu";

  return (
    <main className="login">
      <section className="login-board" aria-label="About UniSwap">
        <p className="brand">UniSwap</p>
        <ul className="login-notices">
          <li className="paper" data-cat="books"><h1>Buy and sell on your own campus</h1><p>Everyone here signed in with a college email, so you always deal with a fellow student.</p></li>
          <li className="paper" data-cat="electronics"><strong>Fixed price, offers or auction</strong><p>Sell it the way that suits you.</p></li>
          <li className="paper" data-cat="room"><strong>Meet, check, then pay</strong><p>You settle in person. UniSwap never holds your money.</p></li>
        </ul>
      </section>
      <section className="login-form" aria-label="Sign in"><AuthPanel allowedDomain={allowedDomain} /></section>
    </main>
  );
}
