// Generic form + registry (list / add / edit / delete) used by most modules.
import { db } from './db.js';
import { $, $$, h, esc, today, compressImage, blobUrl, isImage, signaturePad, toast, confirmBox, expStatus, expBadge, openBlob } from './util.js';
import { state, go, setTitle } from './state.js';

// field: {k, l, t: text|textarea|date|number|tel|select|checks|photo|file|sig|bool, opts, req, def, hint, show(values)}
export function renderForm(fields, values = {}) {
  const el = h(`<div class="form"></div>`);
  const v = { ...values };
  for (const f of fields) {
    if (v[f.k] === undefined && f.def !== undefined) v[f.k] = typeof f.def === 'function' ? f.def(v) : f.def;
  }
  const draw = () => {
    el.innerHTML = '';
    for (const f of fields) {
      if (f.show && !f.show(v)) continue;
      const box = h(`<div class="f"><label class="l">${esc(f.l)}${f.req ? ' *' : ''}</label></div>`);
      const val = v[f.k];
      let inp;
      switch (f.t) {
        case 'textarea': inp = h(`<textarea></textarea>`); inp.value = val ?? ''; inp.oninput = () => v[f.k] = inp.value; break;
        case 'select':
          inp = h(`<select><option value="">בחר...</option>${(f.opts || []).map(o => { const [a, b] = Array.isArray(o) ? o : [o, o];
            return `<option value="${esc(a)}">${esc(b)}</option>`; }).join('')}</select>`);
          inp.value = val ?? ''; inp.onchange = () => { v[f.k] = inp.value; if (f.redraw) draw(); if (f.onChange) { f.onChange(v); draw(); } }; break;
        case 'checks': {
          const cur = new Set(val || []);
          inp = h(`<div class="checks">${f.opts.map(o => `<label><input type="checkbox" value="${esc(o)}" ${cur.has(o) ? 'checked' : ''}> ${esc(o)}</label>`).join('')}</div>`);
          inp.onchange = () => v[f.k] = $$('input:checked', inp).map(i => i.value); break; }
        case 'bool':
          inp = h(`<div class="checks"><label><input type="radio" name="${f.k}" value="1"> ${esc(f.yes || 'כן')}</label><label><input type="radio" name="${f.k}" value="0"> ${esc(f.no || 'לא')}</label></div>`);
          if (val === true) $('input[value="1"]', inp).checked = true; if (val === false) $('input[value="0"]', inp).checked = true;
          inp.onchange = () => { v[f.k] = $('input[value="1"]', inp).checked; if (f.redraw) draw(); }; break;
        case 'photo': case 'file': {
          inp = h(`<div class="media"></div>`);
          const show = () => {
            inp.innerHTML = '';
            const b = v[f.k];
            if (b) {
              if (isImage(b)) { const im = h(`<img src="${blobUrl(b)}">`); im.onclick = () => openBlob(b); inp.append(im); }
              else inp.append(h(`<span class="file-chip">📄 ${esc(b.name || 'קובץ')}</span>`));
            }
            const accept = f.t === 'photo' ? 'image/*' : (f.accept || 'image/*,application/pdf');
            const cam = h(`<label class="btn sm">${f.t === 'photo' ? '📷 צילום' : '📷 צילום / קובץ'}<input type="file" accept="${accept}" ${f.t === 'photo' ? 'capture="environment"' : ''} hidden></label>`);
            const gal = h(`<label class="btn sm">🖼️ מהגלריה / קבצים<input type="file" accept="${accept}" hidden></label>`);
            for (const lb of [cam, gal]) $('input', lb).onchange = async e => {
              const file = e.target.files[0]; if (!file) return;
              let b2 = await compressImage(file);
              if (b2 !== file) b2 = new File([b2], (file.name || 'photo').replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
              v[f.k] = b2; show(); if (f.onFile) f.onFile(b2, v, draw);
            };
            inp.append(cam, gal);
            if (b) { const rm = h(`<button class="btn sm">הסרה</button>`); rm.onclick = () => { v[f.k] = null; show(); }; inp.append(rm); }
          };
          show(); break; }
        case 'sig': {
          inp = h(`<div><div class="sig-prev">${val ? `<img src="${val}">` : 'לחצו כדי לחתום'}</div></div>`);
          $('.sig-prev', inp).onclick = async () => { const s = await signaturePad(f.l); if (s) { v[f.k] = s; draw(); } }; break; }
        default:
          inp = h(`<input type="${f.t === 'date' ? 'date' : f.t === 'number' ? 'number' : f.t === 'tel' ? 'tel' : 'text'}" ${f.t === 'number' ? 'step="any" inputmode="decimal"' : ''}>`);
          inp.value = val ?? ''; inp.oninput = () => { v[f.k] = f.t === 'number' ? (inp.value === '' ? '' : Number(inp.value)) : inp.value; };
          if (f.onChange) inp.onchange = () => { f.onChange(v); draw(); };
      }
      box.append(inp);
      if (f.hint) box.append(h(`<div class="hint">${esc(f.hint)}</div>`));
      el.append(box);
    }
  };
  draw();
  el.values = () => v;
  el.redraw = draw;
  el.validate = () => {
    for (const f of fields) if (f.req && (!f.show || f.show(v)) && (v[f.k] === undefined || v[f.k] === '' || v[f.k] === null || (Array.isArray(v[f.k]) && !v[f.k].length))) { toast(`חסר: ${f.l}`); return false; }
    return true;
  };
  return el;
}

// ---------- registry ----------
// cfg: {type, title, single, fields, line1(it), line2(it), thumb(it), icon, expiries(it) -> [[label,date]], sort(a,b),
//       tabs: [{k, l, filter(it)}], extraButtons(it, container), afterSave(it), header(container, items)}
export function registry(cfg) {
  return {
    async list(view, params) {
      setTitle(cfg.title);
      if (!state.site) return needSite(view);
      let items = await db.list(cfg.type, state.site.id);
      items.sort(cfg.sort || ((a, b) => (b.created || '').localeCompare(a.created || '')));
      view.innerHTML = '';
      if (cfg.header) await cfg.header(view, items);
      let tab = params.tab || (cfg.tabs ? cfg.tabs[0].k : null);
      const listEl = h(`<div class="list"></div>`);
      if (cfg.tabs) {
        const tb = h(`<div class="tabs">${cfg.tabs.map(t => `<button data-k="${t.k}">${esc(t.l)} (${items.filter(t.filter).length})</button>`).join('')}</div>`);
        $$('button', tb).forEach(b => { if (b.dataset.k === tab) b.classList.add('on');
          b.onclick = () => { tab = b.dataset.k; $$('button', tb).forEach(x => x.classList.toggle('on', x === b)); draw(); }; });
        view.append(tb);
      }
      view.append(listEl);
      const draw = () => {
        const t = cfg.tabs ? cfg.tabs.find(x => x.k === tab) : null;
        const rows = t ? items.filter(t.filter) : items;
        listEl.innerHTML = rows.length ? '' : `<div class="empty">אין רשומות עדיין.<br>לחצו על + כדי להוסיף.</div>`;
        for (const it of rows) listEl.append(rowEl(cfg, it));
      };
      draw();
      if (!cfg.noAdd) { const fab = h(`<button class="fab" aria-label="הוספה">+</button>`); fab.onclick = () => go(`${cfg.type}/new`); view.append(fab); }
    },
    async edit(view, params) {
      if (!state.site) return needSite(view);
      const isNew = params.id === 'new';
      const it = isNew ? { type: cfg.type, siteId: state.site.id } : await db.get(params.id);
      if (!it) { view.innerHTML = '<div class="empty">הרשומה לא נמצאה</div>'; return; }
      setTitle(isNew ? `${cfg.title} - חדש` : (cfg.line1 ? cfg.line1(it) : cfg.title));
      view.innerHTML = '';
      const form = renderForm(cfg.fields, it);
      const card = h(`<div class="card"></div>`); card.append(form); view.append(card);
      const bt = h(`<div class="btns"><button class="btn primary save">💾 שמירה</button>${isNew ? '' : '<button class="btn red del">מחיקה</button>'}</div>`);
      view.append(bt);
      $('.save', bt).onclick = async () => {
        if (!form.validate()) return;
        const v = form.values(); Object.assign(it, v);
        if (cfg.beforeSave) cfg.beforeSave(it, isNew);
        await db.put(it); if (cfg.afterSave) await cfg.afterSave(it, isNew);
        toast('נשמר'); history.back();
      };
      const del = $('.del', bt);
      if (del) del.onclick = async () => { if (await confirmBox('למחוק את הרשומה?')) { await db.del(it.id); toast('נמחק'); history.back(); } };
      if (!isNew && cfg.extraButtons) { const ex = h(`<div></div>`); view.append(ex); await cfg.extraButtons(it, ex, form); }
    },
  };
}

export function rowEl(cfg, it) {
  const exps = cfg.expiries ? cfg.expiries(it) : [];
  const red = exps.some(([, d]) => expStatus(d).red) || (cfg.isRed && cfg.isRed(it));
  const th = cfg.thumb ? cfg.thumb(it) : null;
  const el = h(`<a class="row ${red ? 'red' : ''}" href="#/${cfg.type}/${it.id}">
    ${th && isImage(th) ? `<img class="thumb" src="${blobUrl(th)}">` : `<div class="thumb">${cfg.icon || '📄'}</div>`}
    <div class="main"><div class="t1">${esc(cfg.line1 ? cfg.line1(it) : it.name)}</div>
    <div class="t2">${cfg.line2 ? cfg.line2(it) : ''}</div>
    ${exps.length ? `<div class="exp">${exps.map(([l, d]) => expBadge(l, d)).join('')}</div>` : ''}</div></a>`);
  return el;
}

export function needSite(view) {
  view.innerHTML = `<div class="empty">קודם צריך לבחור אתר או להוסיף אתר חדש.<br><br><a class="btn primary" href="#/sites">אתרים</a></div>`;
}
