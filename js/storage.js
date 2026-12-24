/* IndexedDB 에 세이브(파일시스템 변경분)를 보관하는 작은 래퍼 */
(function () {
  "use strict";
  const DB_NAME = "goindol1";
  const STORE = "saves";
  const KEY = "fs-changes-v1";

  function open() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function tx(mode, fn) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const store = t.objectStore(STORE);
      let result;
      Promise.resolve(fn(store)).then((r) => { result = r; });
      t.oncomplete = () => { db.close(); resolve(result); };
      t.onerror = () => { db.close(); reject(t.error); };
      t.onabort = () => { db.close(); reject(t.error); };
    });
  }

  function reqP(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  window.HeroStorage = {
    /** @returns {Promise<{data: Uint8Array, savedAt: number} | null>} */
    async load() {
      try {
        const rec = await tx("readonly", (s) => reqP(s.get(KEY)));
        if (!rec || !rec.data) return null;
        return { data: new Uint8Array(rec.data), savedAt: rec.savedAt || 0 };
      } catch (e) {
        console.warn("세이브 읽기 실패", e);
        return null;
      }
    },
    async save(u8) {
      // 다른 버퍼의 view 일 수 있으므로 복사본을 저장
      const copy = u8.slice().buffer;
      await tx("readwrite", (s) => reqP(s.put({ data: copy, savedAt: Date.now() }, KEY)));
    },
    async clear() {
      await tx("readwrite", (s) => reqP(s.delete(KEY)));
    },
  };
})();
