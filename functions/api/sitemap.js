// GET /sitemap.xml — dynamic sitemap with top reported numbers from KV.

import { PROVINCES, isPrimaryProvince } from '../province/provinces.js';
import { codeHasReports, MIN_REPORTED_FOR_INDEX, INDEX_TEMPLATE_PAGES } from '../province/render-province-page.js';
import { MOBILE_PREFIXES } from './carrier.js';
import { getAllNumbersCached } from './kv-scan.js';
import { listMonths } from '../monthly/render-monthly-page.js';

const SITE = 'https://spaminthai.com';
const CACHE_KEY = 'seo:sitemap:xml:v4';

// Number pages (/check/<number>) are templated pages. While the site is under AdSense review they are not
// advertised in the sitemap or robots.txt (they stay live and indexable). Set to true after approval and
// restore the "Sitemap: https://spaminthai.com/sitemap-numbers.xml" line in robots.txt.
export const LIST_NUMBER_PAGES = true;
const CACHE_TTL_SEC = 60 * 60; // 1h (per spec) — sitemap refreshes hourly

const STATIC_PAGES = [
  { loc: '/', priority: '1.0', changefreq: 'daily' },
  { loc: '/check', priority: '0.95', changefreq: 'daily' },
  { loc: '/guide/check-phone', priority: '0.9', changefreq: 'weekly' },
  { loc: '/guide/block-spam-android', priority: '0.88', changefreq: 'weekly' },
  { loc: '/report', priority: '0.9', changefreq: 'weekly' },
  { loc: '/download', priority: '0.8', changefreq: 'weekly' },
  { loc: '/guide/call-center-scam', priority: '0.85', changefreq: 'monthly' },
  { loc: '/privacy', priority: '0.3', changefreq: 'yearly' },
  { loc: '/terms', priority: '0.3', changefreq: 'yearly' },
  { loc: '/about', priority: '0.5', changefreq: 'monthly' },
  { loc: '/contact', priority: '0.4', changefreq: 'yearly' },
  { loc: '/editorial-policy', priority: '0.5', changefreq: 'monthly' },
  { loc: '/blog/', priority: '0.7', changefreq: 'weekly' },
  { loc: '/news-1', priority: '0.8', changefreq: 'daily' },
];

// Thin pages marked noindex (Nov 2026, AdSense quality) — kept out of the sitemap until expanded to 500+ words.
// When you expand one, remove its <meta name="robots" content="noindex, follow"> AND its slug here.
const THIN_NOINDEX = new Set([
]);

const BLOG_SLUGS = [
  'real-or-fake-court-summons-check',
  'line-official-account-shield-badge-check',
  'blocked-number-still-calling-why',
  'fake-hospital-accident-relative-call',
  'my-number-spoofed-people-call-back',
  'record-phone-call-evidence-iphone-android',
  'fake-forwarded-warning-family-line-group',
  'phone-passcode-peek-theft-protection-settings',
  'lucky-phone-number-buy-online-scam',
  'hidden-camera-check-hotel-room',
  'facebook-clone-account-impersonation',
  'holiday-car-van-rental-deposit-scam',
  'digital-legacy-accounts-plan-for-family',
  'unknown-tracker-airtag-following-you',
  'cloud-storage-full-photos-deleted-phishing',
  'hired-as-company-director-corporate-mule-account',
  'connected-apps-account-access-review',
  'ransomware-small-shop-business-files-locked',
  'fake-bulk-order-advance-purchase-shop-scam',
  'preorder-rare-collectible-deposit-scam',
  'fake-celebrity-influencer-dm-scam',
  'atm-safety-skimmer-cardless-withdrawal',
  'kids-phone-parental-controls-purchases',
  'stranger-read-numbers-voice-face-harvest',
  'stranger-borrow-phone-risk',
  'browser-notification-spam-virus-alert',
  'android-accessibility-permission-check',
  'fake-elderly-allowance-pension-call',
  'share-bank-account-promptpay-number-safe',
  'fake-meta-page-violation-notice-phishing',
  'credit-card-limit-increase-offer-call-scam',
  'online-handyman-cleaner-deposit-scam',
  'filter-scam-sms-android-iphone',
  'whatsapp-account-hijack-verification-code',
  'bereavement-scam-family-of-deceased',
  'bank-account-lock-unlock-feature',
  'calendar-spam-invite-remove-iphone-android',
  'health-product-phone-live-sales-elderly',
  'recycled-number-calls-for-previous-owner',
  'fake-official-home-visit-door-scam',
  'buy-used-phone-checklist-before-paying',
  'seller-shop-registration-fee-openchat-scam',
  'free-trial-subscription-trap-cancel',
  'gift-card-topup-code-payment-scam',
  'courier-job-cash-pickup-mule',
  'fake-hotel-buffet-voucher-booking',
  'fake-car-tax-insurance-renewal-page',
  'emergency-sos-medical-id-phone-setup',
  'nfc-tap-card-on-phone-scam',
  'lost-pet-lost-item-post-finder-scam',
  'family-new-number-guess-who-scam',
  'fake-hr-bonus-salary-email-phishing',
  'home-security-camera-privacy-settings',
  'mobile-value-added-service-sms-charges',
  'new-device-login-alert-what-to-do',
  'fake-shop-website-year-end-sale',
  'sim-mule-renting-sim-card-in-your-name',
  'separate-online-spending-account-virtual-card',
  'callback-phishing-call-this-number-scam',
  'private-number-no-caller-id',
  'game-topup-id-trading-scam',
  'fake-boss-line-urgent-transfer',
  'spam-risk-label-incoming-call',
  'free-sticker-new-year-card-link-scam',
  'wrong-number-text-friendly-chat-scam',
  'cash-gold-handover-courier-scam',
  'face-scan-selfie-verification-safety',
  'added-to-unknown-line-telegram-group',
  'used-car-motorcycle-online-deposit-scam',
  'seller-fake-buyer-payment-link-scam',
  'check-credit-bureau-identity-misuse',
  'lost-id-card-what-to-do',
  'invoice-bank-account-change-email-scam',
  'fake-transfer-slip-check-for-sellers',
  'esim-qr-code-scam-safety',
  'illegal-loan-app-harassment',
  'sextortion-video-call-blackmail',
  'job-application-fee-deposit-scam',
  'online-pet-purchase-scam',
  'phone-repair-shop-data-safety',
  'passkey-what-is-how-to-set-up',
  'fake-hospital-health-rights-call',
  'fake-debt-collector-call',
  'money-transferred-by-mistake-scam',
  'fake-thaid-digital-id-scam',
  'fake-social-security-sms-call',
  'customs-fee-parcel-scam',
  'instagram-tiktok-account-hacked',
  'sell-old-phone-wipe-data',
  'rental-deposit-scam',
  'home-wifi-router-security',
  'google-account-hacked-recovery',
  'bank-account-frozen-what-to-do',
  'check-link-safe-before-click',
  'facebook-account-hacked-recovery',
  'bank-app-guided-settings-call-scam',
  'unrequested-otp-sms-what-to-do',
  'unordered-cod-parcel-scam',
  'recovery-scam-get-money-back',
  'caller-id-spoofing-can-number-be-faked',
  'line-privacy-security-settings',
  'fake-travel-booking-new-year',
  'sign-id-card-copy-safely',
  'lost-stolen-phone-what-to-do',
  'fake-donation-disaster-scam',
  'scam-evidence-checklist-police-report',
  'oversharing-social-media-scam-risk',
  'sms-blaster-fake-base-station',
  'setup-parents-phone-safety',
  'personal-data-leaked-what-to-do',
  'call-forwarding-code-scam',
  'fake-points-expiry-reward-sms',
  'fake-nbtc-sim-suspension-call',
  'fake-traffic-fine-sms',
  'change-phone-number-checklist',
  'video-call-isolation-scam',
  'provincial-landline-who-called',
  'ai-voice-deepfake-call',
  'overseas-job-scam',
  'mule-account-recruitment',
  'phishing-email',
  'fake-facebook-page-ads',
  'online-shop-refund-call',
  'fake-prize-lucky-draw',
  'robocall-press-1',
  'fake-customer-service-number-search',
  'secondhand-marketplace-scam',
  'secure-mobile-banking-settings',
  'strong-password-2fa',
  'credit-card-fraud-what-to-do',
  'phone-hacked-signs',
  'kids-teens-online-scams',
  'fake-government-handout-scam',
  'fake-insurance-refund-call',
  'public-wifi-charging-safety',
  'how-to-report-scam-number',
  'scam-call-scripts-2569',
  'call-center-scam-guide-2568',
  'numbers-065-scam',
  'fake-bank-sms',
  'report-hotlines-1441-1155-1212',
  'scammed-what-to-do',
  'voip-697-698-scam',
  'best-spam-checker-apps-2568',
  'pdpa-reporting-numbers',
  'silent-unknown-callers-android-iphone',
  'new-scam-tricks-2568-07',
  'berkhrai-check-caller',
  'truat-ber-free',
  '02-landline-who-called',
  '06-mobile-who-called',
  'fake-parcel-sms',
  'fake-police-dsi-call',
  '08-mobile-who-called',
  '09-mobile-who-called',
  'investment-scam-online',
  'fake-app-remote-access',
  'romance-scam-online',
  'task-scam-like-for-money',
  'loan-scam-check-license',
  'line-account-hacked-borrow-money',
  'fake-utility-refund-call',
  'fake-tax-land-office-call',
  'sim-swap-otp',
  'check-numbers-registered-in-your-name',
  'foreign-number-calls',
  'elderly-parents-scam-guide',
  'online-shopping-ticket-scam',
  'qr-code-scam',
  'short-code-numbers',
  'stop-telesales-calls-pdpa',
  'silent-call-hang-up',
  'check-bank-account-before-transfer',
];

const NEWS_SLUGS = [
  '2026-12-17-cib-commando-dawn-operation-4-suspects-mule-account-cases-bangkok',
  '2026-12-17-cib-commando-mule-account-suspect-26-fake-resort-tiktok-booking-4500-baht',
  '2026-12-16-nhso-sso-warn-fake-email-hospital-selection-survey-link',
  '2026-12-16-us-treasury-sanctions-laos-isp-cambodia-security-firms-scam-compounds',
  '2026-12-16-thaipbs-verify-fake-online-shop-closing-deposit-warning',
  '2026-12-16-rayong-paknamprasae-police-fake-court-officer-call-warning',
  '2026-12-15-acsc-nationwide-weekly-6-12-dec-fake-shop-pages-5700-cases-222m',
  '2026-12-15-immigration-chiangkhong-laos-tonpheung-scam-network-27-thais-returned',
  '2026-12-14-cib-crime-suppression-saraburi-company-director-fake-stock-app-200m',
  '2026-12-13-police-region2-koh-sichang-cctv-ai-mule-account-warrant-roiet-suspect-52',
  '2026-12-13-police-warn-tomorrowland-thailand-ticket-resale-scam-pattaya',
  '2026-12-12-cib-commando-chatuchak-monk-mule-account-3-warrants-694k',
  '2026-12-12-cib-pakkret-romance-charity-investment-scam-cash-withdrawer-7-45m',
  '2026-12-11-cyber-police-maesot-mule-network-8-arrests-42-openers-235-accounts',
  '2026-12-10-cib-tcsd-vietnamese-couple-gold-laundering-fake-ranong-police-student-hotel-2-48m',
  '2026-12-10-cib-tcsd-fake-online-shop-line-group-12-suspects-laundering-100m',
  '2026-12-10-police-region1-sainoi-fake-lottery-first-prize-woman-78-497k-3-suspects',
  '2026-12-09-police-region5-chiangmai-fake-police-call-center-hotel-confinement-student-rescued',
  '2026-12-09-victims-group-id-card-face-scan-500-baht-phone-hire-purchase-debt-50m',
  '2026-12-09-chonburi-tourism-federation-hotel-email-hack-fake-page-ai-voice-warning',
  '2026-12-08-acsc-weekly-29-nov-5-dec-6261-cases-300m-impersonation-103m',
  '2026-12-07-cyber-police-udonthani-vietnamese-sextortion-video-call-6-suspects-5m-per-month',
  '2026-12-07-metro-police-huaikhwang-chinese-suspect-chonburi-warrant-gold-app-1-4m',
  '2026-12-06-cib-crime-suppression-sim-box-malaysian-financier-4-thai-suspects-21-devices',
  '2026-12-06-krungthai-warns-read-numbers-trick-face-voice-recorded-ai-impersonation',
  '2026-12-05-cyber-police-chiangrai-udonthani-fake-cyber-superintendent-gold-trading-scam-3-warrants-9-8m',
  '2026-12-04-acsc-fbi-disruption-week-myanmar-scam-compounds-40-cut-50-suspects-231m',
  '2026-12-04-acsc-saves-students-operation-5-networks-54-suspects-18-7m-seized',
  '2026-12-04-cib-tcsd-chatuchak-mule-account-woman-24-gold-trading-scam-6m',
  '2026-11-30-police-region1-nonthaburi-call-center-fake-police-teen-19-safe-break-2-96m',
  '2026-11-30-bangkok-openchat-review-task-scam-impersonate-tv-host-woman-31-141k',
  '2026-11-30-phetkasem-police-bangkok-fake-police-video-call-money-laundering-threat-suspect-28-100k',
  '2026-11-29-nonthaburi-call-center-fake-court-pension-face-scan-retired-official-819k',
  '2026-11-29-chiangmai-airport-romance-scam-ai-photos-woman-63-tourist-police-30k',
  '2026-11-29-police-spokesman-gen-z-ai-deepfake-4-checks-3-steps-1441',
  '2026-11-28-cyber-police-khonkaen-sichomphu-mule-account-car-3-suspects-1500-baht',
  '2026-11-28-cib-bangkoknoi-mule-account-50-second-hand-clothes-line-group-2-1m',
  '2026-11-28-aoc-1441-openchat-merchant-card-scam-online-sellers-6m',
  'cib-special-ops-bangkok-chatuchak-mule-account-21-three-warrants-nan-ubon-surat-2-2m-2569',
  'cib-dsi-loy-krathong-online-fake-link-warning-aoc-1441-2569',
  'cib-crime-suppression-chiangmai-fang-sold-account-2500-fake-taiwan-businessman-crypto-7m-2569',
  'cyber-police-rayong-pluakdaeng-mule-controller-47-fake-customs-deposit-protection-retiree-62-4m-2569',
  'cib-commando-pathumthani-thanyaburi-mule-account-38-fake-cib-test-system-transfer-3-accounts-9000-baht-2569',
  'cyber-police-phetchaburi-exchange-company-mule-network-11-warrants-7-arrests-350m-2569',
  'cyber-police-nakhonphanom-gold-laundering-cannabis-warehouse-5-suspects-430-cases-109m-2569',
  'cyber-police-chiangmai-nominee-exchange-usdt-24-mule-accounts-9-4m-2569',
  'cib-pathumthani-mule-account-beauty-business-investment-scam-saraburi-194000-baht-2569',
  'tourist-police-pattaya-hotel-mule-account-network-5-suspects-80-cases-13m-2569',
  'nongkhai-immigration-khonkaen-mule-account-broker-3-students-laos-2500-baht-2569',
  'government-aoc-1441-mule-accounts-1-million-suspended-damage-down-42-percent-2569',
  'dsi-google-apple-unlicensed-loan-apps-8-licensed-operators-2569',
  'immigration-pattaya-chinese-student-virtual-kidnapping-call-center-2-million-yuan-2569',
  'cib-anti-trafficking-phatthalung-mule-account-online-sales-scam-863300-baht-2569',
  'nongkhai-immigration-mule-account-3-warrants-cambodia-3000-baht-per-account-2569',
  'samutprakan-police-money-cash-back-cash-mule-rama2-mall-1499520-baht-seized-2569',
  'police-region5-chiangmai-sansai-cash-mule-fake-pea-meter-268k-2569',
  'cib-highway-police-chanthaburi-mule-account-dating-app-5-suspects-6-warrants-2569',
  'cyber-police-5-provinces-online-mission-scam-former-teacher-ubon-7-suspects-2569',
  'cyber-police-trang-mule-account-buying-hub-4-suspects-18-phones-2569',
  'cyber-police-angthong-bangkok-mule-account-mission-scam-gold-2-7m-2569',
  'police-region2-pattaya-condo-transnational-scammer-8-suspects-100m-2569',
  'cib-nakhonpathom-mule-account-teen-victim-fake-ransom-grandmother-2569',
  'cib-nongchok-mule-account-fake-used-wheels-facebook-7-cases-2569',
  'metro-police-huaikhwang-chinese-call-center-elderly-gold-5-baht-2569',
  'cyber-police-maesot-mule-account-office-40-phones-2569',
  'pattaya-police-mule-account-investment-scam-refund-119000-2569',
  'acsc-cib-highway-scam-hunter-corporate-mule-56-warrants-2569',
  'acsc-sukreep-fake-phuket-police-call-center-17-arrests-2569',
  'cib-klongprem-prison-gate-mule-account-romance-investment-2569',
  'maechan-chiangrai-cash-collector-fake-police-student-2569',
  'cib-ratchaburi-fake-bank-police-video-call-mule-account-2569',
  'consumer-police-ayutthaya-tiktok-fake-iphone-student-victims-2569',
  'cyber-police-nonthaburi-olive-tree-page-gold-laundering-2569',
  'immigration-loei-laos-handover-40-call-center-suspects-2569',
  'cyber-police-kamphaengphet-fake-pea-meter-gold-mule-2569',
  'crime-suppression-mule-owner-fake-police-refund-2569',
  'acsc-cib-dark-empire-corporate-mule-farm-2569',
  'pattaya-sim-box-ceiling-rental-room-2569',
  'ecd-amata-stock-scam-mule-2569',
  'cyber-police-mule-handlers-chinese-boss-2569',
  'lopburi-cash-mule-fake-cyber-police-student-2569',
  'maesot-broker-teen-mule-account-2569',
  'pattaya-fake-cyber-police-qr-refund-2569',
  'cyber-police-corporate-mule-directors-2569',
  'cyber-police-buriram-teacher-cash-mule-2569',
  'cib-spell-investment-admin-korat-2569',
  'dsi-fake-police-kabinburi-mule-2569',
  'tourist-police-pattaya-fake-pea-qr-2569',
  'cyber-police-student-scam-sapan-sung-2569',
  'cib-fake-cyber-police-page-chonburi-2569',
  'highway-police-phangnga-mule-account-2569',
  'cib-online-investment-chumphon-arrest-2569',
  'cyber-police-khonkaen-refund-2569',
  'acsc-september-stats-2569',
  'acsc-weekly-6-12-sep-2569',
  'off-platform-shopping-scam-2569',
  'gen-z-scam-surge-2569',
  'acsc-august-weekly-2569',
  'acsc-elderly-protection-2569',
  'acsc-july-summer-spike-2569',
  'acsc-june-monthly-2569',
  'acsc-may-monthly-2569',
  'acsc-rescue-students-2-7m-2569',
  'acsc-stats-aug-sep-2569',
  'acsc-stats-february-2569',
  'acsc-stats-january-2569',
  'acsc-weekly-492m-march-2569',
  'acsc-weekly-april-2569',
  'aoc-1441-scam-report-guide-2025',
  'call-center-account-mule-2569',
  'call-center-bangkok-raid-2569',
  'call-center-bust-9-suspects-2569',
  'call-center-chiang-rai-network-2569',
  'call-center-khon-kaen-bust-2569',
  'cib-money-laundering-ring-2569',
  'cib-romance-scam-2569',
  'cib-sim-box-raid-2569',
  'deepfake-politician-impersonation-2569',
  'deepfake-scam-warning-2025',
  'deepfake-video-call-scam-2569',
  'fake-concert-ticket-bts-2569',
  'fake-concert-ticket-kpop-2569',
  'hotline-1441-report-guide-2569',
  'hotline-1441-success-stories-2569',
  'investment-scam-crypto-app-2569',
  'investment-scam-forex-2569',
  'investment-scam-gold-trading-2569',
  'investment-scam-line-group-2025',
  'job-scam-line-recruitment-2569',
  'job-scam-package-delivery-2569',
  'job-scam-remote-work-2569',
  'korean-scam-center-samut-prakan-2025-09',
  'mgronline-online-shopping-scam-2569',
  'money-laundering-crypto-exchange-2569',
  'money-laundering-sim-box-2569',
  'parcel-redelivery-scam-2569',
  'poipet-border-rescue-2569',
  'poipet-scam-compound-2569',
  'poipet-thai-workers-trapped-2569',
  'romance-scam-dating-app-2569',
  'sim-box-mae-sot-raid-2569',
  'sim-box-sms-banking-2569',
  'student-scam-part-time-job-2569',
  'student-scam-poipet-trick-2569',
  'student-scam-university-victim-2569',
  'thaipbs-scam-awareness-campaign-2569',
];

const NEWS_PAGE_COUNT = 6;

function today() {
  return new Date().toISOString().slice(0, 10);
}

function escXml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function urlEntry(loc, { priority, changefreq, lastmod }) {
  const full = loc.startsWith('http') ? loc : SITE + loc;
  return `  <url>
    <loc>${escXml(full)}</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>${changefreq}</changefreq>
    <priority>${priority}</priority>
  </url>`;
}

export async function getTopNumbers(env, limit = 50) {
  const cached = await env.SPAM_KV.get('seo:top-numbers');
  if (cached) {
    try {
      const list = JSON.parse(cached);
      if (Array.isArray(list) && list.length) {
        return list.slice(0, limit).map((x) => String(x.number || x).replace(/\D/g, '')).filter(Boolean);
      }
    } catch { /* fall through */ }
  }

  const scored = [];
  let cursor;
  do {
    const page = await env.SPAM_KV.list({ prefix: 'num:', cursor, limit: 500 });
    const values = await Promise.all(
      page.keys.map(async (k) => {
        const number = k.name.slice(4);
        const raw = await env.SPAM_KV.get(k.name);
        if (!raw) return null;
        try {
          const data = JSON.parse(raw);
          return { number, reports: data.reports || 0 };
        } catch {
          return null;
        }
      })
    );
    for (const v of values) {
      if (v) scored.push(v);
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor && scored.length < 500);

  scored.sort((a, b) => b.reports - a.reports);
  return scored.slice(0, limit).map((x) => x.number);
}

export async function buildSitemapXml(env) {
  const lastmod = today();
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ];

  for (const page of STATIC_PAGES) {
    lines.push(urlEntry(page.loc, { ...page, lastmod }));
  }

  lines.push(urlEntry('/thailand', { priority: '0.85', changefreq: 'weekly', lastmod }));
  // Only list the main province of each area code, and only when that code has reports; the rest are served noindex (see render-province-page.js).
  const codeCache = new Map();
  for (const [slug, prov] of PROVINCES) {
    if (!codeCache.has(prov.code)) codeCache.set(prov.code, await codeHasReports(env, prov.code));
    if (!codeCache.get(prov.code) || !isPrimaryProvince(slug)) continue;
    lines.push(urlEntry(`/${slug}`, { priority: '0.8', changefreq: 'daily', lastmod }));
  }

  lines.push(urlEntry('/prefix', { priority: '0.85', changefreq: 'weekly', lastmod }));
  for (const p of MOBILE_PREFIXES) {
    // prefixes with fewer than MIN_REPORTED_FOR_INDEX reported numbers are served noindex (render-prefix-page.js) — keep them out of the sitemap
    let hasReports = true;
    try {
      const page = await env.SPAM_KV.list({ prefix: 'num:' + p, limit: MIN_REPORTED_FOR_INDEX });
      hasReports = page.keys.length >= MIN_REPORTED_FOR_INDEX;
    } catch { /* keep listed on error */ }
    if (!hasReports || !INDEX_TEMPLATE_PAGES) continue;
    lines.push(urlEntry(`/prefix/${p}`, { priority: '0.8', changefreq: 'daily', lastmod }));
  }

  if (INDEX_TEMPLATE_PAGES) lines.push(urlEntry('/weekly', { priority: '0.85', changefreq: 'daily', lastmod }));
  lines.push(urlEntry('/monthly', { priority: '0.85', changefreq: 'weekly', lastmod }));
  for (const ym of INDEX_TEMPLATE_PAGES ? listMonths() : []) {
    lines.push(urlEntry(`/monthly/${ym}`, { priority: '0.8', changefreq: 'weekly', lastmod }));
  }

  for (const slug of BLOG_SLUGS) {
    if (THIN_NOINDEX.has(`blog/${slug}`)) continue;
    lines.push(urlEntry(`/blog/${slug}`, { priority: '0.75', changefreq: 'monthly', lastmod }));
  }

  for (const slug of NEWS_SLUGS) {
    if (THIN_NOINDEX.has(`news/${slug}`)) continue;
    lines.push(urlEntry(`/news/${slug}`, { priority: '0.78', changefreq: 'weekly', lastmod }));
  }

  // Only page 1 of the news listing is indexable; pages 2..NEWS_PAGE_COUNT are noindex,follow (scripts/paginate-news.mjs).
  // (/news-1 is already in STATIC_PAGES)

  const numbers = LIST_NUMBER_PAGES ? await getTopNumbers(env, 500) : [];
  for (const num of numbers) {
    if (!isValidThaiNumber(num)) continue;
    lines.push(urlEntry(`/check/${num}`, {
      priority: '0.7',
      changefreq: 'weekly',
      lastmod,
    }));
  }

  // Drop duplicate <loc>s (e.g. a static page also generated by a loop).
  const seen = new Set();
  const unique = lines.filter((line) => {
    const m = line.match(/<loc>([^<]+)<\/loc>/);
    if (!m) return true;
    if (seen.has(m[1])) return false;
    seen.add(m[1]);
    return true;
  });
  unique.push('</urlset>');
  return unique.join('\n');
}

/** Thai numbers we render: mobile 0[689] = 10 digits, landline = 9 digits. */
export function isValidThaiNumber(num) {
  if (/^0[689]\d{8}$/.test(num)) return true;
  return /^0[1-57]\d{7}$/.test(num);
}

export async function handleSitemapGet(env) {
  const cached = await env.SPAM_KV.get(CACHE_KEY);
  if (cached) {
    return new Response(cached, {
      status: 200,
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': `public, max-age=${CACHE_TTL_SEC}`,
      },
    });
  }

  const xml = await buildSitemapXml(env);
  await env.SPAM_KV.put(CACHE_KEY, xml, { expirationTtl: CACHE_TTL_SEC });

  return new Response(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': `public, max-age=${CACHE_TTL_SEC}`,
    },
  });
}

/** Bust sitemap cache (called after report or by cron ping). */
export async function invalidateSitemapCache(env) {
  await env.SPAM_KV.delete(CACHE_KEY);
}

// --- /sitemap-numbers.xml (index) + /sitemap-numbers-<n>.xml: every reported number ---

const NUMBERS_PER_SITEMAP = 5000;
async function getSitemapNumbers(env) {
  return (await getAllNumbersCached(env)).filter(isValidThaiNumber);
}

export async function buildNumbersSitemapIndexXml(env) {
  const numbers = await getSitemapNumbers(env);
  const chunks = Math.max(1, Math.ceil(numbers.length / NUMBERS_PER_SITEMAP));
  const lastmod = today();
  const lines = ['<?xml version="1.0" encoding="UTF-8"?>', '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'];
  for (let i = 1; i <= chunks; i++) {
    lines.push(`  <sitemap>\n    <loc>${SITE}/sitemap-numbers-${i}.xml</loc>\n    <lastmod>${lastmod}</lastmod>\n  </sitemap>`);
  }
  lines.push('</sitemapindex>');
  return lines.join('\n');
}

/** Returns null when the chunk does not exist. */
export async function buildNumbersSitemapXml(env, n) {
  const numbers = await getSitemapNumbers(env);
  const start = (n - 1) * NUMBERS_PER_SITEMAP;
  if (n < 1 || (start >= numbers.length && n !== 1)) return null;
  const lastmod = today();
  const lines = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'];
  for (const num of numbers.slice(start, start + NUMBERS_PER_SITEMAP)) {
    lines.push(urlEntry(`/check/${num}`, { priority: '0.6', changefreq: 'weekly', lastmod }));
  }
  lines.push('</urlset>');
  return lines.join('\n');
}

function xmlResponse(xml) {
  return new Response(xml, {
    status: 200,
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': `public, max-age=${CACHE_TTL_SEC}` },
  });
}

/** Routes /sitemap-numbers.xml and /sitemap-numbers-<n>.xml; null for other paths. */
export async function handleNumbersSitemapGet(env, path) {
  const m = path === '/sitemap-numbers.xml' ? null : path.match(/^\/sitemap-numbers-(\d{1,3})\.xml$/);
  if (path !== '/sitemap-numbers.xml' && !m) return null;
  // Keep a non-expiring last-good copy so a failed KV scan never serves a 5xx to crawlers.
  const backupKey = `seo:sitemap-backup:${path}`;
  try {
    const xml = m ? await buildNumbersSitemapXml(env, Number(m[1])) : await buildNumbersSitemapIndexXml(env);
    if (!xml) return new Response('Not found', { status: 404 });
    try {
      // Refresh the backup at most every 6h (KV writes are limited).
      const { metadata } = await env.SPAM_KV.getWithMetadata(backupKey);
      if (!metadata || Date.now() - (metadata.t || 0) > 6 * 3600 * 1000) {
        await env.SPAM_KV.put(backupKey, xml, { metadata: { t: Date.now() } });
      }
    } catch { /* best effort */ }
    return xmlResponse(xml);
  } catch (err) {
    try {
      const stale = await env.SPAM_KV.get(backupKey);
      if (stale) return xmlResponse(stale);
    } catch { /* fall through */ }
    return new Response('Sitemap temporarily unavailable', { status: 503, headers: { 'Retry-After': '120' } });
  }
}
