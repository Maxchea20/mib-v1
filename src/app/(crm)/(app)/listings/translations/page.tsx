export const dynamic = "force-dynamic";

import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import TranslationsBoard, { type TranslationRow } from "@/components/listings/TranslationsBoard";

/*
| MIB > Listings > Translations. The English title, description and highlights of each listing are
| translated once into Bahasa Malaysia and Chinese, and the website shows them to BM and Chinese
| visitors. Reads with the signed-in owner's own access.
*/

const COLUMNS =
  "id, title, status, is_public, purpose, category, description, highlights, title_ms, title_zh, description_ms, description_zh, highlights_ms, highlights_zh, translated_at, translated_hash";

export default async function TranslationsPage() {
  const supabase = await createClient();
  const { data, error } = await supabase.from("properties").select(COLUMNS).order("is_public", { ascending: false }).order("id", { ascending: false }).limit(2000);

  const missingColumns = Boolean(error && /title_ms|translated_hash/.test(error.message) && /does not exist|schema cache/i.test(error.message));

  return (
    <div className="page-wrap">
      <div className="mb-6">
        <Link href="/listings" className="text-sm underline">Back to listings</Link>
        <p className="label-caption mt-3">Website languages</p>
        <h1 className="text-3xl sm:text-4xl font-display">Translations</h1>
        <p className="mt-2 max-w-2xl text-slate-600">
          The title, description and highlights of each listing are translated once into Bahasa Malaysia and Chinese, so BM and Chinese visitors read their
          own language. Translating takes a few seconds per listing and costs a small amount of OpenAI credit. Where a listing has no translation yet,
          the website shows the English.
        </p>
      </div>
      <TranslationsBoard rows={(data ?? []) as TranslationRow[]} missingColumns={missingColumns} loadError={Boolean(error) && !missingColumns} />
    </div>
  );
}
