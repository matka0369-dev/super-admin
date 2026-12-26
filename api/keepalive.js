// Run once a day by the Vercel cron in vercel.json, so the free Supabase projects see database
// traffic and are not paused for inactivity. KEEPALIVE_TARGETS (Vercel environment variable) is a
// JSON list of { name, url, key, table }, where key is the project's publishable key.
//
// The publishable key has no read access to these tables, so Postgres normally answers
// "permission denied" (42501). That still proves the query reached the database.
export default async function handler(req, res) {
  let targets;
  try {
    targets = JSON.parse(process.env.KEEPALIVE_TARGETS || '');
  } catch {
    return res.status(500).json({ error: 'KEEPALIVE_TARGETS is missing or not valid JSON' });
  }

  const results = await Promise.all(
    targets.map(async ({ name, url, key, table }) => {
      try {
        const r = await fetch(`${url}/rest/v1/${table}?select=*&limit=1`, {
          headers: { apikey: key },
          signal: AbortSignal.timeout(8000),
        });
        const body = await r.json().catch(() => null);
        return { name, status: r.status, reached: r.ok || body?.code === '42501' };
      } catch {
        return { name, status: null, reached: false };
      }
    }),
  );

  // A failure shows up as an error in Vercel's logs.
  const ok = results.every((r) => r.reached);
  if (!ok) console.error('keepalive failed', results);
  res.status(ok ? 200 : 502).json({ results });
}
