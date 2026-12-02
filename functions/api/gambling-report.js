// Gambling-website reports from the Android app (v3.1.8).
//
//   POST /api/gambling-report            (app, X-App-Key)   -> { ok, id }
//   GET  /admin/api/gambling-reports     (admin, X-Admin-Key) -> list / CSV export
//   POST /admin/api/gambling-reports/<id>/delete (admin)   -> remove one report
//
// Purpose: users report online-gambling websites they were sent or saw advertised.
// Every report is kept so the owner can pull the full list (CSV / print) and hand it
// to the police (บช.สอท. / thaipoliceonline.go.th). Nothing here is published on the
// public site.
//
// Storage (two copies of every report):
//   SPAM_KV  gamble:report:<ULID>      full record, no expiry
//   SPAM_KV  gamble:reports:index      most-recent-first list for the admin page
//   SPAM_KV  gamble:host:<host>        per-website counter (count, first/last seen)
//   EVIDENCE_R2 gambling-reports/<YYYY>/<MM>/<ULID>.json   backup copy
//
// PDPA: no reporter identity is stored — only a salted hash of the IP and of the
// random per-install device id (used for rate limiting / duplicate detection).

import { isAdmin, json } from './tip-utils.js';
import { checkRateLimit, clientIp, ipHash, guardAdmin } from './_security.js';
import { ulid } from './dispute-utils.js';
import { normalizeUrl } from './linkcheck.js';

export const GAMBLE_INDEX_KEY = 'gamble:reports:index';
export const GAMBLE_INDEX_MAX = 5000;
export const DETAIL_MAX = 500;
export const CHANNELS = ['sms', 'line', 'facebook', 'tiktok', 'call', 'website', 'other'];
const CHANNEL_LABEL = {
  sms: 'SMS',
  line: 'LINE',
  facebook: 'Facebook',
  tiktok: 'TikTok',
  call: 'โทรศัพท์',
  website: 'เว็บไซต์/โฆษณา',
  other: 'อื่น ๆ',
};

const DEVICE_RL = { max: 10, windowSec: 3600 };
const IP_RL = { max: 30, windowSec: 3600, bucket: 'hour' };

export const gambleReportKey = (id) => `gamble:report:${id}`;
export const gambleHostKey = (host) => `gamble:host:${host}`;
export const gambleBackupKey = (id, iso) => `gambling-reports/${iso.slice(0, 4)}/${iso.slice(5, 7)}/${id}.json`;

function indexEntry(r) {
  return {
    id: r.id,
    url: r.url,
    host: r.host,
    channel: r.channel,
    detail: r.detail,
    app_version: r.app_version,
    created_at: r.created_at,
  };
}

async function readIndex(env) {
  try {
    const raw = await env.SPAM_KV.get(GAMBLE_INDEX_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export async function handleGamblingReport({ request, env }) {
  const key = request.headers.get('X-App-Key');
  if (!env.APP_REPORT_KEY || !key || key !== env.APP_REPORT_KEY) {
    return json({ error: 'unauthorized' }, 401);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'bad_json' }, 400);
  }
  if (!body || typeof body !== 'object') return json({ error: 'bad_json' }, 400);

  const norm = normalizeUrl(String(body.url || ''));
  if (!norm) return json({ error: 'invalid_url' }, 400);

  const deviceId = String(body.deviceId || '').slice(0, 64);
  if (!deviceId) return json({ error: 'missing_deviceId' }, 400);

  const ip = clientIp(request);
  const deviceHash = await ipHash(deviceId, 'gamble-device');
  const rlKey = `rl:gamble:${deviceHash}`;
  const count = parseInt((await env.SPAM_KV.get(rlKey)) || '0', 10);
  if (count >= DEVICE_RL.max) {
    return json({ error: 'rate_limited' }, 429, { 'Retry-After': String(DEVICE_RL.windowSec) });
  }
  const rl = await checkRateLimit(env, 'gamble-report', ip, IP_RL);
  if (!rl.allowed) {
    return json({ error: 'rate_limited' }, 429, { 'Retry-After': String(rl.retryAfter || 3600) });
  }
  await env.SPAM_KV.put(rlKey, String(count + 1), { expirationTtl: DEVICE_RL.windowSec });

  const channel = CHANNELS.includes(String(body.channel || '').toLowerCase())
    ? String(body.channel).toLowerCase()
    : 'other';
  const createdAt = new Date().toISOString();
  const id = ulid();
  const record = {
    id,
    url: norm.url.slice(0, 2048),
    host: norm.host,
    channel,
    detail: String(body.detail || '').trim().slice(0, DETAIL_MAX),
    source: 'app',
    app_version: String(body.appVersion || '').slice(0, 16) || null,
    status: 'new',
    created_at: createdAt,
    ip_hash: await ipHash(ip, 'gamble-report'),
    device_hash: deviceHash,
  };
  const payload = JSON.stringify(record);

  // 1) primary copy (no TTL — kept until the owner removes it)
  await env.SPAM_KV.put(gambleReportKey(id), payload);

  // 2) backup copy in R2 — a failure here must not lose the report
  let backedUp = false;
  if (env.EVIDENCE_R2) {
    try {
      await env.EVIDENCE_R2.put(gambleBackupKey(id, createdAt), payload, {
        httpMetadata: { contentType: 'application/json; charset=utf-8' },
      });
      backedUp = true;
    } catch {
      backedUp = false;
    }
  }

  // 3) admin index + per-website counter
  const index = await readIndex(env);
  index.unshift(indexEntry(record));
  await env.SPAM_KV.put(GAMBLE_INDEX_KEY, JSON.stringify(index.slice(0, GAMBLE_INDEX_MAX)));

  let hostRec = null;
  try {
    const raw = await env.SPAM_KV.get(gambleHostKey(record.host));
    hostRec = raw ? JSON.parse(raw) : null;
  } catch {
    hostRec = null;
  }
  const nextHost = {
    host: record.host,
    count: (hostRec?.count || 0) + 1,
    first_at: hostRec?.first_at || createdAt,
    last_at: createdAt,
  };
  await env.SPAM_KV.put(gambleHostKey(record.host), JSON.stringify(nextHost));

  return json({ ok: true, id, backup: backedUp, hostReports: nextHost.count });
}

// --- admin ------------------------------------------------------------------

/** Rebuild the index from the per-report keys (self-heal if the index was lost). */
export async function rebuildGambleIndex(env) {
  const out = [];
  let cursor;
  do {
    const page = await env.SPAM_KV.list({ prefix: 'gamble:report:', cursor, limit: 1000 });
    for (const k of page.keys) {
      const raw = await env.SPAM_KV.get(k.name);
      if (!raw) continue;
      try {
        out.push(indexEntry(JSON.parse(raw)));
      } catch {
        // skip corrupt record
      }
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  out.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  await env.SPAM_KV.put(GAMBLE_INDEX_KEY, JSON.stringify(out.slice(0, GAMBLE_INDEX_MAX)));
  return out;
}

export function filterReports(reports, { host = '', from = '', to = '', q = '' } = {}) {
  const h = host.trim().toLowerCase().replace(/^www\./, '');
  const needle = q.trim().toLowerCase();
  // from/to are YYYY-MM-DD in Thai time (UTC+7)
  const fromMs = /^\d{4}-\d{2}-\d{2}$/.test(from) ? Date.parse(`${from}T00:00:00+07:00`) : null;
  const toMs = /^\d{4}-\d{2}-\d{2}$/.test(to) ? Date.parse(`${to}T23:59:59.999+07:00`) : null;
  return reports.filter((r) => {
    if (h && r.host !== h) return false;
    const t = Date.parse(r.created_at);
    if (fromMs != null && !(t >= fromMs)) return false;
    if (toMs != null && !(t <= toMs)) return false;
    if (needle && !`${r.url} ${r.detail || ''}`.toLowerCase().includes(needle)) return false;
    return true;
  });
}

export function summarizeHosts(reports) {
  const map = new Map();
  for (const r of reports) {
    const cur = map.get(r.host) || { host: r.host, count: 0, first_at: r.created_at, last_at: r.created_at };
    cur.count += 1;
    if (r.created_at < cur.first_at) cur.first_at = r.created_at;
    if (r.created_at > cur.last_at) cur.last_at = r.created_at;
    map.set(r.host, cur);
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.host.localeCompare(b.host));
}

function thaiTime(iso) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  // fixed UTC+7, no DST in Thailand
  return new Date(t + 7 * 3600 * 1000).toISOString().replace('T', ' ').slice(0, 19);
}

function csvCell(v) {
  let s = String(v == null ? '' : v);
  // neutralise spreadsheet formulas in user-supplied text
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export function reportsToCsv(reports) {
  const head = ['ลำดับ', 'รหัสรายงาน', 'วันเวลาที่แจ้ง (เวลาไทย)', 'เว็บไซต์ (โดเมน)', 'ลิงก์เต็ม', 'ช่องทางที่พบ', 'รายละเอียดจากผู้แจ้ง', 'เวอร์ชันแอป'];
  const rows = reports.map((r, i) => [
    i + 1,
    r.id,
    thaiTime(r.created_at),
    r.host,
    r.url,
    CHANNEL_LABEL[r.channel] || r.channel || '',
    r.detail || '',
    r.app_version || '',
  ]);
  // BOM so Excel opens Thai text correctly
  return '﻿' + [head, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export async function handleAdminGamblingReports({ request, env }) {
  const denied = await guardAdmin(request, env, isAdmin, json);
  if (denied) return denied;

  const sp = new URL(request.url).searchParams;
  let reports = sp.get('rebuild') === '1' ? await rebuildGambleIndex(env) : await readIndex(env);
  const total = reports.length;
  reports = filterReports(reports, {
    host: sp.get('host') || '',
    from: sp.get('from') || '',
    to: sp.get('to') || '',
    q: sp.get('q') || '',
  });

  if (sp.get('format') === 'csv') {
    const stamp = thaiTime(new Date().toISOString()).slice(0, 10);
    return new Response(reportsToCsv(reports), {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="spaminthai-gambling-reports-${stamp}.csv"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  return json(
    { total, matched: reports.length, hosts: summarizeHosts(reports), reports, backup: Boolean(env.EVIDENCE_R2) },
    200,
    { 'Cache-Control': 'no-store' },
  );
}

export const GAMBLE_DELETIONS_KEY = 'gamble:deletions';
const DELETIONS_MAX = 1000;
const ID_RE = /^[0-9A-Za-z]{10,40}$/;

/**
 * POST /admin/api/gambling-reports/<id>/delete — remove one report (e.g. a test entry).
 * Removes the KV record, its R2 backup, its index entry and one count from the per-site
 * counter. A short audit line (id, host, time) is kept in gamble:deletions so the
 * owner can see later that a report was removed; the report content itself is gone.
 */
export async function handleAdminGamblingReportDelete({ request, env, id }) {
  const denied = await guardAdmin(request, env, isAdmin, json);
  if (denied) return denied;
  if (!ID_RE.test(String(id || ''))) return json({ error: 'bad_id' }, 400);

  let record = null;
  try {
    const raw = await env.SPAM_KV.get(gambleReportKey(id));
    record = raw ? JSON.parse(raw) : null;
  } catch {
    record = null;
  }
  const index = await readIndex(env);
  const inIndex = index.find((r) => r.id === id) || null;
  if (!record && !inIndex) return json({ error: 'not_found' }, 404);

  const host = record?.host || inIndex?.host || '';
  const createdAt = record?.created_at || inIndex?.created_at || '';

  await env.SPAM_KV.delete(gambleReportKey(id));

  let backupDeleted = false;
  if (env.EVIDENCE_R2 && createdAt) {
    try {
      await env.EVIDENCE_R2.delete(gambleBackupKey(id, createdAt));
      backupDeleted = true;
    } catch {
      backupDeleted = false;
    }
  }

  if (inIndex) {
    await env.SPAM_KV.put(GAMBLE_INDEX_KEY, JSON.stringify(index.filter((r) => r.id !== id)));
  }

  if (host) {
    try {
      const raw = await env.SPAM_KV.get(gambleHostKey(host));
      const h = raw ? JSON.parse(raw) : null;
      if (h) {
        const count = (h.count || 0) - 1;
        if (count <= 0) await env.SPAM_KV.delete(gambleHostKey(host));
        else await env.SPAM_KV.put(gambleHostKey(host), JSON.stringify({ ...h, count }));
      }
    } catch {
      // counter is advisory; the admin summary is computed from the index
    }
  }

  try {
    const raw = await env.SPAM_KV.get(GAMBLE_DELETIONS_KEY);
    const log = raw ? JSON.parse(raw) : [];
    const list = Array.isArray(log) ? log : [];
    list.unshift({ id, host, created_at: createdAt || null, deleted_at: new Date().toISOString() });
    await env.SPAM_KV.put(GAMBLE_DELETIONS_KEY, JSON.stringify(list.slice(0, DELETIONS_MAX)));
  } catch {
    // audit log is best-effort
  }

  return json({ ok: true, id, backupDeleted }, 200, { 'Cache-Control': 'no-store' });
}

export async function onRequestPost(ctx) {
  return handleGamblingReport(ctx);
}
