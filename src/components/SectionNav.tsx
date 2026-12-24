"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/*
| Tab bars for the two sidebar groups that hold two pages each:
|   Workers         = Listing intake + Worker queue
|   Website content = My profile + Vlog
| (The Posting plan group has its own bar in marketing/PostingNav.)
*/

type Tab = { href: string; label: string };

export const WORKERS_TABS: Tab[] = [
  { href: "/intake", label: "Listing intake" },
  { href: "/queue", label: "Worker queue" },
];
export const WEBSITE_TABS: Tab[] = [
  { href: "/profile", label: "My profile" },
  { href: "/vlog", label: "Vlog" },
];

export const isIn = (tabs: Tab[], p: string | null | undefined): boolean => !!p && tabs.some((t) => p.startsWith(t.href));

export default function SectionNav({ tabs, label }: { tabs: Tab[]; label: string }) {
  const pathname = usePathname();
  return (
    <nav aria-label={label} className="mb-4 flex gap-2 overflow-x-auto pb-1">
      {tabs.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          className={`inline-flex min-h-11 shrink-0 items-center rounded-lg px-4 text-sm font-semibold ${pathname?.startsWith(t.href) ? "bg-stone-900 text-white" : "border border-stone-300 bg-white text-stone-800"}`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
