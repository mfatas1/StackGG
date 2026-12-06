/**
 * Full re-pull for one stack: every member's Riot ID, icon, ranks, and the whole
 * season's games (fills any gaps; already-stored matches are skipped).
 *
 *   npx tsx scripts/repull-stack.ts <stack-slug>
 */
import "dotenv/config";
import { getPool, query, refreshCrew } from "@crewstats/shared";

async function main() {
  const slug = process.argv[2];
  if (!slug) throw new Error("Usage: npx tsx scripts/repull-stack.ts <stack-slug>");
  const [crew] = await query<{ id: string; name: string }>(`SELECT id, name FROM crews WHERE slug = $1`, [slug]);
  if (!crew) throw new Error(`No stack with slug "${slug}"`);

  console.log(`Re-pulling "${crew.name}"…`);
  const started = Date.now();
  const res = await refreshCrew(crew.id, { full: true, log: (m) => console.log(`  ${m}`) });
  const secs = Math.round((Date.now() - started) / 1000);
  console.log(`Done in ${secs}s: +${res.newGames} games across ${res.members.length} members, ${res.failedMembers} with errors.`);
  await getPool().end();
}

main().catch(async (err) => {
  console.error(err instanceof Error ? err.message : err);
  await getPool().end().catch(() => {});
  process.exit(1);
});
