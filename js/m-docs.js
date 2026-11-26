// Registers with expiry dates: safety plans, CME (heavy equipment) and lifting accessories.
import { db } from './db.js';
import { h, esc, fmt, today, addMonths, expStatus, printHtml, $ } from './util.js';
import { registry } from './forms.js';
import { state } from './state.js';

// ---------- safety plans
export const PLAN = {
  type: 'plan', title: 'תוכניות בטיחות', icon: '📑',
  line1: p => p.title, line2: p => `${esc(p.kind || '')}${p.issueDate ? ' · מ-' + fmt(p.issueDate) : ''}`,
  thumb: p => p.file, expiries: p => p.expiryDate ? [['בתוקף', p.expiryDate]] : [],
  sort: (a, b) => (a.expiryDate || '9999').localeCompare(b.expiryDate || '9999'),
  header: (view, items) => {
    const red = items.filter(p => p.expiryDate && expStatus(p.expiryDate).red);
    const c = h(`<div class="card ${red.length ? 'alert' : 'alert ok'}">${items.length} תוכניות · <b style="color:var(--bad)">${red.length} פגות תוקף או עם שבועיים ומטה</b>
      <div class="muted small">מסודר לפי תאריך התוקף - מה שקרוב לפקוע למעלה.</div><div class="btns"><button class="btn blue">🖨️ רשימת התוכניות ל-PDF</button></div></div>`);
    $('button', c).onclick = () => printHtml(`<h1>תוכניות בטיחות</h1><p>אתר: <b>${esc(state.site.name)}</b> · ${fmt(today())}</p>
      <table><tr><th>#</th><th>תוכנית</th><th>סוג</th><th>תאריך</th><th>בתוקף עד</th><th>מצב</th></tr>${items.map((p, i) => { const st = expStatus(p.expiryDate);
        return `<tr><td>${i + 1}</td><td>${esc(p.title)}</td><td>${esc(p.kind || '')}</td><td>${fmt(p.issueDate)}</td><td>${fmt(p.expiryDate)}</td><td class="${st.red ? 'red' : ''}">${p.expiryDate ? st.text : ''}</td></tr>`; }).join('')}</table>`, 'תוכניות בטיחות');
    view.append(c);
  },
  fields: [
    { k: 'title', l: 'שם התוכנית', t: 'text', req: true },
    { k: 'kind', l: 'סוג', t: 'select', opts: ['תוכנית ארגון בטיחותי של האתר', 'תוכנית פיגומים', 'תוכנית דיפון / חפירה', 'תוכנית טפסות', 'תוכנית הרכבת מבני מתכת', 'תוכנית הריסה', 'תוכנית הרמה / עגורן', 'היתר חפירה', 'נוהל / סקר סיכונים', 'אחר'] },
    { k: 'file', l: 'הקובץ (PDF או צילום)', t: 'file', req: true },
    { k: 'issueDate', l: 'תאריך התוכנית / האישור', t: 'date' },
    { k: 'expiryDate', l: 'בתוקף עד', t: 'date', hint: 'שבועיים לפני הסוף התוכנית תופיע באדום' },
    { k: 'approvedBy', l: 'מתכנן / מאשר', t: 'text' },
    { k: 'notes', l: 'הערות', t: 'textarea' },
  ],
};
export const plans = registry(PLAN);

// ---------- CME (heavy mechanical engineering equipment)
// group for the General Register: 6 = check every 6 months, 14 = every 14 months, 0 = not a lifting machine
export const CME_KINDS = [
  ['מחפרון / באגר', 0], ['מחפר', 0], ['מיני מחפר', 0], ['שופל / מעמיס', 0], ['בובקט', 0], ['מכבש / מכבסה', 0], ['טרקטור', 0], ['משאית', 0], ['משאבת בטון', 0],
  ['מקדחת כלונסאות', 0], ['מלגזה', 14], ['מלגזה טלסקופית', 14], ['עגורן נייד', 14], ['מנוף משאית', 14], ['כננת', 14], ['גלגלת', 14], ['התקן הרמה', 14],
  ['עגורן צריח', 6], ['במת הרמה', 6], ['פיגום ממוכן', 6], ['מעלית / מעלון', 6], ['אחר', 0],
];
export const cmeGroup = k => (CME_KINDS.find(x => x[0] === k) || [0, 0])[1];
export const CME = {
  type: 'cme', title: 'ציוד צמ"ה', icon: '🚜',
  line1: c => `${c.kind || ''} ${c.model || ''}`.trim() || 'ציוד', line2: c => `${esc(c.plate || '')}${c.owner ? ' · ' + esc(c.owner) : ''}${c.operator ? ' · מפעיל: ' + esc(c.operator) : ''}`,
  thumb: c => c.photo,
  expiries: c => [['ביטוח', c.insuranceExp], ['טסט', c.testExp], ...(cmeGroup(c.kind) ? [['תסקיר', c.inspectionExp]] : []), ...(c.operatorExp ? [['רישיון מפעיל', c.operatorExp]] : [])],
  sort: (a, b) => (a.kind || '').localeCompare(b.kind || '', 'he'),
  fields: [
    { k: 'photo', l: 'תמונה', t: 'photo' },
    { k: 'kind', l: 'סוג הציוד', t: 'select', opts: CME_KINDS.map(x => x[0]), req: true, redraw: true },
    { k: 'model', l: 'יצרן / דגם', t: 'text' },
    { k: 'plate', l: 'מספר רישוי / מספר זיהוי', t: 'text' },
    { k: 'year', l: 'שנת ייצור', t: 'text' },
    { k: 'owner', l: 'בעלים / קבלן', t: 'text' },
    { k: 'operator', l: 'שם המפעיל', t: 'text' },
    { k: 'operatorExp', l: 'רישיון / הסמכת המפעיל - בתוקף עד', t: 'date' },
    { k: 'insuranceExp', l: 'ביטוח - בתוקף עד', t: 'date', req: true },
    { k: 'insuranceFile', l: 'פוליסת ביטוח (צילום / PDF)', t: 'file' },
    { k: 'testExp', l: 'טסט (רישיון רכב) - בתוקף עד', t: 'date' },
    { k: 'testFile', l: 'רישיון רכב (צילום / PDF)', t: 'file' },
    { k: 'inspectionDate', l: 'תסקיר בודק מוסמך - תאריך הבדיקה', t: 'date', show: v => !!cmeGroup(v.kind),
      onChange: v => { if (v.inspectionDate) v.inspectionExp = addMonths(v.inspectionDate, cmeGroup(v.kind)); } },
    { k: 'inspectionExp', l: 'תסקיר - בתוקף עד', t: 'date', show: v => !!cmeGroup(v.kind), hint: 'מחושב לבד: עגורן צריח, במת הרמה, פיגום ממוכן ומעלית - 6 חודשים; מלגזה, עגורן, כננת וגלגלת - 14 חודשים' },
    { k: 'inspectionNo', l: 'מספר התסקיר', t: 'text', show: v => !!cmeGroup(v.kind) },
    { k: 'inspector', l: 'שם הבודק המוסמך', t: 'text', show: v => !!cmeGroup(v.kind) },
    { k: 'inspectionFile', l: 'התסקיר (צילום / PDF)', t: 'file', show: v => !!cmeGroup(v.kind) },
    { k: 'fit', l: 'קוד כשירות', t: 'select', opts: ['כשיר', 'טעון תיקון', 'בלתי כשיר ואסור לשימוש'], def: 'כשיר', show: v => !!cmeGroup(v.kind) },
    { k: 'notes', l: 'הערות', t: 'textarea' },
  ],
  isRed: c => c.fit && c.fit !== 'כשיר',
};
export const cme = registry(CME);

// ---------- lifting accessories (6-monthly check by a qualified inspector)
export const LIFT = {
  type: 'lift', title: 'אביזרי הרמה', icon: '⛓️',
  line1: a => `${a.kind || 'אביזר'}${a.tag ? ' · ' + a.tag : ''}`, line2: a => `${a.swl ? 'עומס עבודה בטוח ' + esc(a.swl) : ''}${a.fit && a.fit !== 'כשיר' ? ` · <b style="color:var(--bad)">${esc(a.fit)}</b>` : ''}`,
  thumb: a => a.photo, expiries: a => [['תסקיר', a.nextDate]], isRed: a => a.fit && a.fit !== 'כשיר',
  sort: (a, b) => (a.nextDate || '').localeCompare(b.nextDate || ''),
  header: view => view.append(h(`<div class="muted small" style="margin:0 4px 8px">שרשראות, חבלים ואביזרי הרמה נבדקים בידי בודק מוסמך לפחות אחת לשישה חודשים (פקודת הבטיחות בעבודה, סעיף 75).</div>`)),
  fields: [
    { k: 'photo', l: 'תמונה', t: 'photo' },
    { k: 'kind', l: 'סוג האביזר', t: 'select', opts: ['שרשרת הרמה', 'רצועת הרמה (סלינג)', 'כבל פלדה', 'וו הרמה', 'שאקל', 'מפזר עומס / קורת הרמה', 'ענבל / טבעת', 'סל הרמה לחומרים', 'מלקחיים / תופסן', 'מגנט הרמה', 'אחר'], req: true },
    { k: 'tag', l: 'מספר זיהוי / תג', t: 'text', req: true },
    { k: 'swl', l: 'עומס עבודה בטוח (SWL)', t: 'text', hint: 'למשל 2 טון' },
    { k: 'maker', l: 'יצרן / שנת ייצור', t: 'text' },
    { k: 'checkDate', l: 'תאריך בדיקת בודק מוסמך', t: 'date', req: true, def: today, onChange: v => { if (v.checkDate) v.nextDate = addMonths(v.checkDate, 6); } },
    { k: 'nextDate', l: 'הבדיקה הבאה (בתוקף עד)', t: 'date', req: true, def: v => v.checkDate ? addMonths(v.checkDate, 6) : '' },
    { k: 'reportNo', l: 'מספר התסקיר', t: 'text' },
    { k: 'inspector', l: 'הבודק המוסמך (שם ומספר רישיון)', t: 'text' },
    { k: 'fit', l: 'קוד כשירות', t: 'select', opts: ['כשיר', 'טעון תיקון', 'בלתי כשיר ואסור לשימוש'], def: 'כשיר', req: true },
    { k: 'file', l: 'התסקיר (צילום / PDF)', t: 'file' },
    { k: 'notes', l: 'הערות', t: 'textarea' },
  ],
};
export const lifting = registry(LIFT);
