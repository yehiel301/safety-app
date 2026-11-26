// The General Register: fill every part on the phone, pull what the app already knows, export to PDF.
import { db } from './db.js';
import { $, $$, h, esc, today, fmt, toast, confirmBox, modal, printHtml, blobUrl, isImage, openBlob } from './util.js';
import { renderForm, needSite } from './forms.js';
import { state, go, setTitle } from './state.js';
import { PINKAS, APPENDIX, FIT } from './pinkas-schema.js';
import { cmeGroup } from './m-docs.js';
import { SITE_FIELDS } from './m-sites.js';

const allSecs = () => PINKAS.flatMap(p => p.secs.map(s => ({ ...s, part: p })));
const secById = id => allSecs().find(s => s.id === id);

async function load() {
  const id = 'pinkas_' + state.site.id;
  return (await db.get(id)) || { id, type: 'pinkas', siteId: state.site.id, cover: {}, rows: {}, appendix: {} };
}

// rows the app already has
const fitCode = f => f === 'כשיר' ? FIT[0] : f === 'טעון תיקון' ? FIT[1] : f ? FIT[2] : '';
const EQ6 = { 'עגורן צריח': '1 - עגורן צריח', 'במת הרמה': '2 - במת הרמה', 'פיגום ממוכן': '3 - פיגום ממוכן', 'מעלית / מעלון': '5 - מעלית' };
const EQ14 = { 'התקן הרמה': '1 - התקן הרמה', 'מלגזה': '2 - מלגזה', 'מלגזה טלסקופית': '2 - מלגזה', 'כננת': '3 - כננת', 'גלגלת': '4 - גלגלת', 'עגורן נייד': '5 - עגורן (לא עגורן צריח)', 'מנוף משאית': '5 - עגורן (לא עגורן צריח)' };
async function autoRows(kind) {
  const sid = state.site.id;
  switch (kind) {
    case 'eq6': {
      const lifts = (await db.list('lift', sid)).map(a => ({ desc: `${a.kind || ''} ${a.tag || ''} ${a.swl ? '(' + a.swl + ')' : ''} ${a.maker || ''}`.trim(), code: '4 - אביזר הרמה', date: a.checkDate, report: a.reportNo, next: a.nextDate, fit: fitCode(a.fit) }));
      const cmes = (await db.list('cme', sid)).filter(c => cmeGroup(c.kind) === 6).map(c => ({ desc: `${c.kind} ${c.model || ''} ${c.plate || ''} ${c.year || ''}`.trim(), code: EQ6[c.kind] || '', date: c.inspectionDate, report: c.inspectionNo, next: c.inspectionExp, fit: fitCode(c.fit) }));
      return [...cmes, ...lifts];
    }
    case 'eq14':
      return (await db.list('cme', sid)).filter(c => cmeGroup(c.kind) === 14).map(c => ({ desc: `${c.kind} ${c.model || ''} ${c.plate || ''} ${c.year || ''}`.trim(), code: EQ14[c.kind] || '', date: c.inspectionDate, report: c.inspectionNo, next: c.inspectionExp, fit: fitCode(c.fit) }));
    case 'elecW':
      return (await db.list('elecw', sid)).sort((a, b) => a.date.localeCompare(b.date)).flatMap(c => Object.entries(c.results || {}).map(([r, ok]) => ({ rcd: r, date: c.date, ok: ok ? 'כן' : 'לא', tester: c.tester, sig: c.sig })));
    case 'elecQ': case 'elecY': case 'elecFirst': {
      const want = { elecQ: 'תלת-חודשית', elecY: 'שנתית', elecFirst: 'לפני הפעלה' }[kind];
      return (await db.list('elecq', sid)).filter(q => (q.kind || '').startsWith(want)).sort((a, b) => (a.checkDate || '').localeCompare(b.checkDate || ''))
        .map(q => ({ rcd: q.board || q.folder, name: q.board || q.folder, loc: q.folder, date: q.checkDate, ok: q.ok === false ? 'לא' : 'כן', fit: q.ok === false ? FIT[2] : FIT[0], insp: `${q.electrician || ''} ${q.license || ''}`.trim(), next: q.expiryDate }));
    }
    case 'training':
      return (await db.list('worker', sid)).filter(w => w.trainingDate).map(w => ({ name: w.name, idn: w.idNum, subject: 'הדרכת בטיחות באתר בנייה' + (w.language && w.language !== 'עברית' ? ` (ב${w.language})` : ''), trainer: w.training ? w.training.trainer : '', duration: '', place: state.site.name, date: w.trainingDate, sig: w.training ? w.training.workerSig : '' }));
    case 'height':
      return (await db.list('worker', sid)).filter(w => w.height).map(w => ({ name: w.name, idn: w.idNum, date: w.heightDate, renew: w.heightExp, types: (w.heightTypes || []).join(', ') }));
  }
  return [];
}

export async function pinkasHome(view) {
  setTitle('הפנקס הכללי');
  if (!state.site) return needSite(view);
  const P = await load();
  view.innerHTML = '';
  const cover = h(`<div class="card"><h3 style="margin-top:0">פנקס כללי לעבודות בנייה ובנייה הנדסית</h3>
    <div class="muted small">לפי פקודת הבטיחות בעבודה [נוסח חדש] התש"ל-1970, צו הבטיחות בעבודה (פנקס כללי) התש"ך-1959 ותקנות הבטיחות בעבודה (עבודות בנייה) התשמ"ח-1988.
    החלקים שמסומנים 🔄 מתמלאים לבד מהאפליקציה (ציוד, חשמל, הדרכות), ואפשר להוסיף להם שורות.</div></div>`);
  const cf = renderForm([{ k: 'by', l: 'נמסר למנהל העבודה על ידי', t: 'text' }, { k: 'date', l: 'בתאריך', t: 'date' }, { k: 'manager', l: 'שם מנהל העבודה', t: 'text', def: state.site.manager || '' }], P.cover);
  cover.append(cf);
  const bt = h(`<div class="btns"><button class="btn sm sv">שמירה</button><button class="btn blue pr">🖨️ ייצוא כל הפנקס ל-PDF</button></div>`); cover.append(bt);
  $('.sv', bt).onclick = async () => { P.cover = cf.values(); await db.put(P); toast('נשמר'); };
  $('.pr', bt).onclick = async () => { P.cover = cf.values(); await db.put(P); printPinkas(P); };
  view.append(cover);
  for (const p of PINKAS) {
    view.append(h(`<h3>${esc(p.title)}</h3>`));
    const list = h(`<div class="list"></div>`);
    for (const s of p.secs) {
      let n = (P.rows[s.id] || []).length;
      if (s.auto) n += (await autoRows(s.auto)).length;
      if (s.kind === 'appendix') n = Object.values(P.appendix || {}).filter(a => a.status === 'קיים').length;
      list.append(h(`<a class="row" href="#/pinkas/${s.id}"><div class="thumb" style="font-size:16px;font-weight:700">${esc(s.id.split('.').slice(0, 2).join('.'))}</div>
        <div class="main"><div class="t1">${s.auto ? '🔄 ' : ''}${esc(s.title)}</div><div class="t2">${s.kind === 'site' ? 'מפרטי האתר' : s.kind === 'appendix' ? `${n} מתוך ${APPENDIX.length} קיימים` : `${n} רשומות`}</div></div></a>`));
    }
    view.append(list);
  }
}

export async function pinkasSection(view, { sec }) {
  if (!state.site) return needSite(view);
  const s = secById(sec);
  if (!s) { view.innerHTML = '<div class="empty">לא נמצא</div>'; return; }
  setTitle(s.title.split(' ')[0] + ' פנקס');
  const P = await load();
  view.innerHTML = `<h3>${esc(s.title)}</h3>${s.note ? `<div class="card muted small">${esc(s.note)}</div>` : ''}`;

  if (s.kind === 'site') {
    const st = state.site;
    view.append(h(`<div class="card"><table class="t">${SITE_FIELDS.filter(f => !['elecDays', 'folders', 'rcds', 'execSig'].includes(f.k)).map(f => `<tr><th>${esc(f.l)}</th><td>${esc(st[f.k] ?? '')}</td></tr>`).join('')}</table>
      <div class="btns"><a class="btn primary" href="#/site/${st.id}">עריכת הפרטים</a></div></div>`));
    return;
  }
  if (s.kind === 'appendix') {
    P.appendix = P.appendix || {};
    const list = h(`<div class="list"></div>`); view.append(list);
    APPENDIX.forEach(([name, reg], i) => {
      const a = P.appendix[i] || {};
      const r = h(`<div class="row"><div class="thumb" style="font-size:15px">${i + 1}</div><div class="main"><div class="t1" style="color:inherit">${esc(name)}</div>
        <div class="t2">תקנה ${esc(reg)}</div><div class="exp"><span class="badge ${a.status === 'קיים' ? 'green' : a.status === 'חסר' ? 'red' : ''}">${esc(a.status || 'לא סומן')}</span>
        ${a.file ? '<span class="badge blue">📎 מצורף</span>' : ''}</div></div></div>`);
      r.onclick = async () => {
        const f = renderForm([{ k: 'status', l: 'מצב', t: 'select', opts: ['קיים', 'חסר', 'לא רלוונטי'] }, { k: 'file', l: 'קובץ מצורף', t: 'file' }, { k: 'notes', l: 'הערות', t: 'textarea' }], a);
        if (a.file) { const o = h(`<button class="btn sm">פתיחת הקובץ</button>`); o.onclick = () => openBlob(a.file); f.prepend(o); }
        if (await modal(name, f, { okText: 'שמירה' })) { P.appendix[i] = f.values(); await db.put(P); pinkasSection(view, { sec }); }
      };
      list.append(r);
    });
    return;
  }

  const auto = s.auto ? await autoRows(s.auto) : [];
  const rows = P.rows[s.id] || [];
  const cell = (col, v) => col.t === 'sig' ? (v ? `<img src="${v}" style="height:34px">` : '') : col.t === 'date' ? fmt(v) : esc(v ?? '');
  const tb = h(`<div class="scroll-x"><table class="t"><tr>${s.cols.map(c => `<th>${esc(c.l)}</th>`).join('')}</tr>
    ${auto.map(r => `<tr style="background:#f0f9ff">${s.cols.map(c => `<td>${cell(c, r[c.k])}</td>`).join('')}</tr>`).join('')}
    ${rows.map((r, i) => `<tr data-i="${i}" style="cursor:pointer;${(r.fit || '').startsWith('3') ? 'color:var(--bad);font-weight:700' : ''}">${s.cols.map(c => `<td>${cell(c, r[c.k])}</td>`).join('')}</tr>`).join('')}
    ${!auto.length && !rows.length ? `<tr><td colspan="${s.cols.length}" class="muted">אין רשומות</td></tr>` : ''}</table></div>`);
  view.append(tb);
  if (auto.length) view.append(h(`<div class="muted small" style="margin:6px 4px">השורות בכחול הגיעו מהאפליקציה. משנים אותן במסך שלהן (ציוד, חשמל, עובדים).</div>`));
  if (!s.autoOnly) {
    view.append(h(`<div class="muted small" style="margin:6px 4px">לחיצה על שורה פותחת אותה לעריכה.</div>`));
    const add = h(`<div class="btns"><button class="btn primary">+ הוספת שורה</button></div>`); view.append(add);
    const edit = async i => {
      const r = i === undefined ? {} : rows[i];
      const f = renderForm(s.cols.map(c => ({ ...c, def: c.t === 'date' && i === undefined ? today() : undefined })), r);
      const body = h(`<div></div>`); body.append(f);
      if (i !== undefined) { const d = h(`<button class="btn red sm">מחיקת השורה</button>`); d.onclick = async () => {
        if (await confirmBox('למחוק את השורה?')) { rows.splice(i, 1); P.rows[s.id] = rows; await db.put(P); document.querySelector('.modal-bg').remove(); pinkasSection(view, { sec }); } }; body.append(d); }
      if (await modal(i === undefined ? 'שורה חדשה' : 'עריכת שורה', body, { okText: 'שמירה' })) {
        const v = f.values(); if (i === undefined) rows.push(v); else rows[i] = v;
        P.rows[s.id] = rows; await db.put(P); pinkasSection(view, { sec });
      }
    };
    $('button', add).onclick = () => edit();
    $$('tr[data-i]', tb).forEach(tr => tr.onclick = () => edit(Number(tr.dataset.i)));
  }
}

// ---------- PDF
async function printPinkas(P) {
  const st = state.site, cv = P.cover || {};
  const cellP = (col, v) => col.t === 'sig' ? (v ? `<img class="sig" src="${v}">` : '') : col.t === 'date' ? fmt(v) : (col.k === 'fit' && (v || '').startsWith('3') ? `<span class="red">${esc(v)}</span>` : esc(v ?? ''));
  let html = `<div class="cover"><div class="big">פנקס כללי</div><div class="big" style="font-size:20pt">לעבודות בנייה ובנייה הנדסית</div>
    <p style="margin-top:20mm;font-size:14pt">אתר: <b>${esc(st.name)}</b></p>
    <p>נמסר למנהל העבודה <b>${esc(cv.manager || st.manager || '')}</b> על ידי: <b>${esc(cv.by || '')}</b> &nbsp; בתאריך: <b>${fmt(cv.date)}</b></p>
    <p style="margin-top:20mm" class="note">פקודת הבטיחות בעבודה [נוסח חדש], התש"ל-1970<br>צו הבטיחות בעבודה (פנקס כללי), התש"ך-1959<br>תקנות הבטיחות בעבודה (עבודות בנייה), התשמ"ח-1988</p>
    <p class="note">הופק באפליקציית הבטיחות ב-${fmt(today())}</p></div>
    <h2>תוכן עניינים</h2><table>${PINKAS.map(p => `<tr><td>${esc(p.title)}</td></tr>`).join('')}</table>`;
  for (const p of PINKAS) {
    html += `<div class="pb"></div><h2>${esc(p.title)}</h2>`;
    for (const s of p.secs) {
      html += `<h3>${esc(s.title)}</h3>${s.note ? `<div class="note">${esc(s.note)}</div>` : ''}`;
      if (s.kind === 'site') {
        const f = k => esc(st[k] || '');
        html += `<table>
          <tr><th>1.1 שם היזם</th><td colspan="3">${f('developer')}</td></tr>
          <tr><th>1.2 שם המבצע</th><td>${f('contractor')}</td><th>מס' רישום בפנקס הקבלנים</th><td>${f('contractorReg')}</td></tr>
          <tr><th>1.3 מען המשרד הראשי</th><td colspan="3">${[st.officeStreet, st.officeCity, st.officeZip].filter(Boolean).map(esc).join(', ')} · דוא"ל ${f('officeEmail')} · טל' ${f('officePhone')} · נייד ${f('officeMobile')}</td></tr>
          <tr><th>1.5 חתימת המבצע</th><td colspan="3">${st.execSig ? `<img class="sig" src="${st.execSig}">` : ''}</td></tr>
          <tr><th>1.6 שם האתר</th><td colspan="3">${f('name')}</td></tr>
          <tr><th>1.7 מען האתר</th><td colspan="3">${[st.street, st.houseNo, st.city].filter(Boolean).map(esc).join(' ')}</td></tr>
          <tr><th>1.8 מהות הבנייה</th><td>${f('nature')}</td><th>מס' מרבי של עובדים</th><td>${f('maxWorkers')}</td></tr></table>`;
        continue;
      }
      if (s.kind === 'appendix') {
        html += `<table><tr><th>מס'</th><th>המסמך</th><th>תקנה</th><th>מצב</th><th>הערות</th></tr>${APPENDIX.map(([n, r], i) => { const a = (P.appendix || {})[i] || {};
          return `<tr><td>${i + 1}</td><td>${esc(n)}</td><td>${esc(r)}</td><td class="${a.status === 'חסר' ? 'red' : ''}">${esc(a.status || '')}</td><td>${esc(a.notes || '')}</td></tr>`; }).join('')}</table>`;
        continue;
      }
      const rows = [...(s.auto ? await autoRows(s.auto) : []), ...(P.rows[s.id] || [])];
      const blank = rows.length ? 0 : 3;
      html += `<table><tr>${s.cols.map(c => `<th>${esc(c.l)}</th>`).join('')}</tr>
        ${rows.map(r => `<tr>${s.cols.map(c => `<td>${cellP(c, r[c.k])}</td>`).join('')}</tr>`).join('')}
        ${Array.from({ length: blank }, () => `<tr>${s.cols.map(() => '<td style="height:9mm"></td>').join('')}</tr>`).join('')}</table>`;
    }
  }
  printHtml(html, `פנקס כללי - ${st.name}`);
}
