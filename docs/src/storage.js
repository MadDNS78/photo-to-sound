let database;
function open() {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('soundscape', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('moments', { keyPath: 'id' });
    request.onsuccess = () => {
      request.result.onversionchange = () => { request.result.close(); database = null; };
      resolve(request.result);
    };
    request.onerror = () => { database = null; reject(request.error); };
  });
  return database;
}
async function request(mode, operation) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('moments', mode);
    const result = operation(tx.objectStore('moments'));
    tx.oncomplete = () => resolve(result.result);
    tx.onabort = tx.onerror = () => reject(tx.error ?? result.error);
  });
}
export const putMoment = record => request('readwrite', store => store.put(record));
export const getMoment = id => request('readonly', store => store.get(id));
export const listMoments = () => request('readonly', store => store.getAll());
export const deleteMoment = id => request('readwrite', store => store.delete(id));
