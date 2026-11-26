// Portable (electrical / hand) tools: photo + name, OK / faulty, sent for repair, monthly summary, tools out for repair.
import { db } from './db.js';
import { $, $$, h, esc, today, fmt, toast, daysLeft, blobUrl, isImage, printHtml, imgTag } from './util.js';
import { registry, needSite } from './forms.js';
import { state, go, setTitle } from './state.js';

const outForRepair = t => t.status === 'bad' && t.sentDate && !t.returnDate;
const stText = t => t.status === 'ok' ? '✔ תקין' : outForRepair(t) ? `🔧 בתיקון מ-${fmt(t.sentDate)}` : t.status === 'bad' ? '✖ לא תקין' : 'לא נבדק';

export const TOOL = {
  type: 'tool', title: 'כלים מטלטלים', icon: '🛠️',
  line1: t => t.name,
  line2: t => `${esc(stText(t))}${t.serial ? ' · ' + esc(t.serial) : ''}${t.lastCheck ? ' · נבדק ' + fmt(t.lastCheck) : ''}`,
  thumb: t => t.photo, isRed: t => t.status === 'bad',
  sort: (a, b) => (a.name || '').localeCompare(b.name || '', 'he'),
  tabs: [
    { k: 'all', l: 'כל הכלים', filter: () => true },
    { k: 'bad', l: 'לא תקינים', filter: t => t.status === 'bad' },
    { k: 'out', l: 'נשלחו לתיקון ולא חזרו', filter: outForRepair },
  ],
  header: (view) => {
    view.append(h(`<div class="btns"><a class="btn blue" href="#/tools-month">📅 ריכוז חודשי</a><a class="btn" href="#/tools-check">✔ בדיקה מהירה של כל הכלים</a></div>`));
  },
  fields: [
    { k: 'photo', l: 'תמונת הכלי', t: 'photo', req: true },
    { k: 'name', l: 'שם הכלי', t: 'text', req: true, hint: 'למשל: מקדחה בוש, דיסק 9", מחרטה' },
    { k: 'serial', l: 'מספר סידורי / סימון', t: 'text' },
    { k: 'owner', l: 'שייך ל (קבלן / עובד)', t: 'text' },
    { k: 'lastCheck', l: 'תאריך בדיקה', t: 'date', def: today },
    { k: 'status', l: 'מצב הכלי', t: 'select', opts: [['ok', 'תקין'], ['bad', 'לא תקין']], req: true, redraw: true },
    { k: 'sentDate', l: 'מתי נשלח לתיקון', t: 'date', show: v => v.status === 'bad', hint: 'ריק = עוד לא נשלח' },
    { k: 'sentTo', l: 'לאן נשלח', t: 'text', show: v => v.status === 'bad' },
    { k: 'returnDate', l: 'מתי חזר מהתיקון', t: 'date', show: v => v.status === 'bad' && !!v.sentDate, hint: 'כשהכלי חוזר - ממלאים תאריך ומשנים את המצב ל"תקין"' },
    { k: 'notes', l: 'הערות', t: 'textarea' },
  ],
  beforeSave: t => {
    t.checks = t.checks || [];
    const last = t.checks[t.checks.length - 1];
    const rec = { date: t.lastCheck || today(), status: t.status, sentDate: t.sentDate || '', returnDate: t.returnDate || '' };
    if (!last || JSON.stringify(last) !== JSON.stringify(rec)) t.checks.push(rec);
    if (t.status === 'ok') { if (t.sentDate && !t.returnDate) t.returnDate = today(); }
  },
};
export const tools = registry(TOOL);

// quick check: every tool, OK / faulty in one tap (today)
export async function toolsCheck(view) {
  setTitle('בדיקה מהירה של הכלים');
  if (!state.site) return needSite(view);
  const all = (await db.list('tool', state.site.id)).sort(TOOL.sort);
  view.innerHTML = `<div class="muted" style="margin:0 4px 8px">לכל כלי: תקין או לא תקין. נרשם עם התאריך של היום (${fmt(today())}).</div>`;
  const list = h(`<div class="list"></div>`); view.append(list);
  if (!all.length) list.innerHTML = '<div class="empty">אין כלים. מוסיפים כלי במסך "כלים מטלטלים".</div>';
  for (const t of all) {
    const r = h(`<div class="row">${isImage(t.photo) ? `<img class="thumb" src="${blobUrl(t.photo)}">` : '<div class="thumb">🛠️</div>'}
      <div class="main"><div class="t1">${esc(t.name)}</div><div class="t2 st">${esc(stText(t))}</div></div>
      <button class="btn sm green ok">✔</button><button class="btn sm red bad">✖</button></div>`);
    const mark = async ok => {
      if (ok) { t.status = 'ok'; } else { t.status = 'bad'; }
      t.lastCheck = today(); TOOL.beforeSave(t); await db.put(t);
      $('.st', r).textContent = stText(t) + ' · נבדק היום';
      if (!ok) { toast('סומן לא תקין. כשהכלי נשלח לתיקון - פתחו אותו ומלאו "מתי נשלח"', 4000); }
    };
    $('.ok', r).onclick = () => mark(true); $('.bad', r).onclick = () => mark(false);
    list.append(r);
  }
}

// monthly summary of all the tools on the site
export async function toolsMonth(view, params) {
  setTitle('ריכוז חודשי - כלים');
  if (!state.site) return needSite(view);
  const month = params.m || today().slice(0, 7);
  const all = (await db.list('tool', state.site.id)).sort(TOOL.sort);
  const rows = all.map(t => {
    const inMonth = (t.checks || []).filter(c => c.date.slice(0, 7) === month);
    const last = inMonth[inMonth.length - 1];
    return { t, last, out: outForRepair(t) };
  });
  view.innerHTML = '';
  const top = h(`<div class="card"><label class="l">חודש</label><input type="month" value="${month}" style="padding:8px;border-radius:10px;border:1px solid #d1d5db">
    <div class="btns"><button class="btn blue pr">🖨️ ריכוז ל-PDF</button></div>
    <div class="small">סה"כ ${all.length} כלים · נבדקו החודש: ${rows.filter(r => r.last).length} · לא תקינים: ${rows.filter(r => r.last && r.last.status === 'bad').length}
    · בתיקון ולא חזרו: <b style="color:var(--bad)">${rows.filter(r => r.out).length}</b></div></div>`);
  $('input', top).onchange = e => go('tools-month/' + e.target.value);
  $('.pr', top).onclick = () => printMonth(month, rows);
  view.append(top);
  const tb = h(`<div class="scroll-x"><table class="t"><tr><th>כלי</th><th>בדיקה בחודש</th><th>מצב</th><th>תיקון</th></tr>
    ${rows.map(({ t, last, out }) => `<tr style="${out || (last && last.status === 'bad') ? 'background:#fef2f2' : ''}"><td><a href="#/tool/${t.id}">${esc(t.name)}</a><br><span class="muted">${esc(t.serial || '')}</span></td>
    <td>${last ? fmt(last.date) : '<span style="color:var(--bad)">לא נבדק</span>'}</td><td>${last ? (last.status === 'ok' ? 'תקין' : 'לא תקין') : ''}</td>
    <td>${t.sentDate ? `נשלח ${fmt(t.sentDate)}${t.sentTo ? ' ל' + esc(t.sentTo) : ''}<br>${t.returnDate ? 'חזר ' + fmt(t.returnDate) : `<b style="color:var(--bad)">לא חזר (${-daysLeft(t.sentDate)} ימים)</b>`}` : ''}</td></tr>`).join('')}</table></div>`);
  view.append(tb);
}

function printMonth(month, rows) {
  const s = state.site;
  const [y, m] = month.split('-');
  printHtml(`<h1>ריכוז חודשי - כלים מטלטלים</h1><p>אתר: <b>${esc(s.name)}</b> · חודש ${m}/${y} · סה"כ ${rows.length} כלים</p>
    <table><tr><th>#</th><th>תמונה</th><th>כלי</th><th>מס' / סימון</th><th>בדיקה בחודש</th><th>מצב</th><th>נשלח לתיקון</th><th>חזר</th></tr>
    ${rows.map(({ t, last }, i) => `<tr><td>${i + 1}</td><td>${imgTag(t.photo, 'sig')}</td><td>${esc(t.name)}</td><td>${esc(t.serial || '')}</td><td>${last ? fmt(last.date) : '<span class="red">לא נבדק</span>'}</td>
    <td>${last ? (last.status === 'ok' ? 'תקין' : '<span class="red">לא תקין</span>') : ''}</td><td>${t.sentDate ? fmt(t.sentDate) + (t.sentTo ? ' - ' + esc(t.sentTo) : '') : ''}</td>
    <td>${t.sentDate ? (t.returnDate ? fmt(t.returnDate) : '<span class="red">לא חזר</span>') : ''}</td></tr>`).join('')}</table>
    <h2>כלים שנשלחו לתיקון ולא חזרו</h2>
    <table><tr><th>כלי</th><th>נשלח</th><th>לאן</th><th>ימים בתיקון</th></tr>${rows.filter(r => r.out).map(({ t }) => `<tr><td>${esc(t.name)}</td><td>${fmt(t.sentDate)}</td><td>${esc(t.sentTo || '')}</td><td>${-daysLeft(t.sentDate)}</td></tr>`).join('') || '<tr><td colspan="4">אין</td></tr>'}</table>`,
    `כלים ${month} - ${s.name}`);
}
