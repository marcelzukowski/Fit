const database = 'fit-v1';
const store = 'workspace';

export async function localTransaction<T>(mode: IDBTransactionMode, work: (table: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(database, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(store);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(store, mode);
      const request = work(transaction.objectStore(store));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

export const loadLocal = <T>(key: string) => localTransaction<T | undefined>('readonly', table => table.get(key));
export const saveLocal = <T>(key: string, value: T) => localTransaction('readwrite', table => table.put(value, key));

export async function updateLocal<T>(key: string, update: (previous: T | undefined) => T): Promise<T> {
  let next!: T;
  let failure: unknown;
  try {
    await localTransaction('readwrite', table => {
      const read = table.get(key);
      read.onsuccess = () => {
        try {
          next = update(read.result as T | undefined);
          table.put(next, key);
        } catch (error) {
          failure = error;
          table.transaction.abort();
        }
      };
      return read;
    });
  } catch (error) { throw failure ?? error; }
  return next;
}
