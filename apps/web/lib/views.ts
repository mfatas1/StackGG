import "server-only";
import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { after } from "next/server";
import { getPool, env } from "@crewstats/shared";

export type ViewKind = "stack" | "records" | "member" | "wrapped" | "player";

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|discord|slack|curl|wget|python|go-http|headless|lighthouse|compatible;/i;

/**
 * Count a page view (see migrations/013_page_views.sql). Reads the request headers now
 * and writes after the response is sent, so it never slows a page down or breaks it.
 * Bots and router prefetches are skipped.
 */
export async function trackView(kind: ViewKind, key: string): Promise<void> {
  try {
    const h = await headers();
    const ua = h.get("user-agent") ?? "";
    if (!ua || BOT.test(ua) || h.get("next-router-prefetch")) return;
    const ip = (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "").trim();
    const day = new Date().toISOString().slice(0, 10);
    const visitor = createHmac("sha256", env().AUTH_SECRET).update(`${day}|${ip}|${ua}`).digest("base64url").slice(0, 16);
    after(async () => {
      try {
        await getPool().query(
          `INSERT INTO page_views (day, kind, key, visitor) VALUES ($1, $2, $3, $4)
           ON CONFLICT (day, kind, key, visitor) DO UPDATE SET views = page_views.views + 1`,
          [day, kind, key, visitor],
        );
      } catch (err) {
        console.error("[views]", err instanceof Error ? err.message : err);
      }
    });
  } catch {
    // Tracking must never break a page.
  }
}
