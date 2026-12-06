/**
 * Usage report from page_views (013) and events (014): per stack, how many views and daily
 * visitors over the last N days (default 30), which days it was used and when last.
 * "Visitors" add up each day's distinct visitors, since visitor ids change daily.
 *
 *   npx tsx scripts/views.ts [days]
 *
 * Production: railway run --service Postgres -- sh -c 'DATABASE_URL="$DATABASE_PUBLIC_URL" npx tsx scripts/views.ts'
 */
import { config } from "dotenv";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "pg";

config({ path: join(dirname(fileURLToPath(import.meta.url)), "..", ".env") });

async function main() {
  const days = Number(process.argv[2] ?? 30);
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  const since = `current_date - ${Math.max(1, Math.floor(days)) - 1}`;

  const stacks = await client.query(
    `SELECT c.slug,
            coalesce(sum(v.views), 0)::int                                      AS views,
            count(DISTINCT (v.day, v.visitor)) FILTER (WHERE v.visitor IS NOT NULL)::int AS visitors,
            count(DISTINCT v.day)::int                                          AS days,
            coalesce(sum(v.views) FILTER (WHERE v.kind = 'wrapped'), 0)::int    AS wrapped,
            max(v.day)                                                          AS last
       FROM crews c
       LEFT JOIN page_views v ON v.key = c.id::text AND v.kind <> 'player' AND v.day >= ${since}
      GROUP BY c.slug
      ORDER BY views DESC, c.slug`,
  );
  console.log(`Stacks, last ${days} days (views = page loads; visitors summed per day)\n`);
  console.table(
    stacks.rows.map((r) => ({
      stack: r.slug,
      views: r.views,
      visitors: r.visitors,
      "days used": r.days,
      wrapped: r.wrapped,
      "last used": r.last ? new Date(r.last).toISOString().slice(0, 10) : "-",
    })),
  );

  const daily = await client.query(
    `SELECT day, sum(views)::int AS views, count(DISTINCT visitor)::int AS visitors
       FROM page_views WHERE day >= ${since} GROUP BY day ORDER BY day`,
  );
  console.log("\nWhole site per day (tracked pages only)");
  console.table(daily.rows.map((r) => ({ day: new Date(r.day).toISOString().slice(0, 10), views: r.views, visitors: r.visitors })));

  const players = await client.query(
    `SELECT key AS player, sum(views)::int AS views FROM page_views
      WHERE kind = 'player' AND day >= ${since} GROUP BY key ORDER BY views DESC LIMIT 15`,
  );
  console.log("\nMost-viewed player profiles");
  console.table(players.rows);

  const events = await client.query(
    `SELECT coalesce(c.slug, e.key) AS stack, e.event, e.detail,
            sum(e.count)::int AS times, count(DISTINCT (e.day, e.visitor))::int AS visitors
       FROM events e LEFT JOIN crews c ON c.id::text = e.key
      WHERE e.day >= ${since}
      GROUP BY 1, 2, 3
      ORDER BY 1, 2, times DESC`,
  );
  console.log("\nClicks: refreshes, leaderboard tabs, duo picks, Wrapped slides reached / shares / link copies");
  console.table(events.rows);
  await client.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
