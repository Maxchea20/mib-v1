import PostingNav from "@/components/marketing/PostingNav";
export const dynamic = "force-dynamic";

import { createClient } from "@/lib/supabase/server";
import OldPostsBoard, { type ListingTitle } from "@/components/marketing/OldPostsBoard";
import { readAll, sortDue, summarize, isDue, type PostRow } from "@/lib/oldPosts";

/*
| MIB > Old Facebook posts. Posts Woody made to Facebook groups 14+ days ago, so you can tick
| the ones to remove and send the delete to Woody. Reads with the signed-in owner's own access.
*/

const nowMs = () => Date.now();
const COLUMNS = "id, listing_id, group_url, post_url, status, posted_at, removed_at, error, posted_as";

export default async function OldPostsPage() {
  const supabase = await createClient();
  const now = nowMs();

  const [{ data: posts, error }, { data: groups }] = await Promise.all([
    readAll((from, to) =>
      supabase.from("facebook_posts").select(COLUMNS).neq("status", "removed").order("posted_at", { ascending: true }).order("id").range(from, to)
    ),
    supabase.from("facebook_groups").select("group_url, name"),
  ]);

  const rows = (posts ?? []) as PostRow[];
  const due = sortDue(rows.filter((p) => isDue(p, now)));
  const ids = [...new Set(due.map((p) => p.listing_id).filter((n): n is number => n !== null))];
  const { data: listings } = ids.length > 0 ? await supabase.from("properties").select("id, title").in("id", ids) : { data: [] };

  const missingTable = Boolean(error && /facebook_posts/.test(error.message) && /does not exist|schema cache/i.test(error.message));

  return (
    <div className="max-w-4xl">
      <PostingNav />
      <h1 className="text-3xl font-bold">Old Facebook posts</h1>
      <p className="mt-2 text-slate-600">
        Posts Woody and Patty made to your Facebook groups 14 or more days ago. Tick the ones to remove, then press Delete: whoever made each post opens it
        and deletes it only if it has no likes and no comments. A post with any like or comment is kept. Nothing is deleted until you press the button.
      </p>
      <OldPostsBoard
        due={due}
        summary={summarize(rows, now)}
        titles={(listings ?? []) as ListingTitle[]}
        groups={(groups ?? []) as { group_url: string | null; name: string | null }[]}
        serverNow={now}
        missingTable={missingTable}
        loadError={Boolean(error) && !missingTable}
      />
    </div>
  );
}
