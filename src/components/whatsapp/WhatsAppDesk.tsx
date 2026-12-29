"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export type Contact = {
  id: number;
  name: string;
  phone: string;
  status: string;
  error: string | null;
  last_reply_at: string | null;
};

export type Message = { id: number; contact_id: number; direction: "out" | "in"; body: string; created_at: string };

const LABELS: Record<string, string> = {
  new: "Waiting to send", sending: "Sending, check WhatsApp", sent: "Sent", delivered: "Delivered",
  read: "Read", replied: "Replied", failed: "Failed", stopped: "Asked to stop",
};

const input = "min-h-11 w-full rounded-lg border border-stone-300 bg-white px-3 text-sm text-stone-900";
const button = "min-h-11 rounded-lg bg-stone-900 px-5 text-sm font-semibold text-white disabled:opacity-40";
const card = "space-y-3 rounded-xl border border-stone-200 bg-white p-4";

export default function WhatsAppDesk({ ready, waiting, contacts, messages }: {
  ready: boolean; waiting: number; contacts: Contact[]; messages: Message[];
}) {
  const router = useRouter();
  const [list, setList] = useState("");
  const [template, setTemplate] = useState("");
  const [language, setLanguage] = useState("en");
  const [useName, setUseName] = useState(true);
  const [limit, setLimit] = useState(5);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [open, setOpen] = useState<number | null>(null);
  const [reply, setReply] = useState("");

  // Replies arrive on the server; look again every 20 seconds.
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) router.refresh();
    }, 20_000);
    return () => clearInterval(timer);
  }, [router]);

  const batch = Math.min(limit, waiting);

  async function post(url: string, body: object) {
    setBusy(true);
    setNotice("");
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice(data.error ?? "Something went wrong.");
        return null;
      }
      return data;
    } catch {
      setNotice("Could not reach the app. Check the list before trying again.");
      return null;
    } finally {
      setBusy(false);
      router.refresh();
    }
  }

  async function addList() {
    const data = await post("/api/whatsapp/contacts", { text: list });
    if (!data) return;
    setList(data.rejected.join("\n"));
    setNotice(
      `Added ${data.added}. Already saved or repeated: ${data.alreadySaved}.` +
        (data.rejected.length ? ` ${data.rejected.length} line(s) had no valid number and are left in the box.` : "")
    );
  }

  async function sendBatch() {
    if (!window.confirm(`Send the template "${template}" to ${batch} people now?`)) return;
    const data = await post("/api/whatsapp/send", { template, language, useName, limit });
    if (data) setNotice(`Sent ${data.sent}. Failed ${data.failed}.`);
  }

  async function sendReply(contactId: number) {
    if (await post("/api/whatsapp/reply", { contactId, text: reply })) setReply("");
  }

  return (
    <div className="space-y-5">
      <h1 className="text-3xl font-bold text-black">WhatsApp</h1>

      {!ready && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          Sending is off until the WhatsApp access token and phone number ID are added to the app settings.
        </p>
      )}
      {notice && <p role="status" className="rounded-lg bg-stone-100 p-3 text-sm text-stone-900">{notice}</p>}

      <section className={card}>
        <h2 className="font-semibold text-stone-900">1. Add contacts</h2>
        <textarea
          className={`${input} min-h-32 py-2`}
          value={list}
          onChange={(e) => setList(e.target.value)}
          placeholder={"One person per line:\nMr Tan, 012-345 6789\nMs Lee, 016 888 7777"}
        />
        <button className={button} disabled={busy || !list.trim()} onClick={addList}>Add to list</button>
      </section>

      <section className={card}>
        <h2 className="font-semibold text-stone-900">2. Send the next batch</h2>
        <p className="text-sm text-stone-600">
          The first message is your template approved by Meta. {waiting} waiting.
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-sm text-stone-700">Template name
            <input className={input} value={template} onChange={(e) => setTemplate(e.target.value.trim())} />
          </label>
          <label className="text-sm text-stone-700">Template language
            <select className={input} value={language} onChange={(e) => setLanguage(e.target.value)}>
              <option value="en">English (en)</option>
              <option value="en_US">English US (en_US)</option>
              <option value="ms">Malay (ms)</option>
              <option value="zh_CN">Chinese (zh_CN)</option>
            </select>
          </label>
          <label className="text-sm text-stone-700">How many
            <select className={input} value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
              {[5, 6, 7, 8, 9, 10].map((n) => <option key={n}>{n}</option>)}
            </select>
          </label>
        </div>
        <label className="flex items-center gap-2 text-sm text-stone-700">
          <input type="checkbox" checked={useName} onChange={(e) => setUseName(e.target.checked)} />
          My template has {"{{1}}"} for the person&apos;s name
        </label>
        <button className={button} disabled={busy || !ready || !template || !batch} onClick={sendBatch}>
          {busy ? "Working…" : `Send to next ${batch}`}
        </button>
      </section>

      <section className={card}>
        <h2 className="font-semibold text-stone-900">
          3. Replies and status ({contacts.filter((c) => c.status === "replied").length} replied)
        </h2>
        {!contacts.length && <p className="text-sm text-stone-600">No contacts yet.</p>}
        <ul className="divide-y divide-stone-100">
          {contacts.map((c) => {
            const thread = messages.filter((m) => m.contact_id === c.id);
            const last = thread.at(-1);
            return (
              <li key={c.id} className="py-2">
                <button
                  className="flex min-h-11 w-full items-center justify-between gap-3 text-left"
                  aria-expanded={open === c.id}
                  onClick={() => { setOpen(open === c.id ? null : c.id); setReply(""); }}
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-stone-900">{c.name || "No name"}</span>
                    <span className="block truncate text-xs text-stone-500">
                      +{c.phone}{last?.direction === "in" ? ` · ${last.body}` : ""}
                    </span>
                  </span>
                  <span className={`shrink-0 text-xs font-semibold ${c.status === "replied" ? "text-emerald-700" : "text-stone-500"}`}>
                    {LABELS[c.status] ?? c.status}
                  </span>
                </button>

                {open === c.id && (
                  <div className="space-y-2 pb-2">
                    {c.error && <p className="text-xs text-red-700">{c.error}</p>}
                    {thread.map((m) => (
                      <p
                        key={m.id}
                        className={`w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-lg px-3 py-2 text-sm ${
                          m.direction === "out" ? "ml-auto bg-emerald-100 text-stone-900" : "bg-stone-100 text-stone-900"
                        }`}
                      >
                        {m.body}
                      </p>
                    ))}
                    {c.last_reply_at && c.status !== "stopped" && (
                      <div className="flex gap-2">
                        <input
                          className={input}
                          value={reply}
                          onChange={(e) => setReply(e.target.value)}
                          placeholder="Type your reply (allowed for 24 hours)"
                        />
                        <button className={button} disabled={busy || !ready || !reply.trim()} onClick={() => sendReply(c.id)}>
                          Send
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
