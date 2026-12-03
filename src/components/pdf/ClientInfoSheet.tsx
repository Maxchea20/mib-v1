import { Document, Page, Text, View, Image, Link, StyleSheet } from "@react-pdf/renderer";
import { BRAND } from "@/site/brand";
import { cleanRemarks, detailRows, placeLine, sheetPhotoUrls, type SheetOptions } from "@/lib/clientSheet";
import { isLiveOnWebsite, priceText } from "@/lib/shareKit";

/*
| A sheet to send to a customer: photos, details, remarks. It never shows the co-broke agent, their company or
| their contact lines. Max Chea's WhatsApp and REN are optional (a choice each time).
*/

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Props = { listing: any; options: SheetOptions; logoUrl?: string };

const INK = "#111827";
const MUTED = "#6B7280";
const LINE = "#E5E7EB";
const ACCENT = "#9A7B1C";

const s = StyleSheet.create({
  page: { paddingTop: 32, paddingHorizontal: 35, paddingBottom: 64, fontFamily: "Helvetica", backgroundColor: "#FFFFFF" },
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderBottomWidth: 2, borderBottomColor: INK, paddingBottom: 10, marginBottom: 14 },
  brand: { flexDirection: "row", alignItems: "center" },
  logo: { width: 44, height: 30, marginRight: 8, objectFit: "contain" },
  brandName: { fontSize: 15, fontWeight: "bold", color: INK },
  tag: { fontSize: 9, fontWeight: "bold", color: "#FFFFFF", backgroundColor: ACCENT, paddingVertical: 3, paddingHorizontal: 8 },
  title: { fontSize: 18, fontWeight: "bold", color: INK, lineHeight: 1.25 },
  place: { fontSize: 10, color: MUTED, marginTop: 3 },
  price: { fontSize: 20, fontWeight: "bold", color: ACCENT, marginTop: 8 },
  cover: { width: "100%", height: 205, objectFit: "cover", marginTop: 12 },
  grid: { flexDirection: "row", flexWrap: "wrap", marginTop: 6 },
  thumb: { width: 168, height: 92, objectFit: "cover", marginRight: 6, marginBottom: 6 },
  h2: { fontSize: 11, fontWeight: "bold", color: ACCENT, marginTop: 14, marginBottom: 6 },
  rows: { borderTopWidth: 1, borderTopColor: LINE },
  row: { flexDirection: "row", paddingVertical: 4, borderBottomWidth: 1, borderBottomColor: LINE },
  label: { width: 120, fontSize: 9, color: MUTED },
  value: { flex: 1, fontSize: 9, color: INK },
  remarks: { fontSize: 9, lineHeight: 1.5, color: "#374151" },
  footer: { position: "absolute", bottom: 18, left: 35, right: 35, borderTopWidth: 1, borderTopColor: LINE, paddingTop: 6 },
  contact: { fontSize: 10, fontWeight: "bold", color: INK },
  small: { fontSize: 7.5, color: "#9CA3AF", marginTop: 2 },
});

export default function ClientInfoSheet({ listing, options, logoUrl }: Props) {
  const rent = listing.purpose === "For Rent";
  const price = options.price ? priceText(listing, "en") : "";
  const photos = sheetPhotoUrls(listing.category, listing.property_photos, options.photos);
  const rows = detailRows(listing);
  const remarks = cleanRemarks(listing.description, { agentName: listing.cobroke_agent_name, title: listing.title });
  const place = placeLine(listing);
  const live = isLiveOnWebsite(listing);
  const site = BRAND.siteUrl.replace(/^https?:\/\//, "");
  const listingUrl = `${BRAND.siteUrl}/listing/${listing.id}`;

  return (
    <Document title={listing.title || "Property"} author={BRAND.name}>
      <Page size="A4" style={s.page}>
        <View style={s.top}>
          <View style={s.brand}>
            {logoUrl ? <Image src={logoUrl} style={s.logo} /> : null}
            <Text style={s.brandName}>{BRAND.name}</Text>
          </View>
          <Text style={s.tag}>{rent ? "FOR RENT" : "FOR SALE"}</Text>
        </View>

        <Text style={s.title}>{listing.title || "Property"}</Text>
        {place ? <Text style={s.place}>{place}</Text> : null}
        {price ? <Text style={s.price}>{price}</Text> : null}

        {photos.length > 0 ? <Image src={photos[0]} style={s.cover} /> : null}
        {photos.length > 1 ? (
          <View style={s.grid}>
            {photos.slice(1).map((u, i) => (
              <Image key={`${u}-${i}`} src={u} style={s.thumb} />
            ))}
          </View>
        ) : null}

        {rows.length > 0 ? (
          <View wrap={false}>
            <Text style={s.h2}>Property details</Text>
            <View style={s.rows}>
              {rows.map((r) => (
                <View key={r.label} style={s.row}>
                  <Text style={s.label}>{r.label}</Text>
                  <Text style={s.value}>{r.value}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {remarks ? (
          <View>
            <Text style={s.h2} minPresenceAhead={70}>About this property</Text>
            <Text style={s.remarks}>{remarks}</Text>
          </View>
        ) : null}

        <View style={s.footer} fixed>
          {options.contact ? (
            <Text style={s.contact}>
              Max Chea{BRAND.renNumber ? `  ·  REN ${BRAND.renNumber}` : ""}  ·  <Link src={`https://wa.me/${BRAND.whatsapp}`} style={{ color: INK }}>WhatsApp {BRAND.whatsappDisplay}</Link>
            </Text>
          ) : null}
          {live ? <Link src={listingUrl} style={{ fontSize: 8, color: ACCENT }}>{`More photos and details: ${site}/listing/${listing.id}`}</Link> : !options.contact ? <Text style={{ fontSize: 8, color: MUTED }}>{site}</Text> : null}
          <Text style={s.small}>Information is believed to be correct but is not guaranteed. Subject to availability and verification.</Text>
        </View>
      </Page>
    </Document>
  );
}
