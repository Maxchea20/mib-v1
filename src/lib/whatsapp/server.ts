/*
| Server-only: talks to Meta's WhatsApp Cloud API.
*/

const GRAPH_VERSION = "v26.0";

export function whatsappConfig() {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  return token && phoneNumberId ? { token, phoneNumberId } : null;
}

export async function sendWhatsApp(
  config: { token: string; phoneNumberId: string },
  payload: object
): Promise<{ id: string; error: null } | { id: null; error: string }> {
  try {
    const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${config.phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${config.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(20_000),
    });
    const data = await res.json();
    const id = data?.messages?.[0]?.id;
    if (res.ok && id) return { id, error: null };
    return { id: null, error: data?.error?.error_data?.details || data?.error?.message || `WhatsApp error ${res.status}` };
  } catch {
    return { id: null, error: "Could not reach WhatsApp. Check before sending again." };
  }
}
