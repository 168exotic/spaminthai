// Admin: remove a phone number from the report database (and restore it).
//
//   GET  /api/admin/numbers/<num>          -> what the system holds for the number
//   POST /api/admin/numbers/<num>/remove   -> { note?, disputeId? } remove it
//   POST /api/admin/numbers/<num>/restore  -> put the saved records back
//   GET  /api/admin/numbers-removed        -> recent removals (for the admin page)
//
// Why: an owner sometimes reports their own number by mistake and then files a
// dispute. "Remove" deletes the records every public surface reads — /check page,
// /api/lookup (used by the app), province / prefix / monthly pages, stats, sitemap:
//   num:<num>             community report counter
//   loanapp:phone:<num>   loan-app entity record (if any)
// A snapshot of both is kept in numrm:<num> (no expiry) so a mistaken removal can be
// undone. Passive call signals (D1, hashed) are not touched — they are aggregate
// behaviour from many installs, not reports.
//
// Auth: same admin password as every other admin page (TIP_ADMIN_PASSWORD, with the
// brute-force lockout in guardAdmin) — only the owner holds it.

import { isAdmin, json } from './tip-utils.js';
import { guardAdmin } from './_security.js';
import { isValidThaiPhone, normalizeThaiNumber } from './carrier.js';
import { disputeKey, updateDisputeIndex } from './dispute-utils.js';

export const REMOVED_LOG_KEY = 'numrm:log';
const REMOVED_LOG_MAX = 500;
export const removedKey = (num) => `numrm:${num}`;
const numKey = (num) => `num:${num}`;
const loanKey = (num) => `loanapp:phone:${num}`;

function parseNum(raw) {
  let s = '';
  try { s = decodeURIComponent(String(raw || '')); } catch { s = String(raw || ''); }
  const num = normalizeThaiNumber(s);
  return isValidThaiPhone(num) ? num : null;
}

async function getJson(env, key) {
  const raw = await env.SPAM_KV.get(key);
  if (raw == null) return null;
  try { return JSON.parse(raw); } catch { return { raw }; }
}

async function readLog(env) {
  const v = await getJson(env, REMOVED_LOG_KEY);
  return Array.isArray(v) ? v : [];
}

async function writeLog(env, list) {
  await env.SPAM_KV.put(REMOVED_LOG_KEY, JSON.stringify(list.slice(0, REMOVED_LOG_MAX)));
}

function summary(rec) {
  if (!rec) return null;
  return {
    reports: rec.reports || 0,
    lastReport: rec.lastReport || null,
    categories: rec.categories || {},
    disputed_status: rec.disputed_status || null,
  };
}

export async function handleAdminNumberGet({ request, env, num: rawNum }) {
  const denied = await guardAdmin(request, env, isAdmin, json);
  if (denied) return denied;
  const num = parseNum(rawNum);
  if (!num) return json({ error: 'invalid_number' }, 400);

  const [rec, loan, removed] = await Promise.all([
    getJson(env, numKey(num)),
    getJson(env, loanKey(num)),
    getJson(env, removedKey(num)),
  ]);
  return json(
    {
      num,
      inSystem: Boolean(rec || loan),
      record: summary(rec),
      loanapp: loan ? { name: loan.name || null, reports: loan.reports || 0 } : null,
      removed: removed && !removed.restored_at
        ? { removed_at: removed.removed_at, note: removed.note || '', dispute_id: removed.dispute_id || null }
        : null,
    },
    200,
    { 'Cache-Control': 'no-store' },
  );
}

async function markDisputeRemoved(env, disputeId, num, note) {
  if (!disputeId || !/^[0-9A-Za-z]{10,40}$/.test(disputeId)) return false;
  const key = disputeKey(disputeId);
  const d = await getJson(env, key);
  if (!d || d.num !== num) return false;
  d.status = 'approved';
  d.reviewedAt = new Date().toISOString();
  d.adminNote = (note || 'ลบเบอร์ออกจากระบบแล้ว').slice(0, 500);
  d.number_removed = true;
  await env.SPAM_KV.put(key, JSON.stringify(d), { expirationTtl: 60 * 60 * 24 * 365 });
  await updateDisputeIndex(env, disputeId, { status: 'approved', numberRemoved: true });
  return true;
}

export async function handleAdminNumberRemove({ request, env, num: rawNum }) {
  const denied = await guardAdmin(request, env, isAdmin, json);
  if (denied) return denied;
  const num = parseNum(rawNum);
  if (!num) return json({ error: 'invalid_number' }, 400);

  let body = {};
  try { body = (await request.json()) || {}; } catch { body = {}; }
  const note = String(body.note || '').trim().slice(0, 300);
  const disputeId = String(body.disputeId || '').trim();

  const [rec, loan] = await Promise.all([getJson(env, numKey(num)), getJson(env, loanKey(num))]);
  const disputeUpdated = await markDisputeRemoved(env, disputeId, num, note);

  if (!rec && !loan) {
    // Nothing left to delete (already removed, or never reported) — still OK for the
    // admin flow, so the dispute can be closed in one tap.
    return json({ ok: true, num, removed: false, alreadyClean: true, disputeUpdated });
  }

  const now = new Date().toISOString();
  const snapshot = {
    num,
    removed_at: now,
    note,
    dispute_id: disputeUpdated ? disputeId : null,
    prev_num: rec,
    prev_loanapp: loan,
  };
  // Snapshot first, then delete — a failure in between never loses data.
  await env.SPAM_KV.put(removedKey(num), JSON.stringify(snapshot));
  await Promise.all([
    rec ? env.SPAM_KV.delete(numKey(num)) : null,
    loan ? env.SPAM_KV.delete(loanKey(num)) : null,
  ]);

  const log = (await readLog(env)).filter((e) => e.num !== num);
  log.unshift({ num, removed_at: now, reports: rec?.reports || 0, note, dispute_id: snapshot.dispute_id });
  await writeLog(env, log);

  return json({ ok: true, num, removed: true, reports: rec?.reports || 0, disputeUpdated }, 200, {
    'Cache-Control': 'no-store',
  });
}

export async function handleAdminNumberRestore({ request, env, num: rawNum }) {
  const denied = await guardAdmin(request, env, isAdmin, json);
  if (denied) return denied;
  const num = parseNum(rawNum);
  if (!num) return json({ error: 'invalid_number' }, 400);

  const snap = await getJson(env, removedKey(num));
  if (!snap || snap.restored_at) return json({ error: 'nothing_to_restore' }, 404);

  // Merge with anything reported since the removal so no new report is lost.
  if (snap.prev_num) {
    const cur = await getJson(env, numKey(num));
    const merged = { ...snap.prev_num };
    if (cur) {
      merged.reports = (snap.prev_num.reports || 0) + (cur.reports || 0);
      merged.categories = { ...(snap.prev_num.categories || {}) };
      for (const [k, v] of Object.entries(cur.categories || {})) merged.categories[k] = (merged.categories[k] || 0) + v;
      if (cur.lastReport && (!merged.lastReport || cur.lastReport > merged.lastReport)) merged.lastReport = cur.lastReport;
    }
    await env.SPAM_KV.put(numKey(num), JSON.stringify(merged));
  }
  if (snap.prev_loanapp && !(await env.SPAM_KV.get(loanKey(num)))) {
    await env.SPAM_KV.put(loanKey(num), JSON.stringify(snap.prev_loanapp));
  }

  if (snap.dispute_id) {
    const dk = disputeKey(snap.dispute_id);
    const d = await getJson(env, dk);
    if (d && d.number_removed) {
      d.number_removed = false;
      await env.SPAM_KV.put(dk, JSON.stringify(d), { expirationTtl: 60 * 60 * 24 * 365 });
      await updateDisputeIndex(env, snap.dispute_id, { numberRemoved: false });
    }
  }

  snap.restored_at = new Date().toISOString();
  await env.SPAM_KV.put(removedKey(num), JSON.stringify(snap));
  await writeLog(env, (await readLog(env)).filter((e) => e.num !== num));

  return json({ ok: true, num, restored: true }, 200, { 'Cache-Control': 'no-store' });
}

export async function handleAdminNumbersRemoved({ request, env }) {
  const denied = await guardAdmin(request, env, isAdmin, json);
  if (denied) return denied;
  return json({ removed: (await readLog(env)).slice(0, 100) }, 200, { 'Cache-Control': 'no-store' });
}
