import Link from "next/link";
import { redirect } from "next/navigation";
import ListingCard from "@/components/site/ListingCard";
import SearchBox from "@/components/site/SearchBox";
import { CATEGORIES } from "@/site/categories";
import { getPhotosForListings, getPublicListings } from "@/site/data";
import type { Metadata } from "next";
import { requireLang } from "@/site/context";
import { isDetailed, parseCriteria, searchHref, searchListings } from "@/site/search";
import { searchWords } from "@/site/searchText";
import { alternatesFor } from "@/site/seo";
import { agentSchema, safeJson, websiteSchema } from "@/site/schema";
import { basePath, countText, fill, t, type Lang } from "@/site/i18n";

const PER_SECTION = 3;

function categoryLabel(category: string, lang: Lang): string {
  const text = t(lang);
  const map: Record<string, string> = {
    Residential: text.residential,
    Commercial: text.commercial,
    Industrial: text.industrial,
    Land: text.land,
  };
  return map[category] ?? category;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: string }>;
}): Promise<Metadata> {
  const lang = requireLang((await params).lang);
  return { alternates: alternatesFor(lang, "/") };
}

export default async function SiteHome({
  params,
  searchParams,
}: {
  params: Promise<{ lang: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const lang = requireLang((await params).lang);
  const base = basePath(lang);
  const text = t(lang);
  const criteria = parseCriteria(await searchParams);
  const words = searchWords(lang);
  const action = base || "/";

  // Without JavaScript the search box sends a category here: go to that category page.
  if (criteria.category) redirect(searchHref(base, criteria));

  const everything = await getPublicListings();
  const all = searchListings(everything, criteria);
  // A detailed search shows one list of results instead of a few listings per category.
  const detailed = isDetailed(criteria);

  const sections = CATEGORIES.map((c) => ({
    ...c,
    listings: all.filter((l) => l.category === c.category),
  }));

  const shown = detailed ? all : sections.flatMap((s) => s.listings.slice(0, PER_SECTION));
  const photos = await getPhotosForListings(shown.map((l) => l.id));

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJson([agentSchema(lang), websiteSchema(lang)]) }} />
      <section className="border-b border-[var(--mp-line)] bg-[linear-gradient(180deg,rgba(10,10,11,0.15),rgba(10,10,11,0.6))]">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-6 px-4 pb-16 pt-14 sm:px-6 sm:pb-20 sm:pt-[72px]">
          <p className="text-sm font-bold uppercase tracking-[0.14em] text-[var(--mp-accent)]">{text.heroKicker}</p>
          <h1 className="mp-display max-w-[780px] text-4xl font-bold leading-[1.08] sm:text-6xl">{text.heroTitle}</h1>
          <p className="max-w-[620px] text-lg leading-relaxed text-[var(--mp-ink2)]">{text.heroSub}</p>

          <SearchBox listings={everything} criteria={criteria} lang={lang} base={base} />
        </div>
      </section>

      <main id="results" className="scroll-mt-4 mx-auto flex max-w-[1200px] flex-col gap-12 px-4 pb-6 pt-12 sm:px-6">
        {!detailed && (
        <section aria-labelledby="browse" className="flex flex-col gap-4">
          <h2 id="browse" className="mp-display text-2xl font-bold">{text.browseByCategory}</h2>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {sections.map((s) => (
              <Link
                key={s.slug}
                href={searchHref(base, { ...criteria, category: s.category })}
                className="flex flex-col gap-1 rounded-2xl border border-[var(--mp-line)] border-t-[3px] border-t-[var(--mp-accent)] bg-[var(--mp-card)] p-5 transition-colors hover:bg-[#1B1B1E]"
              >
                <span className="mp-display text-xl font-bold">{categoryLabel(s.category, lang)}</span>
                <span className="text-sm text-[var(--mp-muted)]">{countText(lang, s.listings.length)}</span>
              </Link>
            ))}
          </div>
        </section>
        )}

        {all.length === 0 && (
          <div className="rounded-2xl border border-[var(--mp-line)] bg-[var(--mp-card)] p-10 text-center">
            <p className="text-lg font-bold">{text.empty}</p>
            <p className="mt-2 text-[var(--mp-muted)]">{words.emptyHint}</p>
            {(detailed || criteria.purpose) && (
              <Link href={action} className="mt-5 inline-flex min-h-11 items-center rounded-full border border-[var(--mp-accent)] px-5 font-bold text-[var(--mp-accent)]">
                {text.clearFilters}
              </Link>
            )}
          </div>
        )}

        {detailed && all.length > 0 && (
          <section aria-labelledby="found" className="flex flex-col gap-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <h2 id="found" className="mp-display text-3xl font-bold">{words.results}: {countText(lang, all.length)}</h2>
              <Link href={action} className="text-[15px] font-bold text-[var(--mp-accent)] underline">{text.clearFilters}</Link>
            </div>
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {all.map((listing) => (
                <ListingCard
                  key={listing.id}
                  listing={listing}
                  photos={photos.filter((p) => p.property_id === listing.id)}
                  lang={lang}
                  base={base}
                />
              ))}
            </div>
          </section>
        )}

        {!detailed && sections
          .filter((s) => s.listings.length > 0)
          .map((s) => (
            <section key={s.slug} aria-label={categoryLabel(s.category, lang)} className="flex flex-col gap-5">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <h2 className="mp-display text-3xl font-bold">{categoryLabel(s.category, lang)}</h2>
                <Link href={searchHref(base, { ...criteria, category: s.category })} className="text-[15px] font-bold text-[var(--mp-accent)] underline">
                  {fill(text.viewAllN, { n: s.listings.length })}
                </Link>
              </div>
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {s.listings.slice(0, PER_SECTION).map((listing) => (
                  <ListingCard
                    key={listing.id}
                    listing={listing}
                    photos={photos.filter((p) => p.property_id === listing.id)}
                    lang={lang}
                    base={base}
                  />
                ))}
              </div>
            </section>
          ))}
      </main>

      <section className="mx-auto max-w-[1200px] px-4 pb-14 pt-12 sm:px-6">
        <div className="flex flex-col gap-6 rounded-[20px] border border-[var(--mp-line)] bg-[var(--mp-card)] p-6 sm:p-9">
          <h2 className="mp-display text-2xl font-bold">{text.howTitle}</h2>
          <div className="grid gap-6 sm:grid-cols-3">
            {[
              [text.how1Title, text.how1Text],
              [text.how2Title, text.how2Text],
              [text.how3Title, text.how3Text],
            ].map(([title, body], i) => (
              <div key={title} className="flex flex-col gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--mp-accent)] font-extrabold text-[var(--mp-accent)]">{i + 1}</span>
                <h3 className="text-[17px] font-bold">{title}</h3>
                <p className="text-[15px] leading-relaxed text-[var(--mp-muted)]">{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
