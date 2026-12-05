import * as THREE from 'three';

// Effet « white speed lines » : fines traînées blanches attachées à la caméra. Elles naissent au loin,
// dans le champ de vision, puis **viennent vers la caméra** en grandissant et en filant sur les bords
// de l'écran (la moto et le compteur restent dégagés). Intensité 0 = aucune traînée, 1 = turbo à 80 km/h.
//
// Une seule InstancedMesh : pas d'allocation par image. L'éclat de chaque trait est sa couleur
// (mélange additif : noir = invisible), ce qui fonctionne aussi sur un ciel clair.
const COUNT = 24;
const FAR_Z = -18; // naissance, loin devant la caméra (qui regarde vers -Z)
const NEAR_Z = -2; // recycling, juste avant l'objectif
const DAMPING = 5; // retour à zéro en douceur quand on relâche l'accélérateur

const random = (a, b) => a + Math.random() * (b - a);
const halfFovOf = (camera) => Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));

export function createSpeedLines(camera) {
  const group = new THREE.Group();
  group.name = 'speed-lines';
  group.renderOrder = 999;
  camera.add(group); // la caméra doit être dans la scène pour que ses enfants soient dessinés

  const geometry = new THREE.PlaneGeometry(1, 1);
  const material = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.35, // traînées plus discrètes, légèrement transparentes
    blending: THREE.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
    fog: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, COUNT);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = 999;
  group.add(mesh);

  const lines = Array.from({ length: COUNT }, () => ({
    z: random(FAR_Z, NEAR_Z),
    x: 0,
    y: 0,
    width: 0,
    length: 0,
    threshold: Math.random(), // les traits apparaissent progressivement avec l'intensité
  }));

  // Le point de naissance est choisi dans le champ de vision à FAR_Z, puis converti en position monde.
  // Cette position reste fixe : c'est l'avancée en z qui fait rapprocher le trait et le faire filer
  // vers l'extérieur de l'écran par effet de perspective.
  function place(line) {
    const angle = Math.random() * Math.PI * 2;
    const radius = random(0.35, 0.7); // vignette centrale préservée
    const halfFov = halfFovOf(camera);
    line.x = Math.cos(angle) * radius * halfFov * camera.aspect * -FAR_Z;
    line.y = Math.sin(angle) * radius * halfFov * -FAR_Z;
    line.width = random(0.02, 0.05); // m, dans le plan écran
    line.length = random(0.8, 2.4); // m, axe radial
  }
  lines.forEach(place);

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  let current = 0;

  return {
    object: group,
    get value() {
      return current;
    },
    update(delta, target) {
      current = THREE.MathUtils.damp(current, THREE.MathUtils.clamp(target, 0, 1), DAMPING, delta);
      group.visible = current > 0.004;
      if (!group.visible) return current;

      const halfFov = halfFovOf(camera);
      const speed = 14 + 46 * current; // m/s vers la caméra

      for (let i = 0; i < COUNT; i++) {
        const line = lines[i];
        line.z += speed * delta; // z négatif → 0 : le trait vient vers la caméra
        if (line.z > NEAR_Z) {
          line.z = FAR_Z;
          place(line);
        }

        // Position à l'écran (normalisée) : elle s'éloigne du centre au fur et à mesure que z grandit.
        const screenX = line.x / (halfFov * camera.aspect * -line.z);
        const screenY = line.y / (halfFov * -line.z);
        const screenRadius = Math.max(Math.abs(screenX), Math.abs(screenY));
        const t = (line.z - FAR_Z) / (NEAR_Z - FAR_Z);
        const fade = Math.max(0, Math.min(1, t / 0.12, (1.25 - screenRadius) / 0.25));
        const brightness = line.threshold < current ? current * fade : 0;

        // Le grand axe du rectangle suit la direction radiale depuis le centre de l'écran.
        const angle = Math.atan2(-screenX, screenY);
        dummy.position.set(line.x, line.y, line.z);
        dummy.rotation.set(0, 0, angle);
        dummy.scale.set(line.width, line.length, 1);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        color.setRGB(brightness, brightness, brightness);
        mesh.setColorAt(i, color);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      return current;
    },
  };
}
