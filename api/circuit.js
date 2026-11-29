// GET /api/circuit : décor posé dans l'éditeur /circuits, lu par le jeu au lancement (document Firestore
// config/circuit). Public et en lecture seule. POST { user, password, items } : enregistre la map pour tous
// les joueurs, avec les mêmes identifiants que l'interface admin.
import { firebase, errorMessage, send } from './_lib/server.js';
import { validCredentials } from './_lib/auth.js';
import { cleanCircuitDecor } from '../src/circuitDecorData.js';

const FAIL_DELAY = 1000; // ms

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') {
    try {
      const { db } = await firebase();
      const doc = await db.collection('config').doc('circuit').get();
      return send(res, 200, { items: cleanCircuitDecor(doc.data()?.items) });
    } catch (error) {
      console.error('circuit (lecture)', error);
      return send(res, 503, { error: 'Décor indisponible' }); // le jeu garde sa copie locale
    }
  }
  if (req.method !== 'POST') return send(res, 405, { error: 'Méthode non permise' });
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body ?? {});
  if (!validCredentials(body.user ?? '', body.password ?? '')) {
    await new Promise((resolve) => setTimeout(resolve, FAIL_DELAY));
    return send(res, 401, { error: 'Identifiants incorrects' });
  }
  try {
    const { db } = await firebase();
    const items = cleanCircuitDecor(body.items);
    await db.collection('config').doc('circuit').set({ items, updatedAt: new Date() });
    return send(res, 200, { saved: true, items });
  } catch (error) {
    console.error('circuit (écriture)', error);
    return send(res, 500, { error: errorMessage(error, 'Enregistrement impossible') });
  }
}
