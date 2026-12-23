import { createClient } from "@supabase/supabase-js";

/** Service-role client for Video A routes. Every route calls requireUser() first. */
export const admin = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

export const PRESENTER_BUCKET = "presenter";
export const VIDEO_BUCKET = "ai-videos";
export const FRAME_BUCKET = "ai-designs";
export const MAX_PRESENTER_PHOTOS = 5;
export const isId = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f-]{36}$/i.test(s);
