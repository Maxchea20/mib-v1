import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Gallery from "@/components/site/Gallery";
import ShareButtons from "@/components/site/ShareButtons";
import WhatsAppIcon from "@/components/site/WhatsAppIcon";
import { BRAND } from "@/site/brand";
import { localizeListing, valueText, valueListText } from "@/site/localize";
import { requireLang } from "@/site/context";
import { alternatesFor, OG_LOCALE } from "@/site/seo";
import { breadcrumbSchema, listingSchema, safeJson } from "@/site/schema";
import { slugFromCategory } from "@/site/categories";
import { getPublicListing, getVideoForListing } from "@/site/data";
import LiteYouTube from "@/components/site/LiteYouTube";
import { loanCopy, loanEstimate, rm } from "@/site/loanEstimate";
import { pickText as pickVideoText, vlogText } from "@/site/vlog";
import {
  formatPrice,
  listingUrl,
  locationLine,
  landSizeText, sizeText,
  sortPhotos,
  whatsappMessage,
  whatsappUrl,
} from "@/site/format";
import { basePath, t } from "@/site/i18n";
import { listingSeoDescription, listingSeoTitle, withBrand } from "@/site/listingSeo";

type Props = { params: Promise<{ lang: string; id: string }> };

// Listing pages are cached for 5 minutes (pages are built on first visit),
// so a busy listing does not hit the database on every view.
export const revalidate = 300;

export function generateStaticParams() {
  return [];
}

function parseId(raw: string): number {
  return /^\d{1,12}$/.test(raw) ? Number(raw) : NaN;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang: rawLang, id } = await params;
  const found = await getPublicListing(parseId(id));

  if (!found) {
    return { title: "Not found", robots: { index: false, follow: false } };
  }

  const lang = requireLang(rawLang);
  const { photos } = found;
  const listing = localizeListing(found.listing, lang);
  const price = formatPrice(listing, lang);
  const place = locationLine(listing);
  const title = `${listing.title ?? "Property"}${place ? `, ${place}` : ""}`;
  const description = listingSeoDescription(found.listing, lang);
  const image = sortPhotos(listing, photos)[0]?.image_url ?? undefined;
  const alt = alternatesFor(lang, `/listing/${listing.id}`);
  const url = alt.canonical;

  return {
    // For Google. The shared link (Facebook, WhatsApp) keeps the listing's own title and price.
    title: { absolute: withBrand(listingSeoTitle(found.listing, lang)) },
    description,
    alternates: alt,
    openGraph: {
      title: `${title} | ${price}`,
      description,
      url,
      siteName: BRAND.name,
      locale: OG_LOCALE[lang],
      type: "website",
      images: [{ url: image ?? BRAND.ogImage }],
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} | ${price}`,
      description,
      images: [image ?? BRAND.ogImage],
    },
  };
}

export default async function ListingPage({ params }: Props) {
  const { lang: rawLang, id } = await params;
  const found = await getPublicListing(parseId(id));

  if (!found) notFound();

  const lang = requireLang(rawLang);
  const { photos } = found;
  const listing = localizeListing(found.listing, lang);
  const video = await getVideoForListing(listing.id);
  const base = basePath(lang);
  const text = t(lang);
  const images = sortPhotos(listing, photos).map((p) => p.image_url as string);
  const price = formatPrice(listing, lang);
  const place = locationLine(listing);
  const message = whatsappMessage(listing, lang);
  const url = listingUrl(listing.id, lang);

  const rows: [string, string | number | null][] = [
    [text.propertyType, valueListText([listing.property_sub_type || listing.property_type, listing.unit_type], lang) || null],
    [text.bedrooms, (listing.bedrooms ?? 0) > 0 ? listing.bedrooms : null],
    [text.bathrooms, (listing.bathrooms ?? 0) > 0 ? listing.bathrooms : null],
    [text.builtUp, sizeText(listing.built_up, lang)],
    [text.landSize, landSizeText(listing, lang)],
    [text.tenure, valueText(listing.tenure, lang) || null],
    [text.titleType, valueText(listing.title_type, lang) || null],
    [text.landType, valueText(listing.land_type, lang) || null],
    [text.furnishing, valueText(listing.furnishing, lang) || null],
    [text.parking, (listing.parking_spaces ?? 0) > 0 ? listing.parking_spaces : null],
    [text.facing, valueText(listing.facing, lang) || null],
  ];
  const loan = loanEstimate(listing);
  const loanText = loan ? loanCopy(loan, lang) : null;
  const visibleRows = rows.filter(([, v]) => v !== null && v !== "");
  const highlights = (listing.highlights ?? []).filter((h) => h && h.trim());

  const categorySlug = slugFromCategory(listing.category);
  const categoryName = ({ Residential: text.residential, Commercial: text.commercial, Industrial: text.industrial, Land: text.land } as Record<string, string>)[listing.category ?? ""];
  const jsonLd = [
    listingSchema(listing, {
      lang,
      url,
      images,
      place,
      description: (listing.headline || listing.description || "").replace(/\s+/g, " ").trim().slice(0, 500),
    }),
    breadcrumbSchema([
      { name: text.breadcrumbAll, url: `${BRAND.siteUrl}${base || "/"}` },
      ...(categorySlug && categoryName ? [{ name: categoryName, url: alternatesFor(lang, `/${categorySlug}`).canonical }] : []),
      { name: listing.title ?? "Property", url },
    ]),
  ];

  return (
    <main className="mx-auto flex max-w-[1200px] flex-col gap-6 px-4 pb-24 pt-6 sm:px-6 lg:pb-14">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJson(jsonLd),
        }}
      />

      <nav aria-label="Breadcrumb" className="flex flex-wrap gap-2 text-sm text-[var(--mp-muted)]">
        <Link href={base || "/"} className="font-semibold text-[var(--mp-accent)]">{text.breadcrumbAll}</Link>
        {slugFromCategory(listing.category) && (
          <>
            <span>/</span>
            <Link href={`${base}/${slugFromCategory(listing.category)}`} className="font-semibold text-[var(--mp-accent)]">
              {{ Residential: text.residential, Commercial: text.commercial, Industrial: text.industrial, Land: text.land }[listing.category as "Residential"]}
            </Link>
          </>
        )}
                {place && (<><span>/</span><span>{place}</span></>)}
      </nav>

      <Gallery
        images={images}
        alt={[listing.title, place].filter(Boolean).join(", ")}
        labels={{ prev: text.prevPhoto, next: text.nextPhoto, counter: text.photoOf }}
      />

      <div className="flex flex-wrap items-start gap-8">
        <div className="flex min-w-0 flex-[999_1_540px] flex-col gap-7">
          <div className="flex flex-col gap-2.5">
            <div className="flex gap-2">
              <span className="rounded-full border border-[var(--mp-accent)] bg-[var(--mp-paper)] px-3 py-1.5 text-xs font-extrabold text-[var(--mp-accent)]">
                {listing.purpose === "For Rent" ? text.forRent : text.forSale}
              </span>
              {listing.status === "Booked" && (
                <span className="rounded-full bg-[var(--mp-accent)] px-3 py-1.5 text-xs font-extrabold text-[var(--mp-on-accent)]">{text.booked}</span>
              )}
            </div>
            <h1 className="mp-display text-3xl font-bold leading-tight sm:text-5xl">{listing.title}</h1>
            {place && <p className="text-base text-[var(--mp-muted)]">{place}</p>}
            <p className="mp-display text-3xl font-bold text-[var(--mp-accent)] lg:hidden">{price}</p>
          </div>

          {visibleRows.length > 0 && (
            <section className="rounded-2xl border border-[var(--mp-line)] bg-[var(--mp-card)] p-6">
              <h2 className="mp-display text-xl font-bold">{text.details}</h2>
              <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
                {visibleRows.map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-[13px] text-[var(--mp-muted)]">{label}</dt>
                    <dd className="mt-1 text-base font-bold">{value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          {loan && loanText && (
            <section className="flex flex-col gap-4 rounded-2xl border border-[var(--mp-line)] bg-[var(--mp-card)] p-6" aria-label={loanText.heading}>
              <h2 className="mp-display text-xl font-bold">{loanText.heading}</h2>
              <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-3">
                <div>
                  <dt className="text-[13px] text-[var(--mp-muted)]">{loanText.downPayment}</dt>
                  <dd className="mt-1 text-xl font-bold">{rm(loan.downPayment)}</dd>
                </div>
                <div>
                  <dt className="text-[13px] text-[var(--mp-muted)]">{loanText.loanAmount}</dt>
                  <dd className="mt-1 text-xl font-bold">{rm(loan.loanAmount)}</dd>
                </div>
                <div>
                  <dt className="text-[13px] text-[var(--mp-muted)]">{loanText.monthly}</dt>
                  <dd className="mp-display mt-1 text-2xl font-bold text-[var(--mp-accent)]">
                    {rm(loan.monthly)} <span className="text-sm font-semibold text-[var(--mp-muted)]">{loanText.perMonth}</span>
                  </dd>
                </div>
              </dl>
              <p className="text-[13px] leading-relaxed text-[var(--mp-muted)]">{loanText.note}</p>
            </section>
          )}

          {video && (
            <section className="flex flex-col gap-3 rounded-2xl border border-[var(--mp-line)] bg-[var(--mp-card)] p-6">
              <h2 className="mp-display text-xl font-bold">{vlogText(lang).listingVideo}</h2>
              <LiteYouTube id={video.youtube_id} title={pickVideoText(video, "title", lang)} playLabel={vlogText(lang).play} />
            </section>
          )}

          {(listing.description || highlights.length > 0) && (
            <section className="flex flex-col gap-3.5 rounded-2xl border border-[var(--mp-line)] bg-[var(--mp-card)] p-6">
              <h2 className="mp-display text-xl font-bold">{text.about}</h2>
              {listing.description && (
                <p className="whitespace-pre-line text-base leading-[1.7] text-[var(--mp-ink2)]">{listing.description}</p>
              )}
              {highlights.length > 0 && (
                <>
                  <h3 className="mt-2 text-base font-extrabold text-[var(--mp-accent)]">{text.highlights}</h3>
                  <ul className="flex list-disc flex-col gap-2 pl-5 text-base leading-normal text-[var(--mp-ink2)]">
                    {highlights.map((h) => (<li key={h}>{h}</li>))}
                  </ul>
                </>
              )}
            </section>
          )}

          {place && (
            <section className="flex flex-col gap-2 rounded-2xl border border-[var(--mp-line)] bg-[var(--mp-card)] p-6">
              <h2 className="mp-display text-xl font-bold">{text.location}</h2>
              <p className="text-base font-semibold">{place}</p>
              <p className="text-sm text-[var(--mp-muted)]">{text.locationNote}</p>
            </section>
          )}
        </div>

        <aside className="flex min-w-[280px] max-w-full flex-[1_1_320px] flex-col gap-4 lg:sticky lg:top-4 lg:max-w-[380px]">
          <div className="flex flex-col gap-4 rounded-2xl border border-[var(--mp-accent)] bg-[var(--mp-card)] p-6">
            <div className="hidden lg:block">
              <p className="text-[13px] text-[var(--mp-muted)]">{text.askingPrice}</p>
              <p className="mp-display mt-1 text-4xl font-bold text-[var(--mp-accent)]">{price}</p>
            </div>
            <a
              href={whatsappUrl(message)}
              className="flex min-h-[52px] items-center justify-center gap-2.5 rounded-xl bg-[var(--mp-whatsapp)] px-4 text-base font-extrabold text-[var(--mp-on-whatsapp)]"
            >
              <WhatsAppIcon size={22} />
              {text.enquire}
            </a>
            <div className="rounded-[10px] bg-[var(--mp-paper)] p-3 text-[13px] leading-relaxed text-[var(--mp-muted)]">
              <span className="font-bold text-[var(--mp-ink)]">{text.messageOpens}</span>
              <br />
              {message}
            </div>
            {BRAND.renNumber && (
              <p className="border-t border-[var(--mp-line)] pt-3 text-sm text-[var(--mp-muted)]">
                <span className="font-bold text-[var(--mp-ink)]">Max</span> · {BRAND.name} · {text.footerReg} {BRAND.renNumber}
              </p>
            )}
          </div>
          <ShareButtons url={url} title={listing.title ?? BRAND.name} labels={{ share: text.share, copy: text.copyLink, copied: text.copied }} />
        </aside>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 flex items-center gap-3 border-t border-[var(--mp-line)] bg-[var(--mp-card)] px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden">
        <div className="flex-none">
          <p className="text-xs text-[var(--mp-muted)]">{text.askingPrice}</p>
          <p className="mp-display text-lg font-bold text-[var(--mp-accent)]">{price}</p>
        </div>
        <a
          href={whatsappUrl(message)}
          className="flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--mp-whatsapp)] text-[15px] font-extrabold text-[var(--mp-on-whatsapp)]"
        >
          <WhatsAppIcon size={20} />
          WhatsApp
        </a>
      </div>
    </main>
  );
}
