"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/*
| One tab bar shared by every page about WHAT to post and WHAT was posted, so they read as one section:
| Calendar (the plan), Today (captions and share), History (what was posted), Year plan (the seasons),
| Old posts (clean up old Facebook posts). The sidebar has a single "Posting plan" entry for all of them.
*/

export const POSTING_TABS = [
  { href: "/marketing/calendar", label: "Calendar" },
  { href: "/marketing/today", label: "Today" },
  { href: "/marketing/history", label: "History" },
  { href: "/year-plan", label: "Year plan" },
  { href: "/marketing/old-posts", label: "Old posts" },
] as const;

export const isPostingPath = (p: string | null | undefined): boolean => !!p && POSTING_TABS.some((t) => p.startsWith(t.href));

export default function PostingNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Posting plan" className="mb-4 flex gap-2 overflow-x-auto pb-1">
      {POSTING_TABS.map((t) => {
        const on = pathname?.startsWith(t.href);
        return (
          <Link
            key={t.href}
            href={t.href}
            className={`inline-flex min-h-11 shrink-0 items-center rounded-lg px-4 text-sm font-semibold ${on ? "bg-stone-900 text-white" : "border border-stone-300 bg-white text-stone-800"}`}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
