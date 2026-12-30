import SearchForm from "@/components/site/SearchForm";
import { CATEGORIES, groupLabel, groupsOf } from "@/site/categories";
import type { PublicListing } from "@/site/data";
import { fill, t, type Lang } from "@/site/i18n";
import { placesFor, type Criteria } from "@/site/search";
import { searchWords } from "@/site/searchText";

/** The search box, offering only types and areas that have listings. */
export default function SearchBox({ listings, criteria, lang, base }: {
  listings: PublicListing[]; criteria: Criteria; lang: Lang; base: string;
}) {
  const text = t(lang);
  const words = searchWords(lang);
  const names: Record<string, string> = {
    Residential: text.residential, Commercial: text.commercial, Industrial: text.industrial, Land: text.land,
  };
  const typeGroups = CATEGORIES.map((c) => ({
    category: c.category,
    all: fill(words.all, { category: names[c.category] }),
    types: groupsOf(listings.filter((l) => l.category === c.category)).map((g) => ({ name: g.name, label: groupLabel(g.name, lang) })),
  }));

  return (
    <SearchForm
      key={JSON.stringify(criteria)}
      base={base}
      criteria={criteria}
      words={words}
      labels={{
        looking: text.filterLooking, any: text.filterAny, buy: text.filterBuy, rent: text.filterRent,
        type: text.filterType, anyType: text.filterAnyType, search: text.filterSearch,
      }}
      typeGroups={typeGroups}
      {...placesFor(listings)}
    />
  );
}
