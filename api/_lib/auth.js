// Identifiants de l'interface admin, partagés par /api/admin, /api/circuit et le serveur Vite local.
// Le mot de passe n'est gardé dans le code que sous forme d'empreinte SHA-256 ; les variables d'environnement
// Vercel ADMIN_USER / ADMIN_PASSWORD (ou locales) prennent le dessus si elles existent.
import { createHash, timingSafeEqual } from 'node:crypto';

export const DEFAULT_USER = 'admin_1';
export const DEFAULT_PASSWORD_SHA256 = '3d1e557b540ac045b3b327994a351f08a443f9216f9b2b8d3a0f42b58671ac83';

const sha256 = (text) => createHash('sha256').update(String(text)).digest();
const sameHash = (a, b) => a.length === b.length && timingSafeEqual(a, b);

export function validCredentials(user, password) {
  // Développement local uniquement : vite.config.js pose CTN_DEV_NO_AUTH=1 pour le serveur `npm run dev`.
  // Sur Vercel la variable n'existe pas, donc la production garde la connexion et la vérification des identifiants.
  if (process.env.CTN_DEV_NO_AUTH === '1') return true;
  const expectedUser = process.env.ADMIN_USER || DEFAULT_USER;
  const expectedPassword = process.env.ADMIN_PASSWORD
    ? sha256(process.env.ADMIN_PASSWORD)
    : Buffer.from(DEFAULT_PASSWORD_SHA256, 'hex');
  // Toujours les deux comparaisons (même durée que le nom soit bon ou non)
  const userOk = sameHash(sha256(user), sha256(expectedUser));
  const passwordOk = sameHash(sha256(password), expectedPassword);
  return userOk && passwordOk;
}
