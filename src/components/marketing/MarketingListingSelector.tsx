"use client";

import type { PostAs } from "@/lib/workerRoles";
import { blockedText, groupKey, isBlocked, sideOwners, type Posting } from "@/lib/languageRule";
import { loadDayPosts, loadPostings } from "@/lib/languageRuleData";
import { dayLimit, dayText, GAP_HOURS, LISTINGS_PER_DAY, lockedGroups, LOCK_DAYS, MAX_GROUPS, type DayPost } from "@/lib/repeatLock";
import { loadWallJobs, wallLock, type WallJob } from "@/lib/wallPosts";
import { useEffect, useMemo, useRef, useState } from "react";
import { CAPTION_LANGS, type CaptionLang } from "@/lib/facebookCaption";
import { coverPhotoMap } from "@/lib/photoTemplates";
import { supabase } from "@/lib/supabase";
import { bestGroups, usualViews, type GroupScore } from "@/lib/bestGroups";
import { applyList, cleanListName, languageLabel, languageMatches, type GroupList } from "@/lib/groupLists";

type FacebookGroup = {
  id: string;
  name: string;
  group_url: string;
  language: "chinese" | "malay" | "english" | "non_chinese";
  region: string;
  is_active: boolean;
};

type Props = {
  listings: any[];
  facebookGroups: FacebookGroup[];
  /** Opened from the posting calendar: start with this listing already chosen. */
  initialListingId?: number | null;
};

export default function MarketingListingSelector({
  listings,
  facebookGroups,
  initialListingId = null,
}: Props) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  const [selectedId, setSelectedId] =
    useState<number | null>(initialListingId);

  const [platform, setPlatform] =
    useState("page");

  const [captionLanguage, setCaptionLanguage] =
    useState<CaptionLang>("en");

  const [tickedGroupIds, setSelectedGroupIds] =
    useState<string[]>([]);

  const [groupSearch, setGroupSearch] =
    useState("");

  const [languageFilter, setLanguageFilter] =
    useState<"all" | "chinese" | "malay" | "english">(
      "all"
    );

  const [regionFilter, setRegionFilter] =
    useState<"all" | "ipoh" | "malaysia" | "perak" | "other">(
      "all"
    );

  const [postingMode, setPostingMode] =
    useState<"now" | "schedule">("now");

  // Who posts to the groups: Woody as the profile, or Patty as the page.
  const [postAs, setPostAs] = useState<PostAs>("profile");

  // My own profile (Woody) or my page (Patty), not a group. Null for everything else.
  const wall: PostAs | null = platform === "page" || platform === "profile" ? platform : null;
  const byWorker = platform === "group" || wall !== null;

  // Where this listing was already posted, for the language rule (see lib/languageRule.ts). The server checks it again.
  const [postings, setPostings] = useState<{ listingId: number; rows: Posting[]; at: number } | null>(null);
  const [sentCount, setSentCount] = useState(0);

  useEffect(() => {
    if (platform !== "group" || selectedId === null) return;
    let alive = true;
    loadPostings(supabase, selectedId).then(({ postings: rows, error: loadError }) => {
      if (alive && !loadError) setPostings({ listingId: selectedId, rows, at: Date.now() });
    });
    return () => {
      alive = false;
    };
  }, [platform, selectedId, sentCount]);

  const owners = useMemo(
    () => (postings && postings.listingId === selectedId ? sideOwners(postings.rows, facebookGroups, postings.at) : {}),
    [postings, selectedId, facebookGroups]
  );
  const ruleText = blockedText(owners, postAs);

  const [scheduledAt, setScheduledAt] =
    useState("");

  // The posting limits (see lib/repeatLock.ts). The server checks them again.
  const planned = postingMode === "schedule" ? Date.parse(scheduledAt) : NaN;
  const target = Number.isFinite(planned) ? planned : (postings?.at ?? null);

  const lockedUntil = useMemo(
    () => (postings && postings.listingId === selectedId && target !== null ? lockedGroups(postings.rows, postAs, target) : new Map<string, number>()),
    [postings, selectedId, postAs, target]
  );

  const [dayPosts, setDayPosts] = useState<{ by: PostAs; target: number; rows: DayPost[] } | null>(null);
  useEffect(() => {
    if (platform !== "group" || target === null) return;
    let alive = true;
    loadDayPosts(supabase, postAs, target).then(({ posts: rows, error: loadError }) => {
      if (alive && !loadError) setDayPosts({ by: postAs, target, rows });
    });
    return () => {
      alive = false;
    };
  }, [platform, postAs, target, sentCount]);

  // The same listing waits 14 days on the same wall (see lib/wallPosts.ts). The server checks it again.
  const [wallJobs, setWallJobs] = useState<{ listingId: number; by: PostAs; rows: WallJob[]; at: number } | null>(null);
  useEffect(() => {
    if (!wall || selectedId === null) return;
    let alive = true;
    loadWallJobs(supabase, selectedId, wall).then(({ jobs: rows, error: loadError }) => {
      if (alive && !loadError) setWallJobs({ listingId: selectedId, by: wall, rows, at: Date.now() });
    });
    return () => {
      alive = false;
    };
  }, [wall, selectedId, sentCount]);

  const wallText =
    wall && wallJobs && wallJobs.listingId === selectedId && wallJobs.by === wall
      ? wallLock(wallJobs.rows, wall, Number.isFinite(planned) ? planned : wallJobs.at, wallJobs.at)
      : null;

  const limitText = wallText ??
    (platform === "group" && selectedId !== null && target !== null && dayPosts?.by === postAs && dayPosts.target === target
      ? dayLimit(dayPosts.rows, postAs, selectedId, target)
      : null);

  // Groups this poster may use for this listing now. Others are never ticked, counted, saved or sent.
  const freeGroupIds = useMemo(
    () => new Set(facebookGroups.filter((g) => !isBlocked(owners, postAs, g.language) && !lockedUntil.has(groupKey(g.group_url))).map((g) => g.id)),
    [facebookGroups, owners, postAs, lockedUntil]
  );
  const lockedCount = facebookGroups.filter((g) => lockedUntil.has(groupKey(g.group_url))).length;
  const selectedGroupIds = useMemo(() => tickedGroupIds.filter((id) => freeGroupIds.has(id)).slice(0, MAX_GROUPS), [tickedGroupIds, freeGroupIds]);
  const groupsFull = selectedGroupIds.length >= MAX_GROUPS;

  const [content, setContent] =
    useState("");

  const [generating, setGenerating] =
    useState(false);

  const [posting, setPosting] =
    useState(false);

  const [error, setError] =
    useState("");

  const [success, setSuccess] =
    useState("");

  const [showPreview, setShowPreview] =
    useState(false);

  // Changes whenever the caption is cleared, so a slow answer can't land on another listing.
  const writeRun = useRef(0);

  const [selectedPhotos, setSelectedPhotos] =
    useState<string[]>([]);

  /*
  |--------------------------------------------------------------------------
  | CLOSE DROPDOWN WHEN CLICKING OUTSIDE
  |--------------------------------------------------------------------------
  */

  useEffect(() => {
    if (!open) {
      return;
    }

    function handleOutsideClick(event: MouseEvent) {
      const target = event.target as HTMLElement;

      if (!target.closest("[data-facebook-dropdown]")) {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handleOutsideClick);

    return () => {
      document.removeEventListener(
        "mousedown",
        handleOutsideClick
      );
    };
  }, [open]);

  /*
  |--------------------------------------------------------------------------
  | LISTING SEARCH
  |--------------------------------------------------------------------------
  */

  const filteredListings = useMemo(() => {
    const keyword =
      search.trim().toLowerCase();

    if (!keyword) {
      return listings;
    }

    return listings.filter((listing: any) => {
      return (
        listing.title
          ?.toLowerCase()
          .includes(keyword) ||
        listing.area
          ?.toLowerCase()
          .includes(keyword) ||
        listing.address
          ?.toLowerCase()
          .includes(keyword) ||
        listing.category
          ?.toLowerCase()
          .includes(keyword)
      );
    });
  }, [listings, search]);

  /*
  |--------------------------------------------------------------------------
  | SELECTED LISTING
  |--------------------------------------------------------------------------
  */

  const selectedListing =
    listings.find(
      (listing: any) =>
        listing.id === selectedId
    );

  /*
  |--------------------------------------------------------------------------
  | COVER PHOTO
  |--------------------------------------------------------------------------
  */

  const getCoverPhoto = (
    listing: any
  ): any | undefined => {
    const coverPhotoType =
      coverPhotoMap[
        listing.category as keyof typeof coverPhotoMap
      ] ?? "Front House";

    return listing.property_photos?.find(
      (photo: any) =>
        photo.photo_type ===
        coverPhotoType
    );
  };

  /*
  |--------------------------------------------------------------------------
  | ALL PHOTOS
  |--------------------------------------------------------------------------
  */

  const getAllPhotos = (
  listing: any
): string[] => {
  const photos =
    listing?.property_photos || [];

  return [...photos]
    .filter(
      (photo: any) =>
        typeof photo.image_url === "string" &&
        photo.image_url.trim() !== ""
    )
    .sort(
      (a: any, b: any) => {
        const sortA =
          Number.isFinite(
            Number(a.sort_order)
          )
            ? Number(a.sort_order)
            : 999999;

        const sortB =
          Number.isFinite(
            Number(b.sort_order)
          )
            ? Number(b.sort_order)
            : 999999;

        if (sortA !== sortB) {
          return sortA - sortB;
        }

        const timeA =
          new Date(
            a.created_at || 0
          ).getTime();

        const timeB =
          new Date(
            b.created_at || 0
          ).getTime();

        return timeA - timeB;
      }
    )
    .map(
      (photo: any): string =>
        photo.image_url
    );
};

  /*
  |--------------------------------------------------------------------------
  | SELECT LISTING
  |--------------------------------------------------------------------------
  */

  const handleSelect = (
    listing: any
  ) => {
    setSelectedId(listing.id);
    setOpen(false);
    setSearch("");

    setContent("");
    writeRun.current += 1;
    setError("");
    setSuccess("");
    setShowPreview(false);

    const cover =
      getCoverPhoto(listing);

    const allPhotos =
      getAllPhotos(listing);

    if (cover?.image_url) {
      setSelectedPhotos([
        cover.image_url,
      ]);
    } else if (
      allPhotos.length > 0
    ) {
      setSelectedPhotos([
        allPhotos[0],
      ]);
    } else {
      setSelectedPhotos([]);
    }
  };

  /*
  |--------------------------------------------------------------------------
  | PHOTO CONTROLS
  |--------------------------------------------------------------------------
  */

  const togglePhoto = (
    imageUrl: string
  ) => {
    setSelectedPhotos(
      (current: string[]) => {
        if (
          current.includes(imageUrl)
        ) {
          return current.filter(
            (url: string) =>
              url !== imageUrl
          );
        }

        return [
          ...current,
          imageUrl,
        ];
      }
    );
  };

  const selectAllPhotos = () => {
    if (!selectedListing) {
      return;
    }

    setSelectedPhotos(
      getAllPhotos(
        selectedListing
      )
    );
  };

  const clearPhotos = () => {
    setSelectedPhotos([]);
  };

  /*
  |--------------------------------------------------------------------------
  | FACEBOOK GROUP FILTERING
  |--------------------------------------------------------------------------
  */

  const filteredGroups = useMemo(() => {
    const keyword =
      groupSearch.trim().toLowerCase();

    return facebookGroups.filter(
      (group) => {
        if (!languageMatches(languageFilter, group.language)) {
          return false;
        }

        if (
          regionFilter !== "all" &&
          group.region !== regionFilter
        ) {
          return false;
        }

        if (!keyword) {
          return true;
        }

        return (
          group.name
            .toLowerCase()
            .includes(keyword) ||
          group.group_url
            .toLowerCase()
            .includes(keyword)
        );
      }
    );
  }, [
    facebookGroups,
    groupSearch,
    languageFilter,
    regionFilter,
  ]);

  /*
  |--------------------------------------------------------------------------
  | GROUP SELECTION
  |--------------------------------------------------------------------------
  */

  const toggleGroup = (
    groupId: string
  ) => {
    setSelectedGroupIds(
      selectedGroupIds.includes(groupId)
        ? selectedGroupIds.filter((id) => id !== groupId)
        : [...selectedGroupIds, groupId]
    );
  };

  const selectAllGroups = () => {
    const ids =
      filteredGroups.map(
        (group) => group.id
      );

    setSelectedGroupIds(
      (current) => {
        const merged = new Set([
          ...current,
          ...ids,
        ]);

        return Array.from(merged);
      }
    );
  };

  const clearGroups = () => {
    setSelectedGroupIds([]);
    setBestMessage("");
  };

  // The usual views of a post in each group (see lib/bestGroups.ts).
  const [scores, setScores] = useState<GroupScore[] | null>(null);
  const [bestMessage, setBestMessage] = useState("");

  useEffect(() => {
    if (platform !== "group") return;
    let alive = true;
    supabase.rpc("facebook_group_scores").then(({ data, error: scoreError }) => {
      if (alive && !scoreError) setScores((data ?? []) as GroupScore[]);
    });
    return () => {
      alive = false;
    };
  }, [platform]);

  const views = useMemo(() => usualViews(scores ?? [], postAs), [scores, postAs]);

  const selectBestGroups = () => {
    const ids = bestGroups(filteredGroups.filter((g) => freeGroupIds.has(g.id)).map((g) => g.id), views, MAX_GROUPS);
    if (ids.length === 0) {
      setBestMessage(
        views.size === 0
          ? `There are not enough view records for ${postAs === "page" ? "your page" : "your profile"} yet.`
          : "None of the groups shown has view records and is free for this listing."
      );
      return;
    }
    setSelectedGroupIds(ids);
    const count = (id: string) => (views.get(id) ?? 0).toLocaleString("en-MY");
    setBestMessage(
      `Ticked the best ${ids.length} free group${ids.length === 1 ? "" : "s"}. A post there usually gets ${count(ids[ids.length - 1])} to ${count(ids[0])} views.`
    );
  };

  /*
  |--------------------------------------------------------------------------
  | SAVED GROUP LISTS (favourites)
  |--------------------------------------------------------------------------
  */

  const [savedLists, setSavedLists] = useState<GroupList[]>([]);
  const [listsReady, setListsReady] = useState<"loading" | "ok" | "missing">("loading");
  const [newListName, setNewListName] = useState("");
  const [listMessage, setListMessage] = useState("");

  useEffect(() => {
    let alive = true;
    supabase
      .from("facebook_group_lists")
      .select("id,name,group_ids")
      .order("name", { ascending: true })
      .then(({ data, error: listError }) => {
        if (!alive) return;
        if (listError) {
          setListsReady("missing");
          return;
        }
        setSavedLists((data ?? []) as GroupList[]);
        setListsReady("ok");
      });
    return () => {
      alive = false;
    };
  }, []);

  const applySavedList = (list: GroupList) => {
    const { ids, skipped } = applyList(list, facebookGroups.map((g) => g.id));
    const free = ids.filter((id) => freeGroupIds.has(id)).length;
    const ticked = Math.min(free, MAX_GROUPS);
    setSelectedGroupIds(ids);
    setListMessage(
      `"${list.name}": ${ticked} group${ticked === 1 ? "" : "s"} ticked${free > ticked ? `, ${free - ticked} more are free for another day` : ""}${ids.length > free ? `, ${ids.length - free} cannot get this listing now` : ""}${skipped ? `, ${skipped} skipped (no longer in the list)` : ""}.`
    );
  };

  const saveList = async () => {
    const name = cleanListName(newListName);
    if (!name) {
      setListMessage("Type a name for the list first.");
      return;
    }
    if (selectedGroupIds.length === 0) {
      setListMessage("Tick some groups first, then save.");
      return;
    }
    const existing = savedLists.find((l) => l.name.toLowerCase() === name.toLowerCase());
    const row = { name, group_ids: selectedGroupIds };
    const { data, error: saveError } = existing
      ? await supabase.from("facebook_group_lists").update(row).eq("id", existing.id).select("id,name,group_ids").single()
      : await supabase.from("facebook_group_lists").insert(row).select("id,name,group_ids").single();
    if (saveError || !data) {
      setListMessage(`Could not save: ${saveError?.message ?? "unknown error"}`);
      return;
    }
    setSavedLists((cur) => [...cur.filter((l) => l.id !== data.id), data as GroupList].sort((a, b) => a.name.localeCompare(b.name)));
    setNewListName("");
    setListMessage(`${existing ? "Updated" : "Saved"} "${name}" with ${selectedGroupIds.length} groups.`);
  };

  const deleteList = async (list: GroupList) => {
    if (!window.confirm(`Delete the saved list "${list.name}"? The groups themselves are not touched.`)) return;
    const { error: delError } = await supabase.from("facebook_group_lists").delete().eq("id", list.id);
    if (delError) {
      setListMessage(`Could not delete: ${delError.message}`);
      return;
    }
    setSavedLists((cur) => cur.filter((l) => l.id !== list.id));
    setListMessage(`Deleted "${list.name}".`);
  };

  /*
  |--------------------------------------------------------------------------
  | GENERATE FACEBOOK CONTENT
  |--------------------------------------------------------------------------
  */

  async function generateContent() {
    if (!selectedListing) {
      return;
    }

    setGenerating(true);
    setError("");
    setSuccess("");
    setContent("");
    setShowPreview(false);
    writeRun.current += 1;
    const run = writeRun.current;

    try {
      const response = await fetch("/api/ai/listing-strategy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          listingId: selectedListing.id,
          platform,
          language: captionLanguage,
        }),
      });

      const data = await response.json();

      if (run !== writeRun.current) {
        return;
      }

      if (!response.ok || !data.success) {
        throw new Error(
          `${data.error || "Failed to write the post."}${data.detail ? ` (${data.detail})` : ""}`
        );
      }

      setContent(data.content);
      if (data.note) setError(data.note);

      if (data.photoUrls.length > 0) {
        setSelectedPhotos(data.photoUrls);
      }
    } catch (err) {
      console.error("Marketing post error:", err);
      if (run !== writeRun.current) {
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to generate marketing content.");
    } finally {
      setGenerating(false);
    }
  }

  /*
  |--------------------------------------------------------------------------
  | POST / SCHEDULE FACEBOOK GROUPS
  |--------------------------------------------------------------------------
  */

  async function postToFacebook() {
    if (
      !selectedListing ||
      !content.trim()
    ) {
      return;
    }

    if (
      selectedPhotos.length === 0
    ) {
      setError(
        "Please select at least one photo."
      );

      return;
    }

    if (
      platform === "group" &&
      selectedGroupIds.length === 0
    ) {
      setError(
        "Please select at least one Facebook Group."
      );

      return;
    }

    if (
      byWorker &&
      postingMode === "schedule" &&
      !scheduledAt
    ) {
      setError(
        "Please select a schedule date and time."
      );

      return;
    }

    setPosting(true);
    setError("");
    setSuccess("");

    try {
      const endpoint =
        platform === "group"
          ? "/api/marketing/facebook/group-post"
          : wall
          ? "/api/marketing/facebook/wall-post"
          : "/api/marketing/facebook/post";

      const selectedGroups =
        facebookGroups.filter(
          (group) =>
            selectedGroupIds.includes(
              group.id
            )
        );

        const orderedSelectedPhotos =
  [...selectedPhotos].sort(
    (urlA, urlB) => {
      const photoA =
        selectedListing?.property_photos?.find(
          (photo: any) =>
            photo.image_url === urlA
        );

      const photoB =
        selectedListing?.property_photos?.find(
          (photo: any) =>
            photo.image_url === urlB
        );

      const orderA =
        Number.isFinite(
          Number(photoA?.sort_order)
        )
          ? Number(photoA.sort_order)
          : 999999;

      const orderB =
        Number.isFinite(
          Number(photoB?.sort_order)
        )
          ? Number(photoB.sort_order)
          : 999999;

      if (orderA !== orderB) {
        return orderA - orderB;
      }

      const timeA =
        new Date(
          photoA?.created_at || 0
        ).getTime();

      const timeB =
        new Date(
          photoB?.created_at || 0
        ).getTime();

      return timeA - timeB;
    }
  );

      const body =
        platform === "group"
          ? {
              listingId:
                selectedListing.id,

              groupUrls:
                selectedGroups.map(
                  (group) =>
                    group.group_url
                ),

              message:
                content,

              imageUrls:
  orderedSelectedPhotos,

              postAs,

              scheduledAt:
                postingMode === "schedule"
                  ? new Date(
                      scheduledAt
                    ).toISOString()
                  : null,
            }
          : wall
          ? {
              listingId: selectedListing.id,
              message: content,
              imageUrls: orderedSelectedPhotos,
              postAs: wall,
              scheduledAt: postingMode === "schedule" ? new Date(scheduledAt).toISOString() : null,
            }
          : {
              message:
                content,

              imageUrls:
  orderedSelectedPhotos,
            };

      const response =
        await fetch(
          endpoint,
          {
            method: "POST",

            headers: {
              "Content-Type":
                "application/json",
            },

            body:
              JSON.stringify(body),
          }
        );

      const data =
        await response.json();

      if (
        !response.ok ||
        !data.success
      ) {
        throw new Error(
          data.error ||
            "Facebook publishing failed."
        );
      }

      if (
        platform === "group"
      ) {
        setSentCount((n) => n + 1);
        setSuccess(
          postingMode === "schedule"
            ? `✅ ${data.jobCount} Facebook Group post(s) scheduled successfully.`
            : `✅ ${data.jobCount} Facebook Group post(s) queued successfully.`
        );
      } else if (wall) {
        setSentCount((n) => n + 1);
        setSuccess(`✅ Sent to ${wall === "page" ? "Patty for your page" : "Woody for your profile"}${postingMode === "schedule" ? ", scheduled" : ""}. You can follow it in Worker queue.`);
      } else {
        setSuccess(
          `✅ Posted successfully to Maxchea Property with ${
            data.photoCount ||
            selectedPhotos.length
          } photo(s)!`
        );
      }
    } catch (err: any) {
      console.error(
        "Facebook Post Error:",
        err
      );

      setError(
        err?.message ||
          "Failed to publish to Facebook."
      );
    } finally {
      setPosting(false);
    }
  }

  /*
  |--------------------------------------------------------------------------
  | RENDER
  |--------------------------------------------------------------------------
  */

  return (
    <div className="max-w-4xl">

      {/* SELECT LISTING */}

      <div
        className="relative"
        data-facebook-dropdown
      >
        <div className="bg-white border rounded-xl shadow-sm p-6">

        <h2 className="text-lg font-semibold text-black mb-2">
          Select Listing
        </h2>

        <p className="text-sm text-gray-500 mb-4">
          Choose a listing to create marketing content.
        </p>

        <button
          type="button"
          onClick={() =>
            setOpen(!open)
          }
          className="w-full border rounded-xl bg-white hover:border-blue-500 transition text-left"
        >
          {selectedListing ? (
            <div className="flex items-center gap-4 p-3">

              <div className="w-16 h-16 rounded-lg overflow-hidden bg-gray-100 flex-shrink-0">

                {getCoverPhoto(
                  selectedListing
                ) ? (
                  <img
                    src={
                      getCoverPhoto(
                        selectedListing
                      ).image_url
                    }
                    alt={
                      selectedListing.title
                    }
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-gray-400 text-xs">
                    No Photo
                  </div>
                )}

              </div>

              <div className="flex-1 min-w-0">

                <p className="font-semibold text-black truncate">
                  {
                    selectedListing.title
                  }
                </p>

                <p className="text-sm text-gray-500 mt-1">
                  RM{" "}
                  {Number(
                    selectedListing.price
                  ).toLocaleString()}

                  {selectedListing.area
                    ? ` • ${selectedListing.area}`
                    : ""}
                </p>

              </div>

              <span className="text-gray-400 text-lg">
                {open
                  ? "▲"
                  : "▼"}
              </span>

            </div>
          ) : (
            <div className="flex items-center justify-between px-4 py-4">

              <span className="text-gray-400">
                🖼️ Select a listing...
              </span>

              <span className="text-gray-400">
                {open
                  ? "▲"
                  : "▼"}
              </span>

            </div>
          )}
        </button>

        {open && (
          <div className="relative">

            <div className="absolute z-50 left-0 right-0 mt-2 bg-white border rounded-xl shadow-xl overflow-hidden">

              <div className="p-3 border-b bg-gray-50">

                <input
                  type="text"
                  autoFocus
                  value={search}
                  onChange={(e) =>
                    setSearch(
                      e.target.value
                    )
                  }
                  placeholder="🔍 Search listings..."
                  className="w-full border rounded-lg px-3 py-2 text-sm text-black bg-white outline-none focus:ring-2 focus:ring-blue-500"
                  onClick={(e) =>
                    e.stopPropagation()
                  }
                />

              </div>

              <div className="max-h-[420px] overflow-y-auto">

                {filteredListings.length ===
                0 ? (
                  <div className="p-8 text-center text-gray-500">
                    No listings found.
                  </div>
                ) : (
                  filteredListings.map(
                    (listing: any) => {

                      const coverPhoto =
                        getCoverPhoto(
                          listing
                        );

                      return (
                        <button
                          key={
                            listing.id
                          }
                          type="button"
                          onClick={() =>
                            handleSelect(
                              listing
                            )
                          }
                          className="w-full flex items-center gap-4 p-3 text-left hover:bg-blue-50 transition border-b last:border-b-0"
                        >

                          <div className="w-16 h-16 rounded-lg overflow-hidden bg-gray-100 flex-shrink-0">

                            {coverPhoto ? (
                              <img
                                src={
                                  coverPhoto.image_url
                                }
                                alt={
                                  listing.title
                                }
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-gray-400 text-xs">
                                No Photo
                              </div>
                            )}

                          </div>

                          <div className="flex-1 min-w-0">

                            <p className="font-semibold text-black truncate">
                              {
                                listing.title
                              }
                            </p>

                            <p className="text-sm text-green-600 font-semibold mt-1">
                              RM{" "}
                              {Number(
                                listing.price
                              ).toLocaleString()}
                            </p>

                            <p className="text-xs text-gray-500 mt-1 truncate">
                              {listing.area ||
                                listing.address ||
                                listing.category ||
                                "Property"}
                            </p>

                          </div>

                        </button>
                      );
                    }
                  )
                )}

              </div>

            </div>

          </div>
        )}

        </div>
      </div>

      {/* FACEBOOK MARKETING */}

      {selectedListing && (
        <div className="mt-6 bg-white border rounded-xl shadow-sm p-6">

          <h2 className="text-lg font-semibold text-black mb-2">
            Facebook Marketing
          </h2>

          <p className="text-sm text-gray-500 mb-5">
            Create and publish marketing content for this listing.
          </p>

          {/* DESTINATION */}

          <div className="mb-5">

            <label className="block text-sm font-medium text-gray-700 mb-2">
              Post To
            </label>

            <select
              value={platform}
              onChange={(e) => {

                const nextPlatform =
                  e.target.value;

                setPlatform(
                  nextPlatform
                );

                if (
                  nextPlatform !==
                  "group"
                ) {
                  setSelectedGroupIds(
                    []
                  );
                }

                setContent("");
                writeRun.current += 1;
                setError("");
                setSuccess("");
                setShowPreview(false);

              }}
              disabled={
                generating ||
                posting
              }
              className="w-full border rounded-lg px-4 py-3 text-black bg-white"
            >

              <option value="page">
                My Page (Maxchea Property) — Patty
              </option>

              <option value="profile">
                My Profile — Woody
              </option>

              <option value="page_direct">
                My Page — straight away, without Patty
              </option>

              <option value="group">
                Facebook Group — Desktop Worker
              </option>

              <option value="marketplace">
                Facebook Marketplace — Manual
              </option>

            </select>

          </div>

          {/* CAPTION LANGUAGE */}

          <div className="mb-5">

            <label className="block text-sm font-medium text-gray-700 mb-2">
              Caption Language
            </label>

            <div
              className="grid grid-cols-3 gap-2"
              role="group"
              aria-label="Caption language"
            >
              {CAPTION_LANGS.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => {
                    setCaptionLanguage(l.id);
                    setContent("");
                    writeRun.current += 1;
                    setError("");
                    setSuccess("");
                    setShowPreview(false);
                  }}
                  disabled={generating || posting}
                  aria-pressed={captionLanguage === l.id}
                  className={`min-h-12 rounded-lg border px-3 text-sm font-semibold disabled:opacity-50 ${
                    captionLanguage === l.id
                      ? "border-black bg-black text-white"
                      : "border-gray-300 bg-white text-black"
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>

            <p className="mt-2 text-xs text-gray-500">
              The caption is written again in this language from the listing&apos;s own details. Please read it before you post.
            </p>

          </div>

          {/* FACEBOOK GROUP SELECTOR */}

          {platform === "group" && (
            <div className="mb-6 border rounded-xl p-5 bg-gray-50">

              <div className="flex items-center justify-between mb-4">

                <div>

                  <h3 className="font-semibold text-black">
                    Facebook Groups
                  </h3>

                  <p className="text-xs text-gray-500 mt-1">
                    Select the groups where this listing should be posted.
                  </p>

                </div>

                <div className="text-sm font-semibold text-blue-600">
                  Selected:{" "}
                  {selectedGroupIds.length} / {MAX_GROUPS}
                </div>

              </div>

              <p className="mb-2 text-sm font-medium text-gray-700">Post as</p>
              <div className="mb-4 flex flex-wrap gap-3" data-testid="post-as">
                {([["profile", "My profile (Woody)"], ["page", "Maxchea Property page (Patty)"]] as const).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={postAs === value}
                    onClick={() => { setPostAs(value); setBestMessage(""); }}
                    disabled={posting}
                    className={`px-4 py-2 rounded-lg border text-sm font-medium ${postAs === value ? "bg-blue-600 text-white border-blue-600" : "bg-white text-gray-700"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {postAs === "page" && (
                <p className="mb-4 text-xs text-gray-500">Only pick groups the page has joined.</p>
              )}
              <p className="mb-4 text-xs text-gray-500" data-testid="posting-limits">
                {MAX_GROUPS} groups for each listing, {LISTINGS_PER_DAY} listings a day, {GAP_HOURS} hours apart. A group can have the same listing again after {LOCK_DAYS} days.
                {lockedCount > 0 ? ` For this listing: ${lockedCount} locked, ${freeGroupIds.size} free.` : ""}
              </p>
              {limitText && (
                <p className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" data-testid="day-limit">
                  🔒 {limitText}
                </p>
              )}
              {ruleText && (
                <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800" data-testid="language-rule">
                  🚫 {ruleText}
                </p>
              )}

              {/* SEARCH */}

              <input
                type="text"
                value={groupSearch}
                onChange={(e) =>
                  setGroupSearch(
                    e.target.value
                  )
                }
                placeholder="🔎 Search groups..."
                disabled={
                  generating ||
                  posting
                }
                className="w-full border rounded-lg px-3 py-2.5 text-sm text-black bg-white outline-none focus:ring-2 focus:ring-blue-500 mb-4"
              />

              {/* SAVED LISTS */}

              <div className="mb-4 rounded-lg border bg-gray-50 p-3">
                <p className="text-xs font-semibold text-gray-600 mb-2">Favourite lists</p>
                {listsReady === "missing" ? (
                  <p className="text-xs text-red-600">
                    Saved lists are not set up yet. Run <code>supabase/audit/16_facebook_group_lists.sql</code> once in the Supabase SQL Editor.
                  </p>
                ) : (
                  <>
                    <div className="flex flex-wrap gap-2 mb-3">
                      {savedLists.length === 0 && listsReady === "ok" ? (
                        <span className="text-xs text-gray-500">No saved lists yet.</span>
                      ) : null}
                      {savedLists.map((list) => (
                        <span key={list.id} className="inline-flex items-center rounded-lg border bg-white text-xs">
                          <button type="button" onClick={() => applySavedList(list)} disabled={posting} className="px-3 py-1.5 font-medium text-gray-800 hover:bg-gray-100 rounded-l-lg">
                            {list.name} ({list.group_ids.length})
                          </button>
                          <button type="button" onClick={() => deleteList(list)} disabled={posting} aria-label={`Delete list ${list.name}`} className="px-2 py-1.5 text-gray-400 hover:text-red-600">
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <input
                        value={newListName}
                        onChange={(e) => setNewListName(e.target.value)}
                        placeholder="Name this selection, e.g. Ipoh Chinese"
                        maxLength={60}
                        disabled={posting}
                        className="min-w-0 flex-1 border rounded-lg px-3 py-2 text-xs text-black bg-white outline-none focus:ring-2 focus:ring-blue-500"
                      />
                      <button type="button" onClick={saveList} disabled={posting} className="text-xs bg-blue-600 hover:bg-blue-700 text-white px-3 py-2 rounded-lg">
                        Save list ({selectedGroupIds.length})
                      </button>
                    </div>
                  </>
                )}
                {listMessage ? <p className="mt-2 text-xs text-gray-600">{listMessage}</p> : null}
              </div>

              {/* LANGUAGE FILTER */}

              <div className="mb-4">

                <p className="text-xs font-semibold text-gray-600 mb-2">
                  Language
                </p>

                <div className="flex flex-wrap gap-2">

                  {[
                    ["all", "All"],
                    ["chinese", "Chinese"],
                    ["malay", "Malay"],
                    ["english", "English"],
                  ].map(
                    ([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() =>
                          setLanguageFilter(
                            value as any
                          )
                        }
                        disabled={posting}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-medium ${
                          languageFilter ===
                          value
                            ? "bg-blue-600 text-white border-blue-600"
                            : "bg-white text-gray-700 hover:bg-gray-100"
                        }`}
                      >
                        {label}
                      </button>
                    )
                  )}

                </div>

              </div>

              {/* REGION FILTER */}

              <div className="mb-4">

                <p className="text-xs font-semibold text-gray-600 mb-2">
                  Region
                </p>

                <div className="flex flex-wrap gap-2">

                  {[
                    ["all", "All"],
                    ["ipoh", "Ipoh"],
                    [
                      "malaysia",
                      "Malaysia",
                    ],
                    ["perak", "Perak"],
                    ["other", "Other"],
                  ].map(
                    ([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() =>
                          setRegionFilter(
                            value as any
                          )
                        }
                        disabled={posting}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-medium ${
                          regionFilter ===
                          value
                            ? "bg-blue-600 text-white border-blue-600"
                            : "bg-white text-gray-700 hover:bg-gray-100"
                        }`}
                      >
                        {label}
                      </button>
                    )
                  )}

                </div>

              </div>

              {/* GROUP ACTIONS */}

              <div className="flex flex-wrap items-center justify-between gap-3 mb-3">

                <span className="text-xs text-gray-500">
                  Showing{" "}
                  {
                    filteredGroups.length
                  }{" "}
                  groups
                </span>

                <div className="flex flex-wrap gap-2">

                  <button
                    type="button"
                    onClick={selectBestGroups}
                    disabled={posting || scores === null}
                    className="text-xs bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-3 py-1.5 rounded"
                  >
                    ⭐ Select best {MAX_GROUPS}
                  </button>

                  <button
                    type="button"
                    onClick={
                      selectAllGroups
                    }
                    disabled={
                      posting ||
                      groupsFull ||
                      filteredGroups.length ===
                        0
                    }
                    className="text-xs bg-gray-200 hover:bg-gray-300 text-gray-800 px-3 py-1.5 rounded"
                  >
                    Select {MAX_GROUPS} free
                  </button>

                  <button
                    type="button"
                    onClick={
                      clearGroups
                    }
                    disabled={
                      posting ||
                      selectedGroupIds.length ===
                        0
                    }
                    className="text-xs bg-gray-200 hover:bg-gray-300 text-gray-800 px-3 py-1.5 rounded"
                  >
                    Clear
                  </button>

                </div>

              </div>

              {bestMessage && (
                <p className="mb-3 text-xs text-gray-600" role="status" data-testid="best-groups">{bestMessage}</p>
              )}

              {/* GROUP LIST */}

              <div className="border rounded-lg bg-white max-h-[420px] overflow-y-auto overflow-x-hidden overscroll-contain">

                {filteredGroups.length ===
                0 ? (
                  <div className="p-8 text-center text-gray-500 text-sm">
                    No Facebook groups found.
                  </div>
                ) : (
                  filteredGroups.map(
                    (group) => {

                      const blocked = isBlocked(owners, postAs, group.language);
                      const freeAt = lockedUntil.get(groupKey(group.group_url));

                      const checked =
                        selectedGroupIds.includes(
                          group.id
                        );

                      const off = blocked || freeAt !== undefined || (groupsFull && !checked);

                      return (
                        <label
                          key={
                            group.id
                          }
                          className={`flex w-full items-center gap-3 px-4 py-3 border-b last:border-b-0 ${off ? "cursor-not-allowed opacity-50" : "cursor-pointer hover:bg-blue-50"} ${
                            checked
                              ? "bg-blue-50"
                              : ""
                          }`}
                        >

                          <input
                            type="checkbox"
                            checked={
                              checked
                            }
                            onChange={() =>
                              toggleGroup(
                                group.id
                              )
                            }
                            disabled={
                              posting ||
                              off
                            }
                            className="w-5 h-5 shrink-0"
                          />

                          <div className="flex-1 min-w-0">

                            <p className="text-sm font-medium text-black break-words [overflow-wrap:anywhere]">
                              {group.name}
                            </p>

                            <p className="text-xs text-gray-400 mt-0.5">
                              {freeAt !== undefined ? `🔒 Has this listing, free from ${dayText(freeAt)} • ` : blocked ? "🚫 Blocked • " : ""}
                              {languageLabel(group.language)}{" "}
                              •{" "}
                              {group.region
                                .charAt(0)
                                .toUpperCase() +
                                group.region.slice(
                                  1
                                )}
                              {views.has(group.id) ? ` • 👁 usually ${views.get(group.id)!.toLocaleString("en-MY")} views` : ""}
                            </p>

                          </div>

                        </label>
                      );
                    }
                  )
                )}

              </div>

            </div>
          )}

          {/* GENERATE */}

          <button
            type="button"
            onClick={
              generateContent
            }
            disabled={
              generating ||
              posting
            }
            className="bg-purple-600 hover:bg-purple-700 disabled:bg-gray-400 text-white px-5 py-3 rounded-lg font-semibold transition"
          >
            {generating
              ? "✨ Studying photos and writing..."
              : "🤖 Generate Marketing Post"}
          </button>

          <p className="mt-2 text-xs text-gray-500">
            The AI studies the listing and its photos, writes the post and ticks the photos to use. Please check both before posting.
          </p>

          {/* ERROR */}

          {error && (
            <div className="mt-4 bg-red-50 border border-red-200 rounded-lg p-4">
              <p className="text-sm text-red-600">
                ❌ {error}
              </p>
            </div>
          )}

          {/* SUCCESS */}

          {success && (
            <div className="mt-4 bg-green-50 border border-green-200 rounded-lg p-4">
              <p className="text-sm text-green-700">
                {success}
              </p>
            </div>
          )}

          {/* GENERATED CONTENT */}

          {content && (
            <div className="mt-6 border rounded-xl bg-gray-50 p-5">

              {/* PHOTOS */}

              <div className="mb-6">

                <div className="flex flex-col md:flex-row md:justify-between md:items-center gap-3 mb-3">

                  <div>

                    <p className="text-sm font-medium text-gray-700">
                      Photos
                    </p>

                    <p className="text-xs text-gray-500 mt-1">
                      Select the property photos you want to publish.
                    </p>

                  </div>

                  <div className="flex items-center gap-3">

                    <span className="text-sm font-semibold text-blue-600">
                      Selected:{" "}
                      {
                        selectedPhotos.length
                      }
                    </span>

                    <button
                      type="button"
                      onClick={
                        selectAllPhotos
                      }
                      disabled={
                        posting
                      }
                      className="text-xs bg-gray-200 hover:bg-gray-300 text-gray-800 px-3 py-1.5 rounded"
                    >
                      Select All
                    </button>

                    <button
                      type="button"
                      onClick={
                        clearPhotos
                      }
                      disabled={
                        posting
                      }
                      className="text-xs bg-gray-200 hover:bg-gray-300 text-gray-800 px-3 py-1.5 rounded"
                    >
                      Clear
                    </button>

                  </div>

                </div>

                {getAllPhotos(
                  selectedListing
                ).length === 0 ? (
                  <div className="border rounded-lg bg-white p-8 text-center text-gray-500">
                    No property photos available.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">

                    {getAllPhotos(
                      selectedListing
                    ).map(
                      (
                        imageUrl,
                        index
                      ) => {

                        const isSelected =
                          selectedPhotos.includes(
                            imageUrl
                          );

                        return (
                          <button
                            key={
                              imageUrl
                            }
                            type="button"
                            onClick={() =>
                              togglePhoto(
                                imageUrl
                              )
                            }
                            disabled={
                              posting
                            }
                            className={`relative aspect-square rounded-lg overflow-hidden border-2 transition ${
                              isSelected
                                ? "border-blue-600 ring-2 ring-blue-200"
                                : "border-transparent hover:border-gray-400"
                            }`}
                          >

                            <img
                              src={
                                imageUrl
                              }
                              alt={`Property photo ${
                                index + 1
                              }`}
                              className="w-full h-full object-cover"
                            />

                            <div className="absolute top-2 left-2">

                              <div
                                className={`w-7 h-7 rounded-full flex items-center justify-center text-white text-sm font-bold shadow ${
                                  isSelected
                                    ? "bg-blue-600"
                                    : "bg-black/50"
                                }`}
                              >
                                {isSelected
                                  ? "✓"
                                  : ""}
                              </div>

                            </div>

                            <div className="absolute bottom-2 right-2 bg-black/60 text-white text-xs px-2 py-1 rounded">
                              {index + 1}
                            </div>

                          </button>
                        );
                      }
                    )}

                  </div>
                )}

              </div>

              {/* CAPTION */}

              <div>

                <div className="flex flex-col md:flex-row md:justify-between md:items-center gap-2 mb-3">

                  <h3 className="text-lg font-bold text-black">
                    Facebook Caption
                  </h3>

                  <span className="text-sm text-gray-500">
                    Review and edit before posting
                  </span>

                </div>

                <textarea
                  rows={16}
                  value={content}
                  onChange={(e) =>
                    setContent(
                      e.target.value
                    )
                  }
                  disabled={
                    posting
                  }
                  className="w-full border rounded-lg px-4 py-3 text-black bg-white leading-7 resize-y"
                />

              </div>

              {/* SCHEDULING */}

              {byWorker && (
                <div className="mt-6 border rounded-xl bg-white p-5">

                  <h3 className="font-semibold text-black mb-3">
                    {wall ? "When to post" : "Facebook Group Posting"}
                  </h3>

                  <p className="mb-4 text-sm text-gray-700">
                    {wall ? (
                      <><b>{wall === "page" ? "Patty" : "Woody"}</b> posts this on <b>{wall === "page" ? "your page, Maxchea Property" : "your own profile"}</b>, not in a group.</>
                    ) : (
                      <>Posting as <b>{postAs === "page" ? "Maxchea Property page (Patty)" : "my profile (Woody)"}</b>. Change it above the group list.</>
                    )}
                  </p>

                  <div className="flex gap-3 mb-4">

                    <button
                      type="button"
                      onClick={() =>
                        setPostingMode(
                          "now"
                        )
                      }
                      disabled={
                        posting
                      }
                      className={`px-4 py-2 rounded-lg border text-sm font-medium ${
                        postingMode ===
                        "now"
                          ? "bg-blue-600 text-white border-blue-600"
                          : "bg-white text-gray-700"
                      }`}
                    >
                      Post Now
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setPostingMode(
                          "schedule"
                        )
                      }
                      disabled={
                        posting
                      }
                      className={`px-4 py-2 rounded-lg border text-sm font-medium ${
                        postingMode ===
                        "schedule"
                          ? "bg-blue-600 text-white border-blue-600"
                          : "bg-white text-gray-700"
                      }`}
                    >
                      Schedule
                    </button>

                  </div>

                  {postingMode ===
                    "schedule" && (
                    <div>

                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        Malaysia Date & Time
                      </label>

                      <input
                        type="datetime-local"
                        value={
                          scheduledAt
                        }
                        onChange={(e) =>
                          setScheduledAt(
                            e.target.value
                          )
                        }
                        disabled={
                          posting
                        }
                        className="border rounded-lg px-4 py-3 text-black bg-white"
                      />

                      <p className="text-xs text-gray-500 mt-2">
                        The selected time is treated as Malaysia local time (UTC+8).
                      </p>

                    </div>
                  )}

                  {!wall && <div className="mt-4 p-3 bg-blue-50 border border-blue-100 rounded-lg">

                    <p className="text-sm text-blue-700">
                      {selectedGroupIds.length ===
                      0
                        ? "No groups selected."
                        : `${selectedGroupIds.length} group(s) selected.`}
                    </p>

                    <p className="text-xs text-blue-600 mt-1">
                      MIB Desktop processes the queued groups one at a time.
                    </p>

                  </div>}

                </div>
              )}

              {/* ACTIONS */}

              {limitText && (
                <p className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                  🔒 {limitText}
                </p>
              )}

              <div className="flex flex-wrap gap-3 mt-4">

                <button
                  type="button"
                  onClick={
                    generateContent
                  }
                  disabled={
                    generating ||
                    posting
                  }
                  className="bg-gray-600 hover:bg-gray-700 disabled:bg-gray-400 text-white px-4 py-2 rounded-lg font-medium"
                >
                  {generating
                    ? "Generating..."
                    : "↻ Regenerate"}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setShowPreview(
                      !showPreview
                    )
                  }
                  disabled={
                    posting
                  }
                  className="bg-white hover:bg-gray-100 border text-gray-800 px-4 py-2 rounded-lg font-medium"
                >
                  👁{" "}
                  {showPreview
                    ? "Hide Preview"
                    : "Preview"}
                </button>

                <button
                  type="button"
                  onClick={
                    postToFacebook
                  }
                  disabled={
                    posting ||
                    generating ||
                    Boolean(limitText) ||
                    !content.trim() ||
                    selectedPhotos.length ===
                      0 ||
                    (platform ===
                      "group" &&
                      selectedGroupIds.length ===
                        0)
                  }
                  className="bg-blue-600 hover:bg-blue-700 disabled:bg-gray-400 text-white px-5 py-2 rounded-lg font-semibold"
                >
                  {posting
                    ? "🚀 Queuing..."
                    : platform ===
                      "group"
                    ? postingMode ===
                      "schedule"
                      ? `📅 Schedule ${selectedGroupIds.length} Group Posts`
                      : `🚀 Queue ${selectedGroupIds.length} Group Posts`
                    : wall
                    ? `${postingMode === "schedule" ? "📅 Schedule" : "🚀 Post"} on my ${wall}`
                    : "🚀 Post to Facebook"}
                </button>

              </div>

              {/* PREVIEW */}

              {showPreview && (
                <div className="mt-6">

                  <p className="text-sm font-medium text-gray-700 mb-2">
                    Facebook Preview
                  </p>

                  <div className="bg-white border rounded-xl shadow-sm overflow-hidden max-w-xl">

                    {selectedPhotos.length >
                      0 && (
                      <div
                        className={
                          selectedPhotos.length ===
                          1
                            ? ""
                            : "grid grid-cols-2 gap-1"
                        }
                      >

                        {selectedPhotos.map(
                          (
                            imageUrl,
                            index
                          ) => (
                            <img
                              key={
                                imageUrl
                              }
                              src={
                                imageUrl
                              }
                              alt={`Preview ${
                                index + 1
                              }`}
                              className={
                                selectedPhotos.length ===
                                1
                                  ? "w-full max-h-[500px] object-cover"
                                  : "w-full aspect-square object-cover"
                              }
                            />
                          )
                        )}

                      </div>
                    )}

                    <div className="p-5">

                      <p className="text-black whitespace-pre-wrap leading-7">
                        {content}
                      </p>

                    </div>

                  </div>

                </div>
              )}

            </div>
          )}

        </div>
      )}

    </div>
  );
}