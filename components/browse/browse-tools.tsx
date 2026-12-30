"use client";

import { SlidersHorizontal } from "@phosphor-icons/react/dist/ssr";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { conditionNames, parseRupees } from "@/lib/format";
import type { ItemCondition, ListingFilters, ListingFormat, ListingSort } from "@/lib/market/types";
import { Dialog } from "@/components/ui/dialog";
import { MoneyField, SelectField } from "@/components/ui/field";
import { browseHref, sortNames } from "./filters";

export function BrowseTools({ filters }: { filters: ListingFilters }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string>();
  const close = () => { setOpen(false); setError(undefined); };

  return (
    <div className="results-tools">
      <button type="button" className="btn" onClick={() => setOpen(true)}><SlidersHorizontal size={18} weight="bold" aria-hidden="true" />Filters</button>
      <select className="input" aria-label="Sort by" value={filters.sort ?? "newest"} onChange={(event) => router.push(browseHref(filters, { sort: event.target.value as ListingSort }))}>
        {Object.entries(sortNames).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
      </select>
      <Dialog open={open} onClose={close} title="Filters">
        <form className="stack" onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const text = (key: string) => String(form.get(key)).trim();
          const min = parseRupees(text("min")) ?? undefined;
          const max = parseRupees(text("max")) ?? undefined;
          if ((text("min") && !min) || (text("max") && !max)) return setError("Enter prices as numbers above zero.");
          if (min && max && min > max) return setError("The lowest price is higher than the highest price.");
          close();
          router.push(browseHref(filters, {
            format: (text("format") || undefined) as ListingFormat | undefined,
            condition: (text("condition") || undefined) as ItemCondition | undefined, min, max,
          }));
        }}>
          <SelectField label="How it is sold" name="format" defaultValue={filters.format ?? ""}>
            <option value="">Any</option>
            <option value="fixed_price">Fixed price</option>
            <option value="auction">Auction</option>
          </SelectField>
          <SelectField label="Condition" name="condition" defaultValue={filters.condition ?? ""}>
            <option value="">Any</option>
            {Object.entries(conditionNames).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </SelectField>
          <div className="two">
            <MoneyField label="Lowest price" name="min" defaultValue={filters.min} />
            <MoneyField label="Highest price" name="max" defaultValue={filters.max} />
          </div>
          {error && <p className="error-text" role="alert">{error}</p>}
          <button className="btn btn-main">Show listings</button>
        </form>
      </Dialog>
    </div>
  );
}
