import type { Circuit, Feed, Forecast, Preferences } from './model';

type StoreValues = {
  feed: Feed;
  catalog: { items: Circuit[]; checked: number };
  forecast: Forecast;
  preferences: Preferences;
};

let connection: Promise<IDBDatabase> | undefined;
function database() {
  if (!connection) {
    connection = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('luz-habana', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('device');
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); connection = undefined; };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('Almacenamiento ocupado'));
    }).catch(error => {
      connection = undefined;
      throw error;
    });
  }
  return connection;
}

export async function readLocal<Key extends keyof StoreValues>(key: Key): Promise<StoreValues[Key] | undefined> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('device', 'readonly');
    const query = transaction.objectStore('device').get(key);
    query.onsuccess = () => resolve(query.result);
    query.onerror = () => reject(query.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

export async function writeLocal<Key extends keyof StoreValues>(key: Key, value: StoreValues[Key]) {
  const db = await database();
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction('device', 'readwrite');
    transaction.objectStore('device').put(value, key);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}
