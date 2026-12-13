/*
 * Pulls only the Ipoh / Perak property transactions out of the big "part_000NN.json" files
 * and writes them as a few small files you can upload in one go.
 *
 *   node scripts/extract-ipoh-transactions.mjs "C:\Users\User\Downloads\gather_transaction"
 *   node scripts/extract-ipoh-transactions.mjs <folder with the json parts> [output folder]
 *
 * - Looks in the folder and every folder inside it, for every .json file.
 * - Keeps only rows whose source is "Ipoh" (that is all of Perak in this data set).
 * - Drops the vendor and purchaser names, the share, and the registry reference numbers.
 *   Nobody's name leaves your computer.
 * - Removes repeated rows (same ID), so overlapping parts do no harm.
 * - Writes ipoh-transactions-1.json, -2.json ... each about 15 MB at most, and prints a summary
 *   of how many rows each year has, so gaps are easy to see.
 * Needs Node 18 or newer (you already have it for MIB Desktop). It only READS your files.
 */

import fs from "node:fs";
import path from "node:path";

/** The fields kept for each transaction. Everything else (names, references) is left out on purpose. */
export const KEEP = [
  "Date", "Transacted_Price_(RM)", "Land_Area_(sf)", "BU_Area_(sf)", "Land_Area_(psf)", "BU_Area_(psf)",
  "Address", "SCHEME", "TYPE", "Floor_Above", "Bedroom", "Mukim_Town", "District", "Category",
  "Lot_Status", "TENURE", "LH_Expiry_Date", "Lot_Type", "Title_Type", "Area", "Unit", "ID",
];

const asNumber = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(String(v).replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
};
const NUMERIC = new Set(["Transacted_Price_(RM)", "Land_Area_(sf)", "BU_Area_(sf)", "Land_Area_(psf)", "BU_Area_(psf)", "Floor_Above", "Bedroom", "Area"]);

/** One row, with only the kept fields, numbers as numbers and blanks as null. Returns null if it is not an Ipoh row. */
export function slimRecord(r) {
  if (!r || r.source !== "Ipoh") return null;
  const out = {};
  for (const k of KEEP) {
    const v = r[k];
    if (v === undefined || v === null || v === "") out[k] = null;
    else out[k] = NUMERIC.has(k) ? asNumber(v) : String(v).trim();
  }
  return out;
}

/** All .json files under a folder, in name order. */
export function findJson(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...findJson(p));
    else if (/\.json$/i.test(e.name)) out.push(p);
  }
  return out.sort();
}

/** Splits rows into chunks whose JSON text stays under maxBytes. */
export function chunkRows(rows, maxBytes = 15_000_000) {
  const chunks = [];
  let cur = [];
  let size = 2;
  for (const r of rows) {
    const bytes = Buffer.byteLength(JSON.stringify(r)) + 1;
    if (cur.length && size + bytes > maxBytes) {
      chunks.push(cur);
      cur = [];
      size = 2;
    }
    cur.push(r);
    size += bytes;
  }
  if (cur.length) chunks.push(cur);
  return chunks;
}

function main() {
  const [inDir, outArg] = process.argv.slice(2);
  if (!inDir || !fs.existsSync(inDir)) {
    console.log('Usage: node scripts/extract-ipoh-transactions.mjs "<folder with the json files>" [output folder]');
    process.exit(1);
  }
  const outDir = outArg || path.join(inDir, "ipoh-out");
  fs.mkdirSync(outDir, { recursive: true });

  const files = findJson(inDir).filter((f) => !f.startsWith(outDir));
  console.log(`Found ${files.length} json file(s).`);

  const seen = new Set();
  const rows = [];
  let scanned = 0;
  let skipped = 0;

  files.forEach((f, i) => {
    let data;
    try {
      data = JSON.parse(fs.readFileSync(f, "utf8"));
    } catch (e) {
      console.log(`  ! could not read ${path.basename(f)}: ${e.message}`);
      return;
    }
    if (!Array.isArray(data)) return;
    let kept = 0;
    for (const r of data) {
      scanned++;
      const slim = slimRecord(r);
      if (!slim) continue;
      if (slim.ID && seen.has(slim.ID)) {
        skipped++;
        continue;
      }
      if (slim.ID) seen.add(slim.ID);
      rows.push(slim);
      kept++;
    }
    console.log(`  ${i + 1}/${files.length} ${path.basename(f)}: ${kept} Ipoh row(s)`);
  });

  rows.sort((a, b) => String(a.Date).localeCompare(String(b.Date)));
  const chunks = chunkRows(rows);
  chunks.forEach((c, i) => fs.writeFileSync(path.join(outDir, `ipoh-transactions-${i + 1}.json`), JSON.stringify(c)));

  const byYear = {};
  for (const r of rows) {
    const y = String(r.Date ?? "").slice(0, 4) || "?";
    byYear[y] = (byYear[y] ?? 0) + 1;
  }
  console.log("");
  console.log(`Scanned ${scanned.toLocaleString()} rows. Kept ${rows.length.toLocaleString()} Ipoh rows (${skipped} repeated rows removed).`);
  console.log("Rows per year:");
  for (const y of Object.keys(byYear).sort()) console.log(`  ${y}: ${byYear[y].toLocaleString()}`);
  console.log("");
  console.log(`Wrote ${chunks.length} file(s) to ${outDir}`);
  console.log("Upload those file(s) to Claude. No names are included.");
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}` || process.argv[1]?.endsWith("extract-ipoh-transactions.mjs")) main();
