// /admin/gambling-reports — list, filter, CSV export and print view of gambling-website
// reports sent from the app. External file (CSP has no 'unsafe-inline').
const KEY_STORAGE = 'spaminthai_admin_key';
let adminKey = localStorage.getItem(KEY_STORAGE) || '';
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = (ts) => { try { return new Date(ts).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' }); } catch { return ts || '-'; } };
const CHANNEL = { sms: 'SMS', line: 'LINE', facebook: 'Facebook', tiktok: 'TikTok', call: 'โทรศัพท์', website: 'เว็บไซต์/โฆษณา', other: 'อื่น ๆ' };

async function api(path, opts = {}) {
  const res = await fetch(path, { ...opts, headers: { 'X-Admin-Key': adminKey, ...(opts.headers || {}) } });
  if (res.status === 401) throw new Error('unauthorized');
  return res;
}

function query(extra = {}) {
  const p = new URLSearchParams();
  const set = (k, v) => { if (v) p.set(k, v); };
  set('from', $('fromDate').value);
  set('to', $('toDate').value);
  set('host', $('hostFilter').value.trim());
  set('q', $('qFilter').value.trim());
  Object.entries(extra).forEach(([k, v]) => set(k, v));
  const s = p.toString();
  return '/admin/api/gambling-reports' + (s ? `?${s}` : '');
}

async function loadRows(extra = {}) {
  const res = await api(query(extra));
  const data = await res.json();
  const rows = data.reports || [];
  const hosts = data.hosts || [];

  $('countMeta').textContent = `พบ ${rows.length} รายงาน จาก ${hosts.length} เว็บไซต์ (ทั้งหมดในระบบ ${data.total || 0} รายงาน) · สำรอง R2: ${data.backup ? 'เปิดใช้งาน' : 'ยังไม่ได้ผูก bucket'}`;
  const range = [$('fromDate').value, $('toDate').value].filter(Boolean).join(' ถึง ') || 'ทั้งหมด';
  $('printMeta').textContent = `ช่วงวันที่: ${range} · ${rows.length} รายงาน / ${hosts.length} เว็บไซต์ · พิมพ์เมื่อ ${fmt(Date.now())}`;

  const hb = $('hostsBody'); hb.innerHTML = '';
  hosts.forEach((h, i) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${i + 1}</td><td class="url">${esc(h.host)}</td><td>${h.count}</td><td>${fmt(h.first_at)}</td><td>${fmt(h.last_at)}</td>`;
    hb.appendChild(tr);
  });

  const body = $('rowsBody'); body.innerHTML = '';
  $('emptyState').classList.toggle('hidden', rows.length > 0);
  rows.forEach((r, i) => {
    const tr = document.createElement('tr');
    // URLs are shown as plain text on purpose — never a clickable link to a gambling site.
    tr.innerHTML = `<td>${i + 1}</td><td>${fmt(r.created_at)}</td><td class="url">${esc(r.url)}</td>
      <td>${esc(CHANNEL[r.channel] || r.channel || '')}</td><td>${esc(r.detail || '')}</td><td class="url">${esc(r.id)}</td>
      <td class="noprint"><button type="button" class="btn-del" data-id="${esc(r.id)}">ลบ</button></td>`;
    body.appendChild(tr);
  });
}

async function downloadCsv() {
  const res = await api(query({ format: 'csv' }));
  if (!res.ok) return;
  const blob = await res.blob();
  const name = (res.headers.get('Content-Disposition') || '').match(/filename="([^"]+)"/);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name ? name[1] : 'spaminthai-gambling-reports.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

function showApp() { $('loginCard').classList.add('hidden'); $('app').classList.remove('hidden'); }
function showLogin() { $('loginCard').classList.remove('hidden'); $('app').classList.add('hidden'); }

async function tryLogin() {
  adminKey = $('adminKey').value || adminKey;
  try {
    const res = await api('/admin/api/gambling-reports');
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      if (d.error === 'admin_not_configured') { $('configErr').classList.remove('hidden'); }
      else { $('loginErr').classList.remove('hidden'); }
      throw new Error('bad');
    }
    localStorage.setItem(KEY_STORAGE, adminKey);
    $('loginErr').classList.add('hidden'); $('configErr').classList.add('hidden');
    showApp(); await loadRows();
  } catch {
    if (!$('configErr').classList.contains('hidden')) return;
    showLogin();
  }
}
// Delete: first tap arms the button ("ยืนยันลบ?"), second tap within 4 s deletes.
// No window.confirm() — works the same on phones and keeps the page scriptable.
$('rowsBody').addEventListener('click', async (e) => {
  const btn = e.target.closest('.btn-del');
  if (!btn) return;
  if (!btn.classList.contains('armed')) {
    btn.classList.add('armed');
    btn.textContent = 'ยืนยันลบ?';
    clearTimeout(btn._t);
    btn._t = setTimeout(() => { btn.classList.remove('armed'); btn.textContent = 'ลบ'; }, 4000);
    return;
  }
  clearTimeout(btn._t);
  btn.disabled = true;
  btn.textContent = 'กำลังลบ…';
  try {
    const res = await api(`/admin/api/gambling-reports/${encodeURIComponent(btn.dataset.id)}/delete`, { method: 'POST' });
    if (!res.ok) throw new Error(String(res.status));
    await loadRows();
  } catch (err) {
    if (err.message === 'unauthorized') { showLogin(); return; }
    btn.disabled = false;
    btn.classList.remove('armed');
    btn.textContent = 'ลบไม่สำเร็จ';
  }
});
$('loginBtn').addEventListener('click', tryLogin);
$('adminKey').addEventListener('keydown', (e) => { if (e.key === 'Enter') tryLogin(); });
$('refreshBtn').addEventListener('click', () => loadRows());
$('rebuildBtn').addEventListener('click', () => loadRows({ rebuild: '1' }));
$('csvBtn').addEventListener('click', downloadCsv);
$('printBtn').addEventListener('click', () => window.print());
['fromDate', 'toDate'].forEach((id) => $(id).addEventListener('change', () => loadRows()));
['hostFilter', 'qFilter'].forEach((id) => $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') loadRows(); }));
$('logoutBtn').addEventListener('click', () => { localStorage.removeItem(KEY_STORAGE); adminKey = ''; showLogin(); });
if (adminKey) tryLogin();
