// IndexedDB storage. One store "items" for every record: {id, type, siteId, ...}. Photos/files are Blobs.
const DB_NAME = 'safety-app';
const VER = 1;
let _db;

function dbOpen() {
  if (_db) return Promise.resolve(_db);
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, VER);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('items')) {
        const s = db.createObjectStore('items', { keyPath: 'id' });
        s.createIndex('type', 'type');
        s.createIndex('type_site', ['type', 'siteId']);
      }
      if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings');
    };
    r.onsuccess = () => { _db = r.result; res(_db); };
    r.onerror = () => rej(r.error);
  });
}

function tx(store, mode, fn) {
  return dbOpen().then(db => new Promise((res, rej) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    let out;
    Promise.resolve(fn(s)).then(v => { out = v; });
    t.oncomplete = () => res(out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  }));
}
const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export const db = {
  async put(item) {
    if (!item.id) item.id = uid();
    if (!item.created) item.created = new Date().toISOString();
    item.updated = new Date().toISOString();
    await tx('items', 'readwrite', s => req(s.put(item)));
    return item;
  },
  get: id => tx('items', 'readonly', s => req(s.get(id))),
  del: id => tx('items', 'readwrite', s => req(s.delete(id))),
  list: (type, siteId) => tx('items', 'readonly', s =>
    siteId === undefined ? req(s.index('type').getAll(type)) : req(s.index('type_site').getAll([type, siteId]))),
  all: () => tx('items', 'readonly', s => req(s.getAll())),
  clear: () => tx('items', 'readwrite', s => req(s.clear())),
  getSetting: k => tx('settings', 'readonly', s => req(s.get(k))),
  setSetting: (k, v) => tx('settings', 'readwrite', s => req(s.put(v, k))),
  allSettings: () => tx('settings', 'readonly', s => Promise.all([req(s.getAllKeys()), req(s.getAll())]).then(([k, v]) => k.map((x, i) => [x, v[i]]))),
};
