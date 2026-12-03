// Extracted from /admin/disputes.html (inline <script> removed for CSP without 'unsafe-inline').
const KEY_STORAGE = 'spaminthai_admin_key';
let adminKey = localStorage.getItem(KEY_STORAGE) || '';
let relLabels = {}, contactLabels = {};
let currentId = null;

const $ = (id) => document.getElementById(id);

function headers() {
  return { 'X-Admin-Key': adminKey, 'Content-Type': 'application/json' };
}

function statusBadge(s, removed) {
  const map = { pending:'รอตรวจ', approved:'รับรองแล้ว', rejected:'ปฏิเสธ' };
  if (removed) return '<span class="badge removed">ลบเบอร์แล้ว</span>';
  return `<span class="badge ${s}">${map[s] || s}</span>`;
}

// ---- remove a number from the system -------------------------------------
// Two taps: the first arms the button ("ยืนยันลบ?"), the second within 4 s acts.
function armOrGo(btn, label) {
  if (btn.classList.contains('armed')) {
    clearTimeout(btn._t);
    btn.classList.remove('armed');
    return true;
  }
  btn.classList.add('armed');
  btn.textContent = 'ยืนยันลบ?';
  clearTimeout(btn._t);
  btn._t = setTimeout(() => { btn.classList.remove('armed'); btn.textContent = label; }, 4000);
  return false;
}

function digitsOf(v) {
  let d = String(v || '').replace(/\D/g, '');
  if (/^66\d{8,9}$/.test(d)) d = '0' + d.slice(2);
  return d;
}

async function removeNumber(num, disputeId) {
  const res = await api(`/api/admin/numbers/${encodeURIComponent(num)}/remove`, {
    method: 'POST',
    body: JSON.stringify({ disputeId: disputeId || '', note: disputeId ? 'ลบเบอร์ตามคำโต้แย้ง' : 'ลบโดยแอดมิน' }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || String(res.status));
  return data;
}

function removedText(num, data) {
  if (data.removed) return `ลบเบอร์ ${esc(num)} แล้ว (เคยมีรายงาน ${data.reports} ครั้ง)`;
  return `เบอร์ ${esc(num)} ไม่มีรายงานในระบบอยู่แล้ว`;
}

async function loadRemovedLog() {
  try {
    const data = await (await api('/api/admin/numbers-removed')).json();
    const list = data.removed || [];
    $('rmLogCount').textContent = list.length;
    const ul = $('rmLog'); ul.innerHTML = '';
    list.forEach((e) => {
      const li = document.createElement('li');
      li.innerHTML = `<b>${esc(e.num)}</b><span class="meta">${fmtTime(e.removed_at)} · ${e.reports || 0} รายงาน${e.dispute_id ? ' · จากคำโต้แย้ง' : ''}</span>
        <button class="btn-ghost btn-sm" type="button">กู้คืน</button>`;
      li.querySelector('button').addEventListener('click', async (ev) => {
        const b = ev.currentTarget; b.disabled = true; b.textContent = 'กำลังกู้คืน…';
        const r = await api(`/api/admin/numbers/${encodeURIComponent(e.num)}/restore`, { method: 'POST', body: '{}' });
        b.textContent = r.ok ? 'กู้คืนแล้ว' : 'กู้คืนไม่สำเร็จ';
        if (r.ok) setTimeout(loadRemovedLog, 800); else b.disabled = false;
      });
      ul.appendChild(li);
    });
  } catch { /* log is optional */ }
}

async function checkNumber() {
  const num = digitsOf($('rmNum').value);
  const out = $('rmResult');
  if (!num) { out.textContent = 'ใส่เบอร์ก่อน'; return null; }
  const res = await api(`/api/admin/numbers/${encodeURIComponent(num)}`);
  const d = await res.json().catch(() => ({}));
  if (!res.ok) { out.textContent = d.error === 'invalid_number' ? 'เบอร์ไม่ถูกต้อง' : 'ตรวจไม่สำเร็จ'; return null; }
  if (d.inSystem) {
    const r = d.record;
    out.innerHTML = `เบอร์ <b>${esc(d.num)}</b> มีรายงาน <b>${r ? r.reports : 0}</b> ครั้ง${r && r.lastReport ? ' · ล่าสุด ' + fmtTime(r.lastReport) : ''}${d.loanapp ? ' · มีข้อมูลแอปเงินกู้' : ''}`;
  } else if (d.removed) {
    out.innerHTML = `เบอร์ <b>${esc(d.num)}</b> ถูกลบไปแล้วเมื่อ ${fmtTime(d.removed.removed_at)}`;
  } else {
    out.innerHTML = `เบอร์ <b>${esc(d.num)}</b> ไม่มีรายงานในระบบ`;
  }
  return d;
}

function fmtTime(ts) {
  try { return new Date(ts).toLocaleString('th-TH'); } catch { return ts || '-'; }
}

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
}

async function api(path, opts = {}) {
  const res = await fetch(path, { ...opts, headers: { ...headers(), ...(opts.headers || {}) } });
  if (res.status === 401) throw new Error('unauthorized');
  return res;
}

async function loadRows() {
  const status = $('statusFilter').value;
  const url = status ? `/api/admin/disputes?status=${encodeURIComponent(status)}` : '/api/admin/disputes';
  const res = await api(url);
  const data = await res.json();
  relLabels = data.relationshipLabels || {};
  contactLabels = data.contactLabels || {};
  const rows = data.disputes || [];
  const body = $('rowsBody');
  body.innerHTML = '';
  $('emptyState').classList.toggle('hidden', rows.length > 0);
  rows.forEach((d) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${fmtTime(d.created_at)}</td>
      <td><b>${esc(d.num) || '-'}</b><br><span class="meta">${esc(d.ref || '')}</span></td>
      <td>${esc(relLabels[d.relationship] || d.relationship || '-')}</td>
      <td><span class="reason-prev">${esc(d.reasonPreview || '')}</span></td>
      <td>${d.hasImage ? '📷' : '—'}</td>
      <td>${statusBadge(d.status || 'pending', d.numberRemoved)}</td>
      <td><div class="row-actions">
        <button class="btn-ghost btn-sm" type="button" data-act="view">ดู</button>
        ${d.numberRemoved ? '' : '<button class="btn-del btn-sm" type="button" data-act="rm">ลบเบอร์</button>'}
      </div></td>`;
    tr.querySelector('[data-act=view]').addEventListener('click', () => openRow(d.id));
    const rm = tr.querySelector('[data-act=rm]');
    if (rm) rm.addEventListener('click', async () => {
      if (!armOrGo(rm, 'ลบเบอร์')) return;
      rm.disabled = true; rm.textContent = 'กำลังลบ…';
      try {
        await removeNumber(d.num, d.id);
        rm.textContent = 'ลบแล้ว';
        setTimeout(() => { loadRows(); loadRemovedLog(); }, 600);
      } catch (e) {
        if (e.message === 'unauthorized') { showLogin(); return; }
        rm.disabled = false; rm.textContent = 'ลบไม่สำเร็จ';
      }
    });
    body.appendChild(tr);
  });
}

let currentNum = null;
async function openRow(id) {
  currentId = id;
  $('detailRemoveMsg').textContent = '';
  const drb = $('detailRemoveBtn');
  drb.disabled = false; drb.classList.remove('armed'); drb.textContent = '🗑 ลบเบอร์นี้ออกจากระบบ';
  $('actionErr').classList.add('hidden');
  $('adminNote').value = '';
  const res = await api(`/api/admin/disputes/${id}`);
  const d = await res.json();
  $('adminNote').value = d.adminNote || '';
  currentNum = d.num;
  if (d.number_removed) { drb.disabled = true; drb.textContent = 'ลบเบอร์นี้แล้ว'; }

  let evidenceHtml = '';
  if (d.evidence_r2_key) {
    const blob = await (await api(`/api/admin/dispute-evidence/${id}`)).blob();
    const url = URL.createObjectURL(blob);
    evidenceHtml = `<div><b>ภาพหลักฐาน</b><br><img class="evidence-img" src="${url}" alt="หลักฐาน"></div>`;
  }

  const contact = d.contact_channel === 'none'
    ? 'ไม่ต้องติดต่อกลับ'
    : `${esc(contactLabels[d.contact_channel] || d.contact_channel)}${d.contact_value ? ' — ' + esc(d.contact_value) : ''}`;

  $('detailContent').innerHTML = `
    <div class="meta"><b>รหัสอ้างอิง:</b> ${esc(d.ref || d.id)}</div>
    <div class="meta"><b>เบอร์:</b> ${esc(d.num)}</div>
    <div class="meta"><b>ความสัมพันธ์:</b> ${esc(relLabels[d.relationship] || d.relationship)}</div>
    <div class="meta"><b>เวลายื่น:</b> ${fmtTime(d.created_at)}</div>
    <div class="meta"><b>สถานะ:</b> ${statusBadge(d.status || 'pending', d.number_removed)}</div>
    <div><b>เหตุผล</b><p style="margin-top:6px;white-space:pre-wrap">${esc(d.reason || '-')}</p></div>
    ${evidenceHtml}
    <div class="meta"><b>ช่องทางติดต่อกลับ:</b> ${contact}</div>
    ${d.adminNote ? `<div class="meta"><b>บันทึกเดิม:</b> ${esc(d.adminNote)}</div>` : ''}`;

  $('detailCard').classList.remove('hidden');
  $('detailCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function setStatus(status) {
  if (!currentId) return;
  const note = $('adminNote').value.trim();
  if (!note) { $('actionErr').classList.remove('hidden'); return; }
  $('actionErr').classList.add('hidden');
  await api(`/api/admin/disputes/${currentId}`, {
    method: 'PATCH',
    body: JSON.stringify({ status, note }),
  });
  await loadRows();
  await openRow(currentId);
}

function showApp() { $('loginCard').classList.add('hidden'); $('app').classList.remove('hidden'); }
function showLogin() { $('loginCard').classList.remove('hidden'); $('app').classList.add('hidden'); }

async function tryLogin() {
  adminKey = $('adminKey').value || adminKey; // keep the saved key on auto-login
  try {
    const res = await api('/api/admin/disputes?status=pending');
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      if (data.error === 'admin_not_configured') {
        $('configErr').classList.remove('hidden'); $('loginErr').classList.add('hidden');
      } else {
        $('loginErr').classList.remove('hidden'); $('configErr').classList.add('hidden');
      }
      throw new Error('bad');
    }
    localStorage.setItem(KEY_STORAGE, adminKey);
    $('loginErr').classList.add('hidden'); $('configErr').classList.add('hidden');
    showApp();
    await loadRows();
    loadRemovedLog();
  } catch {
    if (!$('configErr').classList.contains('hidden')) return;
    $('loginErr').classList.remove('hidden');
    showLogin();
  }
}

$('loginBtn').addEventListener('click', tryLogin);
$('adminKey').addEventListener('keydown', (e) => { if (e.key === 'Enter') tryLogin(); });
$('refreshBtn').addEventListener('click', loadRows);
$('statusFilter').addEventListener('change', loadRows);
$('approveBtn').addEventListener('click', () => setStatus('approved'));
$('rejectBtn').addEventListener('click', () => setStatus('rejected'));
$('detailRemoveBtn').addEventListener('click', async () => {
  const b = $('detailRemoveBtn');
  if (!currentId || !currentNum) return;
  if (!armOrGo(b, '🗑 ลบเบอร์นี้ออกจากระบบ')) return;
  b.disabled = true; b.textContent = 'กำลังลบ…';
  try {
    const data = await removeNumber(currentNum, currentId);
    $('detailRemoveMsg').innerHTML = `<span class="ok-text">${removedText(currentNum, data)} · ปิดคำโต้แย้งเป็น "รับรองแล้ว" ให้แล้ว</span>`;
    b.textContent = 'ลบเบอร์นี้แล้ว';
    await loadRows(); loadRemovedLog();
  } catch (e) {
    if (e.message === 'unauthorized') { showLogin(); return; }
    b.disabled = false; b.textContent = 'ลบไม่สำเร็จ — ลองอีกครั้ง';
  }
});
$('rmCheckBtn').addEventListener('click', () => checkNumber().catch(() => {}));
$('rmNum').addEventListener('keydown', (e) => { if (e.key === 'Enter') checkNumber().catch(() => {}); });
$('rmBtn').addEventListener('click', async () => {
  const b = $('rmBtn');
  const num = digitsOf($('rmNum').value);
  if (!num) { $('rmResult').textContent = 'ใส่เบอร์ก่อน'; return; }
  if (!b.classList.contains('armed')) {
    const d = await checkNumber().catch(() => null);
    if (!d || (!d.inSystem)) return;
  }
  if (!armOrGo(b, 'ลบ')) return;
  b.disabled = true; b.textContent = 'กำลังลบ…';
  try {
    const data = await removeNumber(num, '');
    $('rmResult').innerHTML = `<span class="ok-text">${removedText(num, data)}</span>`;
    $('rmNum').value = '';
    loadRemovedLog();
  } catch (e) {
    if (e.message === 'unauthorized') { showLogin(); return; }
    $('rmResult').textContent = e.message === 'invalid_number' ? 'เบอร์ไม่ถูกต้อง' : 'ลบไม่สำเร็จ';
  } finally {
    b.disabled = false; b.textContent = 'ลบ';
  }
});
$('closeDetailBtn').addEventListener('click', () => $('detailCard').classList.add('hidden'));
$('logoutBtn').addEventListener('click', () => {
  localStorage.removeItem(KEY_STORAGE);
  adminKey = '';
  showLogin();
});

if (adminKey) tryLogin();
