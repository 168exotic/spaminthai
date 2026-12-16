// Keeps /llms.txt listing every blog article so AI assistants (ChatGPT, Gemini, Perplexity, Claude)
// can find and cite it. Articles are grouped by hand under "### " sections in llms.txt; any article in
// BLOG_POSTS that is not listed yet is added automatically under LATEST_HEADING (newest first), so a
// new daily article never makes llms.txt stale. Move it to the right section by hand later if you like.
//
//   node scripts/build-llms-txt.mjs          rewrite llms.txt in place (deploy.yml runs this)
//   node scripts/build-llms-txt.mjs --check  exit 1 if llms.txt would change
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const LATEST_HEADING = '### บทความล่าสุด (Latest articles)';
const BEFORE = '\n## เกี่ยวกับเว็บและนโยบาย';

const clean = (s) => String(s || '').replace(/[\[\]\n\r]/g, ' ').replace(/\s+/g, ' ').trim();

export function withAllPosts(txt, posts) {
  // Drop the auto section first so it is rebuilt from scratch (keeps it free of duplicates).
  const base = txt.replace(new RegExp(`\\n${LATEST_HEADING.replace(/[()[\]]/g, '\\$&')}\\n[\\s\\S]*?(?=\\n## |\\n### )`), '');
  const missing = posts.filter(({ slug }) => !base.includes(`](https://spaminthai.com/blog/${slug})`));
  if (!missing.length) return base;
  const lines = missing.map(({ slug, title, desc }) =>
    `- [${clean(title)}](https://spaminthai.com/blog/${slug})${desc ? `: ${clean(desc)}` : ''}`);
  const block = `\n${LATEST_HEADING}\n\n${lines.join('\n')}\n`;
  const at = base.indexOf(BEFORE);
  return at === -1 ? `${base.trimEnd()}\n${block}` : base.slice(0, at) + block + base.slice(at);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { BLOG_POSTS } = await import('../functions/api/blog-posts.js');
  const file = new URL('../llms.txt', import.meta.url);
  const txt = readFileSync(file, 'utf8');
  const out = withAllPosts(txt, BLOG_POSTS);
  if (process.argv.includes('--check')) {
    if (out !== txt) { console.error('llms.txt is missing blog articles: run node scripts/build-llms-txt.mjs'); process.exit(1); }
    console.log('llms.txt lists every blog article');
  } else {
    if (out !== txt) writeFileSync(file, out);
    console.log(out === txt ? 'llms.txt already up to date' : 'llms.txt: added missing blog articles');
  }
}
