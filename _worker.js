// Cloudflare Worker entrypoint for spaminthai.com
// Manually routes /api/* to inline handlers, falls through to static assets.
// This exists because Workers Static Assets doesn't auto-route functions/api/*.js
// like Cloudflare Pages does. Once we migrate to a true Pages project we can
// delete this file and let Pages Functions handle routing directly.

import { onRequestGet as lookupHandler } from './functions/api/lookup.js';
import { handleReportPost } from './functions/api/report.js';
import {
  handleAdminTipsList,
  handleAdminTipGet,
  handleAdminTipPatch,
  handleAdminTipAckEmail,
  handleAdminEvidence,
} from './functions/api/admin-tips.js';
import { handleDisputePost } from './functions/api/dispute.js';
import {
  handleAdminDisputesList,
  handleAdminDisputeGet,
  handleAdminDisputePatch,
  handleAdminDisputeEvidence,
} from './functions/api/admin-disputes.js';
import { countNumbersInKv } from './functions/api/stats.js';
import { handleLatestVersion } from './functions/api/latest-version.js';
import { buildSiteConfig } from './functions/api/site-config.js';
import { handleEventPost, onRequestOptions as eventOptions } from './functions/api/event.js';
import {
  handleSignalsPost,
  handleAggregateTrigger,
  runAggregation,
  signalsOptions,
} from './functions/api/signals.js';
import { handleLiveStats } from './functions/api/admin-live.js';
import { handleSmsCheck, onRequestOptions as smsCheckOptions } from './functions/api/sms-check.js';
import { handleLinkCheck, onRequestOptions as linkCheckOptions } from './functions/api/linkcheck.js';
import { handleSmsReport } from './functions/api/sms-report.js';
import { handleSmsKeywords } from './functions/api/sms-keywords.js';
import { handleAdminSmsReportsList, handleAdminSmsReportPatch } from './functions/api/admin-sms-reports.js';
import { handleGamblingReport, handleAdminGamblingReports, handleAdminGamblingReportDelete } from './functions/api/gambling-report.js';
import { handleAdminNumberGet, handleAdminNumberRemove, handleAdminNumberRestore, handleAdminNumbersRemoved } from './functions/api/admin-numbers.js';
import { renderNumberPage } from './functions/check/render-number-page.js';
import {
  matchProvincePath,
  renderProvincePage,
  renderThailandIndex,
} from './functions/province/render-province-page.js';
import {
  matchPrefixPath,
  renderPrefixPage,
  renderPrefixIndex,
} from './functions/prefix/render-prefix-page.js';
import { handleSitemapGet, handleNumbersSitemapGet } from './functions/api/sitemap.js';
import { handleBlogLatest } from './functions/api/blog-posts.js';
import { handleFbLatest } from './functions/api/fb-latest.js';
import { renderSearchPage } from './functions/search/search-page.js';
import { matchMonthlyPath, renderMonthlyPage, renderMonthlyIndex } from './functions/monthly/render-monthly-page.js';
import { matchWeeklyPath, renderWeeklyPage } from './functions/weekly/render-weekly-page.js';
import { normalizePage } from './functions/site-chrome.js';
import {
  handleMarketingFeedGet,
  handleMarketingRssGet,
  handleMarketingRunPost,
} from './functions/api/marketing.js';
import {
  detectThreat,
  withSecurityHeaders,
  jsonSec,
  bodyTooLarge,
} from './functions/api/_security.js';
import {
  ANDROID_INSTALL_CHANGELOG,
  ANDROID_INSTALL_RELEASE_TAG,
  ANDROID_INSTALL_UPDATED_AT,
  ANDROID_INSTALL_URL,
  ANDROID_INSTALL_VERSION,
  ANDROID_INSTALL_VERSION_CODE,
  PLAY_PROTECT_BLOCKED_VERSIONS,
} from './functions/api/app-download.js';
import {
  onRequestGet as apkDownloadGet,
  onRequestHead as apkDownloadHead,
} from './functions/download/spaminthai-latest.apk.js';
import {
  onRequestGet as policeVcfGet,
  onRequestHead as policeVcfHead,
} from './functions/download/police.vcf.js';

const WEB_VERSION = '1.3.0';
const RELEASED_AT = '2026-07-21';

function json(obj, status = 200, cacheSec = 0) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': 'https://spaminthai.com',
      ...(cacheSec ? { 'Cache-Control': `public, max-age=${cacheSec}` } : {})
    }
  });
}

function handleVersion() {
  return new Response(JSON.stringify({
    name: 'SpamInThai Web',
    version: WEB_VERSION,
    released: RELEASED_AT,
    channel: 'weekly',
    changelog: 'https://spaminthai.com/changelog'
  }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': 'https://spaminthai.com',
      'Cache-Control': 'public, max-age=300'
    }
  });
}

function handleApp() {
  return new Response(JSON.stringify({
    name: 'SpamInThai',
    version: ANDROID_INSTALL_VERSION,
    versionCode: Number(ANDROID_INSTALL_VERSION_CODE),
    releaseTag: ANDROID_INSTALL_RELEASE_TAG,
    platform: 'android',
    downloadUrl: ANDROID_INSTALL_URL,
    releasePage: 'https://spaminthai.com/download',
    minSdk: 29,
    updatedAt: ANDROID_INSTALL_UPDATED_AT,
    changelog: ANDROID_INSTALL_CHANGELOG,
    playProtectBlockedVersions: [...PLAY_PROTECT_BLOCKED_VERSIONS],
    installNote:
      'ติดตั้งและอัปเดตแอปผ่าน Google Play เท่านั้น',
  }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': 'https://spaminthai.com',
      'Cache-Control': 'public, max-age=300'
    }
  });
}

function handleSiteConfig(env) {
  return new Response(JSON.stringify(buildSiteConfig(env)), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': 'https://spaminthai.com',
      'Cache-Control': 'public, max-age=300',
    },
  });
}

const STATS_CACHE_KEY = 'stats:numbers_in_db';
const STATS_CACHE_TTL = 10 * 60;

/** Reported-number count (bot health endpoint, KV fallback), cached 10 min in KV. */
async function getNumbersInDb(env) {
  try {
    const cached = await env.SPAM_KV.get(STATS_CACHE_KEY);
    if (cached != null && cached !== '') return Number(cached);
  } catch {
    /* recompute */
  }
  let numbersInDb = null;
  try {
    const r = await fetch('https://xn--42c7b1ab1c2gya5e.com/health');
    if (r.ok) {
      const d = await r.json();
      if (typeof d.numbers_in_db === 'number') numbersInDb = d.numbers_in_db;
    }
  } catch {
    // KV fallback below
  }
  if (numbersInDb == null) numbersInDb = await countNumbersInKv(env);
  if (typeof numbersInDb === 'number') {
    try {
      await env.SPAM_KV.put(STATS_CACHE_KEY, String(numbersInDb), { expirationTtl: STATS_CACHE_TTL });
    } catch {
      /* ignore */
    }
  }
  return numbersInDb;
}

async function handleStats(env) {
  return json({ status: 'ok', numbers_in_db: await getNumbersInDb(env) }, 200, 300);
}

/** Homepage: fill the "ร่วมกันรายงานแล้ว … เบอร์" counter server-side (no "…" flash, crawlers see it). */
async function serveHomeWithCount(request, env) {
  const res = await env.ASSETS.fetch(request);
  if (!res.ok || typeof HTMLRewriter === 'undefined' || !(res.headers.get('Content-Type') || '').includes('text/html')) return res;
  let count = null;
  try {
    count = await getNumbersInDb(env);
  } catch {
    /* keep placeholder */
  }
  if (typeof count !== 'number') return res;
  return new HTMLRewriter()
    .on('#reportCount', { element(el) { el.setInnerContent(count.toLocaleString('en-US')); } })
    .transform(res);
}

async function route(request, env, url, ctx) {
    const path = url.pathname;

    // API routes
    if (path === '/api/lookup') return lookupHandler({ request, env });
    if (path === '/api/version') return handleVersion();
    if (path === '/api/site-config') return handleSiteConfig(env);
    if (path === '/api/app') return handleApp();
    if (path === '/api/latest-version') return handleLatestVersion({ request, env });
    if (path === '/api/report' && request.method === 'POST') return handleReportPost({ request, env, ctx });
    if (path === '/api/event' && request.method === 'POST') return handleEventPost({ request, env });
    if (path === '/api/event' && request.method === 'OPTIONS') return eventOptions();
    // Passive Spam Signal Collection (v3.1.6) — hashed, opt-in call signals.
    if (path === '/api/v1/signals' && request.method === 'POST') return handleSignalsPost({ request, env });
    if (path === '/api/v1/signals' && request.method === 'OPTIONS') return signalsOptions();
    if (path === '/api/v1/aggregate' && request.method === 'POST') return handleAggregateTrigger({ request, env });
    if (path === '/admin/api/live-stats' && request.method === 'GET') return handleLiveStats({ request, env });
    // SMS blocking (v2.0.0, Path D)
    if (path === '/api/sms-check' && request.method === 'POST') return handleSmsCheck({ request, env });
    if (path === '/api/sms-check' && request.method === 'OPTIONS') return smsCheckOptions();
    // Online link check (app >= 3.1.1): Google Safe Browsing + own host lists
    if (path === '/api/linkcheck' && (request.method === 'POST' || request.method === 'GET')) return handleLinkCheck({ request, env });
    if (path === '/api/linkcheck' && request.method === 'OPTIONS') return linkCheckOptions();
    if (path === '/api/sms-report' && request.method === 'POST') return handleSmsReport({ request, env });
    if (path === '/api/sms-keywords' && request.method === 'GET') return handleSmsKeywords({ env });
    if (path === '/admin/api/sms-reports' && request.method === 'GET') return handleAdminSmsReportsList({ request, env });
    const adminSmsReport = path.match(/^\/admin\/api\/sms-reports\/([^/]+)$/);
    if (adminSmsReport && request.method === 'PATCH') {
      return handleAdminSmsReportPatch({ request, env, id: adminSmsReport[1] });
    }
    // Gambling-website reports from the app (v3.1.8) + admin list / CSV export for police filing
    if (path === '/api/gambling-report' && request.method === 'POST') return handleGamblingReport({ request, env });
    if (path === '/admin/api/gambling-reports' && request.method === 'GET') return handleAdminGamblingReports({ request, env });
    // POST (not DELETE): detectThreat() only allows GET/HEAD/POST/PATCH/OPTIONS site-wide.
    {
      const m = path.match(/^\/admin\/api\/gambling-reports\/([0-9A-Za-z]{10,40})\/delete$/);
      if (m && request.method === 'POST') return handleAdminGamblingReportDelete({ request, env, id: m[1] });
    }
    if (path === '/api/dispute' && request.method === 'POST') return handleDisputePost({ request, env });
    if (path === '/api/stats') return handleStats(env);

    if (path === '/api/admin/tips' && request.method === 'GET') {
      return handleAdminTipsList({ request, env });
    }
    const adminTipAck = path.match(/^\/api\/admin\/tips\/([^/]+)\/ack-email$/);
    if (adminTipAck && request.method === 'POST') {
      return handleAdminTipAckEmail({ request, env, tipId: adminTipAck[1] });
    }
    const adminTip = path.match(/^\/api\/admin\/tips\/([^/]+)$/);
    if (adminTip) {
      const tipId = adminTip[1];
      if (request.method === 'GET') return handleAdminTipGet({ request, env, tipId });
      if (request.method === 'PATCH') return handleAdminTipPatch({ request, env, tipId });
    }
    const adminEvidence = path.match(/^\/api\/admin\/evidence\/([^/]+)$/);
    if (adminEvidence && request.method === 'GET') {
      return handleAdminEvidence({ request, env, tipId: adminEvidence[1] });
    }

    if (path === '/api/admin/disputes' && request.method === 'GET') {
      return handleAdminDisputesList({ request, env });
    }
    const adminDispute = path.match(/^\/api\/admin\/disputes\/([^/]+)$/);
    if (adminDispute) {
      const id = adminDispute[1];
      if (request.method === 'GET') return handleAdminDisputeGet({ request, env, id });
      if (request.method === 'PATCH') return handleAdminDisputePatch({ request, env, id });
    }
    // Remove / restore a number in the report database (admin only).
    if (path === '/api/admin/numbers-removed' && request.method === 'GET') return handleAdminNumbersRemoved({ request, env });
    {
      const m = path.match(/^\/api\/admin\/numbers\/([^/]{6,20})(?:\/(remove|restore))?$/);
      if (m) {
        if (!m[2] && request.method === 'GET') return handleAdminNumberGet({ request, env, num: m[1] });
        if (m[2] === 'remove' && request.method === 'POST') return handleAdminNumberRemove({ request, env, num: m[1] });
        if (m[2] === 'restore' && request.method === 'POST') return handleAdminNumberRestore({ request, env, num: m[1] });
      }
    }
    const adminDisputeEvidence = path.match(/^\/api\/admin\/dispute-evidence\/([^/]+)$/);
    if (adminDisputeEvidence && request.method === 'GET') {
      return handleAdminDisputeEvidence({ request, env, id: adminDisputeEvidence[1] });
    }

    const checkNumber = path.match(/^\/check\/(\d{9,10})$/);
    if (checkNumber) return renderNumberPage(checkNumber[1], env);
    // Normalise /check/061-234-5678, /check/+66612345678, /check/66 61 234 5678 -> 301 /check/0612345678
    if (path.startsWith('/check/') && path.length > 7) {
      let raw = '';
      try { raw = decodeURIComponent(path.slice(7)); } catch { raw = path.slice(7); }
      let d = raw.replace(/\D/g, '');
      if (/^66\d{8,9}$/.test(d)) d = '0' + d.slice(2);
      if (/^0\d{8,9}$/.test(d) && d !== raw) {
        return Response.redirect(`${url.origin}/check/${d}${url.search}`, 301);
      }
    }

    if (path === '/download/spaminthai-latest.apk') {
      if (request.method === 'HEAD') return apkDownloadHead();
      if (request.method === 'GET') return apkDownloadGet();
    }
    if (path === '/download/police.vcf') {
      if (request.method === 'HEAD') return policeVcfHead();
      if (request.method === 'GET') return policeVcfGet();
    }

    if (path === '/api/blog/latest') return handleBlogLatest(request);
    if (path === '/api/fb/latest') return handleFbLatest(request, env, ctx);
    if (path === '/search') {
      // Header search: a phone number goes to its /check page, anything else to the site search results page.
      const q = (url.searchParams.get('q') || '').trim().slice(0, 80);
      let d = q.replace(/\D/g, '');
      if (/^66\d{8,9}$/.test(d)) d = '0' + d.slice(2);
      const looksNumeric = q !== '' && /^[\d\s+\-().]+$/.test(q);
      if (looksNumeric && /^0\d{8,9}$/.test(d)) return Response.redirect(`${url.origin}/check/${d}`, 302);
      return renderSearchPage(q);
    }
    if (path === '/sitemap.xml') return handleSitemapGet(env);
    if (path.startsWith('/sitemap-numbers')) {
      const res = await handleNumbersSitemapGet(env, path);
      if (res) return res;
    }
    if (path === '/feed.xml') return handleMarketingRssGet(env);
    if (path === '/api/marketing/feed') return handleMarketingFeedGet(env);
    if (path === '/api/marketing/run' && request.method === 'POST') {
      return handleMarketingRunPost(request, env);
    }

    // Short links -> Google Play listing (for social posts / bio links)
    if (path === '/app' || path === '/app/') {
      return Response.redirect('https://play.google.com/store/apps/details?id=com.jarvis.callblocker&referrer=utm_source%3Dshortlink%26utm_medium%3Dsocial', 301);
    }
    if (path === '/ig' || path === '/ig/') {
      return Response.redirect('https://play.google.com/store/apps/details?id=com.jarvis.callblocker&referrer=utm_source%3Dinstagram%26utm_medium%3Dsocial', 302);
    }

    // Province SEO pages: /thailand (index) and /<province> (77 provinces)
    // Mobile prefix SEO pages: /prefix (index) and /prefix/0xx (30 prefixes)
    if (request.method === 'GET' || request.method === 'HEAD') {
      const wk = matchWeeklyPath(path);
      if (wk?.type === 'page') return renderWeeklyPage(env);
      if (wk?.type === 'redirect') return Response.redirect(url.origin + wk.to, 301);
      const mon = matchMonthlyPath(path);
      if (mon?.type === 'index') return renderMonthlyIndex();
      if (mon?.type === 'month') return renderMonthlyPage(mon.ym, env);
      if (mon?.type === 'redirect') return Response.redirect(url.origin + mon.to, 301);
      const pre = matchPrefixPath(path);
      if (pre?.type === 'index') return renderPrefixIndex();
      if (pre?.type === 'prefix') return renderPrefixPage(pre.prefix, env);
      if (pre?.type === 'redirect') return Response.redirect(url.origin + pre.to, 301);

      const prov = matchProvincePath(path);
      if (prov?.type === 'index') return renderThailandIndex();
      if (prov?.type === 'province') return renderProvincePage(prov.slug, env);
      if (prov?.type === 'redirect') return Response.redirect(url.origin + prov.to, 301);
    }

    if ((path === '/' || path === '/index.html') && request.method === 'GET') {
      return serveHomeWithCount(request, env);
    }

    // Fall through to static assets for everything else
    return env.ASSETS.fetch(request);
}


export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    const threat = detectThreat(request, url);
    if (threat) {
      return jsonSec({ error: 'forbidden', reason: threat }, 403, request);
    }

    if (
      request.method === 'POST' &&
      url.pathname.startsWith('/api/') &&
      bodyTooLarge(request)
    ) {
      return jsonSec({ error: 'payload_too_large' }, 413, request);
    }

    let response = await route(request, env, url, ctx);
    response = normalizePage(response, url);
    return withSecurityHeaders(response);
  },

  // Hourly aggregation for Passive Spam Signal Collection (v3.1.6):
  // rebuild number_risk from call_signals and purge data past retention.
  async scheduled(event, env, ctx) {
    ctx.waitUntil(runAggregation(env));
  },
};
