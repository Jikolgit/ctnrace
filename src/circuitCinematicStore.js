// Vidéos MP4 des séquences de cinématique, gardées dans le navigateur (IndexedDB) : Firestore n'accueille que
// le texte (mouvements de caméra + vignette), pas des fichiers vidéo de plusieurs mégaoctets.
// Les vidéos servent à l'aperçu dans l'éditeur ; en course, la cinématique est rejouée en 3D à partir des
// mouvements enregistrés, donc elle fonctionne aussi sur un appareil qui n'a pas les vidéos.
const DB_NAME = 'ctnrace-cinematic-videos';
const DB_VERSION = 1;
const STORE = 'clips';

function openDatabase() {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    let request;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch {
      resolve(null);
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });
}

export function cinematicClipKey(circuitId, sequenceId, index) {
  return `${circuitId}:${sequenceId}:${index}`;
}

export async function putCinematicClip(key, blob, mime) {
  const db = await openDatabase();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put({ blob, mime, savedAt: Date.now() }, key);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
      tx.onabort = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

export async function getCinematicClip(key) {
  const db = await openDatabase();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const request = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
      request.onsuccess = () => {
        db.close();
        resolve(request.result ?? null);
      };
      request.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

// Supprime toutes les vidéos d'une séquence (clés « circuit:séquence:* »).
export async function deleteCinematicClips(prefix) {
  const db = await openDatabase();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      const request = store.getAllKeys();
      request.onsuccess = () => {
        for (const key of request.result) {
          if (String(key).startsWith(prefix)) store.delete(key);
        }
      };
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}
