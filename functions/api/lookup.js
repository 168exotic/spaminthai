// /api/lookup?q=<value>&type=<auto|phone|pkg|domain|line>
// Binding: SPAM_KV -> KV namespace (wrangler.jsonc)

import { assess } from './risk-assess.js';
import { officialAdvice, officialKind, officialName } from './_official.js';
import { identifyNumberNetwork, isValidThaiPhone, normalizeThaiNumber } from './carrier.js';
import { lookupSignalRisk, thaiLocalToE164 } from './signals.js';
import {
  checkRateLimit,
  clientIp,
  corsOrigin,
  RATE_LIMITS,
  securityHeaders,
} from './_security.js';

function json(data, status = 200, request = null, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': request ? corsOrigin(request) : '*',
      ...securityHeaders(),
      ...extra,
    },
  });
}

function normalizePhone(v) {
  return normalizeThaiNumber(v);
}

// เดา entity type อัตโนมัติ
function detectType(q) {
  const v = q.trim();
  if (/^(\+?66|0)\d{8,9}$/.test(v.replace(/[\s\-()]/g, ''))) return 'phone';
  if (/^@/.test(v)) return 'line';
  if (/^[a-z][a-z0-9_]*(\.[a-z0-9_]+){2,}$/i.test(v) && /^(com|net|org|io|app|th|cn)\./i.test(v)) return 'pkg';
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(v)) return 'domain';
  return 'unknown';
}

export async function onRequestGet({ request, env }) {
  const ip = clientIp(request);
  const rl = await checkRateLimit(env, 'lookup', ip, RATE_LIMITS.lookup);
  if (!rl.allowed) {
    return json({ ok: false, error: 'rate_limited' }, 429, request, {
      'Retry-After': String(rl.retryAfter || 60),
    });
  }

  const url = new URL(request.url);
  const q = (url.searchParams.get('q') || url.searchParams.get('number') || '').trim();
  if (!q) return json({ ok: false, error: 'missing q' }, 400, request);
  if (q.length > 200) return json({ ok: false, error: 'query_too_long' }, 400, request);

  let type = url.searchParams.get('type') || 'auto';

  // เบอร์ทางการ (หน่วยงานรัฐ ธนาคาร ขนส่ง) ตอบก่อนดูรายงาน รวมเบอร์สั้นอย่าง 1333 ที่ไม่ผ่าน isValidThaiPhone
  if (type === 'auto' || type === 'phone') {
    const compact = q.replace(/[\s\-()]/g, '');
    if (/^\+?\d{3,12}$/.test(compact)) {
      // +66 2 xxx xxxx (เบอร์บ้าน) ยาว 10 หลักหลังตัด + ซึ่ง normalizeThaiNumber ไม่แปลง
      const digits = normalizePhone(compact.replace(/^\+66/, '0'));
      const name = officialName(digits);
      if (name) {
        return json({
          ok: true,
          found: true,
          official: true,
          query: digits,
          type: 'phone',
          verdict: 'official',
          kind: officialKind(digits),
          label: name,
          advice: officialAdvice(digits),
          reports: 0,
        }, 200, request, { 'Cache-Control': 'public, max-age=300' });
      }
    }
  }

  if (type === 'auto') type = detectType(q);

  const value = type === 'phone' ? normalizePhone(q) : q.toLowerCase().replace(/^@/, type === 'line' ? '@' : '');

  if (type === 'phone' && !isValidThaiPhone(value)) {
    return json({ ok: false, error: 'invalid_number' }, 400, request);
  }
  const keys = [];
  if (type === 'phone') {
    keys.push(`num:${value}`);           // key เดิมของระบบสแปม
    keys.push(`loanapp:phone:${value}`);
  } else if (type !== 'unknown') {
    keys.push(`loanapp:${type}:${value}`);
  } else {
    // ไม่รู้ type ลองทุก prefix รวมถึงชื่อแอป
    for (const t of ['pkg', 'domain', 'line', 'name']) keys.push(`loanapp:${t}:${value}`);
  }

  const results = await Promise.all(
    keys.map(async (key) => {
      const raw = await env.SPAM_KV.get(key);
      if (!raw) return null;
      let data;
      try { data = JSON.parse(raw); } catch { data = { raw }; }
      return { key, data };
    })
  );

  const hits = results.filter(Boolean);

  // Crowdsourced passive signal risk (v3.1.6): hashed, aggregated — never raw signals.
  let signalRisk = null;
  if (type === 'phone') {
    signalRisk = await lookupSignalRisk(env, thaiLocalToE164(value));
  }

  if (hits.length === 0) {
    const base = { ok: true, found: false, query: value, type };
    if (signalRisk) base.signal = signalRisk;
    return json(base, 200, request);
  }

  // ดึง related entities มาแสดงด้วย (1 ชั้น)
  const related = new Set();
  for (const h of hits) {
    (h.data.related || []).forEach((r) => related.add(r));
  }
  const relatedData = await Promise.all(
    [...related].slice(0, 10).map(async (key) => {
      const raw = await env.SPAM_KV.get(key);
      if (!raw) return null;
      try { return { key, data: JSON.parse(raw) }; } catch { return null; }
    })
  );

  const payload = {
    ok: true,
    found: true,
    query: value,
    type,
    verdict: hits.some((h) => h.data.risk === 'high') ? 'dangerous' : 'suspicious',
    hits,
    related: relatedData.filter(Boolean),
  };

  // Legacy fields for check.html / index.html widgets (num: + risk scoring)
  if (type === 'phone') {
    const numHit = hits.find((h) => h.key === `num:${value}`);
    const loanHit = hits.find((h) => h.key === `loanapp:phone:${value}`);
    if (numHit) {
      const numData = numHit.data;
      const scored = assess(numData);
      Object.assign(payload, {
        number: value,
        reports: numData.reports || 0,
        categories: numData.categories || {},
        lastReport: numData.lastReport || null,
        verdict: scored.verdict,
        label: loanHit?.data?.name || scored.label,
        advice: scored.advice,
        score: scored.score,
        topCategory: scored.topCategory,
        freshness: scored.freshness,
        freshnessLabel: scored.freshnessLabel,
        ...identifyNumberNetwork(value),
      });
      // Owner-dispute caveat: surfaced on /check once an admin approves a dispute.
      if (numData.disputed_status === 'approved') {
        payload.disputed = {
          status: 'approved',
          note: numData.disputed_note || null,
          at: numData.disputed_at || null,
        };
      }
    } else if (loanHit) {
      Object.assign(payload, {
        number: value,
        reports: loanHit.data.reports || 0,
        verdict: loanHit.data.risk === 'high' ? 'danger' : 'caution',
        label: loanHit.data.name,
        advice: `รายงานว่าเป็น ${loanHit.data.type || 'สแปม'}`,
        ...identifyNumberNetwork(value),
      });
    }
  }

  if (signalRisk) payload.signal = signalRisk;

  return json(payload, 200, request);
}

export async function onRequestOptions({ request } = {}) {
  return new Response(null, {
    headers: {
      'Access-Control-Allow-Origin': request ? corsOrigin(request) : '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Content-Type': 'application/json; charset=utf-8',
      ...securityHeaders(),
    },
  });
}
