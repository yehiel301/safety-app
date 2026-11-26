// App shell: routing, home screen with the reminders board, site picker, offline / notifications.
import { db } from './db.js';
import { $, h, esc, toast, modal, today } from './util.js';
import { state, go, setTitle } from './state.js';
import { loadSites, selectSite, sitesView, siteEdit } from './m-sites.js';
import { defectsList, defectFlow, defectEdit, defectClose } from './m-defects.js';
import { pinkasHome, pinkasSection } from './m-pinkas.js';
import { elecHome, elecWEdit, elecQ } from './m-elec.js';
import { tools, toolsCheck, toolsMonth } from './m-tools.js';
import { plans, cme, lifting } from './m-docs.js';
import { workers, trainingForm } from './m-workers.js';
import { backupView } from './m-backup.js';
import { siteAlerts, alertHtml } from './alerts.js';

const TILES = [
  ['defects', '⚠️', 'ליקויים באתר'], ['defect-flow', '✍️', 'פתיחה וסגירה של ליקוי'], ['pinkas', '📘', 'הפנקס הכללי'], ['elec', '⚡', 'חשמל'],
  ['tools', '🛠️', 'כלים מטלטלים'], ['plans', '📑', 'תוכניות בטיחות'], ['workers', '👷', 'בטיחות עובדים'], ['cme', '🚜', 'ציוד צמ"ה'],
  ['lifting', '⛓️', 'אביזרי הרמה'], ['sites', '🏗️', 'אתרים'], ['backup', '💾', 'גיבוי והגדרות'],
];

async function home(view) {
  setTitle('בטיחות באתר');
  view.innerHTML = '';
  if (!state.site) {
    view.append(h(`<div class="card"><h3 style="margin-top:0">ברוכים הבאים 👷</h3><p>כדי להתחיל, מוסיפים את אתר הבנייה הראשון.</p>
      <a class="btn primary" href="#/site/new">+ הוספת אתר</a></div>`));
    return;
  }
  const alerts = await siteAlerts(state.site);
  const red = alerts.filter(a => a.red);
  const box = h(`<div class="card ${red.length ? 'alert' : 'alert ok'}"><b>${red.length ? `⏰ דחוף (${red.length})` : '✔ אין משהו דחוף'}</b>
    ${alerts.length - red.length ? ` · לטיפול: ${alerts.length - red.length}` : ''}<div class="list" style="margin-top:8px"></div></div>`);
  const list = $('.list', box);
  alerts.slice(0, 6).forEach(a => list.append(h(alertHtml(a))));
  if (alerts.length > 6) list.append(h(`<a class="btn sm" href="#/alerts">כל ${alerts.length} התזכורות</a>`));
  view.append(box);
  const tiles = h(`<div class="tiles"></div>`);
  for (const [r, ic, t] of TILES) tiles.append(h(`<a class="tile" href="#/${r}"><div class="ic">${ic}</div><div class="tt">${esc(t)}</div></a>`));
  view.append(tiles);
  notifyOnce(red);
}

async function alertsView(view) {
  setTitle('תזכורות');
  view.innerHTML = '';
  for (const s of state.sites) {
    const a = await siteAlerts(s);
    view.append(h(`<h3>🏗️ ${esc(s.name)} (${a.length})</h3>`));
    const l = h(`<div class="list"></div>`); a.forEach(x => l.append(h(alertHtml(x)))); if (!a.length) l.innerHTML = '<div class="muted">אין</div>';
    view.append(l);
  }
}

// one phone notification a day when something is urgent (while the app is open)
async function notifyOnce(red) {
  if (!red.length || !('Notification' in window) || Notification.permission !== 'granted') return;
  const k = 'notified_' + state.site.id;
  if (localStorage.getItem(k) === today()) return;
  localStorage.setItem(k, today());
  const body = red.slice(0, 4).map(a => a.text).join('\n');
  try { const reg = await navigator.serviceWorker.ready; reg.showNotification(`בטיחות: ${red.length} דברים דחופים - ${state.site.name}`, { body, icon: 'icons/icon-192.png', dir: 'rtl', lang: 'he' }); }
  catch { try { new Notification('בטיחות - דחוף', { body }); } catch {} }
}

const ROUTES = [
  [/^home$|^$/, home], [/^alerts$/, alertsView],
  [/^sites$/, sitesView], [/^site\/(?<id>[\w-]+)$/, siteEdit],
  [/^defects$/, defectsList], [/^defect-flow$/, defectFlow], [/^defect\/(?<id>[\w-]+)$/, defectEdit], [/^defect-close\/(?<id>[\w-]+)$/, defectClose],
  [/^pinkas$/, pinkasHome], [/^pinkas\/(?<sec>[\d.]+)$/, pinkasSection],
  [/^elec(\/(?<tab>w|q))?$/, elecHome], [/^elecw\/(?<id>[\w-]+)$/, elecWEdit], [/^elecq\/(?<id>[\w-]+)$/, elecQ.edit],
  [/^tools$/, tools.list], [/^tool\/(?<id>[\w-]+)$/, tools.edit], [/^tools-check$/, toolsCheck], [/^tools-month(\/(?<m>\d{4}-\d{2}))?$/, toolsMonth],
  [/^plans$/, plans.list], [/^plan\/(?<id>[\w-]+)$/, plans.edit],
  [/^workers$/, workers.list], [/^worker\/(?<id>[\w-]+)$/, workers.edit], [/^training\/(?<id>[\w-]+)$/, trainingForm],
  [/^cme$/, cme.list], [/^cme\/(?<id>[\w-]+)$/, cme.edit],
  [/^lifting$/, lifting.list], [/^lift\/(?<id>[\w-]+)$/, lifting.edit],
  [/^backup$/, backupView],
];

async function route() {
  const path = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
  const view = $('#view');
  window.scrollTo(0, 0);
  $('#btnBack').style.visibility = path && path !== 'home' ? 'visible' : 'hidden';
  for (const [re, fn] of ROUTES) {
    const m = path.match(re);
    if (m) {
      try { await fn(view, m.groups || {}); }
      catch (e) { console.error(e); view.innerHTML = `<div class="empty">שגיאה: ${esc(e.message || e)}</div>`; }
      return;
    }
  }
  go('home');
}

async function pickSite() {
  const body = h(`<div class="list"></div>`);
  for (const s of state.sites) {
    const b = h(`<button class="row" style="width:100%;text-align:right;${state.site && s.id === state.site.id ? 'border-color:var(--brand);background:#fffbeb' : ''}"><div class="thumb">🏗️</div><div class="main"><div class="t1">${esc(s.name)}</div></div></button>`);
    b.onclick = async () => { await selectSite(s.id); document.querySelector('.modal-bg').remove(); route(); };
    body.append(b);
  }
  body.append(h(`<a class="btn primary" href="#/site/new">+ אתר חדש</a>`));
  body.addEventListener('click', e => { if (e.target.closest('a')) document.querySelector('.modal-bg')?.remove(); });
  modal('בחירת אתר', body, { okText: 'סגירה', cancelText: '' });
}

async function start() {
  $('#btnBack').onclick = () => history.back();
  $('#btnHome').onclick = () => go('home');
  $('#siteBtn').onclick = pickSite;
  await loadSites();
  window.addEventListener('hashchange', route);
  await route();
  if (location.protocol !== 'file:') {
    // install as an app (only on a web address; a file opened from the disk cannot be installed)
    document.head.append(Object.assign(document.createElement('link'), { rel: 'manifest', href: 'manifest.webmanifest' }));
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch {}
}
start();
