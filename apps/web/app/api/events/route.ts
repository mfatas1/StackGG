import { NextResponse } from "next/server";
import { z } from "zod";
import { getCrewBySlug } from "@/lib/crews";
import { trackEvent } from "@/lib/views";
import { rateLimit, clientIp } from "@/lib/ratelimit";

/** Events the browser may send; refresh and player_refresh are recorded by their own routes. */
const Body = z.object({
  event: z.enum(["tab", "synergy_pick", "wrapped_slide", "wrapped_share", "wrapped_copy_link"]),
  slug: z.string().min(1).max(80),
  detail: z.string().max(40).optional(),
});

/** Click tracking from the browser (lib/track.ts). Always answers 204 so it never shows errors. */
export async function POST(req: Request) {
  if (!rateLimit(`events:ip:${clientIp(req)}`, 120, 60_000)) return new NextResponse(null, { status: 204 });
  try {
    const body = Body.safeParse(JSON.parse(await req.text()));
    if (body.success) {
      const crew = await getCrewBySlug(body.data.slug);
      if (crew) await trackEvent(body.data.event, crew.id, body.data.detail ?? "");
    }
  } catch {
    // Malformed beacons are ignored.
  }
  return new NextResponse(null, { status: 204 });
}
