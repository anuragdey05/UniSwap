"use client";

import { Heart } from "@phosphor-icons/react/dist/ssr";
import { useOptimistic, useState, useTransition } from "react";
import { toggleSaved } from "@/lib/market/actions";
import { useToast } from "@/components/ui/toast";

export function SaveButton({ id, title, saved: initial }: { id: string; title: string; saved: boolean }) {
  const [saved, setSaved] = useState(initial);
  const [shown, setShown] = useOptimistic(saved);
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  return (
    <button type="button" className="save" aria-pressed={shown} aria-label={`Save ${title}`} onClick={() => {
      if (pending) return;
      const next = !saved;
      startTransition(async () => {
        setShown(next);
        const result = await toggleSaved(id, next).catch(() => null);
        if (result?.ok) setSaved(next);
        else toast(result ? result.message : "Couldn't update your saved items. Try again.");
      });
    }}>
      <Heart size={21} weight={shown ? "fill" : "bold"} aria-hidden="true" />
    </button>
  );
}
