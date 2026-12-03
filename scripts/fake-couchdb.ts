/**
 * A minimal fake CouchDB to try the `import:couch-*` scripts without touching a real one. It serves
 * `GET /<db>/_all_docs` (include_docs, startkey, endkey, skip, limit; `_stg` suffix ignored) from a
 * JSON fixture `{ "<db>": [docs…] }`; an unknown db answers 404 like CouchDB.
 *
 *   npm run couch:fake [-- --fixture=scripts/fixtures/couchdb.json] [-- --port=5985]
 *   COUCHDB_URL=http://user:pass@127.0.0.1:5985/ npm run import:couch-accounts
 *
 * Never point the importers at production CouchDB to test them: use this.
 */
import { readFileSync } from 'fs';
import { createServer } from 'http';

const arg = (name: string, fallback: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback;
const fixture = arg('fixture', 'scripts/fixtures/couchdb.json');
const port = Number(arg('port', '5985'));
const data = JSON.parse(readFileSync(fixture, 'utf8')) as Record<string, { _id: string }[]>;

createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const [, rawDb, action] = url.pathname.split('/').map(decodeURIComponent);
  const db = rawDb?.replace(/_stg$/, '');
  const send = (status: number, body: unknown) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  if (req.method !== 'GET' || action !== '_all_docs') return send(400, { error: 'bad_request' });
  if (!db || !data[db]) return send(404, { error: 'not_found', reason: 'Database does not exist.' });
  const q = url.searchParams;
  const start = q.has('startkey') ? (JSON.parse(q.get('startkey')!) as string) : '';
  const end = q.has('endkey') ? (JSON.parse(q.get('endkey')!) as string) : '￿';
  const rows = [...data[db]]
    .sort((a, b) => (a._id < b._id ? -1 : a._id > b._id ? 1 : 0))
    .filter((d) => d._id >= start && d._id <= end)
    .slice(Number(q.get('skip') ?? 0))
    .slice(0, Number(q.get('limit') ?? 1e9))
    .map((d) => ({ id: d._id, key: d._id, value: { rev: '1-fake' }, ...(q.get('include_docs') === 'true' ? { doc: { _rev: '1-fake', ...d } } : {}) }));
  console.log(`GET ${rawDb}/_all_docs → ${rows.length} filas`);
  send(200, { total_rows: data[db].length, offset: 0, rows });
}).listen(port, '127.0.0.1', () => console.log(`fake CouchDB en http://127.0.0.1:${port}/ con ${fixture}`));
