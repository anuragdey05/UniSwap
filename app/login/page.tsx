import type { Metadata } from "next";
import { headers } from "next/headers";
import { AuthPanel } from "./auth-panel";

export const metadata: Metadata = { title: "Sign in" };

const refused = "That account can't join. Use the account your college gave you.";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const [{ error, next }, requestHeaders] = await Promise.all([searchParams, headers()]);

  return (
    <main className="login">
      <section className="login-board" aria-label="About UniSwap">
        <p className="brand">UniSwap</p>
        <ul className="login-notices">
          <li className="paper" data-cat="books"><h1>Buy and sell on your own campus</h1><p>Everyone here signed in with a college account, so you always deal with someone from your college.</p></li>
          <li className="paper" data-cat="electronics"><strong>Fixed price, offers or auction</strong><p>Sell it the way that suits you.</p></li>
          <li className="paper" data-cat="room"><strong>Meet, check, then pay</strong><p>You settle in person. UniSwap never holds your money.</p></li>
        </ul>
      </section>
      <section className="login-form" aria-label="Sign in">
        <AuthPanel next={typeof next === "string" ? next : "/"} initialError={error === "account" ? refused : undefined} nonce={requestHeaders.get("x-nonce") ?? undefined} />
      </section>
    </main>
  );
}
