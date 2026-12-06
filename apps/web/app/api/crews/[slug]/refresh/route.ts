import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { refreshCrew } from "@crewstats/shared";
import { getCrewBySlug } from "@/lib/crews";
import { enqueuePollCrew, enqueueSeasonBackfill } from "@/lib/boss";
import { rateLimit, clientIp } from "@/lib/ratelimit";
import { trackEvent } from "@/lib/views";

/**
 * Refresh the whole stack on demand: every member's Riot ID, icon, ranks and new games
 * (see refreshCrew). Runs INLINE so results show immediately without depending on the
 * background worker. Open to any member (no sign-in) but rate limited so it can't be
 * abused to burn the Riot API budget.
 */
export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  const crew = await getCrewBySlug(slug);
  if (!crew) return NextResponse.json({ error: "Crew not found." }, { status: 404 });

  if (!rateLimit(`refresh:ip:${clientIp(req)}`, 12, 60_000)) {
    return NextResponse.json({ error: "Slow down — too many refreshes." }, { status: 429 });
  }
  if (!rateLimit(`refresh:crew:${crew.id}`, 1, 20_000)) {
    return NextResponse.json({ error: "Just refreshed — give it a moment." }, { status: 429 });
  }
  await trackEvent("refresh", crew.id);

  try {
    const res = await refreshCrew(crew.id);
    if (res.failedMembers) {
      for (const m of res.members.filter((m) => m.errors.length)) {
        console.warn(`[crew-refresh] ${m.riotId}: ${m.errors.join("; ")}`);
      }
    }

    // Anyone whose stored history doesn't reach the season start (e.g. their first sync
    // only covered 90 days) gets a whole-season pull in the background. It's too many Riot
    // calls to do inline, and the worker's job is throttled to once an hour per account.
    for (const m of res.needsSeason) {
      await enqueueSeasonBackfill({ crewId: crew.id, puuid: m.puuid, platform: m.region });
    }

    // Drop the cached dashboard so the next load re-reads the freshly stored games.
    revalidateTag(`crew:${crew.id}`);
    return NextResponse.json({
      ok: true,
      newGames: res.newGames,
      members: res.members.length,
      failedMembers: res.failedMembers,
      seasonQueued: res.needsSeason.length,
    });
  } catch (err) {
    // If the inline pull can't run at all, fall back to the background worker poll.
    console.warn(`[crew-refresh] inline pull failed for ${crew.id}: ${(err as Error).message}`);
    await enqueuePollCrew({ crewId: crew.id }).catch(() => {});
    revalidateTag(`crew:${crew.id}`);
    return NextResponse.json({ error: "Couldn't refresh right now — it'll retry in the background." }, { status: 502 });
  }
}
