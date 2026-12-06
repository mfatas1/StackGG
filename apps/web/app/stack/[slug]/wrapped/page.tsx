import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCrewBySlug } from "@/lib/crews";
import { trackView } from "@/lib/views";
import { loadWrapped, SEASON_YEAR } from "@/lib/wrapped/load";
import { WrappedStory } from "@/components/wrapped/WrappedStory";
import { getCurrentUser } from "@/lib/session";
import { getClaimedAccounts } from "@/lib/account";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const crew = await getCrewBySlug(slug);
  if (!crew) return {};
  const title = `${crew.name} · ${SEASON_YEAR} Wrapped`;
  const description = `${crew.name}'s League season: best and cursed duos, the grinder, the inter, game of the year and everyone's player card.`;
  return { title, description, openGraph: { title, description }, twitter: { card: "summary_large_image", title, description } };
}

export default async function WrappedPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const crew = await getCrewBySlug(slug);
  if (!crew) notFound();
  await trackView("wrapped", crew.id);
  const data = await loadWrapped(crew.id);

  if (data.cover.games < 10) {
    return (
      <div className="mx-auto max-w-md px-6 py-24 text-center">
        <h1 className="font-display text-3xl font-bold">Not enough games yet</h1>
        <p className="mt-3 text-ink-dim">
          {crew.name}'s {SEASON_YEAR} Wrapped needs a few more games this season. Play some, hit Refresh, and come back.
        </p>
        <Link href={`/stack/${slug}`} className="mt-6 inline-block text-gold hover:underline">
          ← Back to the stack
        </Link>
      </div>
    );
  }

  // Signed in? Open the card picker on your own card.
  const user = await getCurrentUser();
  const mine = user ? new Set((await getClaimedAccounts(user.id)).map((a) => a.puuid)) : new Set<string>();
  const meIndex = Math.max(0, data.cards.findIndex((c) => mine.has(c.player.puuid)));

  return <WrappedStory data={data} stack={crew.name} slug={slug} year={SEASON_YEAR} meIndex={meIndex} />;
}
