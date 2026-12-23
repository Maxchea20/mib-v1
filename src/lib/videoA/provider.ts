import type { RunwayPlan } from "../sceneVideo";

/*
|--------------------------------------------------------------------------
| VIDEO PROVIDER ADAPTER
|--------------------------------------------------------------------------
|
| The rest of Video A only talks to this small interface. To change provider later, write another
| object with the same two functions. The key stays on the server.
|
| What Runway really does here (tested on this account):
|   veo3.1_fast  photo -> video WITH speech (the presenter says the line), 4/6/8 seconds
|   gen4_turbo   photo -> motion, no sound, 5/10 seconds
| It does NOT keep your own voice and it has no separate lip-sync step.
|
*/

export type StartInput = { frameDataUrl: string; prompt: string; plan: RunwayPlan };
export type PollResult = { status: "working" | "done" | "failed"; clipUrl?: string; error?: string };

export interface VideoProvider {
  name: string;
  start(input: StartInput): Promise<{ taskId: string }>;
  poll(taskId: string): Promise<PollResult>;
}

const RUNWAY = "https://api.dev.runwayml.com/v1";
const key = () => (process.env.RUNWAYML_API_SECRET || process.env.RUNWAY_API_SECRET || process.env.RUNWAY_API_KEY || process.env.RUNWAY_KEY || "").trim();
const headers = () => ({ Authorization: `Bearer ${key()}`, "X-Runway-Version": "2024-11-06", "Content-Type": "application/json" });

async function failure(res: Response) {
  const text = await res.text().catch(() => "");
  let msg = "";
  try { msg = JSON.parse(text)?.error ?? ""; } catch { /* not JSON */ }
  return `Runway said ${res.status}${msg ? `: ${String(msg).slice(0, 200)}` : ""}`;
}

export const runway: VideoProvider = {
  name: "runway",
  async start({ frameDataUrl, prompt, plan }) {
    if (!key()) throw new Error("The server cannot see a Runway key. Name it RUNWAYML_API_SECRET in Vercel (Production), then redeploy.");
    const res = await fetch(`${RUNWAY}/image_to_video`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ model: plan.model, promptImage: frameDataUrl, promptText: prompt, ratio: "720:1280", duration: plan.duration, ...(plan.audio ? { audio: true } : {}) }),
    });
    if (!res.ok) throw new Error(await failure(res));
    const task = await res.json();
    if (!task?.id) throw new Error("Runway did not return a task id.");
    return { taskId: String(task.id) };
  },
  async poll(taskId) {
    if (!key()) throw new Error("The server cannot see a Runway key.");
    const res = await fetch(`${RUNWAY}/tasks/${encodeURIComponent(taskId)}`, { headers: headers() });
    if (!res.ok) throw new Error(await failure(res));
    const task = await res.json();
    if (task.status === "FAILED" || task.status === "CANCELLED") return { status: "failed", error: String(task.failure ?? "Runway could not make this scene.").slice(0, 250) };
    if (task.status !== "SUCCEEDED") return { status: "working" };
    const clipUrl = Array.isArray(task.output) ? String(task.output[0] ?? "") : "";
    return clipUrl ? { status: "done", clipUrl } : { status: "failed", error: "Runway finished but sent no clip." };
  },
};

export const provider: VideoProvider = runway;

/* ------------------------------------------------------------------ voices and talking avatars */

/** Calls Runway and returns the parsed JSON, or throws a readable message. */
export async function runwayCall<T = Record<string, unknown>>(method: "GET" | "POST" | "DELETE", path: string, body?: unknown): Promise<T> {
  if (!key()) throw new Error("The server cannot see a Runway key. Name it RUNWAYML_API_SECRET in Vercel (Production), then redeploy.");
  const res = await fetch(`${RUNWAY}${path}`, { method, headers: headers(), ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  if (!res.ok) throw new Error(await failure(res));
  const text = await res.text();
  return (text ? JSON.parse(text) : {}) as T;
}

export const VOICE_NAME = "MIB presenter";
export const AVATAR_NAME = "MIB presenter avatar";
