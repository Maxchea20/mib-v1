export const dynamic = "force-dynamic";

import Link from "next/link";
import PhoneIntake from "@/components/intake/PhoneIntake";

/* MIB > Listing intake > From my phone: paste a description and add photos; a private draft is made. */

export default function PhoneIntakePage() {
  return (
    <div className="max-w-2xl">
      <Link href="/intake" className="text-sm font-semibold underline">← Listing intake</Link>
      <h1 className="mt-2 text-3xl font-bold">List from my phone</h1>
      <p className="mt-2 text-slate-600">
        Paste the description and choose the photos. The AI reads the details and makes a private draft (status Inactive, never public) for you to check.
      </p>
      <PhoneIntake />
    </div>
  );
}
