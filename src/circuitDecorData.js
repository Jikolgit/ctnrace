// Données du décor configurable des circuits du mode Défi (sans Three.js : utilisable aussi par les fonctions
// serveur et par la config Vite). Posé dans l'éditeur /circuits, sauvegardé via /api/circuit, rejoué par le jeu.
export const DECOR_ITEMS = [
  { id: 'chateau', label: "Château d'eau Vedoko", node: 'ChateauEau_Vedoko', style: 'plain' },
  { id: 'station', label: 'Station Essence', node: 'StationEssence', style: 'atlas' },
  // Bâtiments du GLB, sans matériau : leurs UV pointent vers l'atlas all_moto_txt (style « moto »).
  { id: 'building_1', label: 'Bâtiment 1', node: 'building_1', style: 'moto' },
  { id: 'building_2', label: 'Bâtiment 2', node: 'building_2', style: 'moto' },
  { id: 'building_3', label: 'Bâtiment 3', node: 'building_3', style: 'moto' },
  { id: 'building_4', label: 'Bâtiment 4', node: 'building_4', style: 'moto' },
  { id: 'building_5', label: 'Bâtiment 5', node: 'building_5', style: 'moto' },
  { id: 'building_6', label: 'Bâtiment 6', node: 'building_6', style: 'moto' },
  // Murs du GLB, sans matériau : UV de l'atlas all_moto_txt (style « moto »).
  { id: 'wall_1', label: 'Mur 1', node: 'wall_1', style: 'moto' },
  { id: 'wall_2', label: 'Mur 2', node: 'wall_2', style: 'moto' },
  // Arbres du GLB.
  { id: 'tree_1', label: 'Arbre 1', node: 'tree_1', style: 'moto' },
  { id: 'tree_2', label: 'Arbre 2', node: 'tree_2', style: 'moto' },
  // Enseigne Amazon, sans matériau dans le GLB : UV de l'atlas all_moto_txt.
  { id: 'amazon', label: 'Amazon', node: 'Amazon', style: 'moto' },
];

const IDS = new Set(DECOR_ITEMS.map((item) => item.id));
const CACHE_KEY = 'ctnrace-circuit-decor';
// Le cache garde un drapeau « dirty » : des objets modifiés sur cet appareil sans connexion admin ne doivent pas
// être écrasés par la map du serveur au rechargement (sans cela, les objets disparaissaient après "Sauvegarder").
const MAX_ITEMS = 200;
const COORD_LIMIT = 1000;
export const DECOR_MIN_SCALE = 0.2; // taille relative de l'objet (1 = taille du GLB)
export const DECOR_MAX_SCALE = 5;
const LOAD_TIMEOUT = 4000; // ms : la fonction Vercel peut démarrer à froid (le jeu n'attend pas ce chargement)

// Seuls les objets connus, dans la limite du terrain, avec des nombres finis : rien ne peut casser la scène.
export function cleanCircuitDecor(input) {
  if (!Array.isArray(input)) return [];
  const result = [];
  for (const item of input.slice(0, MAX_ITEMS)) {
    if (!item || typeof item !== 'object') continue;
    if (!IDS.has(item.id)) continue;
    if (typeof item.circuit !== 'string' || !/^[a-z0-9_]{1,40}$/.test(item.circuit)) continue;
    const x = Number(item.x);
    const z = Number(item.z);
    if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
    const round = (value) => Math.round(Math.max(-COORD_LIMIT, Math.min(COORD_LIMIT, value)) * 100) / 100;
    const rotation = Number(item.rotation ?? 0);
    const scale = Number(item.scale ?? 1);
    result.push({
      circuit: item.circuit,
      id: item.id,
      x: round(x),
      z: round(z),
      rotation: Number.isFinite(rotation) ? Math.round(rotation * 100) / 100 : 0,
      scale: Number.isFinite(scale)
        ? Math.round(Math.max(DECOR_MIN_SCALE, Math.min(DECOR_MAX_SCALE, scale)) * 100) / 100
        : 1,
    });
  }
  return result;
}

function readLocal() {
  try {
    const raw = JSON.parse(localStorage.getItem(CACHE_KEY));
    if (Array.isArray(raw)) return { items: cleanCircuitDecor(raw), dirty: true }; // ancien format : copie locale
    if (raw && typeof raw === 'object') return { items: cleanCircuitDecor(raw.items), dirty: Boolean(raw.dirty) };
  } catch {
    // rien de lisible
  }
  return { items: [], dirty: false };
}

export function cacheCircuitDecor(items, dirty = false) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ items: cleanCircuitDecor(items), dirty }));
  } catch {
    // stockage indisponible : la copie serveur suffit
  }
}

// Copie locale en secours (hors ligne, ou modifs pas encore partagées). Tant que « dirty » est posé, la copie de
// cet appareil gagne sur celle du serveur : sinon recharger la page après une sauvegarde locale effaçait le décor.
export async function loadCircuitDecor() {
  const local = readLocal();
  try {
    const response = await fetch('/api/circuit', { cache: 'no-store', signal: AbortSignal.timeout(LOAD_TIMEOUT) });
    if (!response.ok) throw new Error(`Erreur ${response.status}`);
    const server = cleanCircuitDecor((await response.json()).items);
    if (local.dirty) return local.items;
    cacheCircuitDecor(server, false);
    return server;
  } catch {
    return local.items;
  }
}

// Enregistre sur cet appareil, et sur le serveur pour tous les joueurs si l'administrateur est connecté.
export async function saveCircuitDecor(items, credentials) {
  const clean = cleanCircuitDecor(items);
  if (!credentials?.user || !credentials?.password) {
    cacheCircuitDecor(clean, true);
    return { local: true, online: false, items: clean };
  }
  try {
    const response = await fetch('/api/circuit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...credentials, items: clean }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error ?? `Erreur ${response.status}`);
    cacheCircuitDecor(clean, false);
    return { local: true, online: true, items: cleanCircuitDecor(data.items ?? clean) };
  } catch (error) {
    cacheCircuitDecor(clean, true); // garde le travail même si le serveur est indisponible
    throw error;
  }
}
