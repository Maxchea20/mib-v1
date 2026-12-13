/*
 * Builds the file the Kinta price check reads: src/data/kintaPrices.json
 *
 *   node --experimental-strip-types scripts/build-kinta-prices.mjs <folder with kinta-transactions-N.json> [output file]
 *
 * Input: the files made by the Kinta extractor (no vendor or purchaser names in them).
 * Output: for every taman (scheme) and kind of property, the typical prices of registered sales
 * since 2019 (how many, the 10/25/50/75/90th percentile, price per sq ft, by year) and the latest
 * deals. It keeps street names, never house numbers, and no names of people.
 * Re-run it when a newer export arrives.
 */
import fs from "node:fs";
import path from "node:path";
import { groupOfDeal, normalizeName, storeyOfDeal, LAND_PSF_GROUPS } from "../src/lib/kintaMatch.ts";

const PRICE = "Transacted_Price_(RM)";
const SINCE = "2019-01-01"; // the window the typical prices use
const SINCE_TREND = "2015-01-01"; // the yearly trend goes further back
const RECENT_KEEP = 8;
const MIN_PRICE = 20000, MAX_PRICE = 60000000;

const inDir = process.argv[2];
const outFile = process.argv[3] ?? "src/data/kintaPrices.json";
if (!inDir || !fs.existsSync(inDir)) { console.log("Usage: node --experimental-strip-types scripts/build-kinta-prices.mjs <folder> [output file]"); process.exit(1); }

const files = fs.readdirSync(inDir).filter((f) => /\.json$/i.test(f)).sort();
const rows = [];
const seen = new Set();
let notKinta = 0, repeats = 0;
for (const f of files) {
  const a = JSON.parse(fs.readFileSync(path.join(inDir, f), "utf8"));
  if (!Array.isArray(a)) continue;
  for (const r of a) {
    // only Daerah Kinta, and each deal once (the same ID can sit in two files)
    if (String(r?.District ?? "").trim().toUpperCase() !== "KINTA") { notKinta++; continue; }
    if (r.ID) { if (seen.has(r.ID)) { repeats++; continue; } seen.add(r.ID); }
    rows.push(r);
  }
}

const q = (sorted, p) => { if (!sorted.length) return null; const i = (sorted.length - 1) * p; const lo = Math.floor(i), hi = Math.ceil(i); return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo); };
const rnd = (n, d = 0) => (n === null || n === undefined ? null : Number(n.toFixed(d)));
const street = (addr) => String(addr ?? "").replace(/^[^A-Za-z]*,*/, "").replace(/^,+/, "").replace(/,+/g, ", ").replace(/\s+/g, " ").trim().slice(0, 60);

const schemes = new Map(); // key -> {names, mukim, groups: Map(group -> deals[])}
let used = 0, skipped = 0, latest = "";
for (const r of rows) {
  const g = groupOfDeal(r.Category, r.TYPE);
  const price = Number(r[PRICE]);
  if (!g || !r.SCHEME || !r.Date || !(price >= MIN_PRICE && price <= MAX_PRICE) || r.Date < SINCE_TREND) { skipped++; continue; }
  const key = normalizeName(r.SCHEME);
  if (!key) { skipped++; continue; }
  if (r.Date > latest) latest = r.Date;
  let s = schemes.get(key);
  if (!s) { s = { names: new Map(), mukim: new Map(), groups: new Map() }; schemes.set(key, s); }
  const nm = String(r.SCHEME).trim(); s.names.set(nm, (s.names.get(nm) ?? 0) + 1);
  const mk = String(r.Mukim_Town ?? "").replace(/^MUKIM /i, "").replace(/SUNGEI/i, "SUNGAI").replace(/^ULU /i, "HULU ").trim(); if (mk) s.mukim.set(mk, (s.mukim.get(mk) ?? 0) + 1);
  const deals = s.groups.get(g) ?? []; deals.push({ d: r.Date, p: price, land: Number(r["Land_Area_(sf)"]) || null, bu: Number(r["BU_Area_(sf)"]) || null, lp: Number(r["Land_Area_(psf)"]) || null, bp: Number(r["BU_Area_(psf)"]) || null, st: storeyOfDeal(r.TYPE), addr: street(r.Address), id: r.ID });
  s.groups.set(g, deals); used++;
}

const top = (m) => [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
const titleCase = (s) => s.toLowerCase().replace(/\b([a-z])/g, (c) => c.toUpperCase()).replace(/\bTmn\b/i, "Taman");

function stats(deals, landGroup) {
  const recent = deals.filter((x) => x.d >= SINCE);
  if (recent.length === 0) return null;
  const prices = recent.map((x) => x.p).sort((a, b) => a - b);
  const psfKey = landGroup ? "lp" : "bp";
  const psf = recent.map((x) => x[psfKey]).filter((v) => v > 5 && v < 20000).sort((a, b) => a - b);
  const sizeKey = landGroup ? "land" : "bu";
  const size = recent.map((x) => x[sizeKey]).filter((v) => v > 100).sort((a, b) => a - b);
  const byYear = {};
  for (const x of deals) { const y = x.d.slice(0, 4); (byYear[y] = byYear[y] || []).push(x.p); }
  const yearOut = {};
  for (const [y, a] of Object.entries(byYear)) { a.sort((m, n) => m - n); yearOut[y] = [a.length, rnd(q(a, 0.5))]; }
  return {
    n: recent.length,
    p: [0.1, 0.25, 0.5, 0.75, 0.9].map((p) => rnd(q(prices, p))),
    psf: psf.length >= 3 ? { n: psf.length, med: rnd(q(psf, 0.5), 1), p25: rnd(q(psf, 0.25), 1), p75: rnd(q(psf, 0.75), 1) } : null,
    size: size.length >= 3 ? rnd(q(size, 0.5)) : null,
    years: yearOut,
    last: recent.map((x) => x.d).sort().slice(-1)[0],
  };
}

const out = { built: new Date().toISOString().slice(0, 10), from: SINCE, to: latest, rowsUsed: used, schemes: {} };
for (const [key, s] of schemes) {
  const groups = {};
  for (const [g, deals] of s.groups) {
    const landGroup = LAND_PSF_GROUPS.includes(g);
    const all = stats(deals, landGroup);
    if (!all) continue;
    const entry = { all };
    const storeys = new Set(deals.map((x) => x.st).filter(Boolean));
    for (const st of storeys) { const sub = stats(deals.filter((x) => x.st === st), landGroup); if (sub && sub.n >= 5) entry[st] = sub; }
    entry.recent = deals.filter((x) => x.d >= SINCE).sort((a, b) => b.d.localeCompare(a.d)).slice(0, RECENT_KEEP).map((x) => [x.d, x.p, x.land ? Math.round(x.land) : null, x.bu ? Math.round(x.bu) : null, x.st, x.addr]);
    groups[g] = entry;
  }
  if (Object.keys(groups).length === 0) continue;
  const n = Object.values(groups).reduce((a, g) => a + g.all.n, 0);
  out.schemes[key] = { name: titleCase(top(s.names)), area: titleCase(top(s.mukim)), n, groups };
}
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(out));
console.log(`Kinta rows ${rows.length} (left out ${notKinta} from other districts and ${repeats} repeats). Used ${used}, not covered ${skipped}. Latest deal ${latest}.`);
console.log(`Tamans in the file: ${Object.keys(out.schemes).length}. File size ${(fs.statSync(outFile).size / 1e6).toFixed(2)} MB -> ${outFile}`);
