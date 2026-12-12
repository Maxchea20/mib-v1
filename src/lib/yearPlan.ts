// Year plan data: Google Trends (Malaysia-wide, 5 years). 100 = a normal month.
export const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
export const MONTHS_FULL = ["January","February","March","April","May","June","July","August","September","October","November","December"];
export const MONTH_EMOJI = ["🔥","🧧","🚀","⚡","👑","📈","🌊","🏭","🍂","🧊","🌙","🎄"];

export const HEAT = [103,105,102,104,104,101,102,100,101,90,92,93];

export const CATEGORIES: Record<string, number[]> = {
  "Houses and land": [106,104,98,108,109,100,102,96,98,90,89,96],
  "Rentals": [102,102,100,103,102,100,102,100,101,95,94,96],
  "Loans": [98,109,102,101,104,103,104,103,102,89,94,88],
  "Chinese posts": [93,111,119,120,99,99,104,93,91,89,89,94],
  "Ipoh local": [106,99,92,99,106,99,96,99,101,94,92,111],
  "Factory sales": [77,114,107,114,121,95,114,105,105,91,87,75],
  "Factory rentals": [75,90,107,94,85,103,107,125,100,116,99,101],
  "Industrial land": [109,101,94,81,110,115,127,90,90,100,121,81],
  "Offices": [93,96,102,113,108,100,106,99,99,101,96,88],
  "Commercial property": [91,108,109,107,117,124,96,95,106,72,89,82],
  "Shop rentals": [93,100,109,104,109,105,107,99,99,96,95,85],
};

export type Level = "hot" | "warm" | "mild" | "cool";

export function levelOf(score: number): { key: Level; label: string; title: string; blurb: string } {
  if (score >= 104) return { key: "hot", label: "HOT", title: "Hot season", blurb: "Buyers are searching. Go loud." };
  if (score >= 101) return { key: "warm", label: "WARM", title: "Warm season", blurb: "Good time to keep posting." };
  if (score >= 95) return { key: "mild", label: "MILD", title: "Steady season", blurb: "Steady. Keep your rhythm." };
  return { key: "cool", label: "COOL", title: "Cool season", blurb: "Buyers are quiet. Build your stock." };
}

export function colorOf(score: number): string {
  if (score >= 104) return "#22c55e";
  if (score >= 101) return "#a3e635";
  if (score >= 95) return "#facc15";
  if (score >= 91) return "#fb923c";
  return "#ef4444";
}

export function ranked(month: number): [string, number][] {
  return Object.entries(CATEGORIES)
    .map(([name, arr]): [string, number] => [name, arr[month]])
    .sort((a, b) => b[1] - a[1]);
}

/** What to push and what to ease off in a month. */
export function pushAndEase(month: number) {
  const r = ranked(month);
  const hot = r.filter((x) => x[1] >= 104).slice(0, 3);
  return {
    push: hot.length ? hot : r.slice(0, 2),
    ease: r.filter((x) => x[1] <= 92).slice(-3).reverse(),
  };
}

/** Next month (after `from`) whose overall heat is hot, with days until its 1st. */
export function nextHot(from: Date): { month: number; days: number } {
  for (let k = 1; k <= 12; k++) {
    const m = (from.getMonth() + k) % 12;
    if (HEAT[m] >= 104) {
      const year = from.getFullYear() + (m <= from.getMonth() ? 1 : 0);
      const days = Math.ceil((new Date(year, m, 1).getTime() - from.getTime()) / 86400000);
      return { month: m, days };
    }
  }
  return { month: from.getMonth(), days: 0 };
}

/** Monthly checklist. Ticks are stored per month on this device. */
export function missionsFor(month: number): { title: string; hint: string; href: string }[] {
  const lead = pushAndEase(month).push[0][0].toLowerCase();
  return [
    { title: `Post 5 listings about ${lead}`, hint: "Where the searches are this month", href: "/marketing/today" },
    { title: "Check every listing has 10+ photos", hint: "Photos decide the click", href: "/listings" },
    { title: "Translate new listings to BM and 中文", hint: "", href: "/listings/translations" },
    { title: "Clean up old Facebook posts", hint: "Delete the ones older than 14 days", href: "/marketing/old-posts" },
    {
      title: HEAT[month] >= 101 ? "Share your best listing on Instagram and TikTok" : "Add 3 new listings",
      hint: "Stock up for the hot months",
      href: HEAT[month] >= 101 ? "/marketing/today" : "/listings/new",
    },
  ];
}

/* ------------------------------------------------------- listings x season */

export type SeasonListing = {
  category?: string | null;
  purpose?: string | null;
  property_type?: string | null;
  property_sub_type?: string | null;
  land_type?: string | null;
};

const has = (v: string | null | undefined, word: string) => (v ?? "").toLowerCase().includes(word);

/** Which trend row (above) a listing belongs to. */
export function trendCategoryFor(l: SeasonListing): string {
  const rent = l.purpose === "For Rent";
  const kind = `${l.property_sub_type ?? ""} ${l.property_type ?? ""} ${l.land_type ?? ""}`.toLowerCase();
  if (l.category === "Industrial") {
    if (kind.includes("land")) return "Industrial land";
    return rent ? "Factory rentals" : "Factory sales";
  }
  if (l.category === "Commercial") {
    if (rent) return kind.includes("office") ? "Offices" : "Shop rentals";
    return "Commercial property";
  }
  if (l.category === "Land") {
    if (has(l.land_type, "industr")) return "Industrial land";
    if (has(l.land_type, "commerc")) return "Commercial property";
    return "Houses and land";
  }
  return rent ? "Rentals" : "Houses and land";
}

export type SeasonFit = {
  category: string;
  score: number;
  level: Level;
  bestMonth: number;
  bestScore: number;
  /** Months from `month` until the best month (0 = it is the best month now). */
  monthsToBest: number;
};

/** How well a listing suits a month, from its trend row. */
export function seasonFit(l: SeasonListing, month: number): SeasonFit {
  const category = trendCategoryFor(l);
  const row = CATEGORIES[category];
  const score = row[month];
  const bestScore = Math.max(...row);
  const bestMonth = row.indexOf(bestScore);
  return { category, score, level: levelOf(score).key, bestMonth, bestScore, monthsToBest: (bestMonth - month + 12) % 12 };
}

/** Small ranking nudge used by the Today board: in-season listings come up first. */
export function seasonBoost(score: number): number {
  if (score >= 104) return 20;
  if (score >= 101) return 8;
  return 0;
}

/** Malaysia month (0-11) for a timestamp; Malaysia time is UTC+8 all year. */
export function myMonth(now: number): number {
  return new Date(now + 8 * 3_600_000).getUTCMonth();
}
