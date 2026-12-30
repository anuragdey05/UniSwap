"use client";

import { useEffect, useRef, useState } from "react";
import { dateAndTime, timeLeft } from "@/lib/format";

/** Countdown. Ticks every second in the last hour, every minute before that. */
export function Ends({ at, onEnd }: { at: string; onEnd?: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  const onEndRef = useRef(onEnd);
  useEffect(() => { onEndRef.current = onEnd; });

  useEffect(() => {
    const end = new Date(at).getTime();
    let timer: ReturnType<typeof setTimeout>;
    const startedLive = Date.now() < end;
    function tick() {
      const current = Date.now();
      setNow(current);
      if (current >= end) {
        if (startedLive) onEndRef.current?.();
        return;
      }
      timer = setTimeout(tick, end - current < 3_660_000 ? 1000 : 60_000);
    }
    tick();
    return () => clearTimeout(timer);
  }, [at]);

  const left = new Date(at).getTime() - now;
  return (
    <time className={left < 3_600_000 ? "ends soon" : "ends"} dateTime={at} title={dateAndTime(at)} suppressHydrationWarning>
      {timeLeft(at, now)}
    </time>
  );
}
