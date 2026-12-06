"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import { Crown, ArrowUp, ArrowDown } from "lucide-react";
import type { LeaderboardEntry, QueueSlug } from "@crewstats/shared";
import { ProfileIcon, RankCrest } from "../kit/Avatar";
import { WLPills, SampleSize, StaleChip } from "../kit/Badge";
import { Gauge } from "../kit/Gauge";
import { Empty } from "../kit/Frame";
import { playerHref } from "../kit/links";
import { pct, placementSuffix } from "@/lib/format";
import { sortEntries, defaultSort, rankFor, type SortKey, type Dir } from "@/lib/standings";

const COLS =
  "grid-cols-[2.5rem_minmax(0,1fr)_auto] sm:grid-cols-[2.5rem_minmax(0,1fr)_9rem_11rem] lg:grid-cols-[2.5rem_minmax(0,1fr)_9.5rem_12rem_8rem]";

/**
 * The crew Ladder — the centerpiece. Sortable header buttons (aria-sort); rows
 * physically reorder (Framer layout) when the sort changes. #1 sits in a gold
 * crest. Mobile collapses to stacked rows, never a horizontal scroll of doom.
 */
export function Ladder({
  entries,
  queue,
  crewSlug,
}: {
  entries: LeaderboardEntry[];
  queue: QueueSlug;
  crewSlug: string;
}) {
  const isArena = queue === "arena";
  const reduce = useReducedMotion();
  const [sort, setSort] = useState<{ key: SortKey; dir: Dir }>(() => defaultSort(queue));

  const sorted = useMemo(() => sortEntries(entries, queue, sort), [entries, sort, queue]);

  if (!entries.length) return <Empty>No games ingested yet for this mode.</Empty>;

  const toggle = (key: SortKey, d: Dir) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: d }));

  return (
    <div role="table" aria-label="Stack standings" className="text-sm">
      <div role="row" className={`grid ${COLS} items-center gap-3 px-3 pb-2.5 text-2xs uppercase tracking-[0.12em] text-ink-faint`}>
        <span role="columnheader">#</span>
        <span role="columnheader">Player</span>
        <Sort className="hidden sm:flex" label="Rank" active={sort.key === "rank"} dir={sort.dir} onClick={() => toggle("rank", "desc")} />
        <Sort label={isArena ? "Avg place" : "Winrate"} active={sort.key === (isArena ? "place" : "wr")} dir={sort.dir} onClick={() => (isArena ? toggle("place", "asc") : toggle("wr", "desc"))} />
        <span role="columnheader" className="hidden lg:block">Form</span>
      </div>

      <div role="rowgroup" className="space-y-1">
        {sorted.map((e, i) => {
          const top = i === 0;
          return (
            <motion.div
              key={e.identity.puuid}
              layout={!reduce}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              role="row"
              className={`notch notch-sm grid ${COLS} items-center gap-3 border px-3 py-2.5 transition-colors ${
                top ? "border-gold/40 bg-gold/[0.07]" : "border-line/60 bg-surface-2/40 hover:bg-surface-3/50"
              }`}
            >
              <span role="cell" className="grid h-7 w-7 place-items-center font-mono tnum">
                {top ? <Crown className="h-4 w-4 text-gold" aria-label="Top of the stack" /> : <span className="text-ink-faint">{i + 1}</span>}
              </span>
              <div role="cell" className="flex min-w-0 flex-col gap-1">
                <Link href={playerHref({ riotId: e.identity.riotId, tag: e.identity.tag, region: e.identity.region, crewSlug })} className="flex min-w-0 items-center gap-2.5 font-medium transition-colors hover:text-primary">
                  <ProfileIcon id={e.identity.profileIcon} name={e.identity.riotId} size={28} framed={top} />
                  <span className="truncate">{e.identity.riotId}</span>
                  <span className="shrink-0 sm:hidden">
                    <RankCrest rank={rankFor(e, queue)} size={18} withText={false} />
                  </span>
                  {e.identity.isStale && <StaleChip />}
                </Link>
              </div>
              <span role="cell" className="hidden sm:block">
                <RankCrest rank={rankFor(e, queue)} size={20} />
              </span>
              <span role="cell">
                {isArena ? (
                  <span className="font-mono tnum">{e.avgPlacement != null ? placementSuffix(Math.round(e.avgPlacement)) : "—"}</span>
                ) : (
                  <span className="flex items-center gap-2.5">
                    <span className="w-9 shrink-0 font-mono tnum">{pct(e.winrate)}</span>
                    <span className="hidden flex-1 sm:block">
                      <Gauge value={e.winrate} />
                    </span>
                    <SampleSize games={e.games} />
                  </span>
                )}
              </span>
              <span role="cell" className="hidden lg:block">
                <WLPills form={e.form} />
              </span>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}

function Sort({ label, active, dir, onClick, className = "" }: { label: string; active: boolean; dir: Dir; onClick: () => void; className?: string }) {
  return (
    <button role="columnheader" aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : "none"} onClick={onClick} className={`flex items-center gap-1 text-2xs uppercase tracking-[0.12em] transition-colors hover:text-ink ${active ? "text-primary" : "text-ink-faint"} ${className}`}>
      {label}
      {active && (dir === "asc" ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
    </button>
  );
}
