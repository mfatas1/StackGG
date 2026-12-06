import type { PlayedWith as PlayedWithRow } from "@crewstats/stats";
import { ProfileIcon } from "../kit/Avatar";
import { SampleSize } from "../kit/Badge";
import { Frame, PanelHead, Empty } from "../kit/Frame";
import { PlayerLink } from "../kit/links";
import { pct } from "@/lib/format";

/**
 * op.gg-style "recently played with": the people this player keeps queueing with
 * (same team, 3+ games), most games first, with their winrate together. Each name
 * links to that player's own profile.
 */
export function PlayedWith({ rows, region, label }: { rows: PlayedWithRow[]; region: string; label: string }) {
  const ranked = rows.filter((r) => r.games >= 5);
  const best = ranked.length > 1 ? [...ranked].sort((a, b) => b.winrate - a.winrate)[0] : undefined;
  const worst = ranked.length > 1 ? [...ranked].sort((a, b) => a.winrate - b.winrate)[0] : undefined;

  return (
    <Frame>
      <PanelHead title="Played with" />
      <div className="p-4 pt-3">
        {rows.length === 0 ? (
          <Empty>No one with 3+ games together {label === "All queues" ? "yet" : `in ${label}`}.</Empty>
        ) : (
          <>
            {best && worst && best.puuid !== worst.puuid && (
              <p className="mb-3 text-sm text-ink-dim">
                Wins most with <span className="font-semibold text-ink">{best.riotId}</span>, least with{" "}
                <span className="font-semibold text-ink">{worst.riotId}</span>.
              </p>
            )}
            <ul className="space-y-1.5">
              {rows.map((r) => {
                const good = r.winrate >= 0.5;
                return (
                  <li
                    key={r.puuid}
                    className="notch notch-sm flex items-center justify-between gap-2 border border-line/60 bg-surface-2/40 px-3 py-2 text-sm"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <ProfileIcon id={r.profileIcon} name={r.riotId} size={22} />
                      <PlayerLink riotId={r.riotId} tag={r.tag} region={region} className="truncate font-medium" />
                    </span>
                    <span className="flex shrink-0 items-center gap-2 font-mono tnum">
                      <span className={good ? "text-win" : "text-loss"}>{pct(r.winrate)}</span>
                      <SampleSize games={r.games} />
                    </span>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </Frame>
  );
}
