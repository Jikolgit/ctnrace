// POST /api/admin { user, password, settings? } : interface admin (/admin).
// Sans settings : vérifie seulement les identifiants et renvoie les réglages actuels (connexion).
// Avec settings : les vérifie (gameSettings.js) et les enregistre dans Firestore (config/game) pour tous les joueurs.
//
// Identifiants : variables d'environnement Vercel ADMIN_USER et ADMIN_PASSWORD si elles existent, sinon ceux choisis
// par l'utilisateur (le mot de passe n'est gardé ici que sous forme d'empreinte SHA-256). Vérifiés sur le serveur
// seulement : rien n'est visible dans le code du jeu. Une erreur d'identifiants attend FAIL_DELAY avant de répondre,
// pour ralentir les essais en série.
import { firebase, errorMessage, send } from './_lib/server.js';
import { validCredentials } from './_lib/auth.js';
import { cleanSettings } from '../src/gameSettings.js';

const FAIL_DELAY = 1000; // ms

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Méthode non permise' });
  res.setHeader('Cache-Control', 'no-store');
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body ?? {});
  if (!validCredentials(body.user ?? '', body.password ?? '')) {
    await new Promise((resolve) => setTimeout(resolve, FAIL_DELAY));
    return send(res, 401, { error: 'Identifiants incorrects' });
  }
  try {
    const { db } = await firebase();
    const ref = db.collection('config').doc('game');
    if (body.settings) {
      const settings = cleanSettings(body.settings);
      await ref.set({ ...settings, updatedAt: new Date() });
      return send(res, 200, { saved: true, settings });
    }
    return send(res, 200, { settings: cleanSettings((await ref.get()).data()) });
  } catch (error) {
    console.error('admin', error);
    return send(res, 500, { error: errorMessage(error, 'Enregistrement impossible') });
  }
}
