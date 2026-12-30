"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

// Shown only when the layout itself fails, so it cannot rely on the app's styles.
export default function GlobalError({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", padding: "4rem 1.5rem", textAlign: "center" }}>
        <title>UniSwap</title>
        <h1>UniSwap stopped working</h1>
        <p>We have been told about the problem. Please try again.</p>
        <button type="button" onClick={reset}>Try again</button>
      </body>
    </html>
  );
}
