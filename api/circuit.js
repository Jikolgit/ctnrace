// GET /api/circuit : décor posé dans l'éditeur /circuits et cinématique de départ, lus par le jeu au lancement
// (document Firestore config/circuit). Public et en lecture seule. POST { user, password, items?, cinematics? } :
// enregistre ce qui est fourni pour tous les joueurs, sans écraser l'autre partie (fusion du document), avec les
// mêmes identifiants que l'interface admin.
import { firebase, errorMessage, send } from './_lib/server.js';
import { validCredentials } from './_lib/auth.js';
import { cleanCircuitDecor } from '../src/circuitDecorData.js';
import { cleanCircuitCinematics } from '../src/circuitCinematicData.js';

const FAIL_DELAY = 1000; // ms

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') {
    try {
      const { db } = await firebase();
      const doc = await db.collection('config').doc('circuit').get();
      const data = doc.data() ?? {};
      return send(res, 200, {
        items: cleanCircuitDecor(data.items),
        cinematics: cleanCircuitCinematics(data.cinematics),
      });
    } catch (error) {
      console.error('circuit (lecture)', error);
      return send(res, 503, { error: 'Circuit indisponible' }); // le jeu garde sa copie locale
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
    // Le décor et la cinématique sont enregistrés séparément : on ne remplace que la partie envoyée.
    const changes = { updatedAt: new Date() };
    if ('items' in body) changes.items = cleanCircuitDecor(body.items);
    if ('cinematics' in body) changes.cinematics = cleanCircuitCinematics(body.cinematics);
    await db.collection('config').doc('circuit').set(changes, { merge: true });
    return send(res, 200, { saved: true, ...changes });
  } catch (error) {
    console.error('circuit (écriture)', error);
    return send(res, 500, { error: errorMessage(error, 'Enregistrement impossible') });
  }
}
