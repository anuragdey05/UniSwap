import { X } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { Board } from "@/components/browse/board";
import { BrowseTools } from "@/components/browse/browse-tools";
import { browseHref, readFilters } from "@/components/browse/filters";
import { ListingGrid } from "@/components/browse/listing-card";
import { Blank } from "@/components/ui/bits";
import { conditionNames, rupees } from "@/lib/format";
import { getEndingSoon, listCategories, searchListings } from "@/lib/market/queries";
import type { ListingFilters } from "@/lib/market/types";

export default async function BrowsePage({ searchParams }: PageProps<"/">) {
  const filters = readFilters(await searchParams);
  const { sort: _sort, ...narrowing } = filters;
  const plain = Object.values(narrowing).every((value) => value === undefined);

  const [categories, results, ending] = await Promise.all([
    listCategories(), searchListings(filters), plain ? getEndingSoon(3) : [],
  ]);

  const category = categories.find((c) => c.slug === filters.category);
  const heading = filters.q ? `Results for “${filters.q}”` : category?.name ?? (filters.format === "auction" ? "Auctions" : "Latest listings");
  const Heading = ending.length ? "h2" : "h1";

  const applied: { name: string; clear: Partial<ListingFilters> }[] = [];
  if (filters.q) applied.push({ name: filters.q, clear: { q: undefined } });
  if (filters.format) applied.push({ name: filters.format === "auction" ? "Auctions" : "Fixed price", clear: { format: undefined } });
  if (filters.condition) applied.push({ name: conditionNames[filters.condition], clear: { condition: undefined } });
  if (filters.min) applied.push({ name: `From ${rupees(filters.min)}`, clear: { min: undefined } });
  if (filters.max) applied.push({ name: `Up to ${rupees(filters.max)}`, clear: { max: undefined } });

  return (
    <>
      {ending.length > 0 && <Board listings={ending} />}
      <main className="main">
        <nav className="cats" aria-label="Categories">
          <Link className="all" href={browseHref(filters, { category: undefined })} aria-current={filters.category ? undefined : "true"}>Everything</Link>
          {categories.map((c) => (
            <Link key={c.slug} data-cat={c.slug} href={browseHref(filters, { category: c.slug })} aria-current={c.slug === filters.category ? "true" : undefined}>{c.name}</Link>
          ))}
        </nav>
        <div className="results-bar">
          <Heading>{heading}</Heading>
          <BrowseTools filters={filters} />
        </div>
        {applied.length > 0 && (
          <div className="applied">
            {applied.map(({ name, clear }) => (
              <Link key={name} href={browseHref(filters, clear)} aria-label={`Remove filter: ${name}`}>{name}<X size={14} weight="bold" aria-hidden="true" /></Link>
            ))}
          </div>
        )}
        {results.items.length ? <ListingGrid listings={results.items} /> : plain ? (
          <Blank title="Nothing is listed yet" action={<Link className="btn btn-main" href="/sell">Sell an item</Link>}>Be the first on campus to put something up.</Blank>
        ) : (
          <Blank title="No listings match" action={<Link className="btn" href="/">See everything</Link>}>Try fewer filters or a shorter search.</Blank>
        )}
        {(results.nextCursor || filters.cursor) && (
          <nav className="more btn-row" aria-label="Pages">
            {filters.cursor && <Link className="btn" href={browseHref(filters)}>First page</Link>}
            {results.nextCursor && <Link className="btn" href={browseHref(filters, { cursor: results.nextCursor })}>Next page</Link>}
          </nav>
        )}
      </main>
    </>
  );
}
