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
