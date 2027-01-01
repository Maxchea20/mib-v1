"use client";

import { useState } from "react";

type Props = {
  /** The listing as it stands on the form now. */
  listing: Record<string, unknown>;
  value: string;
  onPick: (headline: string) => void;
};

/** AI headlines for iProperty. Picking one only fills the box; the form's own Save button saves it. */
export default function HeadlineIdeas({ listing, value, onPick }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [ideas, setIdeas] = useState<string[]>([]);
  const [seen, setSeen] = useState<string[]>([]);
  const [conflict, setConflict] = useState(false);

  async function write() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/ai/headline-ideas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ listing, seen }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || "Could not get headlines. Please try again.");
      setIdeas(data.headlines);
      setSeen((old) => [...old, ...data.headlines]);
      setConflict(data.tenureConflict === true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not get headlines. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => void write()}
        disabled={busy}
        className="min-h-11 rounded bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700 disabled:bg-gray-400"
      >
        {busy ? "✨ Writing headlines..." : ideas.length ? "✨ More AI Headlines" : "✨ Write AI Headlines"}
      </button>

      {error ? <p role="alert" className="mt-2 text-sm text-red-600">{error}</p> : null}

      {ideas.length ? (
        <div role="group" aria-label="AI headlines" className="mt-3 space-y-2">
          <p className="text-sm text-gray-600">Tap one to use it. You can still change the words, then save the listing.</p>
          {ideas.map((idea) => (
            <button
              key={idea}
              type="button"
              aria-pressed={value === idea}
              onClick={() => onPick(idea)}
              className={`block min-h-11 w-full rounded border p-3 text-left text-black ${value === idea ? "border-blue-600 bg-blue-50 font-medium" : "border-gray-300 bg-white hover:bg-gray-50"}`}
            >
              {idea}
            </button>
          ))}
        </div>
      ) : null}

      {conflict ? (
        <p role="status" className="mt-2 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          This listing says Freehold in one place and Leasehold in another, so the headlines leave it out. Please correct the listing.
        </p>
      ) : null}
    </div>
  );
}
