import type { Lang } from "./i18n";

export type SearchWords = {
  keyword: string; keywordHint: string; area: string; anyArea: string; towns: string; areas: string;
  min: string; max: string; anyPrice: string; beds: string; anyBeds: string; size: string; anySize: string;
  sqft: string; acre: string; acres: string; tenure: string; anyTenure: string; freehold: string; leasehold: string;
  more: string; filter: string; sort: string; newest: string; low: string; high: string; all: string; results: string; emptyHint: string;
};

const WORDS: Record<Lang, SearchWords> = {
  en: {
    keyword: "Keyword", keywordHint: "e.g. Canning Garden", area: "Area", anyArea: "All areas",
    towns: "Towns", areas: "Areas", min: "Price from", max: "Price up to", anyPrice: "Any price",
    beds: "Bedrooms", anyBeds: "Any", size: "Land size from", anySize: "Any size", sqft: "sqft", acre: "acre", acres: "acres",
    tenure: "Tenure", anyTenure: "Any", freehold: "Freehold", leasehold: "Leasehold", more: "More options", filter: "Search and filter",
    sort: "Sort by", newest: "Newest first", low: "Lowest price", high: "Highest price", all: "All {category}",
    results: "Search results", emptyHint: "Try a higher price or another area, or clear the filters.",
  },
  ms: {
    keyword: "Kata kunci", keywordHint: "cth. Taman Canning", area: "Kawasan", anyArea: "Semua kawasan",
    towns: "Bandar", areas: "Kawasan", min: "Harga dari", max: "Harga hingga", anyPrice: "Semua harga",
    beds: "Bilik tidur", anyBeds: "Semua", size: "Keluasan tanah dari", anySize: "Semua saiz", sqft: "kps", acre: "ekar", acres: "ekar",
    tenure: "Pegangan", anyTenure: "Semua", freehold: "Pegangan bebas", leasehold: "Pajakan", more: "Lagi pilihan", filter: "Cari dan tapis",
    sort: "Susun ikut", newest: "Terbaharu", low: "Harga terendah", high: "Harga tertinggi", all: "Semua {category}",
    results: "Hasil carian", emptyHint: "Cuba harga lebih tinggi atau kawasan lain, atau kosongkan penapis.",
  },
  zh: {
    keyword: "关键词", keywordHint: "例如 Canning Garden", area: "地区", anyArea: "全部地区",
    towns: "城镇", areas: "地区", min: "最低价格", max: "最高价格", anyPrice: "不限价格",
    beds: "卧室", anyBeds: "不限", size: "最小土地面积", anySize: "不限面积", sqft: "平方英尺", acre: "英亩", acres: "英亩",
    tenure: "地契", anyTenure: "不限", freehold: "永久地契", leasehold: "租赁地契", more: "更多选项", filter: "搜索与筛选",
    sort: "排序", newest: "最新", low: "价格最低", high: "价格最高", all: "全部{category}",
    results: "搜索结果", emptyHint: "请尝试更高的价格或其他地区，或清除筛选条件。",
  },
};

export const searchWords = (lang: Lang): SearchWords => WORDS[lang];
