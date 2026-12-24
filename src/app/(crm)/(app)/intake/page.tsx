import SectionNav, { WORKERS_TABS } from "@/components/SectionNav";
export const dynamic = "force-dynamic";

import Link from "next/link";
import IntakeBoard from "@/components/intake/IntakeBoard";

/*
| MIB > Listing intake. Paste a Facebook post link from a co-broke agent, type the agent's name and
| press Add: it is saved in the table below. The links are sent to the MIB Desktop worker one at
| a time, which makes a DRAFT listing (never public) for you to check.
*/

export default function IntakePage() {
  return (
    <div className="max-w-4xl">
      <SectionNav tabs={WORKERS_TABS} label="Workers" />
      <h1 className="text-3xl font-bold">Listing intake</h1>
      <p className="mt-2 text-slate-600">
        Add Facebook links one by one, with the co-broke agent&apos;s name. They are saved in the table first. Then they go to Becky on your PC, one
        link at a time. She reads the post and photos and makes a private draft listing (status Inactive) for you to check. Nothing is published by itself.
      </p>
      <Link href="/intake/phone" className="mt-4 inline-flex min-h-12 items-center rounded-lg border border-gray-300 bg-white px-4 text-sm font-semibold text-black">
        List from my phone: paste a description + add photos
      </Link>
      <IntakeBoard />
    </div>
  );
}
