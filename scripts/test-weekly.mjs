#!/usr/bin/env node
/** Tests for the /weekly Top 20 page (no real KV). */
import { matchWeeklyPath, computeWeeklyStats, renderWeeklyPage, thaiShortDate } from '../functions/weekly/render-weekly-page.js';
import { buildSitemapXml } from '../functions/api/sitemap.js';
import { INDEX_TEMPLATE_PAGES } from '../functions/province/render-province-page.js';

const NOW = Date.parse('2026-12-09T05:00:00Z');
const store = new Map([
  ['num:0655084765', JSON.stringify({ reports: 14, categories: { scam: 10, callcenter: 4 }, lastReport: '2026-12-08T10:00:00Z' })],
  ['num:021234567', JSON.stringify({ reports: 3, categories: { callcenter: 3 }, lastReport: '2026-12-03T10:00:00Z' })],
  ['num:0812345678', JSON.stringify({ reports: 30, categories: { loan: 30 }, lastReport: '2026-11-20T00:00:00Z' })],
  ['num:0899999999', JSON.stringify({ reports: 4, categories: { safe: 4 }, lastReport: '2026-12-08T00:00:00Z' })],
]);
const env = { SPAM_KV: {
  async get(k) { return store.get(k) ?? null; },
  async put(k, v) { store.set(k, v); },
  async list({ prefix }) { return { keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; },
} };
let passed = 0, failed = 0;
const check = (l, c, d = '') => { if (c) { console.log('  ok  - ' + l); passed++; } else { console.error('  FAIL - ' + l + (d ? ' (' + d + ')' : '')); failed++; } };

check('match /weekly', matchWeeklyPath('/weekly')?.type === 'page');
check('redirect /top20', matchWeeklyPath('/top20')?.to === '/weekly');
check('other path null', matchWeeklyPath('/weeklyx') === null);
check('thai date', thaiShortDate(NOW) === '9 ธ.ค. 2569', thaiShortDate(NOW));

const s = await computeWeeklyStats(env, NOW);
check('only last-7-day risky numbers', s.top.map((t) => t.number).join(',') === '0655084765,021234567', JSON.stringify(s.top));
check('old number excluded', !s.top.some((t) => t.number === '0812345678'));
check('safe-only number excluded', !s.top.some((t) => t.number === '0899999999'));

const html = await (await renderWeeklyPage(env, NOW)).text();
check('title', html.includes('<title>เบอร์มิจฉาชีพสัปดาห์นี้ Top 20'));
check('links number page', html.includes('href="/check/0655084765"'));
check('user-report wording + dispute link', html.includes('รายงานจากผู้ใช้') && html.includes('href="/dispute"'));
check('ItemList + FAQ schema', html.includes('"ItemList"') && html.includes('"FAQPage"'));
check('Google Play, no APK', html.includes('play.google.com/store/apps/details?id=com.jarvis.callblocker') && !/\.apk|href="\/download/.test(html));
check('indexable when data (if INDEX_TEMPLATE_PAGES)', !html.includes('noindex') === INDEX_TEMPLATE_PAGES);
check('cached', store.has('seo:weekly:top'));

store.clear();
const empty = await (await renderWeeklyPage(env, NOW)).text();
check('empty -> noindex', empty.includes('noindex, follow'));
store.set('num:0655084765', JSON.stringify({ reports: 5, categories: { scam: 5 }, lastReport: '2026-12-08T10:00:00Z' }));
check('sitemap lists /weekly (if INDEX_TEMPLATE_PAGES)', (await buildSitemapXml(env)).includes('<loc>https://spaminthai.com/weekly</loc>') === INDEX_TEMPLATE_PAGES);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
