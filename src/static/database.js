// Opens one of the app's IndexedDB databases, each with a single store of
// entries keyed by id. The connection is opened once and then shared.

// Returns a function that resolves to the open database. A failed or closed
// connection isn't kept, so the next call tries again.
export function database(name, store) {
  let connection;
  return () =>
    (connection ??= new Promise((resolve, reject) => {
      const open = indexedDB.open(name, 1);
      open.onupgradeneeded = () =>
        open.result.createObjectStore(store, { keyPath: "id" });
      open.onsuccess = () => {
        // Browsers close the connection when site data is cleared.
        open.result.onclose = () => (connection = undefined);
        resolve(open.result);
      };
      open.onerror = () => reject(open.error);
    }).catch(() => {
      connection = undefined;
      throw Error("Local storage unavailable. Check browser permissions.");
    }));
}

// Browsers may clear a site's data when space runs low, or after a week without
// a visit in Safari. Ask for this site to be left out. Most browsers decide by
// themselves, and Firefox asks the user. Projects save either way.
export async function keepStorage(manager = globalThis.navigator?.storage) {
  try {
    return (await manager.persisted()) || (await manager.persist());
  } catch {
    return false;
  }
}
