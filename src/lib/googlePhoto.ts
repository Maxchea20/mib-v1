/** The photo a Google Business post uses. The listing picker shows the same one. */
/* eslint-disable @typescript-eslint/no-explicit-any */
export function pickPhoto(photos: any[]): string | null {
  const valid = (photos ?? []).filter(
    (p) => typeof p.image_url === "string" && p.image_url.trim() !== ""
  );
  if (valid.length === 0) return null;

  const type = (p: any) => String(p.photo_type ?? "").toLowerCase();
  const front = valid.find((p) => type(p).includes("front"));
  const main = valid.find((p) => type(p) === "main" || type(p) === "main photo");
  const sorted = [...valid].sort(
    (a, b) => Number(a.sort_order ?? 999) - Number(b.sort_order ?? 999)
  );

  return (front ?? main ?? sorted[0]).image_url;
}
