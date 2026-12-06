/**
 * Client-side click tracking (anonymous, no cookies; see app/api/events). Fire-and-forget:
 * uses sendBeacon so it survives navigation and never blocks or errors in the UI.
 */
export type ClientEvent = "tab" | "synergy_pick" | "wrapped_slide" | "wrapped_share" | "wrapped_copy_link";

export function track(event: ClientEvent, slug: string, detail?: string): void {
  try {
    const body = JSON.stringify({ event, slug, detail });
    if (navigator.sendBeacon?.("/api/events", new Blob([body], { type: "application/json" }))) return;
    void fetch("/api/events", { method: "POST", body, keepalive: true, headers: { "content-type": "application/json" } }).catch(() => {});
  } catch {
    /* tracking is best-effort */
  }
}
