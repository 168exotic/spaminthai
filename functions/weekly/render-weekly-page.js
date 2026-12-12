// Server-rendered weekly page: /weekly — "Top 20" numbers with new user reports
// in the last 7 days (plan Phase 2: "เบอร์มิจฉาฮิตสัปดาห์นี้ Top 20").
// Rolling 7-day window, recomputed from KV at most every 6h (cached in KV).
// Wording rule: describe what users reported — never say a number "is" a scam.

import { assess } from '../api/risk-assess.js';
import { getAllNumbersCached, bulkGetJson } from '../api/kv-scan.js';
import { esc, fmt, page, html, INDEX_TEMPLATE_PAGES } from '../province/render-province-page.js';

const SITE = 'https://spaminthai.com';
const PLAY = 'https://play.google.com/store/apps/details?id=com.jarvis.callblocker';
const DAY = 24 * 60 * 60 * 1000;
const WINDOW_DAYS = 7;
const TOP_N = 20;
const CACHE_KEY = 'seo:weekly:top';
const CACHE_TTL = 6 * 60 * 60;
const BKK_OFFSET_MS = 7 * 60 * 60 * 1000;

const TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const CATEGORY_LABELS = { scam: 'มิจฉาชีพ/หลอกโอนเงิน', callcenter: 'แก๊งคอลเซ็นเตอร์', loan: 'เงินกู้', ads: 'โฆษณา/ขายของ' };

export function matchWeeklyPath(path) {
  if (path === '/weekly') return { type: 'page' };
  if (path === '/weekly/' || path === '/top20' || path === '/top20/') return { type: 'redirect', to: '/weekly' };
  return null;
}

/** "9 ธ.ค. 2569" in Bangkok time. */
export function thaiShortDate(ts) {
  const d = new Date(Number(ts) + BKK_OFFSET_MS);
  return `${d.getUTCDate()} ${TH_MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear() + 543}`;
}

function toTs(v) {
  if (v == null) return NaN;
  return typeof v === 'string' ? Date.parse(v) : Number(v);
}

function topCategory(cats) {
  let best = null;
  for (const [k, v] of Object.entries(cats || {})) {
    if (k === 'safe' || !CATEGORY_LABELS[k]) continue;
    const n = Number(v) || 0;
    if (n > 0 && (!best || n > best[1])) best = [k, n];
  }
  return best ? CATEGORY_LABELS[best[0]] : '';
}

/** Numbers whose latest user report is within the last 7 days, ranked by total reports. */
export async function computeWeeklyStats(env, now = Date.now()) {
  const numbers = await getAllNumbersCached(env);
  const values = await bulkGetJson(env, numbers.map((n) => 'num:' + n));
  const items = [];
  let danger = 0;
  for (const n of numbers) {
    const d = values.get('num:' + n);
    if (!d || !(Number(d.reports) > 0)) continue;
    const ts = toTs(d.lastReport);
    if (!Number.isFinite(ts) || ts > now || now - ts > WINDOW_DAYS * DAY) continue;
    const a = assess(d, now);
    if (a.verdict !== 'danger' && a.verdict !== 'caution') continue;
    if (a.verdict === 'danger') danger += 1;
    items.push({ number: n, reports: Number(d.reports), verdict: a.verdict, category: topCategory(d.categories), last: ts });
  }
  items.sort((x, y) => y.reports - x.reports || y.last - x.last);
  return {
    from: now - WINDOW_DAYS * DAY,
    to: now,
    active: items.length,
    danger,
    top: items.slice(0, TOP_N),
    computedAt: new Date(now).toISOString(),
  };
}

export async function getWeeklyStats(env, now = Date.now()) {
  try {
    const cached = await env.SPAM_KV.get(CACHE_KEY);
    if (cached) return JSON.parse(cached);
  } catch { /* recompute */ }
  const stats = await computeWeeklyStats(env, now);
  try { await env.SPAM_KV.put(CACHE_KEY, JSON.stringify(stats), { expirationTtl: CACHE_TTL }); } catch { /* ignore */ }
  return stats;
}

function tag(verdict) {
  return verdict === 'danger' ? 'อันตราย' : verdict === 'caution' ? 'น่าสงสัย' : 'มีรายงาน';
}

export async function renderWeeklyPage(env, now = Date.now()) {
  const s = await getWeeklyStats(env, now);
  const range = `${thaiShortDate(s.from)} – ${thaiShortDate(s.to)}`;
  const canonical = `${SITE}/weekly`;
  const title = 'เบอร์มิจฉาชีพสัปดาห์นี้ Top 20: เบอร์ที่มีรายงานใหม่ 7 วันล่าสุด | SpamInThai';
  const desc = s.active
    ? `20 เบอร์ที่มีรายงานจากผู้ใช้ใน 7 วันล่าสุด (${range}) เรียงตามจำนวนรายงาน สัปดาห์นี้มี ${s.active} เบอร์ที่ถูกรายงานใหม่ เช็คก่อนรับสายและดูวิธีรับมือ`
    : 'เบอร์ที่มีรายงานจากผู้ใช้ใน 7 วันล่าสุด เรียงตามจำนวนรายงาน อัปเดตทุก 6 ชั่วโมง';
  const answer = s.active
    ? `ใน 7 วันล่าสุด (${range}) มี ${s.active.toLocaleString('en-US')} เบอร์ที่ผู้ใช้ SpamInThai รายงานเข้ามาใหม่ ในจำนวนนี้ ${s.danger.toLocaleString('en-US')} เบอร์อยู่ในระดับอันตราย รายการด้านล่างคือ ${Math.min(TOP_N, s.top.length)} เบอร์ที่มีรายงานสะสมมากที่สุด`
    : 'ยังไม่มีรายงานใหม่ในช่วง 7 วันล่าสุด';

  const list = s.top.length
    ? `<ol class="pv-list">${s.top
        .map((it) => `<li><span><a href="/check/${esc(it.number)}">${esc(fmt(it.number))}</a><br><small>${it.category ? esc(it.category) + ' · ' : ''}รายงานสะสม ${it.reports} ครั้ง · ล่าสุด ${esc(thaiShortDate(it.last))}</small></span><span class="pv-tag ${esc(it.verdict)}">${tag(it.verdict)}</span></li>`)
        .join('')}</ol>`
    : `<p>สัปดาห์นี้ยังไม่มีรายงานใหม่ เจอเบอร์แปลก <a href="/report">แจ้งเบาะแสที่นี่</a></p>`;

  const body = `
<nav class="number-seo" aria-label="breadcrumb" style="margin:0 0 12px"><a href="/">หน้าแรก</a> › เบอร์มิจฉาชีพสัปดาห์นี้</nav>
<section class="pv-hero">
  <h1>เบอร์มิจฉาชีพสัปดาห์นี้ Top 20</h1>
  <p class="lead">${esc(answer)}</p>
  <p><small>ช่วงข้อมูล ${esc(range)} · อัปเดตทุก 6 ชั่วโมง</small></p>
</section>

<section class="pv-sec">
  <h2>20 เบอร์ที่มีรายงานใหม่ใน 7 วันล่าสุด</h2>
  ${list}
  <p><small>นับเฉพาะเบอร์ที่มีรายงานจากผู้ใช้ภายใน 7 วันล่าสุด เรียงตามจำนวนรายงานสะสมของแต่ละเบอร์ ป้าย "อันตราย/น่าสงสัย" คิดจากจำนวนและความใหม่ของรายงานตาม<a href="/editorial-policy">นโยบายการตรวจสอบข้อมูล</a> ไม่ใช่คำตัดสินว่าเจ้าของเบอร์ทำผิดกฎหมาย เจ้าของเบอร์ยื่น<a href="/dispute">คำร้องคัดค้าน</a>ได้</small></p>
</section>

<section class="pv-sec">
  <h2>เบอร์ติดอันดับโทรมา ควรทำอย่างไร</h2>
  <ul class="pv-tips">
    <li>ไม่ต้องรับสาย หรือถ้ารับแล้วอย่าบอกรหัส OTP เลขบัตรประชาชน หรือข้อมูลบัญชี</li>
    <li>ตำรวจ ธนาคาร และหน่วยงานรัฐ <b>ไม่ขอให้โอนเงินเพื่อตรวจสอบบัญชีทางโทรศัพท์</b></li>
    <li>มิจฉาชีพเปลี่ยนเบอร์บ่อย เบอร์ที่ไม่อยู่ในรายการก็อาจอันตราย <a href="/check">เช็คเบอร์ก่อนรับสาย</a> ทุกครั้ง</li>
    <li>ถ้าโอนเงินไปแล้ว โทร <b>สายด่วน 1441</b> (ศูนย์ AOC) เพื่ออายัดบัญชีให้เร็วที่สุด</li>
  </ul>
</section>

<div class="pv-app">
  <p><b>บล็อกเบอร์มิจฉาชีพอัตโนมัติ</b><br>แอป SpamInThai เตือนเบอร์ที่มีรายงานก่อนรับสาย ใช้ฟรีบน Android</p>
  <a href="${PLAY}" target="_blank" rel="noopener noreferrer">▶ ดาวน์โหลดบน Google Play</a>
</div>

<section class="pv-sec"><p><a href="/monthly">สรุปรายเดือน →</a> · <a href="/prefix">ดูตามเลขขึ้นต้นมือถือ →</a> · <a href="/thailand">เบอร์บ้าน 77 จังหวัด →</a></p></section>`;

  const schema = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebPage', name: title, description: desc, url: canonical, inLanguage: 'th-TH', dateModified: s.computedAt,
        isPartOf: { '@type': 'WebSite', name: 'SpamInThai', url: SITE + '/' } },
      { '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'SpamInThai', item: SITE + '/' },
        { '@type': 'ListItem', position: 2, name: 'เบอร์มิจฉาชีพสัปดาห์นี้' } ] },
      ...(s.top.length ? [
        { '@type': 'ItemList', name: 'เบอร์ที่มีรายงานใหม่ใน 7 วันล่าสุด', numberOfItems: s.top.length,
          itemListElement: s.top.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: fmt(it.number), url: `${SITE}/check/${it.number}` })) },
        { '@type': 'FAQPage', mainEntity: [
          { '@type': 'Question', name: 'สัปดาห์นี้มีเบอร์มิจฉาชีพถูกรายงานกี่เบอร์',
            acceptedAnswer: { '@type': 'Answer', text: answer } },
          { '@type': 'Question', name: 'รายการเบอร์มิจฉาชีพสัปดาห์นี้อัปเดตบ่อยแค่ไหน',
            acceptedAnswer: { '@type': 'Answer', text: 'รายการนี้คำนวณใหม่จากรายงานของผู้ใช้ทุก 6 ชั่วโมง นับเฉพาะเบอร์ที่มีรายงานภายใน 7 วันล่าสุด เบอร์ที่ไม่มีรายงานใหม่จะหลุดจากรายการเอง' } },
        ] },
      ] : []),
    ],
  };
  return html(page({ title, desc, canonical, schema, body, robots: INDEX_TEMPLATE_PAGES && s.top.length ? '' : 'noindex, follow' }), 200, 1800);
}
