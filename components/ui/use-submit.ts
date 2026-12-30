"use client";

import { useState, useTransition } from "react";
import type { ActionResult } from "@/lib/market/types";

const OFFLINE = "That didn't go through. Check your connection and try again.";

/** Runs a server action and keeps its pending state and its error next to the control. */
export function useSubmit() {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  function submit<T>(action: () => Promise<ActionResult<T>>, onDone?: (data: T) => void) {
    if (pending) return;
    setError(null);
    setFieldErrors({});
    startTransition(async () => {
      let result: ActionResult<T>;
      try {
        result = await action();
      } catch {
        setError(OFFLINE);
        return;
      }
      if (result.ok) onDone?.(result.data);
      else {
        setError(result.message);
        setFieldErrors(result.fieldErrors ?? {});
      }
    });
  }

  return { pending, error, setError, fieldErrors, setFieldErrors, submit };
}
