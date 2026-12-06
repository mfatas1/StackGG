import Link from "next/link";
import { notFound } from "next/navigation";
import { unstable_cache } from "next/cache";
import { Settings, Sparkles } from "lucide-react";
import { getPool, env } from "@crewstats/shared";
import type { QueueSlug } from "@crewstats/shared";
import { getCrewBySlug } from "@/lib/crews";
import { trackView } from "@/lib/views";
import {
  getCrewDashboard,
  getCrewAwards,
  getCrewRoleMatrix,
  getCrewTags,
  getCrewMemberPuuids,
  getLeaderboard,
  getActivity,
  getTopChampion,
} from "@crewstats/stats";
import { parseQueueSlug } from "@/components/kit/Tabs";
import { Frame, Section, PanelHead } from "@/components/kit/Frame";
import { AvatarStack } from "@/components/kit/Avatar";
import { CopyInvite, RefreshButton } from "@/components/CrewControls";
import { JoinWelcome } from "@/components/brand/JoinWelcome";
import { WrappedHint } from "@/components/brand/WrappedHint";
import { StackBanner } from "@/components/board/StackBanner";
import { sortEntries } from "@/lib/standings";
import { SEASON_YEAR } from "@/lib/wrapped/load";
import { SynergyExplorer } from "@/components/board/SynergyExplorer";
import { Awards } from "@/components/board/Awards";
import { RoleMatrix } from "@/components/board/RoleMatrix";
import { QueueProvider, QueueTabsClient, LadderForQueue, ActivityForQueue } from "@/components/board/QueueBoard";
import type { QueueBoards } from "@/components/board/QueueBoard";

const QUEUE_SLUGS: QueueSlug[] = ["all", "ranked", "flex", "aram", "arena"];

/**
 * Queue-INDEPENDENT base + panels (crew, members, cards, lineups, awards, role matrix, tags), cached on the crew. Computed via getCrewDashboard("all"); only its
 * queue-independent fields are used — the per-queue boards come from loadBoards.
 */
function loadBase(crewId: string, puuids: string[]) {
  return unstable_cache(
    async () => {
      const [d, awards, roleMatrix, tags] = await Promise.all([
        getCrewDashboard(getPool(), crewId, "all", puuids),
        getCrewAwards(getPool(), puuids),
        getCrewRoleMatrix(getPool(), puuids),
        getCrewTags(getPool(), puuids),
      ]);
      return { d, awards, roleMatrix, tags };
    },
    ["crew-base-v2", crewId, puuids.join(",")],
    { revalidate: 30, tags: [`crew:${crewId}`] },
  )();
}

/**
 * Per-queue leaderboard + activity for ALL queues, loaded once so the tabs switch in the
 * browser with zero round-trips. Small payload (a few rows/queue); cached + busted on Refresh.
 */
function loadBoards(crewId: string, puuids: string[]) {
  return unstable_cache(
    async (): Promise<QueueBoards> => {
      const entries = await Promise.all(
        QUEUE_SLUGS.map(async (slug) => {
          const [leaderboard, activity] = await Promise.all([
            getLeaderboard(getPool(), puuids, slug),
            getActivity(getPool(), puuids, slug, 20),
          ]);
          return [slug, { leaderboard, activity }] as const;
        }),
      );
      return Object.fromEntries(entries) as QueueBoards;
    },
    ["crew-boards", crewId, puuids.join(",")],
    { revalidate: 30, tags: [`crew:${crewId}`] },
  )();
}

export const dynamic = "force-dynamic";

export default async function CrewDashboardPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ q?: string; created?: string; joined?: string }>;
}) {
  const { slug } = await params;
  const { q, created, joined } = await searchParams;
  const queue = parseQueueSlug(q);

  const crew = await getCrewBySlug(slug);
  if (!crew) notFound();
  await trackView("stack", crew.id);
  // Fetch member puuids once, then run the dashboard + queue-independent panels in
  // parallel (was a 3-step waterfall, and puuids was queried twice per load).
  const puuids = await getCrewMemberPuuids(getPool(), crew.id);
  // Load the queue-independent base + all queues' boards once, both cached. Tab
  // switching then happens entirely client-side (QueueProvider) — no round-trips.
  const [base, boards] = await Promise.all([loadBase(crew.id, puuids), loadBoards(crew.id, puuids)]);
  const { d, awards, roleMatrix, tags } = base;
  if (!d) notFound();

  // Banner art: the champion mained by the player the leaderboard crowns by default
  // (SR tab, highest solo queue rank — the same sortEntries() the Ladder uses).
  const crowned = sortEntries(boards.all.leaderboard, "all")[0];
  const topChamp = crowned ? await getTopChampion(getPool(), crowned.identity.puuid) : null;

  const inviteUrl = `${env().NEXT_PUBLIC_BASE_URL}/join/${crew.invite_code}`;
  const basePath = `/stack/${slug}`;

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">

      {(created || joined) && <JoinWelcome mode={created ? "created" : "joined"} />}
      {!(created || joined) && <WrappedHint slug={slug} stack={d.crew.name} year={SEASON_YEAR} />}

      <Frame as="header">
        <div className="relative">
        <StackBanner championName={topChamp?.championName ?? null} holder={crowned?.identity.riotId ?? null} />
        <div className="relative flex min-h-[10.5rem] flex-wrap items-end justify-between gap-4 p-5 sm:min-h-[12rem]">
          <div>
            <h1 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">{d.crew.name}</h1>
            <p className="mt-1 text-sm text-ink-dim">
              {d.crew.memberCount} members · <span className="tnum">{d.cards.totalSharedGames}</span> shared games tracked
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <AvatarStack members={d.members} crewSlug={slug} max={8} />
            <Link
              href={`${basePath}/wrapped`}
              className="notch notch-sm flex h-9 items-center gap-1.5 whitespace-nowrap border border-gold/60 bg-gold px-3 text-xs font-bold text-[#1b1530] transition-[filter] hover:brightness-110"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{SEASON_YEAR}</span> Wrapped
            </Link>
            <RefreshButton slug={slug} />
            <CopyInvite text={inviteUrl} />
            <Link href={`${basePath}/settings`} className="notch notch-sm grid h-9 w-9 place-items-center border border-line bg-surface/85 text-ink-dim backdrop-blur transition-colors hover:border-gold/50 hover:text-ink" aria-label="Stack settings">
              <Settings className="h-4 w-4" />
            </Link>
          </div>
        </div>
        </div>
      </Frame>

      <QueueProvider initial={queue} basePath={basePath}>
      <Section title="Leaderboard" action={<QueueTabsClient />}>
        <Frame>
          <div className="p-3">
            <LadderForQueue boards={boards} crewSlug={slug} tags={tags} />
          </div>
        </Frame>
      </Section>

      <Section title="Who plays well together">
        <SynergyExplorer members={d.members} lineups={d.lineups} minGames={d.minSynergyGames} crewSlug={slug} />
      </Section>

      <div className="grid grid-cols-[minmax(0,1fr)] items-stretch gap-4 lg:grid-cols-2">
        <Frame>
          <div className="flex h-full flex-col">
            <PanelHead title="Where everyone plays" />
            <div className="flex flex-1 flex-col p-4 pt-3">
              <RoleMatrix rows={roleMatrix} crewSlug={slug} fill />
            </div>
          </div>
        </Frame>
      <Frame>
          <PanelHead
            title="Records"
            action={
              awards.length > 0 ? (
                <Link href={`${basePath}/records`} className="text-2xs font-semibold uppercase tracking-[0.12em] text-ink-faint transition-colors hover:text-gold">
                  View all →
                </Link>
              ) : undefined
            }
          />
          <div className="p-4 pt-3">
            <Awards awards={awards} crewSlug={slug} limit={6} />
          </div>
      </Frame>
      </div>

      <Section title="Recent shared games">
        <ActivityForQueue boards={boards} crewSlug={slug} />
      </Section>
      </QueueProvider>
    </div>
  );
}
