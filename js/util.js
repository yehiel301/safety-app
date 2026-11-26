// Shared helpers: DOM, dates, expiry colours, images, signature pad, modal, toast, printing.
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function h(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }

// ---------- dates ----------
export const today = () => isoDate(new Date());
export function isoDate(d) { const z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; }
export function parseIso(s) { if (!s) return null; const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
export function fmt(s) { if (!s) return ''; const d = parseIso(s); return d ? d.toLocaleDateString('he-IL') : s; }
export function addDays(s, n) { const d = parseIso(s); d.setDate(d.getDate() + n); return isoDate(d); }
export function addMonths(s, n) { const d = parseIso(s); const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); return isoDate(d); }
export function daysLeft(s) { if (!s) return null; return Math.round((parseIso(s) - parseIso(today())) / 86400000); }

// expiry status: red when expired or 14 days and less (the user's rule)
export const RED_DAYS = 14;
export function expStatus(s) {
  const d = daysLeft(s);
  if (d === null) return { cls: '', text: 'אין תאריך', red: false };
  if (d < 0) return { cls: 'red', text: `פג לפני ${-d} ימים`, red: true };
  if (d === 0) return { cls: 'red', text: 'פג היום', red: true };
  if (d <= RED_DAYS) return { cls: 'red', text: `נותרו ${d} ימים`, red: true };
  return { cls: 'green', text: `בתוקף עד ${fmt(s)}`, red: false };
}
export function expBadge(label, s) {
  const st = expStatus(s);
  return `<span class="badge ${st.cls}">${esc(label)}: ${s ? (st.red ? st.text : 'עד ' + fmt(s)) : 'חסר'}</span>`;
}

// ---------- toast / modal ----------
export function toast(msg, ms = 2200) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('on'), ms); }

export function modal(title, bodyEl, { okText = 'אישור', cancelText = 'ביטול', onOk } = {}) {
  return new Promise(resolve => {
    const bg = h(`<div class="modal-bg"><div class="modal"><h3>${esc(title)}</h3><div class="mb"></div>
      <div class="btns"><button class="btn primary ok">${esc(okText)}</button>${cancelText ? `<button class="btn cancel">${esc(cancelText)}</button>` : ''}</div></div></div>`);
    $('.mb', bg).append(bodyEl);
    const close = v => { bg.remove(); resolve(v); };
    $('.ok', bg).onclick = async () => { if (onOk) { const r = await onOk(); if (r === false) return; close(r ?? true); } else close(true); };
    const c = $('.cancel', bg); if (c) c.onclick = () => close(null);
    document.body.append(bg);
  });
}
export const confirmBox = (msg, okText = 'כן') => modal('אישור', h(`<p>${esc(msg)}</p>`), { okText, cancelText: 'לא' });

// ---------- images ----------
// compress a photo to max 1600 px JPEG (keeps the phone storage small)
export async function compressImage(file, max = 1600, q = 0.8) {
  if (!file.type.startsWith('image/')) return file;
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return await new Promise(res => c.toBlob(b => res(b || file), 'image/jpeg', q));
  } catch { return file; } finally { URL.revokeObjectURL(url); }
}
const _urls = new WeakMap();
export function blobUrl(b) { if (!b) return ''; if (typeof b === 'string') return b; if (!_urls.has(b)) _urls.set(b, URL.createObjectURL(b)); return _urls.get(b); }
export const isImage = b => b && (typeof b === 'string' ? b.startsWith('data:image') : (b.type || '').startsWith('image/'));
export function blobToDataUrl(b) { return new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(b); }); }
export async function dataUrlToBlob(u) { return (await fetch(u)).blob(); }
export function openBlob(b, name = 'file') {
  const a = document.createElement('a'); a.href = blobUrl(b); a.target = '_blank'; a.rel = 'noopener';
  if (b && b.type && !b.type.startsWith('image/') && b.type !== 'application/pdf') a.download = name;
  a.click();
}

// ---------- signature pad ----------
export function signaturePad(title = 'חתימה') {
  const wrap = h(`<div><canvas class="sig-canvas"></canvas><div class="btns"><button class="btn sm clr">ניקוי</button></div><div class="muted small">חותמים באצבע בתוך המסגרת</div></div>`);
  const cv = $('canvas', wrap);
  let ctx, drawing = false, empty = true;
  const setup = () => { const r = cv.getBoundingClientRect(); const dpr = window.devicePixelRatio || 1;
    cv.width = r.width * dpr; cv.height = r.height * dpr; ctx = cv.getContext('2d'); ctx.scale(dpr, dpr);
    ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#111'; };
  const pos = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  cv.addEventListener('pointerdown', e => { drawing = true; empty = false; cv.setPointerCapture(e.pointerId); ctx.beginPath(); ctx.moveTo(...pos(e)); });
  cv.addEventListener('pointermove', e => { if (!drawing) return; ctx.lineTo(...pos(e)); ctx.stroke(); });
  cv.addEventListener('pointerup', () => { drawing = false; });
  $('.clr', wrap).onclick = () => { ctx.clearRect(0, 0, cv.width, cv.height); empty = true; };
  setTimeout(setup, 30);
  return modal(title, wrap, { okText: 'שמירת חתימה', onOk: () => {
    if (empty) { toast('לא נחתם'); return false; }
    // crop to a white PNG
    const out = document.createElement('canvas'); out.width = cv.width; out.height = cv.height;
    const o = out.getContext('2d'); o.fillStyle = '#fff'; o.fillRect(0, 0, out.width, out.height); o.drawImage(cv, 0, 0);
    return out.toDataURL('image/png');
  } });
}

// ---------- printing (Save as PDF from the print dialog) ----------
export function printHtml(html, title = 'דוח') {
  const pa = $('#print-area');
  pa.innerHTML = `<div class="pr">${html}</div>`;
  // the file name of "Save as PDF" comes from the title
  if (!printHtml._old) printHtml._old = document.title;
  document.title = title;
  document.body.classList.add('printing');
  // window.print() does not wait on Android, so the report stays until the user leaves the screen
  const done = () => { document.body.classList.remove('printing'); pa.innerHTML = ''; document.title = printHtml._old || document.title; printHtml._old = null; };
  window.addEventListener('hashchange', done, { once: true });
  const imgs = $$('img', pa);
  Promise.all(imgs.map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; }))).then(() => setTimeout(() => window.print(), 150));
}
export const imgTag = (b, cls = 'ph') => b && isImage(b) ? `<img class="${cls}" src="${blobUrl(b)}">` : '';
