// Stores one progress document in Postgres. Requires DATABASE_URL and SYNC_KEY (12+ characters).
// GET -> {rev, state}.  PUT {rev, state} -> {rev}, or 409 when rev is stale so the client can merge and retry.
const crypto = require('crypto');
const { neon } = require('@neondatabase/serverless');

const hash = s => crypto.createHash('sha256').update(String(s)).digest();
let sql, ready;

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const key = process.env.SYNC_KEY || '';
  if (key.length < 12 || !process.env.DATABASE_URL) return res.status(503).json({ error: 'Sync is not set up on the server.' });
  if (!crypto.timingSafeEqual(hash(req.headers.authorization || ''), hash('Bearer ' + key))) return res.status(401).json({ error: 'Wrong passcode.' });
  if (req.method !== 'GET' && req.method !== 'PUT') return res.status(405).json({ error: 'Method not allowed.' });

  const id = process.env.SYNC_ID || 'me';
  try {
    sql = sql || neon(process.env.DATABASE_URL);
    ready = ready || sql`CREATE TABLE IF NOT EXISTS sync_state (id text PRIMARY KEY, rev integer NOT NULL, state jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())`.catch(e => { ready = null; throw e; });
    await ready;
    if (req.method === 'GET') {
      const [row] = await sql`SELECT rev, state FROM sync_state WHERE id = ${id}`;
      return res.status(200).json(row || { rev: 0, state: null });
    }
    const { rev, state } = req.body || {};
    if (!Number.isInteger(rev) || rev < 0 || !state || typeof state !== 'object' || Array.isArray(state)) return res.status(400).json({ error: 'Expected {rev, state}.' });
    const json = JSON.stringify(state);
    if (json.length > 2e6) return res.status(413).json({ error: 'Progress data is too large.' });
    const [row] = rev === 0
      ? await sql`INSERT INTO sync_state (id, rev, state) VALUES (${id}, 1, ${json}::jsonb) ON CONFLICT (id) DO NOTHING RETURNING rev`
      : await sql`UPDATE sync_state SET rev = rev + 1, state = ${json}::jsonb, updated_at = now() WHERE id = ${id} AND rev = ${rev} RETURNING rev`;
    return row ? res.status(200).json(row) : res.status(409).json({ error: 'Out of date.' });
  } catch (e) {
    console.error('[sync]', e);
    return res.status(500).json({ error: 'Database error.' });
  }
};
