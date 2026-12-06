import "server-only";
import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { after } from "next/server";
import { getPool, env } from "@crewstats/shared";

export type ViewKind = "stack" | "records" | "member" | "wrapped" | "player";

/** Events the site counts (see migrations/014_events.sql). */
export const EVENTS = [
  "refresh",
  "player_refresh",
  "tab",
  "synergy_pick",
  "wrapped_slide",
  "wrapped_share",
  "wrapped_copy_link",
] as const;
export type EventName = (typeof EVENTS)[number];

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|discord|slack|curl|wget|python|go-http|headless|lighthouse|compatible;/i;

/**
 * Anonymous per-day visitor id: an HMAC of the day, IP and user agent, so it can't be
 * turned back into an IP and changes daily. Null for bots and router prefetches.
 */
function visitorOf(h: Headers): { day: string; visitor: string } | null {
  const ua = h.get("user-agent") ?? "";
  if (!ua || BOT.test(ua) || h.get("next-router-prefetch")) return null;
  const ip = (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "").trim();
  const day = new Date().toISOString().slice(0, 10);
  const visitor = createHmac("sha256", env().AUTH_SECRET).update(`${day}|${ip}|${ua}`).digest("base64url").slice(0, 16);
  return { day, visitor };
}

/** Write after the response is sent; tracking never slows down or breaks a request. */
function later(sql: string, params: unknown[]) {
  after(async () => {
    try {
      await getPool().query(sql, params as never[]);
    } catch (err) {
      console.error("[views]", err instanceof Error ? err.message : err);
    }
  });
}

/** Count a page view (see migrations/013_page_views.sql). Call from a page component. */
export async function trackView(kind: ViewKind, key: string): Promise<void> {
  try {
    const v = visitorOf(await headers());
    if (!v) return;
    later(
      `INSERT INTO page_views (day, kind, key, visitor) VALUES ($1, $2, $3, $4)
       ON CONFLICT (day, kind, key, visitor) DO UPDATE SET views = page_views.views + 1`,
      [v.day, kind, key, v.visitor],
    );
  } catch {
    // Tracking must never break a page.
  }
}

/** Count an event (see migrations/014_events.sql). Call from a page or route handler. */
export async function trackEvent(event: EventName, key: string, detail = ""): Promise<void> {
  try {
    const v = visitorOf(await headers());
    if (!v) return;
    later(
      `INSERT INTO events (day, event, key, detail, visitor) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (day, event, key, detail, visitor) DO UPDATE SET count = events.count + 1`,
      [v.day, event, key, detail.slice(0, 40), v.visitor],
    );
  } catch {
    // Tracking must never break a request.
  }
}
