import { query, type Queryable, QUEUES } from "@crewstats/shared";
import type { QueueSlug } from "@crewstats/shared";
import { queueIdsForSlug, NOT_REMAKE_SQL } from "./util.js";

export interface PlayedWith {
  puuid: string;
  riotId: string;
  tag: string;
  profileIcon: number | null;
  games: number;
  wins: number;
  winrate: number;
}

/**
 * Who a player keeps ending up on the same team as (op.gg's "recently played with"),
 * and how they do together. Works for ANY looked-up player, not just stack members:
 * teammates come from the stored full match JSON (matches.raw), since most of them
 * aren't tracked accounts with match_participants rows of their own.
 *
 * "Same team" = same teamId on 5v5 maps; on Arena, the same 2-player subteam.
 * Looks at the player's most recent `recentGames` stored games (default 5000, i.e. the
 * whole season). Pairs under `minGames` together are dropped.
 */
export async function getPlayedWith(
  client: Queryable,
  puuid: string,
  opts: { slug?: QueueSlug; limit?: number; minGames?: number; recentGames?: number } = {},
): Promise<PlayedWith[]> {
  const queueIds = queueIdsForSlug(opts.slug ?? "all");
  const params: unknown[] = [puuid, opts.minGames ?? 3, opts.limit ?? 10, opts.recentGames ?? 5000, QUEUES.ARENA];
  if (queueIds) params.push(queueIds);
  const rows = await query<{
    puuid: string;
    name: string | null;
    tag: string | null;
    icon: string | null;
    games: string;
    wins: string;
  }>(
    `WITH my AS (
       -- The player's own row comes from match_participants (re-keyed when the Riot API
       -- key changed). We do NOT find them in matches.raw by PUUID: raw JSON keeps the
       -- PUUIDs of whichever key fetched it, so older games would silently drop out.
       SELECT m.match_id, m.raw, m.queue_id, m.game_start, mp.team_id, mp.subteam_id, mp.champion_id, mp.win
         FROM matches m
         JOIN match_participants mp ON mp.match_id = m.match_id AND mp.puuid = $1
        WHERE m.raw IS NOT NULL AND ${NOT_REMAKE_SQL} ${queueIds ? "AND m.queue_id = ANY($6::int[])" : ""}
        ORDER BY m.game_start DESC
        LIMIT $4
     ),
     mates AS (
       -- Teammates: same team (Arena: same 2-player subteam), excluding the player
       -- themself, identified as the teammate on their champion (unique per team).
       SELECT p, my.match_id, my.win, my.game_start
         FROM my
         CROSS JOIN LATERAL jsonb_array_elements(my.raw->'info'->'participants') p
        WHERE CASE WHEN my.queue_id = $5
                   THEN (p->>'playerSubteamId')::int = my.subteam_id
                   ELSE (p->>'teamId')::int = my.team_id END
          AND (p->>'championId')::int <> my.champion_id
     ),
     named AS (
       -- Who each teammate is NOW. Tracked players have a match_participants row for
       -- this game (re-keyed to their current PUUID), found by match + champion; use
       -- their current account and Riot ID so renames and old-key PUUIDs merge into one
       -- person. Untracked players fall back to the Riot ID they had in that game.
       SELECT mates.p, mates.win, mates.game_start,
              COALESCE(ra.puuid, rn.puuid) AS tracked_puuid,
              COALESCE(ra.riot_id, rn.riot_id) AS cur_name,
              COALESCE(ra.tag, rn.tag) AS cur_tag,
              COALESCE(ra.profile_icon, rn.profile_icon) AS cur_icon,
              COALESCE(NULLIF(mates.p->>'riotIdGameName', ''), mates.p->>'summonerName') AS raw_name,
              COALESCE(mates.p->>'riotIdTagline', '') AS raw_tag
         FROM mates
         LEFT JOIN match_participants tp
                ON tp.match_id = mates.match_id AND tp.champion_id = (mates.p->>'championId')::int AND tp.puuid <> $1
         LEFT JOIN riot_accounts ra ON ra.puuid = tp.puuid
         -- Games from before a friend was tracked have no participant row: match them to
         -- the tracked account by the Riot ID they used in that game.
         LEFT JOIN riot_accounts rn
                ON ra.puuid IS NULL AND rn.puuid <> $1
               AND lower(rn.riot_id) = lower(COALESCE(NULLIF(mates.p->>'riotIdGameName', ''), mates.p->>'summonerName'))
               AND lower(rn.tag) = lower(COALESCE(mates.p->>'riotIdTagline', ''))
     ),
     keyed AS (
       SELECT *,
              COALESCE('id:' || tracked_puuid, 'name:' || lower(raw_name) || '#' || lower(raw_tag)) AS who
         FROM named
        WHERE tracked_puuid IS NOT NULL OR raw_name IS NOT NULL
     )
     SELECT COALESCE(max(tracked_puuid), (array_agg(p->>'puuid' ORDER BY game_start DESC))[1]) AS puuid,
            COALESCE(max(cur_name), (array_agg(raw_name ORDER BY game_start DESC))[1]) AS name,
            COALESCE(max(cur_tag), (array_agg(raw_tag ORDER BY game_start DESC))[1]) AS tag,
            COALESCE(max(cur_icon)::text, (array_agg(p->>'profileIcon' ORDER BY game_start DESC))[1]) AS icon,
            count(*)::text AS games,
            count(*) FILTER (WHERE win)::text AS wins
       FROM keyed
      GROUP BY who
     HAVING count(*) >= $2
      ORDER BY count(*) DESC, count(*) FILTER (WHERE win) DESC
      LIMIT $3`,
    params,
    client,
  );
  return rows
    .filter((r) => r.name)
    .map((r) => {
      const games = Number(r.games);
      const wins = Number(r.wins);
      return {
        puuid: r.puuid,
        riotId: r.name!,
        tag: r.tag ?? "",
        profileIcon: r.icon != null ? Number(r.icon) : null,
        games,
        wins,
        winrate: games ? wins / games : 0,
      };
    });
}
