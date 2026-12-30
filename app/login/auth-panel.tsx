"use client";

import { useActionState, useEffect, useState } from "react";
import { TextField } from "@/components/ui/field";
import { requestOtp, verifyOtp, type AuthState } from "./actions";

const initialState: AuthState = { message: "" };
const RESEND_SECONDS = 60;

export function AuthPanel({ allowedDomain }: { allowedDomain: string }) {
  const [state, request, requesting] = useActionState(async (previous: AuthState, form: FormData) => {
    if (form.has("restart")) return initialState;
    const next = await requestOtp(previous, form);
    // A failed resend keeps the code step open: the first code may still work.
    return previous.sent && !next.sent ? { ...previous, message: next.message } : next;
  }, initialState);

  return state.sent ? <CodeStep state={state} request={request} requesting={requesting} /> : (
    <form action={request}>
      <h2>Sign in or join</h2>
      <TextField key={state.email} label="College email" name="email" type="email" autoComplete="email" placeholder={`name@${allowedDomain}`} defaultValue={state.email} required error={state.message || undefined} hint="We'll email you a 6-digit code. There is no password." />
      <button className="btn btn-main" disabled={requesting}>{requesting ? "Sending code…" : "Email me a code"}</button>
    </form>
  );
}

function CodeStep({ state, request, requesting }: { state: AuthState; request: (form: FormData) => void; requesting: boolean }) {
  const [verified, verify, verifying] = useActionState(verifyOtp, initialState);
  const [wait, setWait] = useState(RESEND_SECONDS);

  useEffect(() => { setWait(RESEND_SECONDS); }, [state]);
  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  return (
    <div className="stack">
      <form action={verify}>
        <h2>Enter your code</h2>
        <p role="status">{state.message} It went to <strong>{state.email}</strong>.</p>
        <input type="hidden" name="email" value={state.email} />
        <TextField label="6-digit code" name="token" className="input code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required autoFocus error={verified.message || undefined} />
        <button className="btn btn-main" disabled={verifying}>{verifying ? "Checking…" : "Sign in"}</button>
      </form>
      <form action={request}>
        <input type="hidden" name="email" value={state.email} />
        <div className="btn-row">
          <button className="btn" disabled={requesting || wait > 0}>{requesting ? "Sending…" : wait > 0 ? `Send again in ${wait}s` : "Send again"}</button>
          <button className="btn" name="restart" value="1">Use another email</button>
        </div>
      </form>
    </div>
  );
}
