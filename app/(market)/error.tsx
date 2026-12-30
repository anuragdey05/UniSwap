"use client";

import { useEffect } from "react";
import { Blank } from "@/components/ui/bits";

export default function MarketError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <main className="main">
      <Blank title="This page didn't load" action={<button type="button" className="btn btn-main" onClick={() => retry()}>Try again</button>}>
        The connection may have dropped. Nothing you saved has been lost.
      </Blank>
    </main>
  );
}
