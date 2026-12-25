/** The few Runway calls a walkthrough needs. The key stays on the server (Vercel: RUNWAYML_API_SECRET). */
const RUNWAY = "https://api.dev.runwayml.com/v1";
const key = () => (process.env.RUNWAYML_API_SECRET || process.env.RUNWAY_API_SECRET || process.env.RUNWAY_API_KEY || process.env.RUNWAY_KEY || "").trim();
const headers = () => ({ Authorization: `Bearer ${key()}`, "X-Runway-Version": "2024-11-06", "Content-Type": "application/json" });

async function failure(res: Response) {
  const text = await res.text().catch(() => "");
  let msg = "";
  try { const j = JSON.parse(text); msg = j?.error ?? j?.message ?? ""; } catch { /* not JSON */ }
  return `Runway said ${res.status}${msg ? `: ${String(msg).slice(0, 220)}` : ""}`;
}

const need = () => { if (!key()) throw new Error("The server cannot see a Runway key. Name it RUNWAYML_API_SECRET in Vercel (Production), then redeploy."); };

export async function startClip(body: Record<string, unknown>): Promise<string> {
  need();
  const res = await fetch(`${RUNWAY}/image_to_video`, { method: "POST", headers: headers(), body: JSON.stringify(body) });
  if (!res.ok) throw new Error(await failure(res));
  const task = await res.json();
  if (!task?.id) throw new Error("Runway did not return a task id.");
  return String(task.id);
}

export type Poll = { status: "working" | "done" | "failed"; clipUrl?: string; error?: string; progress?: number };

export async function pollClip(taskId: string): Promise<Poll> {
  need();
  const res = await fetch(`${RUNWAY}/tasks/${encodeURIComponent(taskId)}`, { headers: headers() });
  if (!res.ok) throw new Error(await failure(res));
  const t = await res.json();
  if (t.status === "FAILED" || t.status === "CANCELLED") return { status: "failed", error: String(t.failure ?? "Runway could not make this clip.").slice(0, 250) };
  if (t.status !== "SUCCEEDED") return { status: "working", progress: typeof t.progress === "number" ? t.progress : undefined };
  const clipUrl = Array.isArray(t.output) ? String(t.output[0] ?? "") : "";
  return clipUrl ? { status: "done", clipUrl } : { status: "failed", error: "Runway finished but sent no clip." };
}

export async function creditBalance(): Promise<number | null> {
  need();
  const res = await fetch(`${RUNWAY}/organization`, { headers: headers() });
  if (!res.ok) return null;
  const j = await res.json().catch(() => null);
  return typeof j?.creditBalance === "number" ? j.creditBalance : null;
}
