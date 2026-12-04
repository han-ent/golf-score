// Node 26 exposes globalThis.localStorage as a getter that returns undefined
// unless the process was started with --localstorage-file. Vitest's happy-dom
// setup skips keys that already exist on the global object, so the page and
// these tests keep that empty getter instead of a working Storage.
installWorkingLocalStorage();

function installWorkingLocalStorage(): void {
  if (localStorageWorks()) return;
  const values = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return values.size;
    },
    clear() {
      values.clear();
    },
    getItem(key) {
      return values.get(String(key)) ?? null;
    },
    key(index) {
      return [...values.keys()][index] ?? null;
    },
    removeItem(key) {
      values.delete(String(key));
    },
    setItem(key, value) {
      values.set(String(key), String(value));
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    enumerable: true,
    writable: true,
    value: storage,
  });
}

function localStorageWorks(): boolean {
  if (!('localStorage' in globalThis)) return false;
  try {
    const storage = globalThis.localStorage;
    if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function' || typeof storage.clear !== 'function') {
      return false;
    }
    const probe = '__golf_score_storage_probe__';
    storage.setItem(probe, '1');
    const ok = storage.getItem(probe) === '1';
    storage.removeItem(probe);
    return ok;
  } catch {
    return false;
  }
}
