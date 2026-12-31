/*
|--------------------------------------------------------------------------
| ONE LISTING, ONE LANGUAGE SIDE EACH (pure, unit-tested)
|--------------------------------------------------------------------------
|
| The profile (Woody) and the page (Patty) must not post the same listing to the same kind of group:
|
|   profile posted it to Chinese groups  ->  the page may only use English and Malay groups
|   profile posted it to English/Malay   ->  the page may only use Chinese groups
|   and the other way round.
|
| There are two sides: "chinese" and "other" (English and Malay together). A side belongs to whoever
| posted the listing there first in the last 30 days. Waiting jobs count too; removed posts do not.
|
*/

import type { PostAs } from "./workerRoles";

export const RULE_DAYS = 30;
const DAY_MS = 86_400_000;

export type Side = "chinese" | "other";
export const SIDE_LABEL: Record<Side, string> = { chinese: "Chinese", other: "English and Malay" };
export const POSTER_LABEL: Record<PostAs, string> = { profile: "your profile", page: "your page" };

/** Which side a group is on, or null when its language is not known (no rule for it). */
export function sideOf(language: string | null | undefined): Side | null {
  if (language === "chinese") return "chinese";
  if (language === "malay" || language === "english" || language === "non_chinese") return "other";
  return null;
}

/** One post or waiting job of this listing: which group, by whom, when. */
export type Posting = {
  groupUrl: string | null | undefined;
  by: PostAs;
  at: string | null | undefined;
  /** A waiting job: the time it will go out (for the posting limits, see repeatLock.ts). */
  goesOutAt?: string | null;
  waiting?: boolean;
};
export type RuleGroup = { group_url: string; language: string | null };
export type Owner = { by: PostAs; at: number };
export type Owners = Partial<Record<Side, Owner>>;

/** The same group is written with and without www, a trailing slash or tracking. */
export const groupKey = (url: string | null | undefined): string => {
  const m = /facebook\.com\/groups\/([^/?#\s]+)/i.exec(url ?? "");
  return (m ? m[1] : (url ?? "").trim()).toLowerCase();
};

/** Who each side belongs to for this listing: the first to post there within the last 30 days. */
export function sideOwners(postings: Posting[], groups: RuleGroup[], now: number, days = RULE_DAYS): Owners {
  const language = new Map(groups.map((g) => [groupKey(g.group_url), g.language]));
  const owners: Owners = {};
  for (const p of postings) {
    const at = p.at ? Date.parse(p.at) : NaN;
    if (!Number.isFinite(at) || now - at > days * DAY_MS) continue;
    const side = sideOf(language.get(groupKey(p.groupUrl)));
    if (!side) continue;
    const current = owners[side];
    if (!current || at < current.at) owners[side] = { by: p.by, at };
  }
  return owners;
}

/** May this poster use a group in this language for the listing? */
export function isBlocked(owners: Owners, by: PostAs, language: string | null | undefined): boolean {
  const side = sideOf(language);
  const owner = side ? owners[side] : undefined;
  return Boolean(owner && owner.by !== by);
}

/** The sides closed to this poster, in plain words, or "" when nothing is closed. */
export function blockedText(owners: Owners, by: PostAs): string {
  const closed = (["chinese", "other"] as const).filter((s) => owners[s] && owners[s]!.by !== by);
  if (closed.length === 0) return "";
  const other: PostAs = by === "page" ? "profile" : "page";
  const names = closed.map((s) => SIDE_LABEL[s]).join(", ");
  return `${POSTER_LABEL[other].replace(/^y/, "Y")} already posted this listing to ${names} groups in the last ${RULE_DAYS} days, so ${POSTER_LABEL[by]} cannot.`;
}
