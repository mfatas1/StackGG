import "server-only";
import { unstable_cache } from "next/cache";
import { getPool, query, type RankInfo } from "@crewstats/shared";
import { getWrapped, type WrappedData, type WrappedPlayer } from "@crewstats/stats";

const SEASON_START = process.env.SEASON_START ?? "2026-01-08";
/** Night-owl hours are local time; the stacks so far are European. */
const WRAPPED_TZ = process.env.WRAPPED_TZ ?? "Europe/Paris";

export const SEASON_YEAR = new Date(SEASON_START).getUTCFullYear();
/** Games after this belong to next season's Wrapped. Override with SEASON_END (ISO date). */
const SEASON_END = Date.parse(process.env.SEASON_END ?? `${SEASON_YEAR + 1}-01-01`);

/** The season's Wrapped for a stack. Heavy (every game of the season), so cached for an hour and busted by Refresh. */
export function loadWrapped(crewId: string): Promise<WrappedData> {
  return unstable_cache(
    async () => {
      const rows = await query<{
        puuid: string;
        riot_id: string;
        tag: string;
        region: string;
        profile_icon: number | null;
        rank_solo: RankInfo | null;
      }>(
        `SELECT ra.puuid, ra.riot_id, ra.tag, ra.region, ra.profile_icon, ra.rank_solo
           FROM crew_members cm JOIN riot_accounts ra ON ra.puuid = cm.puuid
          WHERE cm.crew_id = $1
          ORDER BY ra.riot_id`,
        [crewId],
      );
      const members: WrappedPlayer[] = rows.map((r) => ({
        puuid: r.puuid,
        riotId: r.riot_id,
        tag: r.tag,
        region: r.region,
        profileIcon: r.profile_icon,
        rankSolo: r.rank_solo,
      }));
      return getWrapped(getPool(), members, {
        from: Date.parse(SEASON_START),
        to: Math.min(Date.now(), SEASON_END),
        timeZone: WRAPPED_TZ,
      });
    },
    // Bump the version when WrappedData changes shape, so stale cached copies are ignored.
    ["wrapped-v3", crewId],
    { revalidate: 3600, tags: [`crew:${crewId}`] },
  )();
}
