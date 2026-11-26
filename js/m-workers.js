// Worker safety: photo, training form in the worker's language (signed on screen or uploaded), work-at-height permit with expiry.
import { db } from './db.js';
import { $, h, esc, today, fmt, toast, addMonths, blobUrl, isImage, printHtml, imgTag, expStatus } from './util.js';
import { registry, renderForm, needSite } from './forms.js';
import { state, go, setTitle } from './state.js';
import { LANGS, RTL, langCode, tr } from './training-i18n.js';

export const HEIGHT_TYPES = ['על סולמות', 'מתוך סלים להרמת אדם', 'מתוך במות הרמה מתרוממות ופיגומים ממוכנים', 'בתוך מקום מוקף', 'מעל לפיגומים נייחים', 'מעל גגות', 'מעל מבנה קונסטרוקציה'];

export const WORKER = {
  type: 'worker', title: 'עובדים', icon: '👷',
  line1: w => w.name, line2: w => `${esc(w.profession || '')}${w.employer ? ' · ' + esc(w.employer) : ''} · ${esc(w.language || '')}`,
  thumb: w => w.photo,
  expiries: w => [['הדרכה', w.trainingExp], ...(w.height ? [['עבודה בגובה', w.heightExp]] : [])],
  sort: (a, b) => (a.name || '').localeCompare(b.name || '', 'he'),
  tabs: [
    { k: 'all', l: 'כל העובדים', filter: () => true },
    { k: 'red', l: 'אישור פג / פחות משבועיים', filter: w => [w.trainingExp, w.height ? w.heightExp : null].some(d => d !== null && expStatus(d).red) },
    { k: 'h', l: 'עובדים בגובה', filter: w => w.height },
  ],
  fields: [
    { k: 'photo', l: 'תמונת העובד', t: 'photo', req: true },
    { k: 'name', l: 'שם מלא', t: 'text', req: true },
    { k: 'idNum', l: 'ת"ז / דרכון', t: 'text' },
    { k: 'phone', l: 'טלפון', t: 'tel' },
    { k: 'profession', l: 'מקצוע', t: 'text' },
    { k: 'employer', l: 'מעסיק / קבלן משנה', t: 'text' },
    { k: 'language', l: 'שפת העובד', t: 'select', opts: LANGS.map(l => l[1]), def: 'עברית', req: true },
    { k: 'trainingDate', l: 'תאריך הדרכת בטיחות', t: 'date', onChange: v => { if (v.trainingDate) v.trainingExp = addMonths(v.trainingDate, 12); },
      hint: 'אפשר למלא ולהחתים את טופס ההדרכה בשפת העובד אחרי השמירה (כפתור למטה), או להעלות טופס חתום' },
    { k: 'trainingExp', l: 'ההדרכה בתוקף עד', t: 'date', hint: 'ברירת מחדל: שנה מההדרכה' },
    { k: 'trainingFile', l: 'טופס הדרכה חתום (אם נחתם על נייר)', t: 'file' },
    { k: 'height', l: 'עובד בגובה?', t: 'bool', def: false, redraw: true },
    { k: 'heightTypes', l: 'הסמכה לעבודה בגובה', t: 'checks', opts: HEIGHT_TYPES, show: v => v.height },
    { k: 'heightDate', l: 'תאריך ההכשרה / החידוש', t: 'date', show: v => v.height, onChange: v => { if (v.heightDate) v.heightExp = addMonths(v.heightDate, 24); } },
    { k: 'heightExp', l: 'אישור עבודה בגובה - בתוקף עד', t: 'date', show: v => v.height, req: false, hint: 'ברירת מחדל: שנתיים מההכשרה. פחות משבועיים - אדום' },
    { k: 'heightInstructor', l: 'המדריך / המוסד המכשיר', t: 'text', show: v => v.height },
    { k: 'heightFile', l: 'אישור העבודה בגובה (צילום / PDF)', t: 'file', show: v => v.height },
    { k: 'notes', l: 'הערות', t: 'textarea' },
  ],
  extraButtons: (w, el) => {
    el.append(h(`<div class="card"><b>טופס הדרכת בטיחות בשפת העובד (${esc(w.language || 'עברית')})</b>
      ${w.training ? `<div class="muted small">נחתם ב-${fmt(w.training.date)} אצל ${esc(w.training.trainer || '')}</div>` : '<div class="muted small">עוד לא נחתם באפליקציה</div>'}
      <div class="btns"><a class="btn primary" href="#/training/${w.id}">✍️ ${w.training ? 'הדרכה חדשה / חתימה מחדש' : 'פתיחת הטופס והחתמה'}</a>
      ${w.training ? '<button class="btn blue pr">🖨️ הטופס החתום ל-PDF</button>' : ''}</div></div>`));
    const p = $('.pr', el); if (p) p.onclick = () => printTraining(w);
  },
};
export const workers = registry(WORKER);

export async function trainingForm(view, { id }) {
  const w = await db.get(id);
  if (!w) { view.innerHTML = '<div class="empty">לא נמצא</div>'; return; }
  setTitle(`הדרכה - ${w.name}`);
  const code = langCode(w.language), L = tr(code), HE = tr('he');
  view.innerHTML = '';
  const both = code !== 'he';
  view.append(h(`<div class="card">
    ${w.photo && isImage(w.photo) ? `<img src="${blobUrl(w.photo)}" style="width:90px;height:90px;object-fit:cover;border-radius:10px;float:left">` : ''}
    <h3 style="margin-top:0">${esc(HE.title)}</h3>${both ? `<h3 dir="${RTL.has(code) ? 'rtl' : 'ltr'}">${esc(L.title)}</h3>` : ''}
    <div class="muted">${esc(w.name)} · ${esc(w.idNum || '')} · ${esc(w.profession || '')}</div>
    <p><b>${esc(HE.intro)}</b>${both ? `<br><span dir="${RTL.has(code) ? 'rtl' : 'ltr'}" style="display:block">${esc(L.intro)}</span>` : ''}</p>
    <ol>${HE.items.map((t, i) => `<li style="margin-bottom:8px">${esc(t)}${both ? `<div dir="${RTL.has(code) ? 'rtl' : 'ltr'}" style="color:#1e40af">${esc(L.items[i])}</div>` : ''}</li>`).join('')}</ol>
    <p><b>${esc(HE.declare)}</b>${both ? `<br><b dir="${RTL.has(code) ? 'rtl' : 'ltr'}" style="display:block;color:#1e40af">${esc(L.declare)}</b>` : ''}</p>
    ${both ? '<div class="muted small">התרגום נעשה בעזרת בינה מלאכותית. מומלץ שדובר השפה יעבור עליו לפני שימוש רשמי.</div>' : ''}</div>`));
  const t = w.training || {};
  const form = renderForm([
    { k: 'date', l: 'תאריך ההדרכה', t: 'date', def: today, req: true },
    { k: 'trainer', l: 'שם המדריך', t: 'text', req: true, def: localStorage.getItem('lastTrainer') || '' },
    { k: 'workerSig', l: `חתימת העובד / ${L.sig}`, t: 'sig', req: true },
    { k: 'trainerSig', l: 'חתימת המדריך', t: 'sig', req: true },
  ], { date: t.date, trainer: t.trainer });
  const card = h(`<div class="card"></div>`); card.append(form); view.append(card);
  const bt = h(`<div class="btns"><button class="btn primary">💾 שמירה וחתימה</button></div>`); view.append(bt);
  $('button', bt).onclick = async () => {
    if (!form.validate()) return;
    const v = form.values();
    w.training = { ...v, lang: code };
    w.trainingDate = v.date; w.trainingExp = addMonths(v.date, 12);
    localStorage.setItem('lastTrainer', v.trainer);
    await db.put(w); toast('ההדרכה נשמרה'); printTraining(w); go(`worker/${w.id}`);
  };
}

export function printTraining(w) {
  const t = w.training || {}, code = t.lang || langCode(w.language), L = tr(code), HE = tr('he'), both = code !== 'he';
  const dir = RTL.has(code) ? 'rtl' : '';
  const s = state.site || {};
  printHtml(`<table style="border:0"><tr><td style="border:0">${imgTag(w.photo)}</td><td style="border:0">
    <h1 style="text-align:right">${esc(HE.title)}</h1>${both ? `<h3 class="lang ${dir}">${esc(L.title)}</h3>` : ''}
    <div>אתר: <b>${esc(s.name || '')}</b> · מבצע: ${esc(s.contractor || '')}</div></td></tr></table>
    <table><tr><th>${esc(HE.name)}${both ? ' / ' + esc(L.name) : ''}</th><td>${esc(w.name)}</td><th>${esc(HE.id)}${both ? ' / ' + esc(L.id) : ''}</th><td>${esc(w.idNum || '')}</td></tr>
    <tr><th>${esc(HE.prof)}${both ? ' / ' + esc(L.prof) : ''}</th><td>${esc(w.profession || '')}</td><th>${esc(HE.employer)}${both ? ' / ' + esc(L.employer) : ''}</th><td>${esc(w.employer || '')}</td></tr></table>
    <p><b>${esc(HE.intro)}</b></p>${both ? `<p class="lang ${dir}"><b>${esc(L.intro)}</b></p>` : ''}
    <table>${HE.items.map((x, i) => `<tr><td style="width:5%">${i + 1}</td><td>${esc(x)}</td>${both ? `<td class="lang ${dir}">${esc(L.items[i])}</td>` : ''}</tr>`).join('')}</table>
    <p><b>${esc(HE.declare)}</b></p>${both ? `<p class="lang ${dir}"><b>${esc(L.declare)}</b></p>` : ''}
    <table><tr><th>${esc(HE.date)}</th><td>${fmt(t.date)}</td><th>${esc(HE.sig)}${both ? ' / ' + esc(L.sig) : ''}</th><td>${t.workerSig ? `<img class="sig" src="${t.workerSig}">` : ''}</td></tr>
    <tr><th>${esc(HE.trainer)}</th><td>${esc(t.trainer || '')}</td><th>${esc(HE.trainerSig)}</th><td>${t.trainerSig ? `<img class="sig" src="${t.trainerSig}">` : ''}</td></tr></table>
    <p class="note">לפי תקנות ארגון הפיקוח על העבודה (מסירת מידע והדרכת עובדים), התשנ"ט-1999. ההדרכה בתוקף עד ${fmt(w.trainingExp)}.</p>`, `הדרכה - ${w.name}`);
}
