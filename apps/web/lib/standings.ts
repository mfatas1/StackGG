import type { LeaderboardEntry, QueueSlug } from "@crewstats/shared";
import { rankScore } from "./format";

export type SortKey = "rank" | "wr" | "place";
export type Dir = "asc" | "desc";

/** Default leaderboard order: Arena by placement, everything else by solo queue rank. */
export function defaultSort(queue: QueueSlug): { key: SortKey; dir: Dir } {
  return queue === "arena" ? { key: "place", dir: "asc" } : { key: "rank", dir: "desc" };
}

/** The rank a row is judged by: flex rank on the Flex tab, solo queue rank everywhere else. */
export function rankFor(e: LeaderboardEntry, queue: QueueSlug) {
  return queue === "flex" ? e.rankFlex : e.rankSolo;
}

/**
 * Sort leaderboard rows. Ties (e.g. two unranked players) fall back to winrate, so the
 * order is stable and the crowned #1 is the same on the server (banner) and client (ladder).
 */
export function sortEntries(
  entries: LeaderboardEntry[],
  queue: QueueSlug,
  sort: { key: SortKey; dir: Dir } = defaultSort(queue),
): LeaderboardEntry[] {
  const val = (e: LeaderboardEntry) =>
    sort.key === "wr" ? (e.winrate ?? -1) : sort.key === "rank" ? rankScore(rankFor(e, queue)) : (e.avgPlacement ?? 999);
  const sign = sort.dir === "desc" ? -1 : 1;
  return [...entries].sort((a, b) => sign * (val(a) - val(b)) || (b.winrate ?? -1) - (a.winrate ?? -1) || b.games - a.games);
}
