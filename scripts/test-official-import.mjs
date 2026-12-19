// Unit tests for official numbers in /api/lookup and for the number import script.
// Run with: npm test
import { onRequestGet as lookup } from '../functions/api/lookup.js';
import { OFFICIAL_NUMBERS, officialKind, officialAdvice } from '../functions/api/_official.js';
import { doneKey, mergeReport, parseImportFile, planFile } from './import-reported-numbers.mjs';

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  ok  - ${name}`); }
  else { failed++; console.error(`FAIL  - ${name}${detail ? '  (' + detail + ')' : ''}`); }
}

class MockKV {
  constructor(init = {}) { this.store = new Map(Object.entries(init)); }
  async get(k) { return this.store.has(k) ? this.store.get(k) : null; }
  async put(k, v) { this.store.set(k, String(v)); }
  async delete(k) { this.store.delete(k); }
}

async function ask(q, kv = new MockKV()) {
  const request = new Request('https://spaminthai.com/api/lookup?number=' + encodeURIComponent(q), {
    headers: { 'CF-Connecting-IP': '198.51.100.9' },
  });
  const res = await lookup({ request, env: { SPAM_KV: kv } });
  return { status: res.status, body: await res.json() };
}

// --- official numbers ---------------------------------------------------------
{
  const bank = await ask('1333');
  check('bank short code is answered as official', bank.status === 200 && bank.body.verdict === 'official', JSON.stringify(bank.body));
  check('bank answer carries kind bank', bank.body.kind === 'bank');
  check('bank answer warns about spoofed caller ID', /ปลอมเบอร์โชว์/.test(bank.body.advice || ''));

  const courier = await ask('02-017-8333');
  check('courier landline with dashes is official', courier.body.verdict === 'official' && courier.body.kind === 'delivery', JSON.stringify(courier.body));

  const intl = await ask('+66 2 888 8888');
  check('+66 form of an official number is official', intl.body.verdict === 'official' && intl.body.query === '028888888', JSON.stringify(intl.body));

  const gov = await ask('1441');
  check('AOC 1441 is official gov', gov.body.verdict === 'official' && gov.body.kind === 'gov');

  // Reports never turn an official number into "danger": the official answer comes first.
  const kv = new MockKV({ 'num:028888888': JSON.stringify({ reports: 9, categories: { scam: 9 } }) });
  const reported = await ask('028888888', kv);
  check('official answer wins over reports', reported.body.verdict === 'official');

  const unknownShort = await ask('1999');
  check('unknown short code is not official', unknownShort.body.verdict !== 'official' && !unknownShort.body.found, JSON.stringify(unknownShort.body));

  const normal = await ask('0838174587');
  check('ordinary number is not official', normal.status === 200 && normal.body.verdict !== 'official' && normal.body.found === false, JSON.stringify(normal.body));

  const kinds = {};
  for (const n of Object.keys(OFFICIAL_NUMBERS)) kinds[officialKind(n)] = (kinds[officialKind(n)] || 0) + 1;
  check('official numbers per kind', JSON.stringify(kinds) === JSON.stringify({ gov: 17, bank: 10, delivery: 10, telco: 2, company: 1 }), JSON.stringify(kinds));

  const telco = await ask('1888');
  check('NT 1888 is official telco with spoof warning', telco.body.verdict === 'official' && telco.body.kind === 'telco' && telco.body.advice.includes('ปลอมเบอร์โชว์'), JSON.stringify(telco.body));
  const dol = await ask('02-141-5555');
  check('Department of Lands call center is official gov', dol.body.verdict === 'official' && dol.body.kind === 'gov', JSON.stringify(dol.body));
  check('every kind warns about spoofed caller ID',
    ['1441', '1333', '1545', '1888', '025587500'].every((n) => officialAdvice(n).includes('ปลอมเบอร์โชว์')));
}

// --- import script ------------------------------------------------------------
{
  const text = JSON.stringify({
    source: 'test',
    entries: [
      { number: '0838174587', category: 'scam' },
      { number: '083-817-4587', category: 'scam' },   // duplicate after normalising
      { number: '024229610', category: 'callcenter' },
      { number: '1333', category: 'scam' },          // official short code: invalid as a report
      { number: '028888888', category: 'scam' },      // official landline: never imported
      { number: '0812345678', category: 'safe' },     // category not allowed for imports
      { number: '12345', category: 'scam' },
    ],
  });
  const parsed = parseImportFile(text, 'x.json');
  check('import keeps the two valid numbers', parsed.entries.length === 2, JSON.stringify(parsed.entries));
  const reasons = parsed.skipped.map((s) => s.reason).sort().join(',');
  check('import skips duplicate, official, bad category and invalid', reasons === 'bad_category,duplicate,invalid_number,invalid_number,official', reasons);

  const merged = mergeReport(JSON.stringify({ reports: 4, categories: { scam: 3, ads: 1 }, lastReport: 'old' }), 'scam', 'NOW');
  check('merge adds one report and keeps old ones', merged.reports === 5 && merged.categories.scam === 4 && merged.categories.ads === 1 && merged.lastReport === 'NOW');
  const fresh = mergeReport(null, 'callcenter', 'NOW');
  check('merge creates a new record', fresh.reports === 1 && fresh.categories.callcenter === 1);

  const kv = new MockKV({ 'numrm:024229610': '{}' });
  const plan = await planFile(kv, 'data/imports/pending/x.json', parsed, 'NOW');
  check('number removed by admin is not re-added', plan.writes.length === 1 && plan.removed[0] === '024229610');

  kv.store.set(doneKey('data/imports/pending/x.json'), '{}');
  check('file already imported is skipped', (await planFile(kv, 'data/imports/pending/x.json', parsed, 'NOW')) === null);
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
