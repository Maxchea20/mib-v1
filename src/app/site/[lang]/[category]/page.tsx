import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import ListingCard from "@/components/site/ListingCard";
import SearchBox from "@/components/site/SearchBox";
import { BRAND } from "@/site/brand";
import { categoryFromSlug, groupLabel, groupsOf } from "@/site/categories";
import { requireLang } from "@/site/context";
import { CATEGORY_SEO, withBrand } from "@/site/listingSeo";
import { alternatesFor, OG_LOCALE } from "@/site/seo";
import { breadcrumbSchema, safeJson } from "@/site/schema";
import { isDetailed, parseCriteria, searchHref, searchListings } from "@/site/search";
import { searchWords } from "@/site/searchText";
import { getPhotosForListings, getPublicListings } from "@/site/data";
import { basePath, countText, fill, t, type Lang } from "@/site/i18n";

type Props = {
  params: Promise<{ lang: string; category: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

function label(category: string, lang: Lang): string {
  const text = t(lang);
  return (
    {
      Residential: text.residential,
      Commercial: text.commercial,
      Industrial: text.industrial,
      Land: text.land,
    } as Record<string, string>
  )[category] ?? category;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang: rawLang, category: slug } = await params;
  const cat = categoryFromSlug(slug);
  if (!cat) return { title: "Not found", robots: { index: false, follow: false } };

  const lang = requireLang(rawLang);
  const { title, description } = CATEGORY_SEO[cat.slug][lang];

  return {
    title: { absolute: withBrand(title) },
    description,
    alternates: alternatesFor(lang, `/${cat.slug}`),
    openGraph: { title: `${title} | ${BRAND.name}`, description, url: alternatesFor(lang, `/${cat.slug}`).canonical, siteName: BRAND.name,
      locale: OG_LOCALE[lang], type: "website", images: [{ url: BRAND.ogImage, width: 1200, height: 630 }] },
  };
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const { lang: rawLang, category: slug } = await params;
  const cat = categoryFromSlug(slug);
  if (!cat) notFound();

  const lang = requireLang(rawLang);
  const base = basePath(lang);
  const text = t(lang);
  const criteria = { ...parseCriteria(await searchParams), category: cat.category as string };
  const { type } = criteria;

  // Groups are counted for the rest of the search, before the type filter.
  const everything = await getPublicListings();
  const inCategory = searchListings(everything, { ...criteria, type: undefined });
  const groups = groupsOf(inCategory);
  const listings = searchListings(inCategory, criteria);
  const photos = await getPhotosForListings(listings.map((l) => l.id));

  const href = (groupName?: string) => searchHref(base, { ...criteria, type: groupName });
  // Sale and rent prices are far apart, so switching clears the price.
  const purposeHref = (purpose?: "For Sale" | "For Rent") => searchHref(base, { ...criteria, purpose, min: undefined, max: undefined });

  const pill = (active: boolean) =>
    `inline-flex min-h-10 items-center rounded-full border px-4 text-sm font-bold ${
      active
        ? "border-[var(--mp-accent)] bg-[var(--mp-accent)] text-[var(--mp-on-accent)]"
        : "border-[var(--mp-line)] bg-[var(--mp-card)] text-[var(--mp-ink)] hover:border-[var(--mp-accent)]"
    }`;

  const crumbs = breadcrumbSchema([
    { name: text.breadcrumbAll, url: `${BRAND.siteUrl}${base || "/"}` },
    { name: label(cat.category, lang), url: alternatesFor(lang, `/${cat.slug}`).canonical },
  ]);

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJson(crumbs) }} />
      <section className="border-b border-[var(--mp-line)] bg-[linear-gradient(180deg,rgba(10,10,11,0.15),rgba(10,10,11,0.6))]">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-3 px-4 py-10 sm:px-6 sm:py-14">
          <nav aria-label="Breadcrumb" className="flex gap-2 text-sm text-[var(--mp-muted)]">
            <Link href={base || "/"} className="font-semibold text-[var(--mp-accent)] underline">{text.breadcrumbAll}</Link>
            <span>/</span>
            <span>{label(cat.category, lang)}</span>
          </nav>
          <h1 className="mp-display text-4xl font-bold sm:text-5xl">
            {fill(text.categoryPage, { category: label(cat.category, lang) })}
          </h1>
          <details className="mt-1">
            <summary className="inline-flex min-h-11 cursor-pointer items-center rounded-full border border-[var(--mp-accent)] px-5 font-bold text-[var(--mp-accent)]">
              {searchWords(lang).filter}
            </summary>
            <div className="mt-3">
              <SearchBox listings={everything} criteria={criteria} lang={lang} base={base} />
            </div>
          </details>
        </div>
      </section>

      <main id="results" className="scroll-mt-4 mx-auto flex max-w-[1200px] flex-col gap-6 px-4 pb-14 pt-8 sm:px-6">
        <div className="flex flex-col gap-4">
          <p className="font-bold">{countText(lang, listings.length)}</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label={text.filterLooking}>
            <Link href={purposeHref()} className={pill(!criteria.purpose)}>{text.allPurposes}</Link>
            <Link href={purposeHref("For Sale")} className={pill(criteria.purpose === "For Sale")}>{text.filterBuy}</Link>
            <Link href={purposeHref("For Rent")} className={pill(criteria.purpose === "For Rent")}>{text.filterRent}</Link>
          </div>

          {groups.length > 1 && (
            <div className="flex flex-wrap gap-2" role="group" aria-label={text.groupBy}>
              <Link href={href()} className={pill(!type)}>{text.allTypes} ({inCategory.length})</Link>
              {groups.map((g) => (
                <Link key={g.name} href={href(g.name)} className={pill(type === g.name)}>
                  {groupLabel(g.name, lang)} ({g.count})
                </Link>
              ))}
            </div>
          )}
        </div>

        {listings.length === 0 ? (
          <div className="rounded-2xl border border-[var(--mp-line)] bg-[var(--mp-card)] p-10 text-center">
            <p className="text-lg font-bold">{text.empty}</p>
            <p className="mt-2 text-[var(--mp-muted)]">{searchWords(lang).emptyHint}</p>
            {(criteria.purpose || type || isDetailed(criteria)) && (
              <Link href={`${base}/${cat.slug}`} className="mt-5 inline-flex min-h-11 items-center rounded-full border border-[var(--mp-accent)] px-5 font-bold text-[var(--mp-accent)]">
                {text.clearFilters}
              </Link>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {listings.map((listing) => (
              <ListingCard
                key={listing.id}
                listing={listing}
                photos={photos.filter((p) => p.property_id === listing.id)}
                lang={lang}
                base={base}
              />
            ))}
          </div>
        )}
      </main>
    </>
  );
}
