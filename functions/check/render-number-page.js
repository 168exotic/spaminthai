// Server-rendered SEO page for /check/:number (long-tail Thai search traffic).

import { assess } from '../api/risk-assess.js';
import { identifyCarrier, identifyNumberNetwork, isValidThaiPhone, MOBILE_PREFIXES } from '../api/carrier.js';
import { PROVINCES } from '../province/provinces.js';
import { relatedNews, thaiShortDate } from '../news/related-news.js';

const SITE = 'https://spaminthai.com';
// Share-card per verdict (assets/og/number-<verdict>.png, 1200x630).
const OG_VERDICTS = new Set(['danger', 'caution', 'safe', 'unknown']);
const PLAY = 'https://play.google.com/store/apps/details?id=com.jarvis.callblocker';

const CATEGORY_LABELS = {
  scam: 'มิจฉาชีพ/หลอกโอนเงิน',
  callcenter: 'แก๊งคอลเซ็นเตอร์',
  loan: 'เงินกู้',
  ads: 'โฆษณา/ขายของ',
  safe: 'เบอร์ปกติ'
};

function fmt(n) {
  const d = String(n).replace(/\D/g, '');
  if (d.startsWith('02') && d.length === 9) return d.slice(0, 2) + '-' + d.slice(2, 5) + '-' + d.slice(5);
  if (d.length >= 10) return d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6);
  if (d.length >= 9) return d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6);
  return d;
}

function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Provinces that use this landline's area code (empty for mobiles). */
export function provincesForNumber(digits) {
  if (!/^0\d{8}$/.test(digits) || !/^0[2-57]/.test(digits)) return [];
  const code = digits.startsWith('02') ? '02' : digits.slice(0, 3);
  return [...PROVINCES.values()].filter((p) => p.code === code);
}

/** Thai date (e.g. "3 ต.ค. 2569") or null. */
function thaiDate(value) {
  const ts = typeof value === 'string' ? Date.parse(value) : Number(value);
  if (!value || !Number.isFinite(ts)) return null;
  try {
    return new Date(ts).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Bangkok' });
  } catch {
    return null;
  }
}

/** Category explainer shown on number pages — unique, useful guidance per report type. */
const CATEGORY_GUIDE = {
  scam: {
    title: 'มิจฉาชีพหลอกโอนเงินมักใช้วิธีไหน',
    signs: ['อ้างว่าคุณมีพัสดุผิดกฎหมาย บัญชีถูกใช้ฟอกเงิน หรือค้างชำระ เพื่อให้ตกใจ', 'เร่งให้ทำทันที ห้ามวางสาย ห้ามปรึกษาใคร', 'ให้โอนเงินไป "ตรวจสอบ" หรือ "พักเงิน" ในบัญชีที่ไม่ใช่ชื่อหน่วยงาน', 'ขอรหัส OTP เลขบัตร หรือให้กดลิงก์และติดตั้งแอป'],
    todo: 'วางสายทันที อย่าโทรกลับเบอร์เดิม ถ้าต้องการตรวจสอบให้ติดต่อหน่วยงานนั้นผ่านเบอร์ทางการที่หาเองจากเว็บไซต์หรือหลังบัตร',
  },
  callcenter: {
    title: 'ลักษณะสายจากแก๊งคอลเซ็นเตอร์',
    signs: ['แนะนำตัวเป็นเจ้าหน้าที่ตำรวจ ธนาคาร ไปรษณีย์ ขนส่ง หรือหน่วยงานรัฐ', 'มีเสียงพื้นหลังเหมือนสำนักงาน หรือโอนสายต่อให้ "หัวหน้า" เพื่อให้ดูน่าเชื่อ', 'ขอให้แอดไลน์หรือวิดีโอคอลเพื่อ "สอบสวน"', 'เบอร์ที่โทรมาอาจดูเหมือนเบอร์ไทยปกติ เพราะใช้อุปกรณ์ส่งต่อสายจากต่างประเทศ'],
    todo: 'หน่วยงานจริงไม่สอบสวนทางโทรศัพท์หรือไลน์ และไม่ให้โอนเงินเพื่อพิสูจน์ความบริสุทธิ์ วางสายแล้วโทรกลับหน่วยงานผ่านเบอร์ทางการเอง',
  },
  loan: {
    title: 'สายเรื่องเงินกู้ที่ควรระวัง',
    signs: ['เสนอเงินกู้อนุมัติง่าย ไม่เช็กเครดิต โดยที่คุณไม่ได้สมัคร', 'ให้จ่าย "ค่าธรรมเนียม" "ค่าค้ำประกัน" หรือ "ค่าปลดล็อกวงเงิน" ก่อนได้รับเงิน', 'ให้ติดตั้งแอปเงินกู้นอก Google Play ที่ขอสิทธิ์อ่านรายชื่อผู้ติดต่อ', 'ทวงหนี้ด้วยการข่มขู่ หรือโทรหาคนในรายชื่อผู้ติดต่อ'],
    todo: 'ผู้ให้สินเชื่อที่ถูกกฎหมายไม่เก็บเงินก่อนปล่อยกู้ ตรวจรายชื่อผู้ให้บริการที่ได้รับอนุญาตได้จากเว็บไซต์ธนาคารแห่งประเทศไทยก่อนตัดสินใจ',
  },
  ads: {
    title: 'สายโฆษณาและขายของ',
    signs: ['โทรเสนอขายประกัน คอร์สเรียน บัตรเครดิต หรือโปรโมชันซ้ำหลายครั้ง', 'ได้เบอร์คุณมาโดยที่คุณจำไม่ได้ว่าเคยให้ไว้', 'กดดันให้ตัดสินใจทันที หรือขอข้อมูลส่วนตัวเพื่อ "ลงทะเบียน"'],
    todo: 'สายโฆษณาส่วนใหญ่ไม่อันตราย แต่คุณมีสิทธิ์ปฏิเสธและขอให้ลบเบอร์ออกจากรายชื่อติดต่อ ไม่ควรให้เลขบัตรหรือรหัส OTP ทางโทรศัพท์',
  },
  safe: {
    title: 'ผู้ใช้บางส่วนยืนยันว่าเป็นเบอร์ปกติ',
    signs: ['อาจเป็นเบอร์ร้านค้า ขนส่ง หรือบริษัทที่โทรติดต่อลูกค้าจริง', 'เบอร์ที่เคยถูกใช้ในทางไม่ดีอาจเปลี่ยนเจ้าของแล้ว'],
    todo: 'ยังควรระวังทุกครั้งที่มีการขอเงินหรือข้อมูลส่วนตัว ไม่ว่าเบอร์จะมีประวัติอย่างไร',
  },
};

function categoryGuideHtml(topCategory, display) {
  const g = CATEGORY_GUIDE[topCategory];
  if (!g) return '';
  return `<section class="num-sec num-guide">
    <h2>${esc(g.title)}</h2>
    <p>รายงานส่วนใหญ่ของเบอร์ ${esc(display)} อยู่ในหมวดนี้ สัญญาณที่ผู้ใช้มักพบกับสายประเภทนี้ ได้แก่</p>
    <ul>${g.signs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
    <p><b>ควรทำอย่างไร:</b> ${esc(g.todo)}</p>
  </section>`;
}

function aboutNumberHtml(result, display, digits) {
  const parts = [];
  if (result.networkType === 'landline') parts.push(`เบอร์ ${display} เป็นเบอร์โทรศัพท์บ้าน/สำนักงาน (ขึ้นต้น ${digits.slice(0, 2)}) ซึ่งองค์กรและบริษัทมักใช้ แต่มิจฉาชีพก็ปลอมเบอร์ลักษณะนี้ได้`);
  else if (result.networkType === 'mobile') parts.push(`เบอร์ ${display} เป็นเบอร์โทรศัพท์มือถือ ระบุค่ายจากเลขหมายไม่ได้แน่นอน เพราะเลขขึ้นต้นแต่ละช่วงแบ่งให้หลายค่าย และผู้ใช้ย้ายค่ายโดยใช้เบอร์เดิมได้`);
  if (result.reports > 0) parts.push(`ข้อมูลในหน้านี้มาจากรายงานของผู้ใช้ ${result.reports} ครั้ง${result.freshnessLabel ? ` (${result.freshnessLabel})` : ''} คะแนนความเสี่ยงคำนวณอัตโนมัติตาม<a href="/editorial-policy">นโยบายการตรวจสอบข้อมูล</a> ไม่ใช่คำตัดสินว่าเจ้าของเบอร์กระทำผิด`);
  parts.push('ถ้านี่คือเบอร์ของคุณและข้อมูลไม่ถูกต้อง <a href="/dispute?num=' + digits + '">ยื่นคำร้องขอแก้ไข</a> ได้ ทีมงานตรวจสอบภายใน 48 ชั่วโมง');
  return `<section class="num-sec num-about"><h2>เกี่ยวกับเบอร์ ${esc(display)}</h2>${parts.map((t) => `<p>${t}</p>`).join('')}</section>`;
}

/** Per-category report counts, largest first. */
export function categoryBreakdown(categories, reports) {
  const total = Math.max(Number(reports) || 0, 1);
  return Object.entries(categories || {})
    .map(([cat, count]) => ({ cat, label: CATEGORY_LABELS[cat] || 'อื่น ๆ', count: Number(count) || 0 }))
    .filter((x) => x.count > 0)
    .sort((a, b) => b.count - a.count)
    .map((x) => ({ ...x, pct: Math.min(100, Math.round((x.count / total) * 100)) }));
}

/** Question/answer pairs shown on the page and emitted as FAQPage schema. */
export function buildFaq(display, result, provinces) {
  const faq = [];
  if (result.reports > 0) {
    const top = result.topCategory ? ` ส่วนใหญ่ถูกรายงานว่าเป็น "${CATEGORY_LABELS[result.topCategory] || result.topCategory}"` : '';
    faq.push({
      q: `เบอร์ ${display} เป็นมิจฉาชีพไหม?`,
      a: `เบอร์ ${display} มีรายงานจากผู้ใช้ ${result.reports} ครั้ง${top} ระบบประเมินว่า "${result.label}" (คะแนนความเสี่ยง ${result.score}/100) — ${result.advice}`
    });
  } else {
    faq.push({
      q: `เบอร์ ${display} เป็นมิจฉาชีพไหม?`,
      a: `ยังไม่มีผู้ใช้รายงานเบอร์ ${display} ในฐานข้อมูล SpamInThai แต่ไม่ได้แปลว่าปลอดภัย 100% เพราะมิจฉาชีพเปลี่ยนเบอร์บ่อย ห้ามให้รหัส OTP หรือโอนเงินให้ผู้ที่อ้างเป็นเจ้าหน้าที่ทางโทรศัพท์`
    });
  }
  if (result.networkType === 'landline') {
    const where = provinces.length ? ` รหัสพื้นที่นี้ใช้ใน${provinces.map((p) => p.th).join(', ')}` : '';
    faq.push({
      q: `เบอร์ ${display} เป็นเบอร์ที่ไหน เครือข่ายอะไร?`,
      a: `เบอร์ ${display} เป็นเบอร์โทรศัพท์บ้าน/สำนักงาน${where} ระวัง: มิจฉาชีพสามารถปลอมเบอร์บ้านหรือใช้ VoIP โทรเข้ามาได้`
    });
  } else if (result.networkType === 'mobile') {
    faq.push({
      q: `เบอร์ ${display} เป็นเครือข่ายอะไร?`,
      a: `เบอร์ ${display} เป็นเบอร์มือถือ ระบุค่ายจากเลขหมายอย่างเดียวไม่ได้ เพราะเลขขึ้นต้นแต่ละช่วงแบ่งให้หลายค่าย และเจ้าของเบอร์ย้ายค่ายโดยใช้เบอร์เดิมได้ (MNP)`
    });
  }
  faq.push({
    q: `ถ้าถูกเบอร์ ${display} หลอกโอนเงินต้องทำอย่างไร?`,
    a: 'โทรสายด่วน 1441 (ศูนย์ AOC) ทันทีเพื่ออายัดบัญชีปลายทาง แจ้งธนาคารของคุณ แล้วแจ้งความออนไลน์ที่ thaipoliceonline.go.th พร้อมเก็บหลักฐานการโอนและแชตไว้'
  });
  faq.push({
    q: `จะบล็อกเบอร์ ${display} อัตโนมัติได้อย่างไร?`,
    a: 'ติดตั้งแอป SpamInThai บน Google Play (Android) แอปจะเตือนและบล็อกเบอร์มิจฉาชีพที่มีคนรายงานไว้ก่อนคุณรับสาย ฟรี'
  });
  return faq;
}

/** Internal guides/articles per report category (all pages exist on the site). */
const GUIDES = {
  general: [
    { href: '/blog/scammed-what-to-do', title: 'โดนหลอกโอนเงิน ต้องทำอะไรก่อน' },
    { href: '/blog/report-hotlines-1441-1155-1212', title: 'สายด่วน 1441 / 1155 / 1212 แจ้งเรื่องอะไรได้บ้าง' }
  ],
  callcenter: [
    { href: '/guide/call-center-scam', title: 'วิธีสังเกตแก๊งคอลเซ็นเตอร์' },
    { href: '/blog/call-center-scam-guide-2568', title: 'มุกแก๊งคอลเซ็นเตอร์ที่พบบ่อย' }
  ],
  scam: [
    { href: '/blog/fake-bank-sms', title: 'SMS ปลอมอ้างธนาคาร ดูอย่างไร' },
    { href: '/guide/call-center-scam', title: 'วิธีสังเกตแก๊งคอลเซ็นเตอร์' }
  ],
  ads: [{ href: '/blog/silent-unknown-callers-android-iphone', title: 'ปิดเสียงสายไม่รู้จัก บน Android และ iPhone' }],
  loan: [{ href: '/blog/scammed-what-to-do', title: 'โดนหลอกโอนเงิน ต้องทำอะไรก่อน' }],
  prefix065: [{ href: '/blog/numbers-065-scam', title: 'เบอร์ขึ้นต้น 065 ที่มีคนรายงานบ่อย' }]
};

/** Up to 4 related internal links for this number, most relevant first, no duplicates. */
export function relatedGuides(result, digits) {
  const picks = [];
  if (digits.startsWith('065')) picks.push(...GUIDES.prefix065);
  if (result.topCategory && GUIDES[result.topCategory]) picks.push(...GUIDES[result.topCategory]);
  picks.push(...GUIDES.general);
  const seen = new Set();
  return picks.filter((g) => (seen.has(g.href) ? false : seen.add(g.href))).slice(0, 4);
}

/**
 * One- or two-sentence direct answer shown at the top of the page, written so
 * search engines and AI assistants can quote it as-is. Neutral wording only
 * ("มีรายงานจากผู้ใช้") — never names or accuses the number's owner.
 */
export function buildSummary(display, result, lastSeen) {
  const net = result.carrierLabel ? ` (${result.carrierLabel})` : '';
  if (!(result.reports > 0)) {
    return `เบอร์ ${display}${net} ยังไม่มีรายงานจากผู้ใช้ในฐานข้อมูล SpamInThai — ถ้าปลายสายขอ OTP ให้โอนเงิน หรืออ้างเป็นเจ้าหน้าที่ ให้วางสายแล้วโทรกลับเบอร์ทางการเอง`;
  }
  const top = result.topCategory ? ` ส่วนใหญ่ระบุว่าเป็น "${CATEGORY_LABELS[result.topCategory] || 'อื่น ๆ'}"` : '';
  const when = lastSeen ? ` รายงานล่าสุด ${lastSeen}` : '';
  return `เบอร์ ${display}${net} มีรายงานจากผู้ใช้ ${result.reports} ครั้ง${top}${when} ระบบประเมินว่า "${result.label}" — ข้อมูลนี้มาจากผู้ใช้ ไม่ใช่คำตัดสินว่าเจ้าของเบอร์กระทำผิด`;
}

export async function renderNumberPage(number, env) {
  const digits = String(number || '').replace(/\D/g, '');
  if (!isValidThaiPhone(digits)) {
    return new Response('Not found', { status: 404 });
  }

  const raw = await env.SPAM_KV.get('num:' + digits);
  const data = raw ? JSON.parse(raw) : { reports: 0, categories: {}, lastReport: null };
  const result = { number: digits, ...data, ...assess(data), ...identifyNumberNetwork(digits) };

  const display = fmt(digits);
  const provinces = result.networkType === 'landline' ? provincesForNumber(digits) : [];
  const breakdown = categoryBreakdown(result.categories, result.reports);
  const lastSeen = thaiDate(result.lastReport);
  const faq = buildFaq(display, result, provinces);
  const news = relatedNews(provinces.map((p) => p.slug), 3);
  const summary = buildSummary(display, result, lastSeen);
  const related = relatedGuides(result, digits);
  const modified = Number.isFinite(Date.parse(result.lastReport)) ? new Date(Date.parse(result.lastReport)).toISOString() : null;

  const status = result.reports > 0 ? `${result.label} (${result.reports} รายงาน)` : 'ใครโทรมา?';
  const title = `เบอร์ ${display} ${status} เช็คเบอร์ ตรวจเบอร์ | SpamInThai`;
  const desc = `เบอร์ ${display} ${result.carrierLabel ? '(' + result.carrierLabel + ') ' : ''}${result.label} — ${result.advice} เช็คเบอร์ ตรวจเบอร์ใครโทรมาฟรี จากฐานข้อมูลรายงานของคนไทย`;
  const canonical = `${SITE}/check/${digits}`;
  const ogImage = `${SITE}/assets/og/number-${OG_VERDICTS.has(result.verdict) ? result.verdict : 'unknown'}.png`;
  const verdictClass =
    result.verdict === 'danger' ? 'danger' : result.verdict === 'caution' ? 'warn' : 'safe';

  const schema = [
    {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      name: title,
      description: desc,
      url: canonical,
      inLanguage: 'th-TH',
      abstract: summary,
      ...(modified ? { dateModified: modified } : {}),
      speakable: { '@type': 'SpeakableSpecification', cssSelector: ['h1', '.num-summary'] },
      isPartOf: { '@type': 'WebSite', name: 'SpamInThai', url: SITE + '/' }
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'หน้าแรก', item: SITE + '/' },
        { '@type': 'ListItem', position: 2, name: 'เช็คเบอร์โทร', item: SITE + '/check' },
        { '@type': 'ListItem', position: 3, name: `เบอร์ ${display}`, item: canonical }
      ]
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } }))
    }
  ];

  const html = `<!DOCTYPE html>
<html lang="th">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(canonical)}">
${result.reports > 0 ? '' : '<meta name="robots" content="noindex, follow">'}
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:image" content="${ogImage}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(`เบอร์ ${display} — ${result.label}`)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${ogImage}">
<meta property="og:type" content="website">
<link rel="icon" href="/assets/favicon.png" type="image/png" sizes="64x64">
<link rel="stylesheet" href="/assets/theme.css">
<link rel="stylesheet" href="/assets/layout.css">
<script type="application/ld+json">${JSON.stringify(schema).replace(/</g, '\\u003c')}</script>
<style>
.number-wrap{max-width:640px;margin:0 auto;padding:0 20px}
.verdict-card{border-radius:16px;padding:24px;border:1.5px solid var(--color-line);background:#fff}
.verdict-card.danger{background:var(--color-danger-bg);border-color:#fca5a5}
.verdict-card.warn{background:var(--color-warn-bg);border-color:#fcd34d}
.verdict-card.safe{background:var(--color-safe-bg);border-color:#6ee7b7}
.verdict-card h1{font-size:1.4rem;margin-bottom:8px}
.verdict-card .meta{color:var(--color-text-muted);font-size:.95rem;margin-top:8px}
.stats{display:flex;gap:12px;flex-wrap:wrap;margin-top:16px}
.stat{background:#fff;border:1px solid var(--color-line);border-radius:10px;padding:10px 14px;min-width:110px}
.stat b{display:block;font-size:1.1rem}
.stat small{color:var(--color-text-muted);font-size:.75rem}
.number-cta{display:inline-block;margin-top:20px;background:var(--color-secondary);color:#fff;padding:12px 20px;border-radius:99px;font-weight:600;text-decoration:none}
.number-cta:hover{background:var(--color-secondary-hover);color:#fff;text-decoration:none}
.number-seo{margin-top:20px;color:var(--color-text-muted);font-size:.9rem}
.crumbs{font-size:.85rem;color:var(--color-text-muted);margin:0 0 12px}
.crumbs a{color:inherit}
.num-sec{margin-top:24px}
.num-sec h2{font-size:1.1rem;margin:0 0 10px}
.cat-row{margin:8px 0}
.cat-row span{display:flex;justify-content:space-between;font-size:.9rem}
.cat-bar{height:8px;border-radius:99px;background:var(--color-line);overflow:hidden;margin-top:4px}
.cat-bar i{display:block;height:100%;background:var(--color-secondary)}
.num-app{margin-top:24px;padding:18px;border-radius:16px;background:linear-gradient(135deg,#0f172a,#1e293b);color:#fff;display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between}
.num-app p{margin:0;max-width:420px}
.num-app a{background:#fff;color:#0f172a;font-weight:700;padding:10px 16px;border-radius:12px;text-decoration:none;white-space:nowrap}
.num-faq details{background:#fff;border:1px solid var(--color-line);border-radius:12px;padding:12px 14px;margin:8px 0}
.num-faq summary{font-weight:700;cursor:pointer}
.num-faq p{margin:8px 0 0;color:var(--color-text-muted)}
.num-actions{display:flex;flex-wrap:wrap;gap:8px}
.num-summary{margin:12px 0 0;padding:10px 12px;border-radius:10px;background:rgba(255,255,255,.7);font-size:.95rem;line-height:1.6}
.num-related ul,.num-guide ul{margin:0;padding-left:18px}
.num-guide li{margin:6px 0}
.num-about p,.num-guide p{line-height:1.7;margin:8px 0}
.num-related li{margin:6px 0}
.num-actions a{background:#fff;border:1px solid var(--color-line);border-radius:99px;padding:8px 14px;text-decoration:none;font-size:.92rem}
</style>
</head>
<body class="site-body">
<header class="site-header">
  <div class="site-header__inner">
    <a href="/" class="site-brand">
      <picture class="site-brand__logo">
        <source srcset="/assets/logo-64.webp" type="image/webp">
        <img src="/assets/logo-64.png" alt="SpamInThai" width="40" height="40">
      </picture>
      <span class="site-brand__text">
        <span class="site-brand__title">SpamInThai</span>
        <span class="site-brand__tag">บล็อกสายมิจฉาชีพ · SMS · ลิงก์อันตราย</span>
      </span>
    </a>
    <form class="site-search" action="/search" method="get" role="search"><input class="site-search__input" type="search" name="q" placeholder="ค้นหาเบอร์ บทความ ข่าว" aria-label="ค้นหาเบอร์โทร บทความ ข่าว และหมวดหมู่" autocomplete="off" enterkeyhint="search" maxlength="80"><button class="site-search__btn" type="submit" aria-label="ค้นหา"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><line x1="16.5" y1="16.5" x2="21" y2="21"/></svg></button></form>
    <nav class="site-nav" aria-label="หลัก">
      <a href="/check" class="site-nav__link site-nav__link--primary">เช็คเบอร์โทร</a>
      <a href="/news" class="site-nav__link">ข่าวสาร</a>
      <a href="/blog" class="site-nav__link">บทความ</a>
      <a href="/report" class="site-nav__link">แจ้งเบาะแส</a>
      <a href="https://play.google.com/store/apps/details?id=com.jarvis.callblocker" target="_blank" rel="noopener noreferrer" class="site-nav__link">ดาวน์โหลดแอป</a>
      <a class="site-nav__link site-nav__link--apk" href="https://play.google.com/store/apps/details?id=com.jarvis.callblocker" target="_blank" rel="noopener noreferrer">ดาวน์โหลดบน Google Play</a>
    </nav>
  </div>
  <div class="site-header__mobile">
    <a href="/check" class="site-tab site-tab--active">เช็คเบอร์โทร</a>
    <a href="/news" class="site-tab">ข่าวสาร</a>
    <a href="/blog" class="site-tab">บทความ</a>
    <a href="/report" class="site-tab">แจ้งเบาะแส</a>
    <a href="https://play.google.com/store/apps/details?id=com.jarvis.callblocker" target="_blank" rel="noopener noreferrer" class="site-tab site-tab--apk">ดาวน์โหลดบน Google Play</a>
  </div>
</header>
<main class="site-main site-main--narrow">
<div class="number-wrap">
  <nav class="crumbs" aria-label="breadcrumb"><a href="/">หน้าแรก</a> › <a href="/check">เช็คเบอร์โทร</a> › เบอร์ ${esc(display)}</nav>
  <article class="verdict-card ${verdictClass}">
    <h1>เบอร์ ${esc(display)} — ${esc(result.label)}</h1>
    <p class="num-summary"><b>สรุปสั้น:</b> ${esc(summary)}</p>
    <p class="meta">${esc(result.advice)}</p>
    <div class="stats">
      ${result.carrierLabel ? `<div class="stat"><b>${esc(result.carrierLabel)}</b><small>เครือข่าย</small></div>` : ''}
      ${result.reports > 0 ? `<div class="stat"><b>${result.score}/100</b><small>คะแนนความเสี่ยง</small></div>` : ''}
      <div class="stat"><b>${result.reports}</b><small>รายงานทั้งหมด</small></div>
      ${lastSeen ? `<div class="stat"><b>${esc(lastSeen)}</b><small>รายงานล่าสุด</small></div>` : ''}
    </div>
    <a class="number-cta" href="/check?number=${esc(digits)}">เช็คเบอร์นี้แบบละเอียด →</a>
    <div class="share-bar" style="margin-top:16px;padding-top:14px;border-top:1px dashed rgba(0,0,0,.08)">
      <p style="font-size:.78rem;color:#64748b;margin:0 0 8px;font-weight:600">แชร์เตือนคนอื่น</p>
      <div style="display:flex;flex-wrap:wrap;gap:8px">
        <a class="share-line" style="background:#06C755;color:#fff;border-radius:99px;padding:8px 14px;font-size:.78rem;font-weight:700;text-decoration:none" href="https://line.me/R/msg/text/?${encodeURIComponent(`⚠️ เบอร์ ${display} — ${result.label}\nเช็คเบอร์มิจฉาชีพฟรี 👇\n${canonical}?utm_source=line&utm_medium=share&utm_campaign=number_page`)}">LINE</a>
        <a style="background:#1877F2;color:#fff;border-radius:99px;padding:8px 14px;font-size:.78rem;font-weight:700;text-decoration:none" href="https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(canonical + '?utm_source=facebook&utm_medium=share&utm_campaign=number_page')}" target="_blank" rel="noopener">Facebook</a>
        <a style="background:#f1f5f9;color:#334155;border:1px solid #e2e8f0;border-radius:99px;padding:8px 14px;font-size:.78rem;font-weight:700;text-decoration:none" href="https://play.google.com/store/apps/details?id=com.jarvis.callblocker" target="_blank" rel="noopener noreferrer">ดาวน์โหลดแอป</a>
      </div>
    </div>
  </article>
  ${breakdown.length ? `<section class="num-sec">
    <h2>ประเภทที่ถูกรายงาน</h2>
    ${breakdown.map((b) => `<div class="cat-row"><span><b>${esc(b.label)}</b><small>${b.count} ครั้ง</small></span><div class="cat-bar"><i style="width:${b.pct}%"></i></div></div>`).join('')}
  </section>` : ''}
  ${categoryGuideHtml(result.topCategory, display)}
  ${aboutNumberHtml(result, display, digits)}
  <aside class="num-app">
    <p><b>${result.verdict === 'danger' || result.verdict === 'caution' ? 'บล็อกเบอร์นี้อัตโนมัติ' : 'รู้ก่อนรับสายทุกครั้ง'}</b><br>แอป SpamInThai เตือนเบอร์มิจฉาชีพก่อนคุณรับสาย ฟรีบน Android</p>
    <a href="${PLAY}" target="_blank" rel="noopener noreferrer">ดาวน์โหลดบน Google Play</a>
  </aside>
  <section class="num-sec">
    <h2>เคยถูกเบอร์ ${esc(display)} โทรมา?</h2>
    <div class="num-actions">
      <a href="/report?number=${esc(digits)}">แจ้งเบาะแสเบอร์นี้</a>
      <a href="/dispute?num=${esc(digits)}">นี่คือเบอร์ของฉัน (ขอแก้ไขข้อมูล)</a>
      <a href="/guide/call-center-scam">วิธีสังเกตแก๊งคอลเซ็นเตอร์</a>
      <a href="https://t.me/spaminthaich" target="_blank" rel="noopener noreferrer">ติดตามเบอร์อันตรายใน Telegram</a>
      ${provinces.map((p) => `<a href="/${p.slug}">เบอร์ร้องเรียน${esc(p.th)}</a>`).join('')}
      ${result.networkType === 'mobile' && MOBILE_PREFIXES.includes(digits.slice(0, 3)) ? `<a href="/prefix/${digits.slice(0, 3)}">เบอร์ ${digits.slice(0, 3)} อื่นที่ถูกรายงาน</a>` : ''}
    </div>
  </section>
  <section class="num-sec num-related">
    <h2>อ่านต่อ: วิธีรับมือ</h2>
    <ul>${related.map((g) => `<li><a href="${g.href}">${esc(g.title)}</a></li>`).join('')}</ul>
  </section>
  <section class="num-sec num-related">
    <h2>ข่าวเตือนภัยล่าสุด</h2>
    <ul>${news.map((n) => `<li><a href="${esc(n.href)}">${esc(n.title)}</a> <small>${esc(thaiShortDate(n.date))}</small></li>`).join('')}</ul>
  </section>
  <section class="num-sec num-faq">
    <h2>คำถามที่พบบ่อยเกี่ยวกับเบอร์ ${esc(display)}</h2>
    ${faq.map((f) => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}
  </section>
  <p class="number-seo">ค้นหา <strong>เบอร์ ${esc(display)}</strong> บ่อย — ใช้ SpamInThai <strong>เช็คเบอร์ ตรวจเบอร์</strong> ฟรี <strong>เบอร์ใคร</strong>โทรมา <strong>เบอร์อะไร</strong>น่าสงสัย ก่อนรับสายหรือโอนเงิน</p>
</div>
</main>
<footer class="site-footer">
  <div class="site-footer__inner">
    <div>
      <p class="site-footer__title">SpamInThai — หยุดสแปมในไทยร่วมกัน</p>
      <p class="site-footer__desc">ฐานข้อมูลเบอร์ร้องเรียน คัดกรองภัยสังคมออนไลน์ ด้วยพลังประชาชน</p>
      <p class="site-footer__copy">© 2026 spaminthai</p>
    </div>
    <nav class="site-footer__links" aria-label="ลิงก์">
      <a href="/check">เช็คเบอร์โทร</a>
      <a href="/report">แจ้งเบาะแส</a>
      <a href="https://play.google.com/store/apps/details?id=com.jarvis.callblocker" target="_blank" rel="noopener noreferrer">ดาวน์โหลดแอป</a>
      <a href="/blog">บทความ</a>
      <a href="/monthly">สรุปเบอร์มิจฉาชีพรายเดือน</a>
      <a href="/prefix">เช็คตามเลขขึ้นต้น</a>
      <a href="https://t.me/spaminthaich" target="_blank" rel="noopener noreferrer">Telegram เตือนภัย</a>
      <a href="/privacy">Privacy</a>
      <a href="/terms">Terms</a>
      <a href="/about">เกี่ยวกับเรา</a>
      <a href="/editorial-policy">นโยบายการตรวจสอบข้อมูล</a>
      <a href="/contact">ติดต่อเรา</a>
    </nav>
  </div>
</footer>
<script src="/assets/site.js" defer></script>
</body>
</html>`;

  return new Response(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=300'
    }
  });
}
