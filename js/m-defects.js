// Defects: a list of site defects, and a separate area for opening / closing a defect with photo, approval and signature.
import { db } from './db.js';
import { $, $$, h, esc, today, fmt, toast, confirmBox, blobUrl, isImage, openBlob, daysLeft, printHtml, imgTag } from './util.js';
import { renderForm, needSite } from './forms.js';
import { state, go, setTitle } from './state.js';

const SEV = { 'גבוהה': 'red', 'בינונית': 'orange', 'נמוכה': 'blue' };
const OPEN_FIELDS = [
  { k: 'photo', l: 'תמונת הליקוי', t: 'photo', req: true },
  { k: 'title', l: 'הליקוי', t: 'text', req: true },
  { k: 'desc', l: 'תיאור', t: 'textarea' },
  { k: 'location', l: 'מיקום באתר', t: 'text' },
  { k: 'severity', l: 'חומרה', t: 'select', opts: ['גבוהה', 'בינונית', 'נמוכה'], def: 'בינונית', req: true },
  { k: 'responsible', l: 'אחראי לתיקון (קבלן / עובד)', t: 'text' },
  { k: 'dueDate', l: 'לתקן עד', t: 'date' },
  { k: 'openDate', l: 'תאריך פתיחה', t: 'date', def: today, req: true },
  { k: 'openedBy', l: 'נפתח על ידי', t: 'text', req: true },
  { k: 'openSig', l: 'חתימת הפותח', t: 'sig', req: true },
];
const CLOSE_FIELDS = [
  { k: 'closePhoto', l: 'תמונה אחרי התיקון', t: 'photo', req: true },
  { k: 'closeNote', l: 'מה תוקן', t: 'textarea' },
  { k: 'closeDate', l: 'תאריך סגירה', t: 'date', def: today, req: true },
  { k: 'closedBy', l: 'שם המאשר', t: 'text', req: true },
  { k: 'approved', l: 'אישור', t: 'checks', opts: ['אני מאשר/ת שהליקוי תוקן והאזור בטוח'], req: true },
  { k: 'closeSig', l: 'חתימת המאשר', t: 'sig', req: true },
];

const isLate = d => d.status !== 'closed' && d.dueDate && daysLeft(d.dueDate) < 0;
function defRow(d) {
  const late = isLate(d);
  return h(`<a class="row ${late ? 'red' : ''}" href="#/defect/${d.id}">
    ${d.photo && isImage(d.photo) ? `<img class="thumb" src="${blobUrl(d.closePhoto || d.photo)}">` : '<div class="thumb">⚠️</div>'}
    <div class="main"><div class="t1">${d.num ? `#${d.num} ` : ''}${esc(d.title)}</div>
      <div class="t2">${esc(d.location || '')} · נפתח ${fmt(d.openDate)}${d.responsible ? ' · ' + esc(d.responsible) : ''}</div>
      <div class="exp"><span class="badge ${SEV[d.severity] || ''}">${esc(d.severity || '')}</span>
      ${d.status === 'closed' ? `<span class="badge green">נסגר ${fmt(d.closeDate)}</span>` : `<span class="badge ${late ? 'red' : 'orange'}">פתוח${d.dueDate ? ' · עד ' + fmt(d.dueDate) : ''}</span>`}</div></div></a>`);
}

// ---- tile 1: the list of defects
export async function defectsList(view) {
  setTitle('ליקויים באתר');
  if (!state.site) return needSite(view);
  const all = (await db.list('defect', state.site.id)).sort((a, b) => (b.num || 0) - (a.num || 0));
  view.innerHTML = '';
  const open = all.filter(d => d.status !== 'closed');
  view.append(h(`<div class="card"><b>${open.length}</b> פתוחים (<span style="color:var(--bad)">${open.filter(isLate).length} באיחור</span>) · <b>${all.length - open.length}</b> סגורים
    <div class="btns"><button class="btn blue pr">🖨️ דוח ליקויים ל-PDF</button><a class="btn primary" href="#/defect-flow">פתיחה / סגירה של ליקוי</a></div></div>`));
  $('.pr', view).onclick = () => printDefects(all);
  let tab = 'open';
  const tabs = h(`<div class="tabs"><button data-k="open" class="on">פתוחים (${open.length})</button><button data-k="closed">סגורים (${all.length - open.length})</button><button data-k="all">הכול (${all.length})</button></div>`);
  const list = h(`<div class="list"></div>`);
  const draw = () => { list.innerHTML = ''; const rows = all.filter(d => tab === 'all' || (tab === 'open') === (d.status !== 'closed'));
    if (!rows.length) list.innerHTML = '<div class="empty">אין ליקויים</div>'; rows.forEach(d => list.append(defRow(d))); };
  $$('button', tabs).forEach(b => b.onclick = () => { tab = b.dataset.k; $$('button', tabs).forEach(x => x.classList.toggle('on', x === b)); draw(); });
  view.append(tabs, list); draw();
}

// ---- tile 2: open / close
export async function defectFlow(view) {
  setTitle('פתיחה וסגירה של ליקוי');
  if (!state.site) return needSite(view);
  const open = (await db.list('defect', state.site.id)).filter(d => d.status !== 'closed').sort((a, b) => (a.num || 0) - (b.num || 0));
  view.innerHTML = '';
  view.append(h(`<div class="card"><h3>פתיחת ליקוי</h3><div class="muted">מצלמים את הליקוי, ממלאים פרטים וחותמים.</div>
    <div class="btns"><a class="btn primary block" href="#/defect/new">📷 פתיחת ליקוי חדש</a></div></div>`));
  view.append(h(`<h3>סגירת ליקוי - בחרו ליקוי פתוח</h3>`));
  const list = h(`<div class="list"></div>`);
  if (!open.length) list.innerHTML = '<div class="empty">אין ליקויים פתוחים 👍</div>';
  open.forEach(d => { const r = defRow(d); r.href = `#/defect-close/${d.id}`; list.append(r); });
  view.append(list);
}

export async function defectEdit(view, { id }) {
  if (!state.site) return needSite(view);
  const isNew = id === 'new';
  const d = isNew ? { type: 'defect', siteId: state.site.id, status: 'open' } : await db.get(id);
  if (!d) { view.innerHTML = '<div class="empty">לא נמצא</div>'; return; }
  view.innerHTML = '';
  if (!isNew && d.status === 'closed') return defectShow(view, d);
  setTitle(isNew ? 'פתיחת ליקוי' : `ליקוי #${d.num}`);
  const form = renderForm(OPEN_FIELDS, d);
  const card = h(`<div class="card"></div>`); card.append(form); view.append(card);
  const bt = h(`<div class="btns"><button class="btn primary save">💾 ${isNew ? 'פתיחת הליקוי' : 'שמירה'}</button>
    ${isNew ? '' : `<a class="btn green" href="#/defect-close/${d.id}">✔ סגירת הליקוי</a><button class="btn red del">מחיקה</button>`}</div>`);
  view.append(bt);
  $('.save', bt).onclick = async () => {
    if (!form.validate()) return;
    Object.assign(d, form.values());
    if (isNew) { const all = await db.list('defect', state.site.id); d.num = all.reduce((m, x) => Math.max(m, x.num || 0), 0) + 1; }
    await db.put(d); toast(isNew ? `ליקוי #${d.num} נפתח` : 'נשמר'); history.back();
  };
  const del = $('.del', bt);
  if (del) del.onclick = async () => { if (await confirmBox('למחוק את הליקוי?')) { await db.del(d.id); history.back(); } };
}

export async function defectClose(view, { id }) {
  const d = await db.get(id);
  if (!d) { view.innerHTML = '<div class="empty">לא נמצא</div>'; return; }
  setTitle(`סגירת ליקוי #${d.num}`);
  view.innerHTML = '';
  view.append(h(`<div class="card"><div class="row" style="border:0;padding:0">${imgTag(d.photo, 'thumb')}<div class="main"><div class="t1">${esc(d.title)}</div>
    <div class="t2">${esc(d.location || '')} · נפתח ${fmt(d.openDate)} ע"י ${esc(d.openedBy || '')}</div></div></div></div>`));
  const form = renderForm(CLOSE_FIELDS, d);
  const card = h(`<div class="card"></div>`); card.append(form); view.append(card);
  const bt = h(`<div class="btns"><button class="btn green block">✔ סגירת הליקוי</button></div>`); view.append(bt);
  $('button', bt).onclick = async () => {
    if (!form.validate()) return;
    Object.assign(d, form.values(), { status: 'closed' }); await db.put(d); toast(`ליקוי #${d.num} נסגר`); go('defect-flow');
  };
}

function defectShow(view, d) {
  setTitle(`ליקוי #${d.num} - סגור`);
  const ph = b => b && isImage(b) ? `<img src="${blobUrl(b)}" style="width:100%;max-width:330px;border-radius:10px">` : '';
  view.append(h(`<div class="card"><span class="badge green">נסגר ${fmt(d.closeDate)}</span><h3>${esc(d.title)}</h3>
    <div class="muted">${esc(d.location || '')} · חומרה ${esc(d.severity || '')} · אחראי ${esc(d.responsible || '-')}</div><p>${esc(d.desc || '')}</p>
    <h3>פתיחה - ${fmt(d.openDate)} - ${esc(d.openedBy || '')}</h3>${ph(d.photo)}<div>${d.openSig ? `<img src="${d.openSig}" style="height:60px">` : ''}</div>
    <h3>סגירה - ${fmt(d.closeDate)} - ${esc(d.closedBy || '')}</h3>${ph(d.closePhoto)}<p>${esc(d.closeNote || '')}</p>
    <div>✔ ${esc((d.approved || []).join(''))}</div><div>${d.closeSig ? `<img src="${d.closeSig}" style="height:60px">` : ''}</div>
    <div class="btns"><button class="btn reopen">פתיחה מחדש</button><button class="btn red del">מחיקה</button></div></div>`));
  $('.reopen', view).onclick = async () => { if (await confirmBox('לפתוח את הליקוי מחדש?')) { d.status = 'open'; await db.put(d); location.reload(); } };
  $('.del', view).onclick = async () => { if (await confirmBox('למחוק את הליקוי?')) { await db.del(d.id); history.back(); } };
}

export function printDefects(all) {
  const s = state.site;
  const rows = all.sort((a, b) => (a.num || 0) - (b.num || 0)).map(d => `<tr>
    <td>${d.num || ''}</td><td><b>${esc(d.title)}</b><br>${esc(d.desc || '')}<br><span class="note">${esc(d.location || '')}</span></td>
    <td>${esc(d.severity || '')}</td><td>${fmt(d.openDate)}<br>${esc(d.openedBy || '')}<br>${d.openSig ? `<img class="sig" src="${d.openSig}">` : ''}</td>
    <td>${imgTag(d.photo)}</td>
    <td>${d.status === 'closed' ? `${fmt(d.closeDate)}<br>${esc(d.closedBy || '')}<br>${esc(d.closeNote || '')}<br>${d.closeSig ? `<img class="sig" src="${d.closeSig}">` : ''}` : `<span class="red">פתוח</span>${d.dueDate ? '<br>לתקן עד ' + fmt(d.dueDate) : ''}`}</td>
    <td>${imgTag(d.closePhoto)}</td></tr>`).join('');
  printHtml(`<h1>דוח ליקויי בטיחות</h1><p>אתר: <b>${esc(s.name)}</b> · תאריך הדוח: ${fmt(today())} · פתוחים: ${all.filter(d => d.status !== 'closed').length} · סגורים: ${all.filter(d => d.status === 'closed').length}</p>
    <table><tr><th>#</th><th>ליקוי</th><th>חומרה</th><th>פתיחה</th><th>תמונה</th><th>סגירה ואישור</th><th>אחרי תיקון</th></tr>${rows}</table>`, `דוח ליקויים - ${s.name}`);
}
