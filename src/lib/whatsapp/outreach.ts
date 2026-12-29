/*
|--------------------------------------------------------------------------
| WHATSAPP OUTREACH (pure logic, unit-tested)
|--------------------------------------------------------------------------
|
| Contacts are messaged in small batches, only when the owner presses Send.
| The first message must be a template Meta has approved; free text is only
| allowed for 24 hours after the person last wrote to us.
|
*/

import { createHmac, timingSafeEqual } from "node:crypto";

export const MIN_BATCH = 5;
export const MAX_BATCH = 10;

export type Status =
  | "new" | "sending" | "sent" | "delivered" | "read" | "replied" | "failed" | "stopped";

/** Digits with country code, or null. Numbers without one are taken as Malaysian. */
export function normalizePhone(raw: string): string | null {
  const text = raw.trim();
  let digits = text.replace(/\D/g, "");
  if (!text.startsWith("+")) {
    if (digits.startsWith("00")) digits = digits.slice(2);
    else if (digits.startsWith("0")) digits = "60" + digits.slice(1);
    // Spreadsheets drop the leading 0 of 01x numbers.
    else if (/^1\d{8,9}$/.test(digits)) digits = "60" + digits;
  }
  return digits.length >= 10 && digits.length <= 15 ? digits : null;
}

export type ParsedContact = { name: string; phone: string };
export type ParsedList = { contacts: ParsedContact[]; rejected: string[]; duplicates: number };

const PHONE_IN_LINE = /\+?\d[\d\s().-]{6,}\d/;

/** One person per line, name and number in either order, split by comma, tab or space. */
export function parseContacts(text: string): ParsedList {
  const contacts: ParsedContact[] = [];
  const rejected: string[] = [];
  const seen = new Set<string>();
  let duplicates = 0;

  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || /^\s*name\s*[,;\t]/i.test(line)) continue;
    const match = line.match(PHONE_IN_LINE);
    const phone = match ? normalizePhone(match[0]) : null;
    if (!match || !phone) {
      rejected.push(line.trim());
      continue;
    }
    if (seen.has(phone)) {
      duplicates++;
      continue;
    }
    seen.add(phone);
    const name = line.replace(match[0], " ").replace(/["',;\t|:]+/g, " ").replace(/^\s*-|-\s*$/g, "")
      .replace(/\s+/g, " ").trim();
    contacts.push({ name, phone });
  }
  return { contacts, rejected, duplicates };
}

export function clampBatch(n: unknown): number {
  const value = Math.floor(Number(n));
  if (!Number.isFinite(value)) return MIN_BATCH;
  return Math.min(MAX_BATCH, Math.max(MIN_BATCH, value));
}

export function templatePayload(to: string, template: string, language: string, name: string | null) {
  return {
    messaging_product: "whatsapp",
    to,
    type: "template",
    template: {
      name: template,
      language: { code: language },
      ...(name === null
        ? {}
        : { components: [{ type: "body", parameters: [{ type: "text", text: name || "there" }] }] }),
    },
  };
}

export function textPayload(to: string, body: string) {
  return { messaging_product: "whatsapp", to, type: "text", text: { body } };
}

export function withinReplyWindow(lastReplyAt: string | null, now = Date.now()): boolean {
  return lastReplyAt !== null && now - new Date(lastReplyAt).getTime() < 24 * 60 * 60 * 1000;
}

/** A whole message asking us to stop; "stop by tomorrow" is not one. */
export function isStop(body: string): boolean {
  const text = body.trim().toLowerCase().replace(/[.!。！]+$/, "");
  return /^(stop|unsubscribe|berhenti|jangan (hantar|mesej) lagi|停止|退订|不要再发)$/.test(text);
}

const RANK: Record<Status, number> = {
  new: 0, sending: 1, failed: 1, sent: 2, delivered: 3, read: 4, replied: 5, stopped: 6,
};

/** Delivery reports arrive late and out of order, so a status only moves forward. */
export function nextStatus(current: Status, reported: string): Status {
  if (reported === "failed") return current === "sending" || current === "sent" ? "failed" : current;
  if (reported !== "sent" && reported !== "delivered" && reported !== "read") return current;
  return RANK[reported] > RANK[current] ? reported : current;
}

export type Incoming = { from: string; name: string; body: string; id: string };
export type Report = { id: string; status: string; error: string | null };

/* eslint-disable @typescript-eslint/no-explicit-any */
export function parseWebhook(payload: any, phoneNumberId: string): { incoming: Incoming[]; reports: Report[] } {
  const incoming: Incoming[] = [];
  const reports: Report[] = [];
  for (const entry of payload?.entry ?? []) {
    for (const change of entry?.changes ?? []) {
      const value = change?.value;
      // One Meta app can hold several numbers; only ours counts.
      if (value?.metadata?.phone_number_id !== phoneNumberId) continue;
      for (const m of value.messages ?? []) {
        if (!m?.from || !m?.id) continue;
        const profile = (value.contacts ?? []).find((c: any) => c?.wa_id === m.from);
        const body = m.text?.body ?? m.button?.text ?? m.interactive?.button_reply?.title ?? `[${m.type}]`;
        incoming.push({ from: m.from, name: profile?.profile?.name ?? "", body, id: m.id });
      }
      for (const s of value.statuses ?? []) {
        if (!s?.id || !s?.status) continue;
        reports.push({ id: s.id, status: s.status, error: s.errors?.[0]?.title ?? null });
      }
    }
  }
  return { incoming, reports };
}

/** Meta signs each webhook with the app secret; anything else is rejected. */
export function validSignature(rawBody: string, header: string | null, appSecret: string): boolean {
  if (!header || !appSecret) return false;
  const expected = Buffer.from("sha256=" + createHmac("sha256", appSecret).update(rawBody).digest("hex"));
  const given = Buffer.from(header);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
