// Unit tests for removing / restoring a number (admin). Run with: npm test
import {
  handleAdminNumberGet,
  handleAdminNumberRemove,
  handleAdminNumberRestore,
  handleAdminNumbersRemoved,
  REMOVED_LOG_KEY,
} from '../functions/api/admin-numbers.js';
import { DISPUTE_INDEX_KEY } from '../functions/api/dispute-utils.js';

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  ok  - ${name}`); }
  else { failed++; console.error(`FAIL  - ${name}${detail ? '  (' + detail + ')' : ''}`); }
}

class MockKV {
  constructor() { this.store = new Map(); }
  async get(k) { return this.store.has(k) ? this.store.get(k) : null; }
  async put(k, v, opts) {
    if (opts && opts.expirationTtl != null && opts.expirationTtl < 60) throw new Error('ttl<60');
    this.store.set(k, String(v));
  }
  async delete(k) { this.store.delete(k); }
}
const ADMIN = 'admin-pw';
function req({ adminKey = ADMIN, body, ip = '198.51.100.7', method = 'POST' } = {}) {
  const h = { 'CF-Connecting-IP': ip, 'X-Admin-Key': adminKey };
  return { url: 'https://spaminthai.com/api/admin/numbers/x', method, headers: { get: (k) => (h[k] == null ? null : h[k]) }, json: async () => body };
}
function newEnv() {
  const env = { SPAM_KV: new MockKV(), TIP_ADMIN_PASSWORD: ADMIN };
  return env;
}
const NUM = '0811111111';
const rec = { reports: 3, categories: { scam: 2, loan_shark: 1 }, lastReport: '2026-11-20T10:00:00.000Z' };

// --- auth + validation ---
{
  const env = newEnv();
  await env.SPAM_KV.put(`num:${NUM}`, JSON.stringify(rec));
  check('remove without admin key -> 401', (await handleAdminNumberRemove({ request: req({ adminKey: null }), env, num: NUM })).status === 401);
  check('remove with wrong key -> 401', (await handleAdminNumberRemove({ request: req({ adminKey: 'nope', ip: '198.51.100.8' }), env, num: NUM })).status === 401);
  check('record untouched after refused removes', Boolean(await env.SPAM_KV.get(`num:${NUM}`)));
  check('invalid number -> 400', (await handleAdminNumberRemove({ request: req({ body: {} }), env, num: '12345' })).status === 400);
  check('get without key -> 401', (await handleAdminNumberGet({ request: req({ adminKey: null, method: 'GET', ip: '198.51.100.9' }), env, num: NUM })).status === 401);
}

// --- get / remove / restore ---
{
  const env = newEnv();
  await env.SPAM_KV.put(`num:${NUM}`, JSON.stringify(rec));
  await env.SPAM_KV.put(`loanapp:phone:${NUM}`, JSON.stringify({ name: 'x', reports: 1 }));

  const g = await (await handleAdminNumberGet({ request: req({ method: 'GET' }), env, num: '081-111-1111' })).json();
  check('get normalises dashes and reports counts', g.num === NUM && g.inSystem === true && g.record.reports === 3 && g.loanapp.reports === 1, JSON.stringify(g));
  const g66 = await (await handleAdminNumberGet({ request: req({ method: 'GET' }), env, num: '66811111111' })).json();
  check('get accepts 66 prefix', g66.num === NUM);

  const r = await handleAdminNumberRemove({ request: req({ body: { note: 'กดผิด' } }), env, num: NUM });
  const out = await r.json();
  check('remove -> 200 removed', r.status === 200 && out.removed === true && out.reports === 3, JSON.stringify(out));
  check('num: record deleted', (await env.SPAM_KV.get(`num:${NUM}`)) === null);
  check('loanapp:phone: record deleted', (await env.SPAM_KV.get(`loanapp:phone:${NUM}`)) === null);
  const snap = JSON.parse(await env.SPAM_KV.get(`numrm:${NUM}`));
  check('snapshot keeps both records + note', snap.prev_num.reports === 3 && snap.prev_loanapp.name === 'x' && snap.note === 'กดผิด');
  const log = JSON.parse(await env.SPAM_KV.get(REMOVED_LOG_KEY));
  check('removal logged', log.length === 1 && log[0].num === NUM && log[0].reports === 3);
  const g2 = await (await handleAdminNumberGet({ request: req({ method: 'GET' }), env, num: NUM })).json();
  check('get after remove: not in system, shows removed', g2.inSystem === false && g2.removed && g2.removed.note === 'กดผิด');

  const again = await (await handleAdminNumberRemove({ request: req({ body: {} }), env, num: NUM })).json();
  check('second remove -> ok, alreadyClean', again.ok === true && again.alreadyClean === true);
  check('snapshot not overwritten by empty remove', JSON.parse(await env.SPAM_KV.get(`numrm:${NUM}`)).prev_num.reports === 3);

  // someone reports again after removal, then admin restores -> counts merge
  await env.SPAM_KV.put(`num:${NUM}`, JSON.stringify({ reports: 1, categories: { scam: 1 }, lastReport: '2026-12-03T05:00:00.000Z' }));
  const rs = await handleAdminNumberRestore({ request: req({ body: {} }), env, num: NUM });
  check('restore -> 200', rs.status === 200);
  const merged = JSON.parse(await env.SPAM_KV.get(`num:${NUM}`));
  check('restore merges new reports', merged.reports === 4 && merged.categories.scam === 3 && merged.lastReport === '2026-12-03T05:00:00.000Z', JSON.stringify(merged));
  check('loanapp restored', JSON.parse(await env.SPAM_KV.get(`loanapp:phone:${NUM}`)).name === 'x');
  check('removed from log after restore', JSON.parse(await env.SPAM_KV.get(REMOVED_LOG_KEY)).length === 0);
  check('restore twice -> 404', (await handleAdminNumberRestore({ request: req({ body: {} }), env, num: NUM })).status === 404);
}

// --- remove from a dispute closes the dispute ---
{
  const env = newEnv();
  const id = '01KDISPUTE0000000000000001';
  await env.SPAM_KV.put(`num:${NUM}`, JSON.stringify(rec));
  await env.SPAM_KV.put(`dispute:phone:${id}`, JSON.stringify({ id, num: NUM, status: 'pending' }));
  await env.SPAM_KV.put(DISPUTE_INDEX_KEY, JSON.stringify([{ id, num: NUM, status: 'pending' }]));
  const out = await (await handleAdminNumberRemove({ request: req({ body: { disputeId: id } }), env, num: NUM })).json();
  check('remove with dispute -> disputeUpdated', out.removed === true && out.disputeUpdated === true);
  const d = JSON.parse(await env.SPAM_KV.get(`dispute:phone:${id}`));
  check('dispute approved + flagged removed', d.status === 'approved' && d.number_removed === true && d.adminNote);
  const idx = JSON.parse(await env.SPAM_KV.get(DISPUTE_INDEX_KEY));
  check('dispute index updated', idx[0].status === 'approved' && idx[0].numberRemoved === true);

  // dispute for a different number must not be touched
  const id2 = '01KDISPUTE0000000000000002';
  await env.SPAM_KV.put(`dispute:phone:${id2}`, JSON.stringify({ id: id2, num: '0822222222', status: 'pending' }));
  await env.SPAM_KV.put('num:0899999999', JSON.stringify(rec));
  const o2 = await (await handleAdminNumberRemove({ request: req({ body: { disputeId: id2 } }), env, num: '0899999999' })).json();
  check('mismatched dispute not updated', o2.disputeUpdated === false && JSON.parse(await env.SPAM_KV.get(`dispute:phone:${id2}`)).status === 'pending');

  // number already clean but dispute still closes in one tap
  const id3 = '01KDISPUTE0000000000000003';
  await env.SPAM_KV.put(`dispute:phone:${id3}`, JSON.stringify({ id: id3, num: '0833333333', status: 'pending' }));
  const o3 = await (await handleAdminNumberRemove({ request: req({ body: { disputeId: id3 } }), env, num: '0833333333' })).json();
  check('clean number + dispute -> dispute closed', o3.alreadyClean === true && o3.disputeUpdated === true);

  // restoring a number removed from a dispute clears the dispute's removed flag
  await handleAdminNumberRestore({ request: req({ body: {} }), env, num: NUM });
  check('restore clears dispute removed flag', JSON.parse(await env.SPAM_KV.get(`dispute:phone:${id}`)).number_removed === false
    && JSON.parse(await env.SPAM_KV.get(DISPUTE_INDEX_KEY))[0].numberRemoved === false);
  check('restored number back in system', JSON.parse(await env.SPAM_KV.get(`num:${NUM}`)).reports === 3);

  const list = await (await handleAdminNumbersRemoved({ request: req({ method: 'GET' }), env })).json();
  check('removed list newest first (restored one dropped)', list.removed.length === 1 && list.removed[0].num === '0899999999');
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
