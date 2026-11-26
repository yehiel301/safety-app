// Sites: details of every construction site (also part 1 of the General Register).
import { db } from './db.js';
import { h, esc, toast, confirmBox, $ } from './util.js';
import { renderForm } from './forms.js';
import { state, go, setTitle } from './state.js';

export const WEEKDAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
export const SITE_FIELDS = [
  { k: 'name', l: 'שם האתר', t: 'text', req: true },
  { k: 'city', l: 'יישוב', t: 'text' },
  { k: 'street', l: 'רחוב / ת.ד', t: 'text' },
  { k: 'houseNo', l: 'מס\' בית', t: 'text' },
  { k: 'nature', l: 'מהות הבנייה', t: 'select', opts: ['מגורים', 'ציבורי', 'תעשייה', 'הנדסית', 'תמ"א 38', 'פינוי בינוי', 'שיפוץ', 'תוספת', 'מנהור', 'גשרים', 'אחר'] },
  { k: 'maxWorkers', l: 'מספר מרבי של עובדים', t: 'number' },
  { k: 'startDate', l: 'תאריך תחילת העבודה', t: 'date' },
  { k: 'developer', l: 'שם היזם', t: 'text', hint: 'אם היזם חברה, אגודה או שותפות - השם לפי הרישום' },
  { k: 'contractor', l: 'שם המבצע (קבלן ראשי)', t: 'text' },
  { k: 'contractorReg', l: 'מספר רישום בפנקס הקבלנים', t: 'text' },
  { k: 'officeCity', l: 'משרד ראשי - יישוב', t: 'text' },
  { k: 'officeStreet', l: 'משרד ראשי - רחוב ומספר', t: 'text' },
  { k: 'officeZip', l: 'מיקוד', t: 'text' },
  { k: 'officeEmail', l: 'דואר אלקטרוני', t: 'text' },
  { k: 'officePhone', l: 'טלפון', t: 'tel' },
  { k: 'officeMobile', l: 'נייד', t: 'tel' },
  { k: 'manager', l: 'מנהל העבודה', t: 'text' },
  { k: 'managerPhone', l: 'טלפון מנהל העבודה', t: 'tel' },
  { k: 'safetyOfficer', l: 'ממונה בטיחות / עוזר בטיחות', t: 'text' },
  { k: 'rcds', l: 'מפסקי המגן (פחת) באתר', t: 'text', def: 'לוח ראשי',
    hint: 'שמות או מספרים, מופרדים בפסיק (למשל: לוח ראשי, לוח קומה 3). הם מופיעים בבדיקה השבועית' },
  { k: 'elecDays', l: 'תזכורת לבדיקת פחת שבועית - באילו ימים', t: 'checks', opts: WEEKDAYS, def: ['ראשון'],
    hint: 'ביום שנבחר, אם עוד לא נרשמה בדיקה מאז, הבדיקה תופיע בלוח התזכורות' },
  { k: 'folders', l: 'תיקיות לבדיקות החשמל התלת-חודשיות', t: 'text', def: 'לוח ראשי, לוחות משנה',
    hint: 'שמות התיקיות מופרדים בפסיק. כל דף שנסרק מתויק באחת מהן' },
  { k: 'execSig', l: 'חתימת המבצע (לפנקס הכללי)', t: 'sig' },
];

export async function loadSites() {
  state.sites = (await db.list('site')).sort((a, b) => (a.name || '').localeCompare(b.name || '', 'he'));
  const cur = await db.getSetting('currentSite');
  state.site = state.sites.find(s => s.id === cur) || state.sites[0] || null;
  $('#siteBtn').textContent = state.site ? `🏗️ ${state.site.name} ▾` : 'בחר אתר ▾';
}
export async function selectSite(id) { await db.setSetting('currentSite', id); await loadSites(); }

export async function sitesView(view) {
  setTitle('אתרים');
  await loadSites();
  view.innerHTML = '';
  const list = h(`<div class="list"></div>`);
  if (!state.sites.length) list.append(h(`<div class="empty">אין אתרים עדיין. לחצו על + כדי להוסיף את האתר הראשון.</div>`));
  for (const s of state.sites) {
    const r = h(`<div class="row ${state.site && s.id === state.site.id ? 'red' : ''}" style="${state.site && s.id === state.site.id ? 'border-color:var(--brand);background:#fffbeb' : ''}">
      <div class="thumb">🏗️</div><div class="main"><div class="t1" style="color:inherit">${esc(s.name)}</div><div class="t2">${esc([s.city, s.street].filter(Boolean).join(', '))}</div></div>
      <button class="btn sm sel">בחירה</button><a class="btn sm" href="#/site/${s.id}">עריכה</a></div>`);
    $('.sel', r).onclick = async () => { await selectSite(s.id); toast(`נבחר: ${s.name}`); go('home'); };
    list.append(r);
  }
  view.append(list);
  const fab = h(`<button class="fab">+</button>`); fab.onclick = () => go('site/new'); view.append(fab);
}

export async function siteEdit(view, { id }) {
  const isNew = id === 'new';
  const s = isNew ? { type: 'site', siteId: '-' } : await db.get(id);
  setTitle(isNew ? 'אתר חדש' : s.name);
  view.innerHTML = '';
  const form = renderForm(SITE_FIELDS, s);
  const card = h(`<div class="card"></div>`); card.append(form); view.append(card);
  const bt = h(`<div class="btns"><button class="btn primary">💾 שמירה</button>${isNew ? '' : '<button class="btn red del">מחיקת האתר</button>'}</div>`);
  view.append(bt);
  $('.primary', bt).onclick = async () => {
    if (!form.validate()) return;
    Object.assign(s, form.values()); await db.put(s);
    if (isNew || !state.site) await selectSite(s.id); else await loadSites();
    toast('נשמר'); go('home');
  };
  const d = $('.del', bt);
  if (d) d.onclick = async () => {
    if (!await confirmBox(`למחוק את האתר "${s.name}" וכל הנתונים שלו?`, 'מחיקה')) return;
    for (const it of await db.all()) if (it.siteId === s.id) await db.del(it.id);
    await db.del(s.id); await db.setSetting('currentSite', null); await loadSites(); toast('האתר נמחק'); go('sites');
  };
}
