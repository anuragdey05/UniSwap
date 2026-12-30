"use client";

import { useEffect, useState, useTransition } from "react";
import { TextField } from "@/components/ui/field";
import { HumanCheck, humanCheckRequired } from "@/lib/auth/human-check";
import { collegeDomain, continueWithUniversity, sendCode, signInMethod, verifyCode, type SignInResult } from "@/lib/auth/sign-in";

const RESEND_SECONDS = 60;
const offline: SignInResult = { ok: false, message: "That didn't go through. Check your connection and try again." };

/** The page the student came for, or home when the address points anywhere else. */
function safeDestination(next: string) {
  try {
    const url = new URL(next, window.location.origin);
    return url.origin === window.location.origin ? url.pathname + url.search : "/";
  } catch {
    return "/";
  }
}

export function AuthPanel({ initialError, nonce, next }: { initialError?: string; nonce?: string; next: string }) {
  return signInMethod === "email" ? <EmailSignIn initialError={initialError} nonce={nonce} next={next} /> : <UniversitySignIn initialError={initialError} />;
}

function UniversitySignIn({ initialError }: { initialError?: string }) {
  const [error, setError] = useState(initialError);
  const [pending, startTransition] = useTransition();
  return (
    <form onSubmit={(event) => {
      event.preventDefault();
      startTransition(async () => {
        const result = await continueWithUniversity().catch(() => offline);
        setError(result.ok ? undefined : result.message);
      });
    }}>
      <h2>Sign in or join</h2>
      <p>Use your {collegeDomain} account. There is nothing else to set up.</p>
      {error && <p className="error-text" role="alert">{error}</p>}
      <button className="btn btn-main" disabled={pending}>{pending ? "Opening…" : "Continue with your university account"}</button>
    </form>
  );
}

function EmailSignIn({ initialError, nonce, next }: { initialError?: string; nonce?: string; next: string }) {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState(initialError);
  const [wait, setWait] = useState(0);
  const [token, setToken] = useState<string | null>(null);
  const [check, setCheck] = useState(0);
  const [task, setTask] = useState<"send" | "verify" | null>(null);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  async function send() {
    if (task) return;
    setError(undefined);
    setTask("send");
    const result = await sendCode(email, token ?? undefined).catch(() => offline);
    setTask(null);
    // Each token works once, so load a fresh check whatever happened.
    setToken(null);
    setCheck((n) => n + 1);
    if (!result.ok) return setError(result.message);
    setSent(true);
    setWait(RESEND_SECONDS);
  }

  async function verify(code: string) {
    if (task) return;
    setError(undefined);
    setTask("verify");
    const result = await verifyCode(email, code).catch(() => offline);
    if (result.ok) return window.location.assign(safeDestination(next));
    setTask(null);
    setError(result.message);
  }

  const needsCheck = humanCheckRequired && !token;
  const humanCheck = humanCheckRequired && <HumanCheck key={check} nonce={nonce} onToken={setToken} />;

  if (!sent) {
    return (
      <form noValidate onSubmit={(event) => { event.preventDefault(); void send(); }}>
        <h2>Sign in or join</h2>
        <TextField label="College email" name="email" type="email" autoComplete="email" placeholder={`name@${collegeDomain}`} value={email} onChange={(event) => setEmail(event.target.value)} error={error} hint="We'll email you a 6-digit code. There is no password." />
        {humanCheck}
        <button className="btn btn-main" disabled={task !== null || needsCheck}>{task ? "Sending code…" : "Email me a code"}</button>
      </form>
    );
  }

  return (
    <form noValidate onSubmit={(event) => { event.preventDefault(); void verify(String(new FormData(event.currentTarget).get("token"))); }}>
      <h2>Enter your code</h2>
      <p role="status">We sent a 6-digit code to <strong>{email}</strong>. Check your spam folder too.</p>
      <TextField label="6-digit code" name="token" className="input code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus error={error} />
      <button className="btn btn-main" disabled={task !== null}>{task === "verify" ? "Checking…" : "Sign in"}</button>
      {wait <= 0 && humanCheck}
      <div className="btn-row">
        <button type="button" className="btn" disabled={task !== null || wait > 0 || needsCheck} onClick={() => void send()}>{task === "send" ? "Sending…" : wait > 0 ? `Send again in ${wait}s` : "Send again"}</button>
        <button type="button" className="btn" onClick={() => { setSent(false); setError(undefined); }}>Use another email</button>
      </div>
    </form>
  );
}
