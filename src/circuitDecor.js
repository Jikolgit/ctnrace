import * as THREE from 'three';
import {
  DECOR_ITEMS,
  DECOR_MIN_SCALE,
  DECOR_MAX_SCALE,
  cleanCircuitDecor,
  cacheCircuitDecor,
  loadCircuitDecor,
  saveCircuitDecor,
} from './circuitDecorData.js';

// Fabrication des objets de décor, commune à l'éditeur /circuits et au jeu. Les données et la sauvegarde sont
// dans circuitDecorData.js (sans Three.js, utilisable côté serveur).
export {
  DECOR_ITEMS,
  DECOR_MIN_SCALE,
  DECOR_MAX_SCALE,
  cleanCircuitDecor,
  cacheCircuitDecor,
  loadCircuitDecor,
  saveCircuitDecor,
};

// Matériaux par défaut (le jeu peut passer les siens, avec l'effet « world bend »).
// `atlas` = bikeTXT.jpg, `moto` = all_moto_txt.jpg (bâtiments du circuit).
export function decorMaterials(atlasTexture, motoTexture) {
  return {
    plain: new THREE.MeshStandardMaterial({ color: 0xb9c3ca, roughness: 0.7, metalness: 0.1 }),
    window: new THREE.MeshStandardMaterial({ color: 0x35414a, roughness: 0.6 }),
    atlas: new THREE.MeshStandardMaterial({ map: atlasTexture, roughness: 0.7, metalness: 0 }),
    moto: new THREE.MeshStandardMaterial({ map: motoTexture, roughness: 0.7, metalness: 0 }),
  };
}

// Prépare un nœud du GLB : origine recentrée, matériaux du décor, base posée à y = 0.
// Le château d'eau descend 1,15 m sous son origine dans le GLB : on décale son contenu vers le haut.
export function prepareDecorTemplate(source, style, materials) {
  source.removeFromParent();
  source.position.set(0, 0, 0);
  source.traverse((child) => {
    if (!child.isMesh) return;
    child.material =
      style === 'atlas'
        ? materials.atlas
        : style === 'moto'
          ? materials.moto
          : /fenetre/i.test(child.name)
            ? materials.window
            : materials.plain;
  });
  const box = new THREE.Box3().setFromObject(source);
  const offsetY = -box.min.y;
  source.position.y = offsetY;
  return { prototype: source, offsetY };
}

// Groupe positionnable : seul x/z bougent, y reste à 0 pour que l'objet reste au sol.
// La taille est appliquée au groupe (origine au sol) : l'objet grandit vers le haut.
export function makeDecorObject(template, x = 0, z = 0, rotation = 0, scale = 1) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.y = rotation;
  if (scale !== 1) group.scale.setScalar(scale);
  const object = template.prototype.clone(true);
  object.position.y = template.offsetY;
  group.add(object);
  return group;
}
