#!/usr/bin/env node
/**
 * Add reported phone numbers to the live report database (SPAM_KV of spaminthai.com).
 *
 * Each number gets +1 report in its category, the same way a user report does
 * (functions/api/report.js). Existing reports are kept, never overwritten.
 *
 * Skips:
 *   - numbers that are not valid Thai phone numbers
 *   - official numbers (functions/api/_official.js): those are answered as official
 *   - numbers an admin removed after a dispute (numrm:<num> exists)
 *   - a whole file that was already imported (import:done:<file name> exists),
 *     so re-running the workflow never counts a report twice
 *
 * File format (data/imports/pending/*.json):
 *   { "source": "...", "collected": "YYYY-MM-DD",
 *     "entries": [ { "number": "0812345678", "category": "scam" }, ... ] }
 *
 * Usage:
 *   CLOUDFLARE_API_TOKEN=... node scripts/import-reported-numbers.mjs data/imports/pending/*.json
 *   node scripts/import-reported-numbers.mjs --dry-run data/imports/pending/*.json
 *
 * Env:
 *   CLOUDFLARE_API_TOKEN   token with Workers KV Storage Edit (not needed for --dry-run)
 *   CLOUDFLARE_ACCOUNT_ID  default 2fa3f2f325707bab89ef1c7452d3adb8
 *   KV_NAMESPACE_ID        default d1417790ca5841bebf80cbc25443e070 (spaminthai-spam-db, live)
 */

import { readFileSync } from 'fs';
import { basename, resolve } from 'path';
import { pathToFileURL } from 'url';
import { isValidThaiPhone, normalizeThaiNumber } from '../functions/api/carrier.js';
import { officialName } from '../functions/api/_official.js';

export const VALID_CATS = new Set(['scam', 'callcenter', 'ads', 'loan']);
export const doneKey = (file) => `import:done:${basename(file)}`;

export function parseImportFile(text, file = 'input.json') {
  const data = JSON.parse(text);
  if (!data || !Array.isArray(data.entries)) throw new Error(`${file}: "entries" must be an array`);
  const entries = [];
  const skipped = [];
  const seen = new Set();
  for (const e of data.entries) {
    const number = normalizeThaiNumber(e && e.number);
    const category = e && e.category;
    if (!VALID_CATS.has(category)) { skipped.push({ number, reason: 'bad_category' }); continue; }
    if (!isValidThaiPhone(number)) { skipped.push({ number, reason: 'invalid_number' }); continue; }
    if (officialName(number)) { skipped.push({ number, reason: 'official' }); continue; }
    if (seen.has(number)) { skipped.push({ number, reason: 'duplicate' }); continue; }
    seen.add(number);
    entries.push({ number, category });
  }
  return { source: String(data.source || 'manual'), entries, skipped };
}

// Same shape as a user report in functions/api/report.js
export function mergeReport(existingJson, category, nowIso) {
  let rec = {};
  if (existingJson) { try { rec = JSON.parse(existingJson) || {}; } catch { rec = {}; } }
  rec.reports = (rec.reports || 0) + 1;
  rec.categories = rec.categories || {};
  rec.categories[category] = (rec.categories[category] || 0) + 1;
  rec.lastReport = nowIso;
  return rec;
}

// kv: { get(key) -> string|null }. Returns the KV writes for one file, or null if already done.
export async function planFile(kv, file, parsed, nowIso) {
  if (await kv.get(doneKey(file))) return null;
  const writes = [];
  const removed = [];
  for (const { number, category } of parsed.entries) {
    if (await kv.get(`numrm:${number}`)) { removed.push(number); continue; }
    const rec = mergeReport(await kv.get(`num:${number}`), category, nowIso);
    writes.push({ key: `num:${number}`, value: JSON.stringify(rec) });
  }
  return { writes, removed };
}

function cloudflareKv({ accountId, namespaceId, token }) {
  const base = `https://api.cloudflare.com/client/v4/accounts/${accountId}/storage/kv/namespaces/${namespaceId}`;
  const auth = { Authorization: `Bearer ${token}` };
  return {
    async get(key) {
      const res = await fetch(`${base}/values/${encodeURIComponent(key)}`, { headers: auth });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`KV GET ${key}: HTTP ${res.status}`);
      return await res.text();
    },
    async bulkPut(entries) {
      for (let i = 0; i < entries.length; i += 1000) {
        const res = await fetch(`${base}/bulk`, {
          method: 'PUT',
          headers: { ...auth, 'Content-Type': 'application/json' },
          body: JSON.stringify(entries.slice(i, i + 1000)),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok || !body.success) throw new Error(`KV bulk put: HTTP ${res.status} ${JSON.stringify(body.errors || body)}`);
      }
    },
  };
}

async function main(argv) {
  const dryRun = argv.includes('--dry-run');
  const files = argv.filter((a) => !a.startsWith('--') && a.endsWith('.json'));
  if (!files.length) { console.log('No import files.'); return; }

  const token = (process.env.CLOUDFLARE_API_TOKEN || '').replace(/^Bearer\s+/i, '').trim();
  if (!token && !dryRun) throw new Error('Set CLOUDFLARE_API_TOKEN (Workers KV Storage Edit), or pass --dry-run.');
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID || '2fa3f2f325707bab89ef1c7452d3adb8';
  const namespaceId = process.env.KV_NAMESPACE_ID || 'd1417790ca5841bebf80cbc25443e070';
  const kv = token ? cloudflareKv({ accountId, namespaceId, token }) : { get: async () => null };
  const nowIso = new Date().toISOString();

  for (const file of files) {
    const parsed = parseImportFile(readFileSync(resolve(file), 'utf8'), file);
    for (const s of parsed.skipped) console.log(`  skip ${s.number || '(blank)'}: ${s.reason}`);
    const plan = await planFile(kv, file, parsed, nowIso);
    if (!plan) { console.log(`${basename(file)}: already imported, skipped`); continue; }
    for (const n of plan.removed) console.log(`  skip ${n}: removed by admin`);
    console.log(`${basename(file)}: ${plan.writes.length} numbers +1 report${dryRun ? ' (dry run, nothing written)' : ''}`);
    if (dryRun) continue;
    await kv.bulkPut([...plan.writes, { key: doneKey(file), value: JSON.stringify({ at: nowIso, count: plan.writes.length, source: parsed.source }) }]);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main(process.argv.slice(2)).catch((e) => { console.error(e.message || e); process.exit(1); });
}
