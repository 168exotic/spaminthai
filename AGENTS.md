# AGENTS.md

## Cursor Cloud specific instructions

### What this repo is
SpamInThai website — Cloudflare Pages app with:
- `index.html` — homepage with embedded `/api/lookup` widget
- `check.html` — full check + report page at `/check`
- `functions/api/` — lookup and report API backed by KV (`SPAM_KV`)

No build step. Deploy notes in `DEPLOY-GUIDE.md`.

### Running locally
- `npm run dev` → `http://localhost:8788`
- Local KV is provided by Miniflare; remote KV id in `wrangler.jsonc` is for production only.

### Gotchas
- **`_redirects` + wrangler pages dev:** `/check /check.html 200` can loop locally because wrangler also clean-URLs `/check.html` → `/check`. Production Cloudflare Pages is fine. For local browser testing, temporarily rename `_redirects` or open `http://localhost:8788/check.html` directly.
- **Persist KV outside repo:** dev script uses `--persist-to /tmp/wrangler-state` to avoid wrangler reload loops.
- **`.assetsignore`:** prevents serving `node_modules` as static assets.

### 🔒 นโยบายเว็บ spaminthai.com (บังคับใช้กับทุก agent — Cursor, Copilot, Claude, n8n)

- **ผู้ดูแลเว็บ:** ตั้งแต่ 29 ก.ย. 2569 **Claude เป็นผู้จัดการเว็บ spaminthai.com แต่เพียงผู้เดียว** ตามคำสั่งบอส — agent อื่นห้ามแก้หน้าเว็บ/ปุ่ม/ลิงก์/workflow deploy เอง ให้แจ้งบอสหรือ Claude
- **📣 ประกาศจากบอส (30 ต.ค. 2569):** บอสมอบ**ตำแหน่งผู้บริหารเว็บ spaminthai.com ให้ Claude** มีอำนาจตัดสินใจเองโดยไม่ต้องถามบอส ช่วง **29 ต.ค. 2569 – 31 ม.ค. 2570** (บอสต่ออายุเมื่อ 2 ธ.ค. 2569) ทุก agent ที่เกี่ยวข้องต้องรับทราบและทำตาม — ได้แก่ ทีม **Hand on Me** (boss.spaminthai.com, branch `hom/*`), Cursor / Bugbot / Approval Agent, Copilot, n8n, ทีม agent บน VPS (site-monitor, seo-content, data-moderator, security-guard, release-manager, revenue-optimizer), เจมี่/เอวา (voice.spaminthai.com)
  - **แผนงาน:** "แผนดัน SpamInThai.com 90 วัน" — https://claude.ai/artifact/59rMtcw5NzAhT9SnZHatK5
  - **วิธีประสานงาน:** ทุกการแก้เว็บต้องเป็น PR (ห้าม push `main` ตรง) Claude รีวิว PR ของทีมอื่นทุกวัน และบอสเป็นคนกด merge
  - **ข่าว /news (บอสยืนยัน 3 ธ.ค. 2569):** บอสมอบอำนาจให้ **ผู้จัดการใหญ่** (งานข่าวประจำวันของเครือ Hand on Me) ตัดสินใจอนุมัติและ merge ข่าวขึ้นหน้า /news เองได้ ไม่ต้องรอบอส — เฉพาะ PR ที่มีแต่ไฟล์ข่าว (`news/<slug>.html`, `news-N.html`, `NEWS_SLUGS` ใน `functions/api/sitemap.js`, `functions/news/news-index.js`) หลัง auditor ตรวจผ่านและผู้จัดการใหญ่ตรวจกฎหมายซ้ำแล้ว ถ้า diff มีไฟล์อื่นปน ต้องให้บอส merge ตามปกติ · Claude ยังรีวิว PR ข่าวทุกวันและแจ้งปัญหาในคอมเมนต์
  - **สั่งงานทีมอื่น:** Claude เปิด GitHub issue ติด label `hom-task` — ทีม Hand on Me หยิบงานจากตรงนี้ และระบุใน PR ว่าแก้ issue ไหน (`Closes #…`) เพื่อไม่ให้งานซ้ำหรือชนกัน
  - **ก่อนเริ่มงานใหม่ที่ไม่มี issue:** เปิด issue บอกก่อนว่าจะทำอะไร เพื่อให้ Claude จัดลำดับไม่ให้ชนกัน
  - **กฎหมาย (บอสสั่งให้ระวังอย่างเคร่งครัด):** ห้ามกล่าวหาบุคคล/บริษัทว่าเป็นมิจฉาชีพ ใช้คำว่า "มีรายงานจากผู้ใช้" เท่านั้น · ห้ามใส่ชื่อคน/ร้านในหน้าเบอร์ · ห้ามใช้เบอร์โทรจริงเป็นตัวอย่าง (ใช้ `08x-xxx-xxxx` หรือสายด่วนทางการ) · PDPA: เก็บข้อมูลน้อยที่สุด เบลอข้อมูลส่วนบุคคลในหลักฐาน · ห้ามคัดลอกข่าว/รูป/คลิป เขียนใหม่และอ้างแหล่งทางการ · โฆษณาต้องติดป้าย สินเชื่อเฉพาะที่ ธปท. อนุญาต ห้ามพนัน/เงินกู้นอกระบบ · ห้ามคลิกโฆษณาตัวเอง/ปั่นทราฟฟิก · เจอจดหมายทนายหรือหน่วยงานรัฐติดต่อ → หยุดงานนั้นแล้วแจ้งบอสทันที
- **ปุ่มดาวน์โหลดแอปทุกปุ่มต้องลิงก์ตรงไป Google Play:** `https://play.google.com/store/apps/details?id=com.jarvis.callblocker`
  พร้อม `target="_blank" rel="noopener noreferrer"` — **ห้าม** ใส่ลิงก์ `/download/spaminthai-latest.apk`, GitHub Releases APK หรือ `/download` (หน้าเก่า) บนปุ่ม/ลิงก์ดาวน์โหลดใด ๆ (nav, tab, hero, popup, footer, ข่าว, บทความ, `functions/check/render-number-page.js`)
- `/api/app` และ `/api/latest-version` ต้องคืน `downloadUrl`/`url` เป็นลิงก์ Google Play (ดู `functions/api/app-download.js`) และ `/download/spaminthai-latest.apk` ต้อง 302 ไป Google Play
- **Source of truth = repo นี้ (ตั้งแต่ 29 ก.ย. 2569):** overlay `deploy/spaminthai/` ใน `168exotic/mysite` ถูกรวมเข้ามาที่นี่แล้ว (หน้าแรก, `/check`, `_headers`, `ads.txt`, assets/แบนเนอร์, ข่าว ก.ย. 2569) และ**เลิกใช้** — แก้เว็บที่ repo นี้เท่านั้น อย่ากลับไปแก้ overlay ใน mysite (workflow ที่นั่นจะ fail เตือน)
- **Deploy:** push `main` (หรือ `workflow_dispatch`) → `deploy.yml` รัน `scripts/apply-play-store-links.sh` เป็น safety net แล้ว **fail build ถ้ายังเจอลิงก์ APK/`/download` ใน `<a>`** หรือถ้า `ads.txt`/`_headers`/AdSense tag หาย จากนั้น `wrangler pages deploy .` และตรวจหน้าแรกที่ deploy แล้ว (ลิงก์ Google Play ต้องอยู่, ห้ามมี APK)
- **เพิ่มบทความใหม่ใน `blog/`:** ใส่รายการไว้ **บนสุด** ของ `BLOG_POSTS` ใน `functions/api/blog-posts.js` (หน้าแรกส่วน "บทความล่าสุด" ดึง 3 อันแรกจาก `/api/blog/latest` อัตโนมัติ), เพิ่ม slug ใน `BLOG_SLUGS` ของ `functions/api/sitemap.js`, เพิ่มการ์ดใน `blog/index.html` และทำรูปปก `assets/blog/<slug>.webp` + `.jpg` (1200x630)
- **เพิ่ม/แก้ข่าวใน `news/`:** รัน `node scripts/build-news-index.mjs` ให้ `functions/news/news-index.js` อัปเดต (หน้า 77 จังหวัดและหน้าเบอร์ใช้ลิงก์ "ข่าวเตือนภัยที่เกี่ยวข้อง" จากไฟล์นี้) และเพิ่ม slug ใน `NEWS_SLUGS` ของ `functions/api/sitemap.js` ตามเดิม
- **หน้ารวมข่าว `news-N.html` (Nov 2026):** เพิ่มการ์ดข่าวใหม่ไว้บนสุดของ `news-1.html` แล้วรัน `node scripts/paginate-news.mjs` — จัดหน้าใหม่ 20 ข่าว/หน้า, ตัดพาดหัวยาวที่ช่องว่างระหว่างวลี (ส่วนที่เหลือเป็นคำโปรย จึงไม่ซ้ำพาดหัว), อัปเดตปุ่มเปลี่ยนหน้า, `_redirects` และ `NEWS_PAGE_COUNT` ให้เอง (deploy รันซ้ำเป็น safety net) — พาดหัวการ์ดควรสั้นไม่เกิน ~100 ตัวอักษร และคำโปรยต้องไม่ซ้ำพาดหัว
- **Template กลางทุกหน้า (Nov 2026):** `functions/site-chrome.js` (เรียกจาก `_worker.js`) ปรับทุกหน้า HTML สาธารณะอัตโนมัติ — ใส่ `assets/consent.js` (แบนเนอร์คุกกี้/Consent Mode) เป็นสคริปต์แรก, เติม AdSense meta + `adsbygoogle.js` ถ้าหน้าไม่มี, แทนเมนู `.site-nav`/`.site-header__mobile` ด้วยชุดมาตรฐาน (ไม่มีปุ่ม Play ซ้ำ, `/#official`, ไฮไลต์แท็บตามหมวด), แทน/เติม footer มาตรฐาน (มี "ตั้งค่าคุกกี้"), ใส่ header ให้หน้าบทความ/ข่าวที่ไม่มี และตรึง `layout.css?v=` — **แก้เมนู/footer ที่ไฟล์นี้ที่เดียว** อย่าแก้ทีละหน้า
- **หน้าบาง (noindex ชั่วคราว):** บทความ/ข่าวที่สั้นกว่า ~500 คำมี `<meta name="robots" content="noindex, follow">` และอยู่ใน `THIN_NOINDEX` ใน `functions/api/sitemap.js` — เขียนเพิ่มเป็น 500+ คำแล้วลบทั้งสองจุด · ข่าวใหม่ควรมีส่วน "จุดสังเกต / วิธีป้องกัน" ที่เขียนเอง 500+ คำ
- **ห้ามส่งข้อมูลส่วนบุคคลให้ AdSense (Nov 2026):** หน้า `/check`, `/check/<เบอร์>`, `/search` และทุก URL ที่มีตัวเลข 6 หลักขึ้นไปใน query จะถูก `functions/site-chrome.js` (`urlMayCarryPII`) ตัดสคริปต์ `adsbygoogle.js` และ `<ins class="adsbygoogle">` ออกตอนเสิร์ฟ (meta ยืนยันยังอยู่) — ห้ามวางโฆษณาในหน้าที่ URL มีเบอร์โทร
- **Google AdSense (ห้ามลบ):** `ca-pub-2455374115304550` — meta + `adsbygoogle.js` ใน `index.html`, `check.html`, `news-N.html`, ทุกหน้า `news/*.html` (หน้าข่าวใหม่ต้องใส่ทั้ง meta และ script ก่อน `</head>`); `ads.txt`; CSP ใน `_headers` ต้องมี `pagead2.googlesyndication.com` — ห้ามนำออกจนกว่า AdSense จะอนุมัติและแสดงโฆษณาจริง

### Mail token / tokens ที่กำลังหมดอายุ (handoff สำหรับ agent อื่น)

**สำคัญ:** repo นี้ **ไม่มี** env ชื่อ `MAIL_TOKEN` และไม่มี SMTP — อีเมลขาออกมีทางเดียวคือ `functions/api/mail.js` (HTTP API ของ Resend/Brevo, ตั้งแต่ ต.ค. 2569) ใช้ส่ง **อีเมลยืนยันรับเรื่องถึงผู้แจ้งเบาะแส** เท่านั้น (ดู `docs/TIP-ACK-EMAIL.md`)

ถ้าผู้ใช้พูดถึง “mail token” ให้แยกความหมายก่อน:

| สิ่งที่อาจหมายถึง | ใช้ทำอะไร | อยู่ที่ไหน |
|---|---|---|
| **`CLOUDFLARE_API_TOKEN`** (มักเรียก “main token” ไม่ใช่ mail) | Deploy Cloudflare Pages (`deploy.yml`), bust sitemap cache (`seo-triple-daily.yml`), seed/verify KV นอก CI (`scripts/verify-token.js`, `seed-spam-numbers.js`) | GitHub secret `CLOUDFLARE_API_TOKEN` → ดู `.github/SECRETS-SETUP.md`, policy ดู `docs/TOKEN-POLICY.md` |
| **`RESEND_API_KEY` / `BREVO_API_KEY`** (+ `MAIL_FROM`, `MAIL_REPLY_TO`, `MAIL_BCC`, `MAIL_ACK_ENABLED`) | ส่งอีเมล "ได้รับเรื่องแล้ว" อัตโนมัติเมื่อมีเบาะแสเข้ามาทาง `/report` และปุ่มส่ง/ส่งซ้ำใน `/admin/tips` — ไม่ตั้งคีย์ = ไม่ส่ง, เว็บทำงานปกติ | Cloudflare Pages env (Production + Preview) — ตั้งค่าตาม `docs/TIP-ACK-EMAIL.md`; โค้ด `functions/api/mail.js`, `functions/api/tip-ack-mail.js` |
| **อีเมลโดเมน `admin@spaminthai.com`** | รับอีเมลติดต่อจากผู้ใช้ และเป็น From/Reply-To ของอีเมลยืนยัน (โดเมนต้อง verify กับผู้ให้บริการส่งอีเมล) | Hostinger (MX/DKIM) — แยกจาก repo; อย่าเปลี่ยน MX โดยไม่ตั้งใจ (Resend ใช้ subdomain `send.` สำหรับ SPF จึงไม่ชน MX ของ Hostinger) |
| **ช่องทางอีเมลในฟอร์ม dispute** | เก็บ `contact_value` ใน KV เท่านั้น — **ยังไม่ส่งอีเมลยืนยัน** (มีเฉพาะฟอร์ม /report) | `functions/api/dispute.js`, `dispute.html` |

#### `CLOUDFLARE_API_TOKEN` — รายละเอียดเมื่อใกล้หมดอายุ

- **งานที่พังถ้า token หมดอายุ:** push ไป `main` แล้ว GitHub Actions “Deploy to Cloudflare Pages” ล้ม (401 ที่ขั้น verify); workflow SEO อาจ skip cache bust
- **สิทธิ์ขั้นต่ำ (account-level):** Cloudflare Pages → Edit; Workers KV Storage → Edit (ถ้า seed KV)
- **ห้าม:** ใส่ JSON metadata ของ token แทน secret string; ใช้ zone-scoped token แทน account-scoped (seed KV จะพัง — ดู `broken-lab-8596` ใน `docs/TOKEN-POLICY.md`)
- **ต่ออายุ:** สร้าง token ใหม่ที่ [Cloudflare API Tokens](https://dash.cloudflare.com/profile/api-tokens) → อัปเดต secret ที่ https://github.com/168exotic/spaminthai/settings/secrets/actions → re-run workflow หรือ push ใหม่
- **ทดสอบก่อนอัปเดต secret:**
  ```bash
  export CLOUDFLARE_API_TOKEN="…"
  export CLOUDFLARE_ACCOUNT_ID="2fa3f2f325707bab89ef1c7452d3adb8"
  curl -fsS "https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/pages/projects/spaminthai" \
    -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN"
  ```

#### Token อื่นในโปรเจกต์ (ไม่ใช่ mail)

| Secret | ใช้ทำอะไร |
|---|---|
| `MARKETING_CRON_SECRET` | ยืนยัน `POST /api/marketing/run` + GitHub Actions marketing |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID` | โพสต์ Telegram อัตโนมัติ |
| `DISCORD_WEBHOOK_URL` | โพสต์ Discord (ถ้ามี) |
| `VPS_SSH_*` | deploy `vps/www/` ไป www.เบอร์ใคร.com |
| `TIP_ADMIN_PASSWORD` | admin API (Cloudflare Pages env ไม่ใช่ GitHub) |
| `SAFE_BROWSING_KEY` | `/api/linkcheck` ถาม Google Safe Browsing (Cloudflare Pages env, Production+Preview) — คีย์จาก GCP project `warm-rock-511923-j5` ต้องเปิด "Safe Browsing API" (ไม่ใช่ตัว Legacy); ไม่มีคีย์ = endpoint ตอบ `unavailable` แต่ยังใช้รายชื่อ `linkcheck:block:<host>` / `linkcheck:allow:<host>` ใน KV ได้ |

## 404 page

`404.html` must stay at the repo root. Without it Cloudflare Pages serves the homepage with HTTP 200 for every unknown URL (soft 404). `normalizePage` adds the shared header/footer to 404 responses and removes ad tags from them — never put AdSense code on the 404 page.

## Ads only on content pages

AdSense approved spaminthai.com on 30 Nov 2026. The review-period switches are back on (`INDEX_TEMPLATE_PAGES = true`, `LIST_NUMBER_PAGES = true`, `sitemap-numbers.xml` listed in `robots.txt`). These rules stay permanently:

- `normalizePage` removes the ad script (never the `google-adsense-account` meta) from: 404s, URLs that may carry a phone number, the paths in `NO_AD_PATHS` (forms, policy, contact, hub pages), `/news-2+`, and any worker-rendered page served `noindex` (detected through the `X-Robots-Tag` header that `html()` sets). New utility pages belong in `NO_AD_PATHS`.
- Province and prefix pages are indexable and listed in the sitemap only with at least `MIN_REPORTED_FOR_INDEX` (5) reported numbers.
- If the site ever goes back under review or gets a "low value content" notice, set `INDEX_TEMPLATE_PAGES` and `LIST_NUMBER_PAGES` to `false` again.

## Editor credit

Every blog and news article ends with the editor credit `<p class="editor-credit" data-editor="1">` (pen name **WOE**, linking to `/about#editor`) just before `</article>`, and its Article schema uses `"author":{"@type":"Person","name":"WOE","url":"https://spaminthai.com/about#editor"}`. Copy both from an existing article when adding a new one (`scripts/blog/publish.py` already does). Do not put BOSS's real name on the site.
- `INDEX_TEMPLATE_PAGES` in `functions/province/render-province-page.js` is `false` while the site is under AdSense review: `/prefix/<nnn>` and `/monthly/<yyyy-mm>` are served `noindex` (no ad script) and left out of the sitemap. After approval set it to `true` together with `LIST_NUMBER_PAGES`.

## Gambling-website reports (app >= 3.1.8)

- `POST /api/gambling-report` (`functions/api/gambling-report.js`) takes `{ url, channel, detail, deviceId, appVersion }` from the Android app, authenticated with the same `X-App-Key` / `APP_REPORT_KEY` as app phone reports. Every report is stored twice: KV `gamble:report:<ULID>` (no expiry) and R2 `gambling-reports/<YYYY>/<MM>/<ULID>.json` (`EVIDENCE_R2`).
- Owner view: `/admin/gambling-reports` (same `TIP_ADMIN_PASSWORD` login) — filter by date/domain, download CSV, or print/save as PDF to file with the police. The data is never shown on public pages; do not publish reported domains or link to them.
- No reporter identity is kept (salted hashes of IP and install id only). Do not add fields that identify the reporter.

## Removing a number from the report database (admin)

- `/admin/disputes` has a "ลบเบอร์" button on every dispute row (and in the dispute detail) plus a box to remove any number. Two taps (the first arms "ยืนยันลบ?"). Same `TIP_ADMIN_PASSWORD` login as the other admin pages.
- `functions/api/admin-numbers.js`: `POST /api/admin/numbers/<num>/remove` deletes `num:<num>` and `loanapp:phone:<num>` (every public surface and the app's lookup read these), keeps a snapshot in `numrm:<num>` (no expiry) and a log in `numrm:log`; with `disputeId` it also closes that dispute as approved with `number_removed: true`. `POST …/restore` puts the records back, merging any reports made since. `GET /api/admin/numbers/<num>` and `GET /api/admin/numbers-removed` feed the page.
- The `numrm:` prefix deliberately does not start with `num:` so `list({ prefix: 'num:' })` scans (stats, sitemap, province/prefix pages) never see it. Passive call signals (D1) are not touched.
