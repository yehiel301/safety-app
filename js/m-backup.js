// Backup / restore of all the data (one JSON file with the photos inside), storage info, notifications.
import { db } from './db.js';
import { $, h, esc, toast, confirmBox, blobToDataUrl, dataUrlToBlob, today } from './util.js';
import { setTitle } from './state.js';
import { loadSites } from './m-sites.js';

async function pack(v) {
  if (v instanceof Blob) return { __blob: await blobToDataUrl(v), name: v.name || '', type: v.type };
  if (Array.isArray(v)) return Promise.all(v.map(pack));
  if (v && typeof v === 'object') { const o = {}; for (const [k, x] of Object.entries(v)) o[k] = await pack(x); return o; }
  return v;
}
async function unpack(v) {
  if (v && typeof v === 'object' && v.__blob) { const b = await dataUrlToBlob(v.__blob); return v.name ? new File([b], v.name, { type: v.type || b.type }) : b; }
  if (Array.isArray(v)) return Promise.all(v.map(unpack));
  if (v && typeof v === 'object') { const o = {}; for (const [k, x] of Object.entries(v)) o[k] = await unpack(x); return o; }
  return v;
}

export async function backupView(view) {
  setTitle('גיבוי והגדרות');
  let est = '';
  try { const e = await navigator.storage.estimate(); est = `${(e.usage / 1048576).toFixed(1)} MB בשימוש`; } catch {}
  let persisted = false; try { persisted = await navigator.storage.persisted(); } catch {}
  view.innerHTML = '';
  view.append(h(`<div class="card"><h3 style="margin-top:0">גיבוי</h3>
    <div class="muted">כל הנתונים והתמונות שמורים רק בטלפון הזה. כדאי לגבות פעם בשבוע ולשמור את הקובץ ב-Drive או לשלוח לעצמך.</div>
    <div class="btns"><button class="btn primary ex">⬇️ גיבוי עכשיו</button><label class="btn">⬆️ שחזור מגיבוי<input type="file" accept=".json,application/json" hidden></label></div>
    <div class="muted small">${esc(est)} · אחסון קבוע: ${persisted ? 'כן ✔' : 'לא (הדפדפן עלול למחוק נתונים כשחסר מקום)'}</div></div>`));
  view.append(h(`<div class="card"><h3 style="margin-top:0">התראות</h3>
    <div class="muted">כשהאפליקציה נפתחת ויש משהו דחוף (בדיקה שבועית, אישור שפג), תופיע גם התראה בטלפון.</div>
    <div class="btns"><button class="btn nt">🔔 הפעלת התראות</button></div>
    <div class="muted small">מצב: ${'Notification' in window ? ({ granted: 'מופעלות ✔', denied: 'חסומות בהגדרות הדפדפן', default: 'לא הופעלו' }[Notification.permission]) : 'הדפדפן לא תומך'}</div></div>`));
  view.append(h(`<div class="card"><h3 style="margin-top:0">התקנה כאפליקציה</h3><div class="muted">בכרום: תפריט ⋮ ← "הוספה למסך הבית" / "התקנת אפליקציה". באייפון (ספארי): שיתוף ← "הוספה למסך הבית".</div></div>`));

  $('.ex', view).onclick = async () => {
    toast('מכין גיבוי...');
    const items = await Promise.all((await db.all()).map(pack));
    const data = { app: 'safety-app', version: 1, date: new Date().toISOString(), items, settings: await db.allSettings() };
    const file = new File([JSON.stringify(data)], `גיבוי-בטיחות-${today()}.json`, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: 'גיבוי בטיחות' }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click();
    toast('הגיבוי נשמר בהורדות');
  };
  $('input[type=file]', view).onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    let data; try { data = JSON.parse(await f.text()); } catch { toast('הקובץ לא תקין'); return; }
    if (data.app !== 'safety-app') { toast('זה לא קובץ גיבוי של האפליקציה'); return; }
    if (!await confirmBox(`לשחזר גיבוי מ-${new Date(data.date).toLocaleString('he-IL')}? כל הנתונים הנוכחיים יוחלפו.`, 'שחזור')) return;
    await db.clear();
    for (const it of data.items) await db.put(await unpack(it));
    for (const [k, v] of data.settings || []) await db.setSetting(k, v);
    await loadSites(); toast(`שוחזרו ${data.items.length} רשומות`); location.hash = '#/home';
  };
  $('.nt', view).onclick = async () => {
    if (!('Notification' in window)) return toast('הדפדפן לא תומך בהתראות');
    const p = await Notification.requestPermission(); toast(p === 'granted' ? 'התראות הופעלו' : 'ההתראות לא אושרו'); backupView(view);
  };
}
