"use client";

import { createClient } from "@/lib/supabase/client";
import { safeNextPath } from "./next-path";

/**
 * How students sign in, chosen with NEXT_PUBLIC_SIGN_IN_METHOD:
 * "email" sends a one-time code. "google" and "azure" use the university account.
 * The database checks the college domain whichever way is chosen.
 */
export type SignInMethod = "email" | "google" | "azure";
export type SignInResult = { ok: true } | { ok: false; message: string };

const configured = process.env.NEXT_PUBLIC_SIGN_IN_METHOD;
export const signInMethod: SignInMethod = configured === "google" || configured === "azure" ? configured : "email";
export const collegeDomain = (process.env.NEXT_PUBLIC_COLLEGE_DOMAIN ?? "college.edu").toLowerCase();

const fail = (message: string): SignInResult => ({ ok: false, message });

function normalise(email: string) {
  const value = email.trim().toLowerCase();
  const [name, domain, ...rest] = value.split("@");
  return name && domain === collegeDomain && !rest.length ? value : null;
}

// These run in the browser, not on our server, so that Supabase's limits per
// address count each student and not everyone together.

/** `captchaToken` comes from <HumanCheck>. It works once, so ask for a new one after each try. */
export async function sendCode(email: string, captchaToken?: string): Promise<SignInResult> {
  const address = normalise(email);
  if (!address) return fail(`Use your college email, ending in @${collegeDomain}.`);
  const { error } = await createClient().auth.signInWithOtp({
    email: address,
    options: { shouldCreateUser: true, captchaToken },
  });
  if (!error) return { ok: true };
  if (error.code === "captcha_failed") return fail("The human check did not pass. Please try again.");
  if (error.status === 429) return fail("Too many codes were requested. Wait a minute and try again.");
  return fail("We could not send a code. Please try again in a moment.");
}

/** The page the student wanted before being sent to sign in, or the home page. */
export function pageAfterSignIn() {
  return safeNextPath(new URLSearchParams(window.location.search).get("next"));
}

/** On success the student is signed in: open pageAfterSignIn() with window.location.assign. */
export async function verifyCode(email: string, code: string): Promise<SignInResult> {
  const address = normalise(email);
  const token = code.replace(/\s/g, "");
  if (!address || !/^\d{6}$/.test(token)) return fail("Enter the 6-digit code from your email.");
  const { error } = await createClient().auth.verifyOtp({ email: address, token, type: "email" });
  if (!error) return { ok: true };
  if (error.status === 429) return fail("Too many tries. Wait a few minutes and try again.");
  return fail("That code is wrong or has expired. Check it, or request a new one.");
}

/** Leaves the page for the university's sign-in, which returns to /auth/callback. */
export async function continueWithUniversity(): Promise<SignInResult> {
  if (signInMethod === "email") return fail("University sign-in is not turned on.");
  document.cookie = `after-sign-in=${encodeURIComponent(pageAfterSignIn())}; path=/auth; max-age=600; samesite=lax`;
  const { error } = await createClient().auth.signInWithOAuth({
    provider: signInMethod,
    options: {
      redirectTo: `${window.location.origin}/auth/callback`,
      ...(signInMethod === "google"
        ? { queryParams: { hd: collegeDomain, prompt: "select_account" } }
        : { scopes: "email" }),
    },
  });
  return error ? fail("We could not open the university sign-in. Please try again.") : { ok: true };
}
