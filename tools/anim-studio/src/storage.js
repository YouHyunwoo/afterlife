// 브라우저 IndexedDB 저장소 — 모델 파일과 클립을 기기에 보관한다.
const DB_NAME = 'afterlife-anim-studio';
const VERSION = 1;

let dbp;
function db() {
  dbp ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains('models')) d.createObjectStore('models', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('clips')) d.createObjectStore('clips', { keyPath: 'modelId' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

async function tx(store, mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(store, mode);
    const s = t.objectStore(store);
    const r = fn(s);
    t.oncomplete = () => resolve(r?.result);
    t.onerror = () => reject(t.error);
  });
}

export const listModels = () => tx('models', 'readonly', s => s.getAll());
export const getModel = id => tx('models', 'readonly', s => s.get(id));
export const putModel = m => tx('models', 'readwrite', s => s.put(m));
export const deleteModel = async id => {
  await tx('models', 'readwrite', s => s.delete(id));
  await tx('clips', 'readwrite', s => s.delete(id));
};
export const getClips = async modelId => (await tx('clips', 'readonly', s => s.get(modelId)))?.clips || [];
export const putClips = (modelId, clips) => tx('clips', 'readwrite', s => s.put({ modelId, clips }));
