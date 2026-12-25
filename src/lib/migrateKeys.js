// Migration de l'ancien nom de l'application (« Jalons ») vers « Out-Time ».
// Importé en tout premier (main.jsx), avant tout module qui lit le stockage : les données rangées
// sous « jalons-… » sont recopiées sous « stepstime-… » puis les anciennes clés sont effacées.
// Sans effet si la migration a déjà eu lieu. Le dossier de sauvegarde mémorisé (IndexedDB) suit aussi.
const OLD = 'jalons-';
const NEW = 'stepstime-';

function moveKeys(storage) {
  try {
    const keys = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k && k.startsWith(OLD)) keys.push(k);
    }
    for (const k of keys) {
      const target = NEW + k.slice(OLD.length);
      if (storage.getItem(target) === null) storage.setItem(target, storage.getItem(k));
      storage.removeItem(k);
    }
  } catch {
    /* stockage indisponible (navigation privée stricte) : rien à migrer */
  }
}

/** Recopie le dossier de sauvegarde choisi (handle File System Access) dans la nouvelle base. */
function moveBackupFolder() {
  if (typeof indexedDB === 'undefined' || !indexedDB.databases) return Promise.resolve();
  return indexedDB
    .databases()
    .then((list) => {
      if (!list.some((d) => d.name === 'jalons-backup')) return;
      const open = (name) =>
        new Promise((res, rej) => {
          const r = indexedDB.open(name, 1);
          r.onupgradeneeded = () => r.result.createObjectStore('kv');
          r.onsuccess = () => res(r.result);
          r.onerror = () => rej(r.error);
        });
      return open('jalons-backup').then((oldDb) =>
        new Promise((res) => {
          const req = oldDb.transaction('kv').objectStore('kv').get('folder');
          req.onsuccess = () => res(req.result);
          req.onerror = () => res(null);
        }).then((handle) => {
          oldDb.close();
          const done = () => indexedDB.deleteDatabase('jalons-backup');
          if (!handle) return done();
          return open('stepstime-backup').then(
            (db) =>
              new Promise((res) => {
                const get = db.transaction('kv').objectStore('kv').get('folder');
                get.onsuccess = () => {
                  if (get.result) return res(db.close());
                  const tx = db.transaction('kv', 'readwrite');
                  tx.objectStore('kv').put(handle, 'folder');
                  tx.oncomplete = () => res(db.close());
                  tx.onerror = () => res(db.close());
                };
                get.onerror = () => res(db.close());
              })
          ).then(done);
        })
      );
    })
    .catch(() => {});
}

/** Résolue quand le dossier de sauvegarde a été repris (lu par lib/backup.js). */
export let folderMigrated = Promise.resolve();

if (typeof window !== 'undefined') {
  moveKeys(window.localStorage);
  moveKeys(window.sessionStorage);
  folderMigrated = moveBackupFolder();
}
