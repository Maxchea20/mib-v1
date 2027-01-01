/*
| The groups where posts are seen most (pure, unit-tested).
| The numbers come from facebook_group_scores() (supabase/audit/22_group_scores.sql): the usual (median)
| views of a post in each group, separately for the profile (Woody) and the page (Patty).
*/

import type { PostAs } from "./workerRoles";

export type GroupScore = { group_id: string; posted_as: string; posts: number; typical_views: number };

/** Fewer posts than this say too little about a group. */
export const MIN_POSTS = 3;
/** Groups that usually show 0 to 2 views are never picked: those posts are probably not approved. */
export const MIN_VIEWS = 3;

/** This poster's own measured groups: group id -> usual views. */
export function usualViews(scores: GroupScore[], by: PostAs): Map<string, number> {
  return new Map(scores.filter((s) => s.posted_as === by && s.posts >= MIN_POSTS).map((s) => [s.group_id, s.typical_views]));
}

/** The best of these groups, most views first, at most `max`. Groups without enough records are left out. */
export function bestGroups(ids: string[], views: Map<string, number>, max: number): string[] {
  return [...new Set(ids)]
    .filter((id) => (views.get(id) ?? 0) >= MIN_VIEWS)
    .sort((a, b) => views.get(b)! - views.get(a)!)
    .slice(0, max);
}
