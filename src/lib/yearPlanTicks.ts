// Mission ticks for the Year plan live in this browser only (localStorage), one record per month.
export const storeKey = (m: number) => `mib-year-plan-${new Date().getFullYear()}-${m}`;

export function readTicks(m: number): string {
  try { return localStorage.getItem(storeKey(m)) || "{}"; } catch { return "{}"; }
}

export function writeTicks(m: number, ticks: Record<number, boolean>) {
  try { localStorage.setItem(storeKey(m), JSON.stringify(ticks)); } catch {}
  window.dispatchEvent(new Event("yp-ticks"));
}

export function subscribeTicks(cb: () => void) {
  window.addEventListener("yp-ticks", cb);
  return () => window.removeEventListener("yp-ticks", cb);
}
