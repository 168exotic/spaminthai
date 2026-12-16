// Guards for /llms.txt (AI-readable site summary, llmstxt.org format).
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const txt = readFileSync(new URL('../llms.txt', import.meta.url), 'utf8');
let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };

ok(txt.startsWith('# SpamInThai\n'), 'starts with H1 site name');
ok(/^> .+/m.test(txt), 'has blockquote summary');
ok(txt.includes('มีรายงานจากผู้ใช้'), 'tells AI to cite results as "reported by users"');

// No real phone numbers: any 9-10 digit run (with optional dashes/spaces) is forbidden.
const phoneLike = txt.replace(/id=com\.jarvis\.callblocker/g, '').match(/(?<!\d)0\d(?:[-\s]?\d){7,8}(?!\d)/g);
ok(!phoneLike, `no real phone numbers in llms.txt: ${phoneLike}`);

// Links: only our domain or the Google Play listing; never APK / legacy download page.
const links = [...txt.matchAll(/\]\((https?:\/\/[^)\s]+)\)/g)].map(m => m[1]);
ok(links.length >= 10, 'has links');
for (const u of links) {
  ok(u.startsWith('https://spaminthai.com/') ||
     u === 'https://play.google.com/store/apps/details?id=com.jarvis.callblocker', `allowed link: ${u}`);
  ok(!/\.apk|\/download(\/|$)/.test(u), `no APK/download link: ${u}`);
}

// Every published blog article must be listed so AI assistants can find and cite it.
// Articles not yet grouped by hand are added under LATEST_HEADING by scripts/build-llms-txt.mjs
// (deploy.yml runs it), so a new daily article never breaks this test or leaves llms.txt stale.
const { BLOG_POSTS } = await import('../functions/api/blog-posts.js');
const { withAllPosts, LATEST_HEADING } = await import('./build-llms-txt.mjs');
const served = withAllPosts(txt, BLOG_POSTS);
for (const { slug } of BLOG_POSTS) {
  ok(served.includes(`](https://spaminthai.com/blog/${slug})`), `llms.txt (as deployed) lists blog/${slug}`);
}
const fake = [{ slug: 'zz-test-new', title: 'ทดสอบ [ใหม่]', desc: 'คำอธิบาย' }];
const withNew = withAllPosts(txt, fake);
ok(withNew.includes('- [ทดสอบ ใหม่](https://spaminthai.com/blog/zz-test-new): คำอธิบาย'), 'new article added with title + desc (brackets stripped)');
ok(withNew.indexOf(LATEST_HEADING) < withNew.indexOf('## เกี่ยวกับเว็บและนโยบาย'), 'auto section sits inside the Articles part');
ok(withAllPosts(withNew, fake) === withNew, 'generator is idempotent');
ok(withAllPosts(withNew, []) === withAllPosts(txt, []), 'auto section disappears once every article is grouped by hand');

console.log(`test-llms-txt: ${n} checks passed`);
