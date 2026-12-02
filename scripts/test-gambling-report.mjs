// Unit tests for gambling-website reports (app v3.1.8). Run with: npm test
import {
  handleGamblingReport,
  handleAdminGamblingReports,
  filterReports,
  summarizeHosts,
  reportsToCsv,
  rebuildGambleIndex,
  handleAdminGamblingReportDelete,
  GAMBLE_DELETIONS_KEY,
  GAMBLE_INDEX_KEY,
} from '../functions/api/gambling-report.js';

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  ok  - ${name}`); }
  else { failed++; console.error(`FAIL  - ${name}${detail ? '  (' + detail + ')' : ''}`); }
}

class MockKV {
  constructor() { this.store = new Map(); }
  async get(k) { return this.store.has(k) ? this.store.get(k) : null; }
  async put(k, v, opts) {
    if (opts && opts.expirationTtl != null && opts.expirationTtl < 60) throw new Error(`ttl<60: ${opts.expirationTtl}`);
    this.store.set(k, String(v));
  }
  async delete(k) { this.store.delete(k); }
  async list({ prefix = '' } = {}) {
    return { keys: [...this.store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true };
  }
}
class MockR2 {
  constructor(fail = false) { this.store = new Map(); this.fail = fail; }
  async put(k, v) { if (this.fail) throw new Error('r2 down'); this.store.set(k, String(v)); }
  async delete(k) { this.store.delete(k); }
}
const APP_KEY = 'app-key-123';
function req({ body, ip = '203.0.113.9', appKey = APP_KEY, adminKey, url = 'https://spaminthai.com/api/gambling-report', method = 'POST', badJson = false } = {}) {
  const h = { 'CF-Connecting-IP': ip, 'X-App-Key': appKey, 'X-Admin-Key': adminKey };
  return {
    url, method,
    headers: { get: (k) => (h[k] == null ? null : h[k]) },
    json: async () => { if (badJson) throw new Error('bad'); return body; },
  };
}
const newEnv = (extra = {}) => ({ SPAM_KV: new MockKV(), EVIDENCE_R2: new MockR2(), APP_REPORT_KEY: APP_KEY, TIP_ADMIN_PASSWORD: 'admin-pw', ...extra });
const good = (over = {}) => ({ url: 'WWW.Bad-Bet.example/promo?x=1', channel: 'sms', detail: 'ได้ SMS ชวนสมัคร', deviceId: 'dev-1', appVersion: '3.1.8', ...over });

// --- auth + validation ---
{
  const env = newEnv();
  check('no app key -> 401', (await handleGamblingReport({ request: req({ body: good(), appKey: null }), env })).status === 401);
  check('wrong app key -> 401', (await handleGamblingReport({ request: req({ body: good(), appKey: 'nope' }), env })).status === 401);
  check('server key unset -> 401', (await handleGamblingReport({ request: req({ body: good() }), env: newEnv({ APP_REPORT_KEY: '' }) })).status === 401);
  check('bad json -> 400', (await handleGamblingReport({ request: req({ badJson: true }), env })).status === 400);
  check('missing url -> 400', (await handleGamblingReport({ request: req({ body: good({ url: '' }) }), env })).status === 400);
  check('non-http url -> 400', (await handleGamblingReport({ request: req({ body: good({ url: 'javascript:alert(1)' }) }), env })).status === 400);
  check('missing deviceId -> 400', (await handleGamblingReport({ request: req({ body: good({ deviceId: '' }) }), env })).status === 400);
  check('nothing stored on rejects', env.SPAM_KV.store.size === 0 && env.EVIDENCE_R2.store.size === 0);
}

// --- happy path: stored twice (KV + R2), indexed, host counter ---
{
  const env = newEnv();
  const res = await handleGamblingReport({ request: req({ body: good() }), env });
  const out = await res.json();
  check('accept -> 200 ok', res.status === 200 && out.ok === true && typeof out.id === 'string', JSON.stringify(out));
  check('reports backup=true', out.backup === true);
  const rec = JSON.parse(await env.SPAM_KV.get(`gamble:report:${out.id}`));
  check('host normalised (lowercase, no www)', rec.host === 'bad-bet.example', rec.host);
  check('url kept with https scheme', rec.url === 'https://www.bad-bet.example/promo?x=1', rec.url);
  check('channel + detail + version stored', rec.channel === 'sms' && rec.detail === 'ได้ SMS ชวนสมัคร' && rec.app_version === '3.1.8');
  check('no raw IP / raw device id stored', !JSON.stringify(rec).includes('203.0.113.9') && !JSON.stringify(rec).includes('dev-1'));
  const r2keys = [...env.EVIDENCE_R2.store.keys()];
  check('R2 backup written under gambling-reports/YYYY/MM/', r2keys.length === 1 && /^gambling-reports\/\d{4}\/\d{2}\/.+\.json$/.test(r2keys[0]), r2keys[0]);
  check('R2 copy equals KV copy', env.EVIDENCE_R2.store.get(r2keys[0]) === (await env.SPAM_KV.get(`gamble:report:${out.id}`)));
  const idx = JSON.parse(await env.SPAM_KV.get(GAMBLE_INDEX_KEY));
  check('index has the report', idx.length === 1 && idx[0].id === out.id);

  await handleGamblingReport({ request: req({ body: good({ url: 'https://bad-bet.example/other', deviceId: 'dev-2' }), ip: '203.0.113.10' }), env });
  const host = JSON.parse(await env.SPAM_KV.get('gamble:host:bad-bet.example'));
  check('host counter increments', host.count === 2, JSON.stringify(host));
  check('unknown channel -> other', (await (async () => {
    const r = await (await handleGamblingReport({ request: req({ body: good({ channel: 'xyz', deviceId: 'dev-3' }) }), env })).json();
    return JSON.parse(await env.SPAM_KV.get(`gamble:report:${r.id}`)).channel;
  })()) === 'other');
}

// --- R2 failure must not lose the report ---
{
  const env = newEnv({ EVIDENCE_R2: new MockR2(true) });
  const res = await handleGamblingReport({ request: req({ body: good() }), env });
  const out = await res.json();
  check('R2 down -> still 200, backup=false', res.status === 200 && out.backup === false);
  check('R2 down -> KV copy exists', Boolean(await env.SPAM_KV.get(`gamble:report:${out.id}`)));
}

// --- per-device rate limit ---
{
  const env = newEnv();
  let last = 200;
  for (let i = 0; i < 11; i++) {
    last = (await handleGamblingReport({ request: req({ body: good({ url: `https://site${i}.example` }) }), env })).status;
  }
  check('11th report from one device in an hour -> 429', last === 429);
  check('only 10 stored', JSON.parse(await env.SPAM_KV.get(GAMBLE_INDEX_KEY)).length === 10);
}

// --- admin list / filters / CSV ---
{
  const env = newEnv();
  for (const [i, u] of ['https://a.example/1', 'https://a.example/2', 'https://b.example/'].entries()) {
    await handleGamblingReport({ request: req({ body: good({ url: u, deviceId: `d${i}`, detail: i === 2 ? '=HYPERLINK("x")' : 'ปกติ' }) }), env });
  }
  const adminUrl = 'https://spaminthai.com/admin/api/gambling-reports';
  check('admin without key -> 401', (await handleAdminGamblingReports({ request: req({ url: adminUrl, method: 'GET' }), env })).status === 401);
  const list = await (await handleAdminGamblingReports({ request: req({ url: adminUrl, method: 'GET', adminKey: 'admin-pw' }), env })).json();
  check('admin list returns all', list.total === 3 && list.reports.length === 3);
  check('hosts summary sorted by count', list.hosts[0].host === 'a.example' && list.hosts[0].count === 2 && list.hosts.length === 2);
  const byHost = await (await handleAdminGamblingReports({ request: req({ url: adminUrl + '?host=B.example', method: 'GET', adminKey: 'admin-pw' }), env })).json();
  check('host filter', byHost.matched === 1 && byHost.reports[0].host === 'b.example');
  const csvRes = await handleAdminGamblingReports({ request: req({ url: adminUrl + '?format=csv', method: 'GET', adminKey: 'admin-pw' }), env });
  const csvBytes = new Uint8Array(await csvRes.arrayBuffer());
  const csv = new TextDecoder('utf-8', { ignoreBOM: true }).decode(csvBytes);
  check('csv content-type + attachment', /text\/csv/.test(csvRes.headers.get('Content-Type')) && /attachment; filename="spaminthai-gambling-reports-\d{4}-\d{2}-\d{2}\.csv"/.test(csvRes.headers.get('Content-Disposition')));
  check('csv has BOM + header + 3 rows', csvBytes[0] === 0xef && csvBytes[1] === 0xbb && csvBytes[2] === 0xbf && csv.trim().split('\r\n').length === 4);
  check('csv neutralises formula cells', csv.includes(`"'=HYPERLINK(""x"")"`) );

  // index lost -> rebuild from per-report keys
  await env.SPAM_KV.delete(GAMBLE_INDEX_KEY);
  const rebuilt = await rebuildGambleIndex(env);
  check('rebuild restores index from report keys', rebuilt.length === 3 && JSON.parse(await env.SPAM_KV.get(GAMBLE_INDEX_KEY)).length === 3);
}

// --- admin delete ---
{
  const env = newEnv();
  const ids = [];
  for (const [i, u] of ['https://x.example/1', 'https://x.example/2'].entries()) {
    ids.push((await (await handleGamblingReport({ request: req({ body: good({ url: u, deviceId: `del${i}` }) }), env })).json()).id);
  }
  const delUrl = (id) => `https://spaminthai.com/admin/api/gambling-reports/${id}/delete`;
  const del = (id, adminKey = 'admin-pw') => handleAdminGamblingReportDelete({ request: req({ url: delUrl(id), method: 'POST', adminKey }), env, id });
  check('delete without admin key -> 401', (await del(ids[0], null)).status === 401);
  check('delete bad id -> 400', (await del('../etc')).status === 400);
  check('delete unknown id -> 404', (await del('01ZZZZZZZZZZZZZZZZZZZZZZZZ')).status === 404);
  const r = await del(ids[0]);
  const out = await r.json();
  check('delete -> 200 ok, backup removed', r.status === 200 && out.ok === true && out.backupDeleted === true, JSON.stringify(out));
  check('KV record gone', (await env.SPAM_KV.get(`gamble:report:${ids[0]}`)) === null);
  check('R2 backup gone, other kept', env.EVIDENCE_R2.store.size === 1);
  const idx = JSON.parse(await env.SPAM_KV.get(GAMBLE_INDEX_KEY));
  check('index entry removed', idx.length === 1 && idx[0].id === ids[1]);
  check('host counter decremented', JSON.parse(await env.SPAM_KV.get('gamble:host:x.example')).count === 1);
  const log = JSON.parse(await env.SPAM_KV.get(GAMBLE_DELETIONS_KEY));
  check('deletion audit line kept (no content)', log.length === 1 && log[0].id === ids[0] && log[0].host === 'x.example' && !('url' in log[0]) && !('detail' in log[0]));
  await del(ids[1]);
  check('last report removed -> host counter deleted', (await env.SPAM_KV.get('gamble:host:x.example')) === null);
  check('second delete of same id -> 404', (await del(ids[1])).status === 404);
}

// --- pure helpers ---
{
  const rows = [
    { id: '1', host: 'a.example', url: 'https://a.example', detail: '', created_at: '2026-11-30T17:30:00.000Z' }, // 1 Dec 00:30 Thai time
    { id: '2', host: 'a.example', url: 'https://a.example/x', detail: 'เครดิตฟรี', created_at: '2026-11-29T05:00:00.000Z' },
  ];
  check('date filter uses Thai time (from)', filterReports(rows, { from: '2026-12-01' }).length === 1 && filterReports(rows, { from: '2026-12-01' })[0].id === '1');
  check('date filter uses Thai time (to)', filterReports(rows, { to: '2026-11-30' }).length === 1 && filterReports(rows, { to: '2026-11-30' })[0].id === '2');
  check('q filter', filterReports(rows, { q: 'เครดิต' }).length === 1);
  const s = summarizeHosts(rows)[0];
  check('summary first/last', s.count === 2 && s.first_at === rows[1].created_at && s.last_at === rows[0].created_at);
  check('csv shows Thai time', reportsToCsv(rows).includes('2026-12-01 00:30:00'));
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
