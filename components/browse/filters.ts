import type { ItemCondition, ListingFilters, ListingFormat, ListingSort } from "@/lib/market/types";
import { conditionNames, parseRupees } from "@/lib/format";

export const sortNames: Record<ListingSort, string> = {
  newest: "Newest first", ending: "Ending soonest", price_asc: "Price, low to high", price_desc: "Price, high to low",
};

type Params = Record<string, string | string[] | undefined>;

/** Reads filters from the address, ignoring anything that isn't a known value. */
export function readFilters(params: Params): ListingFilters {
  const one = (key: string) => {
    const value = params[key];
    return (Array.isArray(value) ? value[0] : value)?.trim().slice(0, 200) || undefined;
  };
  const oneOf = <T extends string>(key: string, allowed: readonly string[]) => {
    const value = one(key);
    return value && allowed.includes(value) ? (value as T) : undefined;
  };
  return {
    q: one("q"),
    category: one("category"),
    format: oneOf<ListingFormat>("format", ["fixed_price", "auction"]),
    condition: oneOf<ItemCondition>("condition", Object.keys(conditionNames)),
    min: parseRupees(one("min") ?? "") ?? undefined,
    max: parseRupees(one("max") ?? "") ?? undefined,
    sort: oneOf<ListingSort>("sort", Object.keys(sortNames)),
    cursor: one("cursor"),
  };
}

/** Address for a set of filters. Changing a filter always goes back to the first page. */
export function browseHref(filters: ListingFilters, change: Partial<ListingFilters> = {}) {
  const merged: ListingFilters = { ...filters, cursor: undefined, ...change };
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(merged)) if (value !== undefined && value !== "") query.set(key, String(value));
  return query.size ? `/?${query}` : "/";
}
