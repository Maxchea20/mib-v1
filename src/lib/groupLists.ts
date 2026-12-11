/*
| Saved favourite group lists (pure helpers, unit-tested).
| A list is a name plus the ids of the groups. Groups that were switched off or removed since the list
| was saved are skipped when it is applied, and the owner is told how many.
*/

export type GroupList = { id: string; name: string; group_ids: string[] };

export const LIST_NAME_MAX = 60;

export const cleanListName = (v: unknown): string =>
  typeof v === "string" ? Array.from(v.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim()).slice(0, LIST_NAME_MAX).join("") : "";

/** Which of a list's groups can still be used, and how many were skipped. */
export function applyList(list: Pick<GroupList, "group_ids">, activeIds: string[]): { ids: string[]; skipped: number } {
  const active = new Set(activeIds);
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const id of list.group_ids ?? []) {
    if (active.has(id) && !seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  }
  return { ids, skipped: (list.group_ids ?? []).length - ids.length };
}

export const LANGUAGE_LABEL: Record<string, string> = { chinese: "Chinese", malay: "Malay", english: "English", non_chinese: "Non-Chinese" };
export const languageLabel = (v: string | null | undefined): string => LANGUAGE_LABEL[v ?? ""] ?? "Other";

/** Old rows say "non_chinese" until the groups are reloaded: they match both Malay and English filters. */
export function languageMatches(filter: string, language: string | null | undefined): boolean {
  if (filter === "all") return true;
  if (language === "non_chinese") return filter === "malay" || filter === "english" || filter === "non_chinese";
  return language === filter;
}
