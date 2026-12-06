import { query, type Queryable, QUEUES } from "@crewstats/shared";
import type { PlayerIdentity } from "@crewstats/shared";
import { winrate, NOT_REMAKE_SQL } from "./util.js";
import { getIdentity } from "./modes.js";

/** A crew member's full role spread across the 5 lanes (ranked solo + flex). */
export interface CrewRoleSpread {
  identity: PlayerIdentity;
  total: number;
  roles: Record<
    string,
    {
      games: number;
      wins: number;
      winrate: number | null;
      champions: { championName: string; games: number; wins: number }[]; // top-played in this lane
    }
  >;
}

const ROLE_KEYS: Record<string, string> = {
  TOP: "TOP",
  JUNGLE: "JUNGLE",
  MIDDLE: "MIDDLE",
  MID: "MIDDLE",
  BOTTOM: "BOTTOM",
  BOT: "BOTTOM",
  UTILITY: "UTILITY",
  SUPPORT: "UTILITY",
};

/**
 * Per-player role spread (how each member splits across all five lanes), not just
 * their single primary role — so the crew's role map reads as a filled heatmap:
 * who flexes vs one-tricks, which lane is crowded, which lane nobody covers.
 */
export async function getCrewRoleMatrix(client: Queryable, puuids: string[]): Promise<CrewRoleSpread[]> {
  if (puuids.length === 0) return [];
  // Grouped per champion so we can surface each player's go-to champs per lane.
  const rows = await query<{ puuid: string; role: string; champion_name: string; games: string; wins: string }>(
    `SELECT mp.puuid, mp.role, mp.champion_name,
       count(*)::text AS games,
       count(*) FILTER (WHERE mp.win)::text AS wins
     FROM match_participants mp
     JOIN matches m ON m.match_id = mp.match_id
     WHERE mp.puuid = ANY($1)
       AND m.queue_id IN (${QUEUES.RANKED_SOLO}, ${QUEUES.RANKED_FLEX})
       AND ${NOT_REMAKE_SQL}
       AND mp.role IS NOT NULL AND mp.role <> ''
     GROUP BY mp.puuid, mp.role, mp.champion_name`,
    [puuids],
    client,
  );

  const byPlayer = new Map<string, CrewRoleSpread["roles"]>();
  const totals = new Map<string, number>();
  for (const r of rows) {
    const key = ROLE_KEYS[r.role.toUpperCase()];
    if (!key) continue;
    const games = Number(r.games);
    const wins = Number(r.wins);
    if (!byPlayer.has(r.puuid)) byPlayer.set(r.puuid, {});
    const slot = byPlayer.get(r.puuid)!;
    const cur = slot[key] ?? { games: 0, wins: 0, winrate: null, champions: [] };
    const g = cur.games + games;
    const w = cur.wins + wins;
    cur.champions.push({ championName: r.champion_name, games, wins });
    slot[key] = { games: g, wins: w, winrate: winrate(w, g), champions: cur.champions };
    totals.set(r.puuid, (totals.get(r.puuid) ?? 0) + games);
  }
  // Keep each lane's champions sorted by games, top few.
  for (const roles of byPlayer.values()) {
    for (const cell of Object.values(roles)) {
      cell.champions.sort((a, b) => b.games - a.games || (b.wins / b.games || 0) - (a.wins / a.games || 0));
      cell.champions = cell.champions.slice(0, 3);
    }
  }

  const out: CrewRoleSpread[] = [];
  for (const [puuid, roles] of byPlayer) {
    const identity = await getIdentity(client, puuid);
    if (identity) out.push({ identity, roles, total: totals.get(puuid) ?? 0 });
  }
  out.sort((a, b) => b.total - a.total);
  return out;
}
