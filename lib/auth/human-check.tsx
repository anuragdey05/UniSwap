"use client";

import Script from "next/script";
import { useCallback, useEffect, useRef, useState } from "react";

type Turnstile = {
  render(element: HTMLElement, options: Record<string, unknown>): string;
  remove(id: string): void;
};

declare global {
  interface Window { turnstile?: Turnstile }
}

const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

/** True when a token is needed before asking for a code. */
export const humanCheckRequired = Boolean(siteKey);

/**
 * Cloudflare Turnstile. Calls `onToken` with a token, or with null when it expires
 * or fails. Give it a new `key` after each try, because a token works only once.
 */
export function HumanCheck({ onToken, nonce }: { onToken: (token: string | null) => void; nonce?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const report = useRef(onToken);
  const [ready, setReady] = useState(false);
  const markReady = useCallback(() => setReady(true), []);
  useEffect(() => { report.current = onToken; });

  useEffect(() => {
    if (!ready || !box.current || !window.turnstile || !siteKey) return;
    const id = window.turnstile.render(box.current, {
      sitekey: siteKey,
      callback: (token: string) => report.current(token),
      "expired-callback": () => report.current(null),
      "error-callback": () => report.current(null),
    });
    return () => window.turnstile?.remove(id);
  }, [ready]);

  if (!siteKey) return null;
  return (
    <>
      <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" nonce={nonce} onReady={markReady} />
      <div ref={box} />
    </>
  );
}
