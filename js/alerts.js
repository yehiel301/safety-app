// Everything that needs attention on a site: expiries (14 days and less = red), weekly RCD test, tools out for repair, late defects.
import { db } from './db.js';
import { esc, fmt, expStatus, daysLeft } from './util.js';
import { weeklyDue } from './m-elec.js';
import { cmeGroup } from './m-docs.js';

export async function siteAlerts(site) {
  const sid = site.id, out = [];
  const add = (red, icon, text, href) => out.push({ red, icon, text, href });
  const exp = (label, date, icon, href) => { const st = expStatus(date); if (date && st.red) add(true, icon, `${label} - ${st.text}`, href); };

  const weekly = await db.list('elecw', sid);
  const w = weeklyDue(site, weekly);
  if (w.due) add(true, '⚡', `בדיקת פחת שבועית - לא בוצעה מאז ${fmt(w.since)}`, '#/elecw/new');
  for (const c of weekly.filter(c => Object.values(c.results || {}).includes(false)).slice(-1))
    if ((daysLeft(c.date) ?? -99) > -8) add(true, '⚡', `מפסק מגן לא תקין בבדיקה של ${fmt(c.date)}`, `#/elecw/${c.id}`);
  for (const q of await db.list('elecq', sid)) exp(`בדיקת חשמלאי: ${q.board || q.folder || ''}`, q.expiryDate, '📋', `#/elecq/${q.id}`);
  for (const p of await db.list('plan', sid)) exp(`תוכנית: ${p.title}`, p.expiryDate, '📑', `#/plan/${p.id}`);
  for (const wk of await db.list('worker', sid)) {
    exp(`${wk.name} - הדרכת בטיחות`, wk.trainingExp, '👷', `#/worker/${wk.id}`);
    if (wk.height) exp(`${wk.name} - אישור עבודה בגובה`, wk.heightExp, '🧗', `#/worker/${wk.id}`);
  }
  for (const c of await db.list('cme', sid)) {
    const n = `${c.kind || ''} ${c.plate || ''}`.trim();
    exp(`${n} - ביטוח`, c.insuranceExp, '🚜', `#/cme/${c.id}`);
    exp(`${n} - טסט`, c.testExp, '🚜', `#/cme/${c.id}`);
    if (cmeGroup(c.kind)) exp(`${n} - תסקיר בודק מוסמך`, c.inspectionExp, '🚜', `#/cme/${c.id}`);
    if (c.operatorExp) exp(`${n} - רישיון מפעיל`, c.operatorExp, '🚜', `#/cme/${c.id}`);
  }
  for (const a of await db.list('lift', sid)) {
    exp(`${a.kind} ${a.tag || ''} - תסקיר`, a.nextDate, '⛓️', `#/lift/${a.id}`);
    if (a.fit && a.fit !== 'כשיר') add(true, '⛓️', `${a.kind} ${a.tag || ''} - ${a.fit}`, `#/lift/${a.id}`);
  }
  for (const t of await db.list('tool', sid)) {
    if (t.status === 'bad' && t.sentDate && !t.returnDate) add(false, '🔧', `${t.name} - בתיקון ולא חזר (${-daysLeft(t.sentDate)} ימים)`, `#/tool/${t.id}`);
    else if (t.status === 'bad') add(true, '🛠️', `${t.name} - לא תקין ולא נשלח לתיקון`, `#/tool/${t.id}`);
  }
  for (const d of await db.list('defect', sid)) if (d.status !== 'closed' && d.dueDate && daysLeft(d.dueDate) < 0) add(true, '⚠️', `ליקוי #${d.num} ${d.title} - באיחור מ-${fmt(d.dueDate)}`, `#/defect/${d.id}`);
  return out.sort((a, b) => (b.red - a.red));
}

export const alertHtml = a => `<a class="row ${a.red ? 'red' : ''}" href="${a.href}"><div class="thumb">${a.icon}</div><div class="main"><div class="t1">${esc(a.text)}</div></div></a>`;
