import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CIRCUITS } from '../src/circuitCatalog.js';
import { atlas } from '../src/atlas.js';
import {
  DECOR_ITEMS,
  decorMaterials,
  prepareDecorTemplate,
  makeDecorObject,
  loadCircuitDecor,
  saveCircuitDecor,
} from '../src/circuitDecor.js';
import { createCircuitTrack, createCircuitRoad, createCircuitLamps } from '../src/circuitTrack.js';

// Visualiseur / éditeur des circuits du mode Défi (/circuits) : le tracé vient du code du jeu (circuitTrack.js).
// On peut poser plusieurs décors (château d'eau, station essence), les déplacer dans le plan X/Z au sol,
// sélectionner un objet pour le retirer, puis sauvegarder la map pour qu'elle apparaisse en mode Défi.
const canvas = document.getElementById('view');
const status = document.getElementById('status');
const chips = document.getElementById('chips');
const decorTiles = document.getElementById('decor-tiles');
const nightBox = document.getElementById('night');
const saveButton = document.getElementById('save');
const saveStatus = document.getElementById('save-status');
const removeButton = document.getElementById('remove-decor');
const objectToolbar = document.getElementById('object-toolbar');
const rotateLeftButton = document.getElementById('rotate-left');
const rotateRightButton = document.getElementById('rotate-right');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
atlas.anisotropy = renderer.capabilities.getMaxAnisotropy();

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x15181c);
scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 1.4));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(120, 260, 90);
scene.add(sun);
const fill = new THREE.DirectionalLight(0xffffff, 0.6);
fill.position.set(-90, 120, -140);
scene.add(fill);

// Sol et grille : repère d'échelle autour de la piste (le circuit mesure ~400 m × 135 m).
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(1000, 1000).rotateX(-Math.PI / 2),
  new THREE.MeshStandardMaterial({ color: 0x2b3130, roughness: 1 })
);
ground.position.y = -0.03;
scene.add(ground);
const grid = new THREE.GridHelper(800, 80, 0x3a4048, 0x262b31);
grid.position.y = 0.01;
scene.add(grid);

const world = new THREE.Group(); // circuit seul (sans le sol), utilisé pour cadrer la caméra
world.rotation.set(0, 0, 0);
scene.add(world);
const decorRoot = new THREE.Group(); // décors posés, hors du cadrage automatique
decorRoot.rotation.set(0, 0, 0);
scene.add(decorRoot);

const camera = new THREE.PerspectiveCamera(45, 1, 0.5, 4000);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = false;
controls.autoRotate = false;
controls.enableRotate = true; // rotation manuelle de la caméra à la souris/tactile
controls.maxPolarAngle = Math.PI / 2 - 0.02; // la caméra reste au-dessus du sol
controls.enablePan = true;
const VIEW_DIR = new THREE.Vector3(0.15, 1, 0.65).normalize(); // trois quarts au-dessus

// --- Décor : templates du GLB, miniatures comme dans le garage des motos, et objets posés ---
const materials = decorMaterials(atlas);
const templates = new Map(); // id → { prototype, offsetY }
const thumbs = new Map(); // id → <img>
const tiles = new Map(); // id → <button>
const objects = []; // { id, group } : plusieurs objets peuvent coexister
let items = await loadCircuitDecor(); // sauvegarde serveur, avec copie locale en secours
let currentCircuit = null;
let selected = null;

const selectionBox = new THREE.BoxHelper(new THREE.Object3D(), 0xff8a3c);
selectionBox.visible = false;
scene.add(selectionBox);

for (const entry of DECOR_ITEMS) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'decor-tile';
  button.disabled = true; // activé quand les miniatures sont prêtes
  button.innerHTML = `<span class="art"><img alt="" /></span><span class="label">${entry.label}</span>`;
  button.addEventListener('click', () => addDecor(entry.id));
  decorTiles.append(button);
  tiles.set(entry.id, button);
  thumbs.set(entry.id, button.querySelector('img'));
}

function prepareDecor(gltf) {
  for (const entry of DECOR_ITEMS) {
    const source = gltf.scene.getObjectByName(entry.node);
    if (source) templates.set(entry.id, prepareDecorTemplate(source, entry.style, materials));
  }
}

// Miniatures : chaque décor rendu une fois dans un petit renderer hors écran, comme les vignettes du garage.
function renderThumbs() {
  const size = 128;
  const mini = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  mini.setPixelRatio(1);
  mini.setSize(size, size);
  const miniScene = new THREE.Scene();
  miniScene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 1.5));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(4, 8, 6);
  miniScene.add(key);
  const miniCamera = new THREE.PerspectiveCamera(35, 1, 0.1, 400);
  const direction = new THREE.Vector3(1, 0.55, 1.2).normalize();

  for (const [id, template] of templates) {
    const clone = template.prototype.clone(true);
    miniScene.add(clone);
    const sphere = new THREE.Box3().setFromObject(clone).getBoundingSphere(new THREE.Sphere());
    const distance = (sphere.radius / Math.tan(THREE.MathUtils.degToRad(miniCamera.fov) / 2)) * 1.3;
    miniCamera.position.copy(sphere.center).addScaledVector(direction, distance);
    miniCamera.lookAt(sphere.center);
    mini.render(miniScene, miniCamera);
    thumbs.get(id).src = mini.domElement.toDataURL('image/png');
    tiles.get(id).disabled = false;
    miniScene.remove(clone);
  }
  mini.dispose();
}

// Garde la position des objets du circuit courant dans la liste sauvegardée (tous les circuits sont conservés).
const round = (value) => Math.round(value * 100) / 100;
function syncItems() {
  items = items.filter((item) => item.circuit !== currentCircuit);
  for (const object of objects) {
    items.push({
      circuit: currentCircuit,
      id: object.id,
      x: round(object.group.position.x),
      z: round(object.group.position.z),
      rotation: round(object.group.rotation.y),
    });
  }
}

function select(object) {
  selected = object;
  objectToolbar.hidden = !object;
  selectionBox.visible = Boolean(object);
  if (object) selectionBox.setFromObject(object.group);
  for (const [id, button] of tiles) button.classList.toggle('selected', object?.id === id);
}

function loadObjectsFor(circuit) {
  currentCircuit = circuit;
  for (const object of objects) decorRoot.remove(object.group);
  objects.length = 0;
  select(null);
  for (const item of items.filter((entry) => entry.circuit === circuit)) {
    const template = templates.get(item.id);
    if (!template) continue;
    const group = makeDecorObject(template, item.x, item.z, item.rotation ?? 0);
    decorRoot.add(group);
    objects.push({ id: item.id, group });
  }
}

function addDecor(id) {
  const template = templates.get(id);
  if (!template) return;
  // Premier objet au centre ; les suivants en spirale dorée pour rester visibles les uns à côté des autres.
  const n = objects.length;
  const angle = n * 2.39996;
  const radius = 6 * Math.sqrt(n);
  const group = makeDecorObject(template, Math.cos(angle) * radius, Math.sin(angle) * radius);
  decorRoot.add(group);
  const object = { id, group };
  objects.push(object);
  select(object);
  syncItems();
}

function removeSelected() {
  if (!selected) return;
  const index = objects.indexOf(selected);
  if (index >= 0) objects.splice(index, 1);
  decorRoot.remove(selected.group);
  select(null);
  syncItems();
}
removeButton.addEventListener('click', removeSelected);

// Rotation continue tant que l'utilisateur maintient l'un des boutons.
let rotationDirection = 0;
const ROTATION_SPEED = Math.PI; // radians par seconde (180°/s)
function startRotation(direction, event) {
  if (!selected) return;
  event?.preventDefault();
  rotationDirection = direction;
}
function stopRotation() {
  if (rotationDirection && selected) syncItems();
  rotationDirection = 0;
}
for (const [button, direction] of [[rotateLeftButton, -1], [rotateRightButton, 1]]) {
  button.addEventListener('pointerdown', (event) => {
    startRotation(direction, event);
    button.setPointerCapture?.(event.pointerId);
  });
  button.addEventListener('pointerup', stopRotation);
  button.addEventListener('pointercancel', stopRotation);
  button.addEventListener('lostpointercapture', stopRotation);
  button.addEventListener('contextmenu', (event) => event.preventDefault());
}
window.addEventListener('pointerup', stopRotation);
window.addEventListener('blur', stopRotation);
window.addEventListener('keydown', (event) => {
  if ((event.key === 'Delete' || event.key === 'Backspace') && selected) {
    event.preventDefault();
    removeSelected();
  }
});

// --- Déplacement à la souris : raycast sur les décors, puis sur le plan y = 0 (X/Z seulement) ---
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
let dragging = null;

function setPointer(event) {
  const rect = canvas.getBoundingClientRect();
  pointer.set(
    ((event.clientX - rect.left) / rect.width) * 2 - 1,
    -((event.clientY - rect.top) / rect.height) * 2 + 1
  );
  raycaster.setFromCamera(pointer, camera);
}

function objectUnderPointer() {
  for (const object of objects) {
    if (raycaster.intersectObject(object.group, true).length) return object;
  }
  return null;
}

canvas.addEventListener(
  'pointerdown',
  (event) => {
    if (event.button !== 0) return;
    setPointer(event);
    const object = objectUnderPointer();
    if (!object) {
      select(null); // clic dans le vide : la croix disparaît, OrbitControls tourne normalement
      return;
    }
    select(object);
    const hit = new THREE.Vector3();
    const offset = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(floor, hit)) offset.copy(object.group.position).sub(hit);
    dragging = { pointerId: event.pointerId, offset };
    controls.enabled = false; // la scène ne tourne plus pendant le déplacement
    controls.autoRotate = false; // y compris la rotation douce, appliquée par update()
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // capture indisponible (événement synthétique) : le déplacement reste suivi sur la fenêtre
    }
    event.stopImmediatePropagation(); // OrbitControls ne reçoit pas cet appui
  },
  true
);

canvas.addEventListener('pointermove', (event) => {
  if (!dragging || event.pointerId !== dragging.pointerId) return;
  setPointer(event);
  const hit = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(floor, hit)) return;
  selected.group.position.set(hit.x + dragging.offset.x, 0, hit.z + dragging.offset.z);
  selectionBox.update();
});

function endDrag(event) {
  if (!dragging || event.pointerId !== dragging.pointerId) return;
  dragging = null;
  controls.enabled = true;
  try {
    canvas.releasePointerCapture?.(event.pointerId);
  } catch {
    // rien à relâcher
  }
  syncItems();
}
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);

// --- Sauvegarde ---
function adminCredentials() {
  try {
    return JSON.parse(sessionStorage.getItem('ctnrace-admin') ?? 'null');
  } catch {
    return null;
  }
}

saveButton.addEventListener('click', async () => {
  syncItems();
  saveButton.disabled = true;
  saveStatus.textContent = 'Enregistrement…';
  try {
    const result = await saveCircuitDecor(items, adminCredentials());
    saveStatus.textContent = result.online
      ? `Enregistré à ${new Date().toLocaleTimeString('fr-FR')}.`
      : 'Enregistré sur cet appareil (connecte-toi à l’admin pour partager).';
  } catch (error) {
    saveStatus.textContent = `Échec serveur : ${error.message}. Copie locale enregistrée.`;
  } finally {
    saveButton.disabled = false;
  }
});

// --- Circuit ---
// Chaque entrée du catalogue peut un jour avoir son propre tracé. Pour l'instant, seul Circuit 1 est modélisé.
const builders = {
  circuit_1: () => {
    const track = createCircuitTrack();
    const road = createCircuitRoad(world, track);
    return { track, road };
  },
};

let builtFor = null;
let track = null;
let road = null;
let lampTemplate = null;
let lamps = null;

function clearWorld() {
  for (const child of [...world.children]) {
    world.remove(child);
    child.traverse((object) => {
      object.geometry?.dispose();
      const materials = Array.isArray(object.material) ? object.material : object.material ? [object.material] : [];
      for (const material of materials) {
        material.map?.dispose();
        material.dispose();
      }
    });
  }
  for (const object of objects) decorRoot.remove(object.group);
  objects.length = 0;
  select(null);
  lamps = null;
  track = null;
  road = null;
}

function frame() {
  const box = new THREE.Box3().setFromObject(world);
  if (box.isEmpty()) return;
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  const halfFov = THREE.MathUtils.degToRad(camera.fov) / 2;
  const fit = Math.min(1, camera.aspect); // écran étroit : la largeur décide
  const distance = (sphere.radius / Math.tan(halfFov) / fit) * 1.1;
  controls.target.copy(sphere.center);
  camera.position.copy(sphere.center).addScaledVector(VIEW_DIR, distance);
  controls.minDistance = sphere.radius * 0.12;
  controls.maxDistance = sphere.radius * 8;
  controls.update();
}

function addLamps() {
  if (lamps || !lampTemplate || !track) return;
  lamps = createCircuitLamps(world, lampTemplate, track);
  lamps.setOn(nightBox.checked);
  frame();
}

function selectCircuit(circuit) {
  for (const button of chips.children) {
    button.setAttribute('aria-pressed', String(button.dataset.circuit === circuit.id));
  }
  if (builtFor === circuit.id) return;

  if (currentCircuit) syncItems();
  clearWorld();
  const builder = builders[circuit.id];
  if (!builder) {
    builtFor = null;
    status.textContent = `Tracé 3D non disponible pour ${circuit.name}.`;
    status.hidden = false;
    return;
  }
  ({ track, road } = builder());
  builtFor = circuit.id;
  addLamps();
  frame();
  loadObjectsFor(circuit.id);
  status.hidden = true;
}

for (const circuit of CIRCUITS) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = circuit.name;
  button.dataset.circuit = circuit.id;
  button.setAttribute('aria-pressed', 'false');
  button.addEventListener('click', () => {
    history.replaceState(null, '', `/circuits/?circuit=${encodeURIComponent(circuit.id)}`);
    selectCircuit(circuit);
  });
  chips.append(button);
}

function resize() {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height) return;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(canvas);
resize();

nightBox.addEventListener('change', () => lamps?.setOn(nightBox.checked));

const startTime = performance.now();
let previousFrameTime = startTime;
renderer.setAnimationLoop((time) => {
  const delta = Math.min((time - previousFrameTime) / 1000, 0.05);
  previousFrameTime = time;
  road?.userData.updateFlag?.((time - startTime) / 1000);
  if (selected && rotationDirection) {
    selected.group.rotation.y += rotationDirection * ROTATION_SPEED * delta;
    selectionBox.setFromObject(selected.group);
  }
  controls.update();
  renderer.render(scene, camera);
});

if (import.meta.env.DEV) {
  window.__circuitDebug = () => ({
    camera: camera.position.toArray().map((v) => Math.round(v)),
    worldChildren: world.children.length,
    lamps: Boolean(lamps),
    items: items.length,
    decor: objects.map((object) => ({
      id: object.id,
      position: object.group.position.toArray().map((v) => Math.round(v * 10) / 10),
    })),
    selected: selected?.id ?? null,
    screens: objects.map((object) => {
      const v = object.group.position.clone().project(camera);
      const r = canvas.getBoundingClientRect();
      return { id: object.id, x: Math.round(r.left + ((v.x + 1) * r.width) / 2), y: Math.round(r.top + ((1 - v.y) * r.height) / 2) };
    }),
    calls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
  });
}

const requested = new URLSearchParams(location.search).get('circuit');
selectCircuit(CIRCUITS.find((circuit) => circuit.id === requested) ?? CIRCUITS[0]);

new GLTFLoader().load(
  `${import.meta.env.BASE_URL}models.glb`,
  (gltf) => {
    lampTemplate = gltf.scene.getObjectByName('lampadaire') ?? null;
    addLamps();
    prepareDecor(gltf);
    renderThumbs();
    loadObjectsFor(currentCircuit);
  },
  undefined,
  (error) => {
    console.warn('Modèles indisponibles (models.glb)', error);
  }
);
