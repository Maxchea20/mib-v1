// Deal timing by property type, from real Kinta transactions (2012-2019 and 2022-2023, Covid years left out,
// batch-entry days capped, counted per working day). 100 = that type's own normal month.
// Search interest (the Year plan heat) runs about two months ahead of deals, so the search peak in
// Jan-Feb is the buying season and the deals close in March onwards.
import { HEAT, MONTHS_FULL, type SeasonListing } from "./yearPlan";

export const DEAL_TYPES = ["Terrace house", "Semi-D / detached", "Low-cost house", "Condo / flat", "Shops / offices", "Factories"] as const;
export type DealType = (typeof DEAL_TYPES)[number];

export const DEAL_TIMING: Record<DealType, number[]> = {
  "Terrace house": [87, 92, 110, 108, 107, 107, 104, 101, 100, 102, 92, 91],
  "Semi-D / detached": [83, 91, 116, 102, 104, 108, 110, 98, 94, 98, 96, 100],
  "Low-cost house": [91, 95, 103, 108, 105, 109, 100, 96, 97, 96, 99, 102],
  "Condo / flat": [66, 88, 90, 86, 91, 121, 118, 119, 136, 110, 90, 86],
  "Shops / offices": [81, 87, 133, 96, 98, 95, 109, 100, 93, 98, 97, 112],
  "Factories": [76, 93, 137, 106, 98, 97, 114, 90, 98, 105, 82, 104],
};

/** Which deal-timing row a listing belongs to (null for land and anything else). */
export function dealTypeFor(l: SeasonListing): DealType | null {
  const kind = `${l.property_sub_type ?? ""} ${l.property_type ?? ""}`.toLowerCase();
  if (l.category === "Industrial") return kind.includes("land") ? null : "Factories";
  if (l.category === "Commercial") return "Shops / offices";
  if (l.category === "Land") return null;
  if (/condo|apartment|flat|service|studio|soho|penthouse/.test(kind)) return "Condo / flat";
  if (/low.?cost|flat kos/.test(kind)) return "Low-cost house";
  if (/semi|bungalow|detached|villa|cluster/.test(kind)) return "Semi-D / detached";
  return "Terrace house";
}

export function dealsIn(month: number) {
  const rows = DEAL_TYPES.map((t): [DealType, number] => [t, DEAL_TIMING[t][month]]).sort((a, b) => b[1] - a[1]);
  return { strong: rows.filter((r) => r[1] >= 108), weak: rows.filter((r) => r[1] <= 90).reverse(), rows };
}

export type AlertKind = "push" | "prep" | "rest";
export type MonthAlert = { kind: AlertKind; headline: string; why: string; actions: { text: string; href: string }[] };

/** What to do in each month, written from the deal-timing table and the search heat. Index 0 = January. */
export const MONTH_ALERTS: MonthAlert[] = [
  { kind: "push", headline: "Buyers are searching. Get houses, shops and factories out now.", why: "Search is at its peak (103), but deals are still slow, so what you post now closes in March.",
    actions: [
      { text: "Post your houses, shops and factories every day", href: "/marketing/today" },
      { text: "Skip condos this month. Their deals are at the low of the year (66)", href: "/listings" },
      { text: "Answer every enquiry the same day", href: "/dashboard" },
    ] },
  { kind: "push", headline: "Last month before the deal rush. Be ready for March.", why: "Search peaks at 105 and deals are still quiet (index 92), but March is only weeks away.",
    actions: [
      { text: "Book viewings now for shops and factories", href: "/dashboard" },
      { text: "Make sure every listing has 10+ photos and a BM and 中文 version", href: "/listings/translations" },
      { text: "Chase buyers who enquired in January", href: "/dashboard" },
    ] },
  { kind: "push", headline: "Deal peak. Close what you have been building.", why: "Shops (133), factories (137) and semi-D (116) register the most deals in March.",
    actions: [
      { text: "Follow up every viewing and offer today", href: "/dashboard" },
      { text: "Push shops, offices and factories first", href: "/marketing/today" },
      { text: "Keep posting terrace houses. Deals stay strong into June", href: "/marketing/today" },
    ] },
  { kind: "push", headline: "Still a strong month. Keep the momentum.", why: "Terrace (108), low-cost (108) and factories (106) are all above normal.",
    actions: [
      { text: "Post terrace and low-cost houses", href: "/marketing/today" },
      { text: "Factory sales searches are high (114). Share your factory listings", href: "/marketing/today" },
      { text: "Add new stock for the second half", href: "/listings/new" },
    ] },
  { kind: "push", headline: "Search is hot for factories and commercial property.", why: "Factory sale searches reach 121 and commercial property 117 this month.",
    actions: [
      { text: "Share factory and commercial listings", href: "/marketing/today" },
      { text: "Keep terrace houses posted (107)", href: "/marketing/today" },
      { text: "Clean up Facebook posts older than 14 days", href: "/marketing/old-posts" },
    ] },
  { kind: "push", headline: "Condo season begins. Start pushing condos and flats.", why: "Condo deals jump to 121 in June and stay high until October. Commercial searches peak at 124.",
    actions: [
      { text: "Start posting condos and flats", href: "/marketing/today" },
      { text: "Share commercial listings while searches peak", href: "/marketing/today" },
      { text: "Semi-D and detached are above normal too (108)", href: "/marketing/today" },
    ] },
  { kind: "push", headline: "Second deal peak. Condos, factories and semi-D are strong.", why: "Condo 118, factories 114, semi-D 110. Industrial land searches peak at 127.",
    actions: [
      { text: "Push condos, factories and semi-D", href: "/marketing/today" },
      { text: "Share industrial land listings (searches 127)", href: "/marketing/today" },
      { text: "Share your best listing on Instagram and TikTok", href: "/marketing/today" },
    ] },
  { kind: "push", headline: "Condos still strong. Factory rentals are in demand.", why: "Condo deals stay at 119 and factory rental searches reach 125, while factory sales ease (90).",
    actions: [
      { text: "Keep posting condos", href: "/marketing/today" },
      { text: "Post factory rentals", href: "/marketing/today" },
      { text: "Ease off factory sales this month", href: "/marketing/today" },
    ] },
  { kind: "push", headline: "Condo peak. Last big push of the year for condos.", why: "Condo deals hit their yearly high (136). Houses and shops are slower (94 and 93).",
    actions: [
      { text: "Make condos the main thing you post", href: "/marketing/today" },
      { text: "Ease off semi-D and shops", href: "/marketing/today" },
      { text: "Check condo prices against recent deals before posting", href: "/listings" },
    ] },
  { kind: "prep", headline: "Searches drop. Build your stock for the new year.", why: "Search falls to 90 (cool). Condos (110) and factories (105) still close deals.",
    actions: [
      { text: "Finish condo and factory deals that are in progress", href: "/dashboard" },
      { text: "Ease off commercial property (searches 72)", href: "/marketing/today" },
      { text: "Add 3 new listings", href: "/listings/new" },
    ] },
  { kind: "rest", headline: "Quiet month. Tidy up and get ready.", why: "Search is cool (92) and deals are slow, especially factories (82). Industrial land searches rise (121).",
    actions: [
      { text: "Photos, translations and prices on every listing", href: "/listings/translations" },
      { text: "Clean up old Facebook posts", href: "/marketing/old-posts" },
      { text: "Post industrial land while searches are up", href: "/marketing/today" },
    ] },
  { kind: "prep", headline: "Prepare for January. Be ready before the 1st.", why: "Search is still cool (93), but shops (112) and factories (104) keep closing. Buyers start searching in January.",
    actions: [
      { text: "Post shops and factories, which are still moving", href: "/marketing/today" },
      { text: "Get every house, shop and factory listing ready: 10+ photos, BM and 中文", href: "/listings/translations" },
      { text: "Clean up old Facebook posts and plan January's posting", href: "/marketing/old-posts" },
    ] },
];

/** The 12 months from `from` on (0 = January), so the plan can start with the current month. */
export function nextTwelve(from: number): { month: number; alert: MonthAlert }[] {
  return Array.from({ length: 12 }, (_, k) => {
    const month = (from + k) % 12;
    return { month, alert: MONTH_ALERTS[month] };
  });
}

export const ALERT_STYLE: Record<AlertKind, { label: string; color: string; bg: string }> = {
  push: { label: "PUSH", color: "#86efac", bg: "rgba(34,197,94,.15)" },
  prep: { label: "PREPARE", color: "#fde68a", bg: "rgba(250,204,21,.15)" },
  rest: { label: "TIDY UP", color: "#93c5fd", bg: "rgba(96,165,250,.15)" },
};

export { HEAT, MONTHS_FULL };
