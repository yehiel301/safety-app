// Electricity: weekly protective-switch (RCD) test with reminders, and 3-monthly / yearly electrician checks (scanned, filed, expiry).
import { db } from './db.js';
import { $, $$, h, esc, today, fmt, toast, confirmBox, addDays, addMonths, parseIso, isoDate, expBadge, printHtml } from './util.js';
import { renderForm, registry, needSite, rowEl } from './forms.js';
import { state, go, setTitle } from './state.js';
import { WEEKDAYS } from './m-sites.js';
import { scanDates } from './ocr.js';

export const rcdList = s => (s.rcds || 'לוח ראשי').split(',').map(x => x.trim()).filter(Boolean);
export const folderList = s => (s.folders || 'לוח ראשי, לוחות משנה').split(',').map(x => x.trim()).filter(Boolean);

// is the weekly test due? -> {due, since, last}
export function weeklyDue(site, checks) {
  const last = checks.map(c => c.date).sort().pop() || null;
  const days = (site.elecDays && site.elecDays.length ? site.elecDays : ['ראשון']).map(d => WEEKDAYS.indexOf(d)).filter(i => i >= 0);
  // the most recent scheduled day up to today
  let since = null;
  for (let k = 0; k < 7; k++) { const d = addDays(today(), -k); if (days.includes(parseIso(d).getDay())) { since = d; break; } }
  const due = !!since && (!last || last < since);
  // next scheduled day after today
  let next = null;
  for (let k = 1; k <= 7; k++) { const d = addDays(today(), k); if (days.includes(parseIso(d).getDay())) { next = d; break; } }
  return { due, since, last, next };
}

export async function elecHome(view, params) {
  setTitle('חשמל');
  if (!state.site) return needSite(view);
  const s = state.site;
  const weekly = (await db.list('elecw', s.id)).sort((a, b) => b.date.localeCompare(a.date));
  const st = weeklyDue(s, weekly);
  view.innerHTML = '';
  view.append(h(`<div class="card alert ${st.due ? '' : 'ok'}">
    <b>בדיקת פחת שבועית</b> (לחיצה על לחצן הבדיקה של מפסק המגן, מותר גם למי שאינו חשמלאי)<br>
    ${st.due ? `<span style="color:var(--bad);font-weight:700">⏰ צריך לבצע בדיקה (מועד: ${fmt(st.since)})</span>` : `✔ בוצעה. הבדיקה הבאה: ${fmt(st.next)}`}
    <div class="muted small">בדיקה אחרונה: ${st.last ? fmt(st.last) : 'עוד לא נרשמה'} · ימי תזכורת: ${esc((s.elecDays || ['ראשון']).join(', '))}
      · <a href="#/site/${s.id}">שינוי הימים ומפסקי המגן</a></div>
    <div class="btns"><a class="btn primary" href="#/elecw/new">✔ רישום בדיקה שבועית</a><button class="btn blue prw">🖨️ יומן בדיקות ל-PDF</button></div></div>`));
  $('.prw', view).onclick = () => printWeekly(weekly);

  const tab = params.tab || 'w';
  const tabs = h(`<div class="tabs"><button data-k="w">בדיקות שבועיות (${weekly.length})</button><button data-k="q">בדיקות חשמלאי - תלת-חודשית ושנתית</button></div>`);
  $$('button', tabs).forEach(b => { b.classList.toggle('on', b.dataset.k === tab); b.onclick = () => go('elec/' + b.dataset.k); });
  view.append(tabs);
  const list = h(`<div class="list"></div>`); view.append(list);
  if (tab === 'w') {
    if (!weekly.length) list.innerHTML = '<div class="empty">עוד לא נרשמו בדיקות</div>';
    for (const c of weekly) {
      const bad = Object.entries(c.results || {}).filter(([, v]) => v === false).map(([k]) => k);
      list.append(h(`<a class="row ${bad.length ? 'red' : ''}" href="#/elecw/${c.id}"><div class="thumb">⚡</div><div class="main">
        <div class="t1">${fmt(c.date)} · ${esc(c.tester || '')}</div>
        <div class="t2">${bad.length ? 'לא תקין: ' + esc(bad.join(', ')) : 'כל המפסקים תקינים'}</div></div></a>`));
    }
  } else {
    const q = (await db.list('elecq', s.id)).sort((a, b) => (a.expiryDate || '').localeCompare(b.expiryDate || ''));
    view.insertBefore(h(`<div class="muted small" style="margin:0 4px 8px">מעלים צילום או PDF של דף הבדיקה. האפליקציה קוראת את התאריכים, מתייקת בתיקייה, ומתריעה שבועיים לפני פקיעת האישור.</div>`), list);
    for (const f of folderList(s)) {
      const its = q.filter(x => (x.folder || folderList(s)[0]) === f);
      list.append(h(`<h3>📁 ${esc(f)} (${its.length})</h3>`));
      its.forEach(it => list.append(rowEl(ELECQ, it)));
    }
    const other = q.filter(x => x.folder && !folderList(s).includes(x.folder));
    if (other.length) { list.append(h(`<h3>📁 אחר</h3>`)); other.forEach(it => list.append(rowEl(ELECQ, it))); }
    const fab = h(`<button class="fab">+</button>`); fab.onclick = () => go('elecq/new'); view.append(fab);
  }
}

// ---- weekly record
export async function elecWEdit(view, { id }) {
  if (!state.site) return needSite(view);
  const isNew = id === 'new';
  const c = isNew ? { type: 'elecw', siteId: state.site.id, date: today(), results: {} } : await db.get(id);
  setTitle(isNew ? 'בדיקת פחת שבועית' : `בדיקה ${fmt(c.date)}`);
  const rcds = [...new Set([...rcdList(state.site), ...Object.keys(c.results || {})])];
  const vals = { ...c }; rcds.forEach((r, i) => { vals['r' + i] = c.results ? c.results[r] : undefined; });
  const fields = [
    { k: 'date', l: 'תאריך הבדיקה', t: 'date', req: true },
    ...rcds.map((r, i) => ({ k: 'r' + i, l: `מפסק מגן: ${r} - האם המפסק כשיר (ניתק בלחיצה)?`, t: 'bool', req: true })),
    { k: 'tester', l: 'שם הבודק', t: 'text', req: true },
    { k: 'notes', l: 'הערות', t: 'textarea' },
    { k: 'sig', l: 'חתימת הבודק', t: 'sig', req: true },
  ];
  if (isNew) vals.tester = localStorage.getItem('lastTester') || '';
  view.innerHTML = '';
  const form = renderForm(fields, vals);
  const card = h(`<div class="card"></div>`); card.append(form); view.append(card);
  const bt = h(`<div class="btns"><button class="btn primary">💾 שמירה</button>${isNew ? '' : '<button class="btn red del">מחיקה</button>'}</div>`); view.append(bt);
  $('.primary', bt).onclick = async () => {
    if (!form.validate()) return;
    const v = form.values();
    Object.assign(c, { date: v.date, tester: v.tester, notes: v.notes, sig: v.sig, results: Object.fromEntries(rcds.map((r, i) => [r, v['r' + i]])) });
    await db.put(c); localStorage.setItem('lastTester', v.tester || '');
    const bad = Object.values(c.results).some(x => x === false);
    toast(bad ? '⚠ נשמר - יש מפסק לא תקין! לא להשתמש עד תיקון' : 'נשמר', bad ? 4000 : 2200); history.back();
  };
  const d = $('.del', bt); if (d) d.onclick = async () => { if (await confirmBox('למחוק?')) { await db.del(c.id); history.back(); } };
}

// ---- 3-monthly / yearly electrician checks
const KINDS = { 'תלת-חודשית - מפסק מגן (מכשיר בדיקה)': 3, 'שנתית - לוח חשמל ראשי / משני': 12, 'לפני הפעלה ראשונה של המיתקן': 3 };
export const ELECQ = {
  type: 'elecq', title: 'בדיקת חשמלאי', icon: '📋',
  line1: it => `${it.board || it.folder || 'בדיקה'} · ${fmt(it.checkDate)}`,
  line2: it => `${esc((it.kind || '').split(' - ')[0])} · ${esc(it.electrician || '')}${it.ok === false ? ' · <b style="color:var(--bad)">לא כשיר</b>' : ''}`,
  thumb: it => it.file, expiries: it => [['בתוקף', it.expiryDate]], isRed: it => it.ok === false,
  get fields() {
    return [
      { k: 'kind', l: 'סוג הבדיקה', t: 'select', opts: Object.keys(KINDS), def: Object.keys(KINDS)[0], req: true },
      { k: 'folder', l: 'תיקייה', t: 'select', opts: state.site ? folderList(state.site) : [], def: () => state.site ? folderList(state.site)[0] : '', req: true },
      { k: 'file', l: 'הדף של הבדיקה (צילום או PDF)', t: 'file', req: true,
        hint: 'אחרי הבחירה האפליקציה קוראת את התאריכים מהדף. בדקו אותם ותקנו אם צריך.',
        onFile: async (b, v, draw) => {
          toast('קורא את הדף... (בפעם הראשונה צריך אינטרנט)', 6000);
          const r = await scanDates(b, KINDS[v.kind] || 3, p => toast(`קורא את הדף... ${Math.round(p * 100)}%`, 3000));
          if (r.check) v.checkDate = r.check;
          if (r.expiry) v.expiryDate = r.expiry;
          v.ocrDates = r.dates.map(fmt).join(', ');
          toast(r.dates.length ? `נמצאו תאריכים: ${v.ocrDates}. בדקו את התאריכים שהוצעו.` : 'לא נמצאו תאריכים בדף - הקלידו אותם.', 5000);
          draw();
        } },
      { k: 'ocrDates', l: 'תאריכים שנקראו מהדף', t: 'text', show: v => !!v.ocrDates },
      { k: 'checkDate', l: 'תאריך הבדיקה', t: 'date', req: true, onChange: v => { if (v.checkDate) v.expiryDate = addMonths(v.checkDate, KINDS[v.kind] || 3); } },
      { k: 'expiryDate', l: 'בתוקף עד (תזכורת שבועיים לפני)', t: 'date', req: true },
      { k: 'board', l: 'לוח / מפסק מגן', t: 'text' },
      { k: 'ok', l: 'האם כשיר?', t: 'bool', def: true },
      { k: 'electrician', l: 'שם החשמלאי', t: 'text' },
      { k: 'license', l: 'מספר רישיון חשמלאי', t: 'text' },
      { k: 'notes', l: 'הערות', t: 'textarea' },
    ];
  },
};
export const elecQ = registry(ELECQ);

function printWeekly(checks) {
  const s = state.site;
  const rows = [...checks].sort((a, b) => a.date.localeCompare(b.date)).flatMap(c => Object.entries(c.results || {}).map(([r, ok]) =>
    `<tr><td>${esc(r)}</td><td>${fmt(c.date)}</td><td>${ok ? 'כן' : ''}</td><td class="red">${ok === false ? 'לא' : ''}</td><td>${esc(c.tester || '')}</td><td>${c.sig ? `<img class="sig" src="${c.sig}">` : ''}</td><td>${esc(c.notes || '')}</td></tr>`)).join('');
  printHtml(`<h1>יומן בדיקת מפסקי מגן (פחת) - אחת לשבוע</h1><p>אתר: <b>${esc(s.name)}</b> · לפי תקנות החשמל (מיתקן חשמלי ארעי באתר בנייה), סעיף 11. מותר לבצע גם למי שאינו חשמלאי.</p>
    <table><tr><th>מפסק מגן</th><th>תאריך בדיקה</th><th>כשיר - כן</th><th>כשיר - לא</th><th>שם הבודק</th><th>חתימה</th><th>הערות</th></tr>${rows}</table>`, `בדיקות פחת - ${s.name}`);
}
