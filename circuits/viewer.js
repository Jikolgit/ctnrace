import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CIRCUITS } from '../src/circuitCatalog.js';
import { atlas, motoAtlas } from '../src/atlas.js';
import {
  DECOR_ITEMS,
  DECOR_MIN_SCALE,
  DECOR_MAX_SCALE,
  decorMaterials,
  prepareDecorTemplate,
  makeDecorObject,
  loadCircuitDecor,
  saveCircuitDecor,
} from '../src/circuitDecor.js';
import {
  cleanCircuitCinematics,
  loadCircuitCinematics,
  saveCircuitCinematics,
  sampleCircuitCinematic,
  sequenceTake,
  sequenceDuration,
} from '../src/circuitCinematicData.js';
import {
  cinematicClipKey,
  putCinematicClip,
  getCinematicClip,
  deleteCinematicClips,
} from '../src/circuitCinematicStore.js';
import { createCircuitTrack, createCircuitRoad, createCircuitLamps } from '../src/circuitTrack.js';
import { buildGraph } from '../src/network.js';
import { setDeliveryMap } from '../src/deliveryMap.js';
import { createDeliveryCity } from '../src/deliveryCity.js';

// Visualiseur / éditeur des circuits du mode Défi (/circuits) : le tracé vient du code du jeu (circuitTrack.js).
// On peut poser plusieurs décors (château d'eau, station essence), les déplacer dans le plan X/Z au sol,
// sélectionner un objet pour le retirer, puis sauvegarder la map pour qu'elle apparaisse en mode Défi.
const canvas = document.getElementById('view');
const status = document.getElementById('status');
const mapDimensions = document.getElementById('map-dimensions');
const chips = document.getElementById('chips');
const decorTiles = document.getElementById('decor-tiles');
const decorToggle = document.getElementById('decor-toggle');
const decorContent = document.getElementById('decor-content');
const nightBox = document.getElementById('night');
const saveButton = document.getElementById('save');
const saveStatus = document.getElementById('save-status');
const removeButton = document.getElementById('remove-decor');
const objectToolbar = document.getElementById('object-toolbar');
const rotateLeftButton = document.getElementById('rotate-left');
const rotateRightButton = document.getElementById('rotate-right');
const rotate45LeftButton = document.getElementById('rotate-45-left');
const rotate45RightButton = document.getElementById('rotate-45-right');
const scaleUpButton = document.getElementById('scale-up');
const scaleDownButton = document.getElementById('scale-down');
const cinematicToggle = document.getElementById('cinematic-toggle');
const cinematicContent = document.getElementById('cinematic-content');
const cinematicActions = document.getElementById('cinematic-sequence-actions');
const recordButton = document.getElementById('cinematic-record');
const playButton = document.getElementById('cinematic-play');
const downloadButton = document.getElementById('cinematic-download');
const extendButton = document.getElementById('cinematic-extend');
const clearButton = document.getElementById('cinematic-clear');
const selectedLabel = document.getElementById('cinematic-selected-label');
const sequencesBox = document.getElementById('cinematic-sequences');
const cinematicStatus = document.getElementById('cinematic-status');
const timer = document.getElementById('cinematic-timer');
const videoWrap = document.getElementById('cinematic-video-wrap');
const video = document.getElementById('cinematic-video');
const videoCloseButton = document.getElementById('cinematic-video-close');
const cameraControls = document.getElementById('cinematic-camera-controls');
const panLeftButton = document.getElementById('cinematic-pan-left');
const panRightButton = document.getElementById('cinematic-pan-right');
const cinematicRotateLeftButton = document.getElementById('cinematic-rotate-left');
const cinematicRotateRightButton = document.getElementById('cinematic-rotate-right');
const lookAtDisplay = document.getElementById('cinematic-look-at');
let lookAtMarker = null;
const transitionDurationInput = document.getElementById('cinematic-transition-duration');
const transitionDurationOutput = document.getElementById('cinematic-transition-value');

const CINEMATIC_TRANSITION_STORAGE_KEY = 'ctnrace-cinematic-transition-duration';
function readTransitionDuration() {
  try {
    const stored = localStorage.getItem(CINEMATIC_TRANSITION_STORAGE_KEY);
    if (stored !== null) {
      const value = Number(stored);
      if (Number.isFinite(value)) return THREE.MathUtils.clamp(value, 0, 3);
    }
  } catch {
    // Réglage par défaut si le stockage est indisponible.
  }
  return 0.5;
}

let cinematicTransitionDuration = readTransitionDuration();
function renderTransitionDuration() {
  transitionDurationInput.value = String(cinematicTransitionDuration);
  transitionDurationOutput.value = `${cinematicTransitionDuration.toFixed(1).replace('.', ',')} s`;
  transitionDurationOutput.textContent = transitionDurationOutput.value;
}

function updateLookAtDisplay() {
  lookAtDisplay.textContent = `lookAt : ${controls.target.x.toFixed(1)}, ${controls.target.y.toFixed(1)}, ${controls.target.z.toFixed(1)}`;
  if (!lookAtMarker) return;
  lookAtMarker.position.copy(controls.target);
  // Repère d'édition uniquement : jamais dans les vidéos ni les vignettes des cinématiques.
  lookAtMarker.visible = !cinematicRecording && !cinematicPlaying && !videoPlayback && pendingThumbnails.length === 0;
}

transitionDurationInput.addEventListener('input', () => {
  cinematicTransitionDuration = THREE.MathUtils.clamp(Number(transitionDurationInput.value), 0, 3);
  renderTransitionDuration();
  try {
    localStorage.setItem(CINEMATIC_TRANSITION_STORAGE_KEY, String(cinematicTransitionDuration));
  } catch {
    // Le réglage reste actif pour cette session.
  }
});
renderTransitionDuration();

// Titre « Décor » cliquable : replie la section pour laisser plus de place au circuit 3D.
function setDecorOpen(open) {
  decorToggle.setAttribute('aria-expanded', String(open));
  decorContent.hidden = !open;
}
decorToggle.addEventListener('click', () => {
  setDecorOpen(decorToggle.getAttribute('aria-expanded') !== 'true');
});

// Titre « Cinématique » cliquable, même comportement.
function setCinematicOpen(open) {
  cinematicToggle.setAttribute('aria-expanded', String(open));
  cinematicContent.hidden = !open;
}
cinematicToggle.addEventListener('click', () => {
  setCinematicOpen(cinematicToggle.getAttribute('aria-expanded') !== 'true');
});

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
const axesHelper = new THREE.AxesHelper(80);
axesHelper.renderOrder = 10;
scene.add(axesHelper);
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
lookAtMarker = new THREE.Mesh(
  new THREE.SphereGeometry(1.4, 16, 10),
  new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false })
);
lookAtMarker.renderOrder = 20;
scene.add(lookAtMarker);
const VIEW_DIR = new THREE.Vector3(0.15, 1, 0.65).normalize(); // trois quarts au-dessus

// --- Décor : templates du GLB, miniatures comme dans le garage des motos, et objets posés ---
const materials = decorMaterials(atlas, motoAtlas);
const templates = new Map(); // id → { prototype, offsetY }
const thumbs = new Map(); // id → <img>
const tiles = new Map(); // id → <button>
const objects = []; // { id, group } : plusieurs objets peuvent coexister
const [decorItems, savedCinematics] = await Promise.all([loadCircuitDecor(), loadCircuitCinematics()]);
let items = decorItems; // décor : sauvegarde serveur, avec copie locale en secours
let cinematics = savedCinematics; // cinématiques de départ, indexées par circuit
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
      scale: round(object.group.scale.x),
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
    // Les anciennes poses de la ville 1 étaient enregistrées autour de (0, 0),
    // qui se trouve hors de la zone utile de la carte.
    const legacyCityOrigin = circuit === 'city_1' && item.x === 0 && item.z === 0;
    const x = legacyCityOrigin ? 480 : item.x;
    const z = legacyCityOrigin ? 390 : item.z;
    const group = makeDecorObject(template, x, z, item.rotation ?? 0, item.scale ?? 1);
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
  const radius = (currentCircuit === 'city_1' ? 18 : 6) * Math.sqrt(n);
  const centerX = currentCircuit === 'city_1' ? 480 : 0;
  const centerZ = currentCircuit === 'city_1' ? 390 : 0;
  const group = makeDecorObject(
    template,
    centerX + Math.cos(angle) * radius,
    centerZ + Math.sin(angle) * radius
  );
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

// Rotation par pas de 45° : un clic tourne l'objet sélectionné d'un huitième de tour.
const ROTATION_STEP = Math.PI / 4;
const FULL_TURN = Math.PI * 2;
function rotateSelectedBy(angle) {
  if (!selected) return;
  selected.group.rotation.y = (selected.group.rotation.y + angle + FULL_TURN) % FULL_TURN;
  selectionBox.setFromObject(selected.group);
  syncItems();
}
for (const [button, direction] of [[rotate45LeftButton, -1], [rotate45RightButton, 1]]) {
  button.addEventListener('click', () => rotateSelectedBy(direction * ROTATION_STEP));
}

// Taille de l'objet : + agrandit, − réduit tant que le bouton est maintenu (comme la rotation).
// La taille est multipliée par SCALE_SPEED à chaque seconde d'appui, dans les limites de la sauvegarde.
let scaleDirection = 0;
let scaleStart = 1;
const SCALE_SPEED = 2; // 1 s d'appui : ×2 (ou ÷2 avec le bouton −)
const SCALE_MIN_STEP = 1.1; // un simple appui change quand même la taille de 10 %
function applyScale(value) {
  if (!selected) return;
  const next = Math.min(DECOR_MAX_SCALE, Math.max(DECOR_MIN_SCALE, value));
  selected.group.scale.setScalar(next);
  selectionBox.setFromObject(selected.group);
}
function startScale(direction, event) {
  if (!selected) return;
  event?.preventDefault();
  scaleDirection = direction;
  scaleStart = selected.group.scale.x;
}
function stopScale() {
  if (scaleDirection && selected) {
    const ratio = selected.group.scale.x / scaleStart;
    // Appui très court (aucune frame ou presque) : petit pas minimal pour rester réactif au clic.
    if (scaleDirection > 0 && ratio < SCALE_MIN_STEP) applyScale(scaleStart * SCALE_MIN_STEP);
    if (scaleDirection < 0 && ratio > 1 / SCALE_MIN_STEP) applyScale(scaleStart / SCALE_MIN_STEP);
    syncItems();
  }
  scaleDirection = 0;
}
for (const [button, direction] of [[scaleUpButton, 1], [scaleDownButton, -1]]) {
  button.addEventListener('pointerdown', (event) => {
    startScale(direction, event);
    try {
      button.setPointerCapture?.(event.pointerId);
    } catch {
      // capture indisponible (événement synthétique) : l'appui reste suivi sur la fenêtre
    }
  });
  button.addEventListener('pointerup', stopScale);
  button.addEventListener('pointercancel', stopScale);
  button.addEventListener('lostpointercapture', stopScale);
  button.addEventListener('contextmenu', (event) => event.preventDefault());
}
window.addEventListener('pointerup', stopScale);
window.addEventListener('blur', stopScale);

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
    // Pendant l'enregistrement, seuls les quatre boutons de caméra peuvent
    // démarrer une prise : les clics sur la scène ne déclenchent plus rien.
    if (cinematicArmed || cinematicRecording) return;
    if (cinematicPlaying || videoPlayback) return;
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

// --- Cinématique de départ ---
// Chaque « séquence » est une ou plusieurs prises caméra. Le bouton « Enregistrer » arme une nouvelle séquence ;
// « Prolonger » ajoute une prise à la séquence sélectionnée. Dès que le clic gauche ou droit est maintenu sur la
// scène, la caméra est filmée (vidéo MP4 gardée dans le navigateur pour l'aperçu) et ses mouvements sont
// échantillonnés. Le relâchement arrête la prise et l'enregistre.
const CINEMATIC_SAMPLE_INTERVAL = 0.05; // s (20 images/s, largement assez pour un mouvement fluide)
const CINEMATIC_MIN_DURATION = 0.2; // s
const CINEMATIC_MAX_DURATION = 60; // s
const CINEMATIC_VIDEO_BITS = 2_500_000; // 2,5 Mb/s : largement suffisant pour l'aperçu, et léger dans IndexedDB
const CINEMATIC_PAN_SPEED = 18; // m/s pendant le maintien d'un bouton gauche/droite
const CINEMATIC_ROTATION_SPEED = 0.4; // rad/s pendant le maintien d'un bouton de rotation
const CINEMATIC_VIDEO_TYPES = [
  'video/mp4;codecs=avc1.42E01E',
  'video/mp4',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
];
let cinematicArmed = false; // le prochain clic démarre une nouvelle séquence
let cinematicRecording = null; // prise en cours
let cinematicPlaying = null; // aperçu 3D (repli quand la vidéo n'est pas sur cet appareil)
let cinematicSaveToken = 0;
let selectedSequenceId = null;
let extendSequenceId = null; // séquence à prolonger (ou null)
let videoPlayback = null; // lecture des vidéos MP4 d'une séquence
const pendingThumbnails = []; // vignettes à capturer à la prochaine image rendue
let saveTimer = 0;
let saveChain = Promise.resolve();
let activeRecorder = null;
let activeStream = null;
let recorderBlobPromise = null;
let sequenceCounter = 0;
const cinematicPanRight = new THREE.Vector3();
const cinematicRotationAxis = new THREE.Vector3(0, 1, 0);
const cinematicRotationOffset = new THREE.Vector3();

function currentSequences() {
  return currentCircuit ? (cinematics[currentCircuit]?.sequences ?? []) : [];
}

function selectedSequence() {
  return currentSequences().find((sequence) => sequence.id === selectedSequenceId) ?? null;
}

function formatDuration(seconds) {
  return `${seconds.toFixed(1).replace('.', ',')} s`;
}

function newSequenceId() {
  sequenceCounter += 1;
  return `seq_${Date.now().toString(36)}_${sequenceCounter}`;
}

// Vignettes des séquences, sous les boutons. Un clic sélectionne la séquence et affiche ses actions.
function renderSequences() {
  const sequences = currentSequences();
  if (selectedSequenceId && !sequences.some((sequence) => sequence.id === selectedSequenceId)) {
    selectedSequenceId = null;
  }
  sequencesBox.textContent = '';
  sequences.forEach((sequence, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'sequence-thumb';
    button.dataset.sequenceId = sequence.id;
    button.setAttribute('aria-pressed', String(sequence.id === selectedSequenceId));
    button.setAttribute('aria-label', `Séquence ${index + 1}, ${formatDuration(sequenceDuration(sequence))}`);
    if (sequence.thumb) {
      const image = document.createElement('img');
      image.src = sequence.thumb;
      image.alt = '';
      button.append(image);
    } else {
      const placeholder = document.createElement('span');
      placeholder.className = 'sequence-placeholder';
      placeholder.textContent = 'SÉQ.';
      button.append(placeholder);
    }
    const badge = document.createElement('span');
    badge.className = 'sequence-time';
    badge.textContent = `${index + 1} · ${formatDuration(sequenceDuration(sequence))}`;
    button.append(badge);
    button.addEventListener('click', () => {
      if (cinematicRecording || cinematicArmed) return;
      if (videoPlayback) stopVideoPlayback();
      if (cinematicPlaying) stopCinematicPreview();
      selectedSequenceId = selectedSequenceId === sequence.id ? null : sequence.id;
      extendSequenceId = null;
      renderSequences();
      updateCinematicUI();
    });
    sequencesBox.append(button);
  });
  sequencesBox.hidden = sequences.length === 0;
}

function updateCinematicUI() {
  const sequence = selectedSequence();
  const recording = Boolean(cinematicRecording);
  const playing = Boolean(cinematicPlaying || videoPlayback);
  recordButton.disabled = Boolean(cinematicPlaying) || Boolean(videoPlayback);
  recordButton.textContent = recording ? 'Enregistrement…' : cinematicArmed ? 'Annuler' : 'Enregistrer';
  recordButton.classList.toggle('active', recording || cinematicArmed);
  cameraControls.hidden = !cinematicArmed && !recording;
  cinematicActions.hidden = !sequence || recording || cinematicArmed || Boolean(videoPlayback);
  playButton.disabled = !sequence || recording || cinematicArmed || Boolean(videoPlayback);
  downloadButton.disabled = !sequence || recording || cinematicArmed || Boolean(videoPlayback);
  playButton.textContent = playing ? 'Arrêter la lecture' : 'Jouer la vidéo .mp4';
  extendButton.disabled = !sequence || recording || playing;
  clearButton.disabled = !sequence || recording || playing;
  selectedLabel.textContent = sequence
    ? `Séquence ${currentSequences().indexOf(sequence) + 1} · ${formatDuration(sequenceDuration(sequence))}`
    : '';
}

// Enregistre la cinématique complète (ou seulement sur cet appareil hors admin) et affiche le résultat.
async function persistCinematics(action = 'Enregistré') {
  const token = ++cinematicSaveToken;
  try {
    const result = await saveCircuitCinematics(cinematics, adminCredentials());
    if (token !== cinematicSaveToken) return;
    cinematicStatus.textContent = result.online
      ? `${action} à ${new Date().toLocaleTimeString('fr-FR')}.`
      : `${action} sur cet appareil (connecte-toi à l’admin pour partager).`;
  } catch (error) {
    if (token !== cinematicSaveToken) return;
    cinematicStatus.textContent = `Échec serveur : ${error.message}. Copie locale enregistrée.`;
  }
}

// Sauvegarde différée : une rafale (prise + vignette) ne fait qu'un envoi, et les envois sont sérialisés pour
// qu'une réponse plus ancienne ne remplace pas un état plus récent.
function schedulePersist(action = 'Enregistré') {
  if (saveTimer) window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    saveTimer = 0;
    saveChain = saveChain.then(() => persistCinematics(action)).catch(() => {});
  }, 350);
}

function pickVideoMime() {
  if (typeof window.MediaRecorder === 'undefined') return '';
  return CINEMATIC_VIDEO_TYPES.find((type) => MediaRecorder.isTypeSupported(type)) ?? '';
}

// Capture la scène en vidéo. La vidéo sert d'aperçu local : le serveur ne reçoit que les mouvements.
function startMediaCapture() {
  activeRecorder = null;
  activeStream = null;
  recorderBlobPromise = null;
  if (typeof window.MediaRecorder === 'undefined' || typeof canvas.captureStream !== 'function') return;
  const mime = pickVideoMime();
  if (!mime) return;
  try {
    const stream = canvas.captureStream(30);
    const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: CINEMATIC_VIDEO_BITS });
    const chunks = [];
    recorder.addEventListener('dataavailable', (event) => {
      if (event.data?.size) chunks.push(event.data);
    });
    recorderBlobPromise = new Promise((resolve) => {
      recorder.addEventListener('stop', () => resolve({ blob: new Blob(chunks, { type: mime }), mime }));
    });
    recorder.start(250);
    activeRecorder = recorder;
    activeStream = stream;
  } catch {
    activeRecorder = null;
    activeStream = null;
    recorderBlobPromise = null;
  }
}

function stopMediaCapture() {
  const recorder = activeRecorder;
  const stream = activeStream;
  const blobPromise = recorderBlobPromise;
  activeRecorder = null;
  activeStream = null;
  recorderBlobPromise = null;
  try {
    if (recorder && recorder.state !== 'inactive') recorder.stop();
  } catch {
    // déjà arrêté
  }
  stream?.getTracks?.().forEach((track) => track.stop());
  return blobPromise;
}

function takeVideoBlob(promise) {
  if (!promise) return Promise.resolve(null);
  return Promise.race([
    promise.catch(() => null),
    new Promise((resolve) => window.setTimeout(() => resolve(null), 2500)),
  ]);
}

// La vignette est prise sur la dernière image de la prise, juste après le relâchement.
function requestThumbnail(circuit, sequenceId) {
  pendingThumbnails.push({ circuit, sequenceId });
}

function applyPendingThumbnail() {
  const request = pendingThumbnails.shift();
  if (!request) return;
  if (request.circuit !== currentCircuit) return;
  const sequence = cinematics[request.circuit]?.sequences.find((entry) => entry.id === request.sequenceId);
  if (!sequence || sequence.thumb) return;
  try {
    sequence.thumb = canvas.toDataURL('image/jpeg', 0.62);
  } catch {
    return;
  }
  renderSequences();
  schedulePersist('Enregistré');
}

function addCinematicFrame(recording, elapsed) {
  const t = Math.min(CINEMATIC_MAX_DURATION, Math.max(0, elapsed));
  if (t <= recording.last + 0.0005) return;
  const round = (value) => Math.round(value * 100) / 100;
  recording.frames.push({
    t: Math.round(t * 1000) / 1000,
    p: [round(camera.position.x), round(camera.position.y), round(camera.position.z)],
    q: [round(controls.target.x), round(controls.target.y), round(controls.target.z)],
  });
  recording.last = t;
}

function sampleCinematicFrame(time) {
  if (!cinematicRecording) return;
  const elapsed = (time - cinematicRecording.start) / 1000;
  if (elapsed - cinematicRecording.last < CINEMATIC_SAMPLE_INTERVAL) return;
  addCinematicFrame(cinematicRecording, elapsed);
}

function beginCinematicHold(event) {
  if (!cinematicArmed || cinematicRecording || cinematicPlaying || videoPlayback) return false;
  if (event.button !== 0 && event.button !== 2) return false;
  if (!currentCircuit) return false;
  const extending = extendSequenceId
    ? currentSequences().find((sequence) => sequence.id === extendSequenceId) ?? null
    : null;
  cinematicArmed = false;
  cinematicRecording = {
    pointerId: event.pointerId,
    start: performance.now(),
    last: -1,
    frames: [],
    circuit: currentCircuit,
    sequenceId: extending?.id ?? newSequenceId(),
    extending: Boolean(extending),
    action: null,
    actionDirection: 0,
  };
  addCinematicFrame(cinematicRecording, 0);
  if (lookAtMarker) lookAtMarker.visible = false; // masqué avant la première image capturée
  startMediaCapture();
  document.body.classList.add('cinematic-recording');
  timer.hidden = false;
  timer.textContent = '0,0 s';
  cinematicStatus.textContent = extending ? 'Prolongement…' : 'Enregistrement…';
  updateCinematicUI();
  return true;
}

function beginCinematicButtonHold(event, direction, action) {
  event.preventDefault();
  if (!cinematicArmed || cinematicRecording || cinematicPlaying || videoPlayback) return;
  if (!beginCinematicHold({ button: 0, pointerId: event.pointerId })) return;
  cinematicRecording.action = action;
  cinematicRecording.actionDirection = direction;
}

panLeftButton.addEventListener('pointerdown', (event) => beginCinematicButtonHold(event, -1, 'pan'));
panRightButton.addEventListener('pointerdown', (event) => beginCinematicButtonHold(event, 1, 'pan'));
cinematicRotateLeftButton.addEventListener('pointerdown', (event) => beginCinematicButtonHold(event, -1, 'rotate'));
cinematicRotateRightButton.addEventListener('pointerdown', (event) => beginCinematicButtonHold(event, 1, 'rotate'));
for (const button of [panLeftButton, panRightButton, cinematicRotateLeftButton, cinematicRotateRightButton]) {
  button.addEventListener('contextmenu', (event) => event.preventDefault());
}

// Ajoute la prise à la séquence visée (nouvelle ou prolongée) et renvoie la séquence enregistrée.
function commitCinematicClip(recording, clip) {
  const sequences = currentSequences().map((sequence) => ({ ...sequence, clips: sequence.clips.slice() }));
  let sequence = recording.extending ? sequences.find((entry) => entry.id === recording.sequenceId) : null;
  if (!sequence) {
    sequence = { id: recording.sequenceId, thumb: '', clips: [] };
    sequences.push(sequence);
  }
  sequence.clips.push(clip);
  cinematics = cleanCircuitCinematics({ ...cinematics, [recording.circuit]: { sequences } });
  const saved = cinematics[recording.circuit]?.sequences.find((entry) => entry.id === recording.sequenceId) ?? null;
  selectedSequenceId = saved?.id ?? null;
  extendSequenceId = null;
  renderSequences();
  updateCinematicUI();
  return saved;
}

async function finishCinematicRecording(discard = false) {
  const recording = cinematicRecording;
  if (!recording) return;
  addCinematicFrame(recording, (performance.now() - recording.start) / 1000);
  cinematicRecording = null;
  timer.hidden = true;
  document.body.classList.remove('cinematic-recording');
  const blobPromise = stopMediaCapture();
  updateCinematicUI();
  if (discard) {
    blobPromise?.catch(() => {});
    cinematicStatus.textContent = 'Enregistrement annulé.';
    extendSequenceId = null;
    renderSequences();
    updateCinematicUI();
    return;
  }
  if (recording.frames.length < 2 || recording.last < CINEMATIC_MIN_DURATION) {
    blobPromise?.catch(() => {});
    cinematicStatus.textContent = 'Trop court : maintiens le clic un peu plus longtemps.';
    extendSequenceId = null;
    renderSequences();
    updateCinematicUI();
    return;
  }
  const saved = commitCinematicClip(recording, { duration: recording.last, frames: recording.frames });
  cinematicStatus.textContent = 'Enregistrement terminé…';
  schedulePersist('Enregistré');
  if (saved && !saved.thumb) requestThumbnail(recording.circuit, saved.id);
  const info = await takeVideoBlob(blobPromise);
  if (!info?.blob || !saved) return;
  await putCinematicClip(
    cinematicClipKey(recording.circuit, saved.id, saved.clips.length - 1),
    info.blob,
    info.mime
  );
}

function cancelCinematic() {
  if (cinematicRecording) {
    void finishCinematicRecording(true);
    return;
  }
  if (!cinematicArmed) return;
  cinematicArmed = false;
  extendSequenceId = null;
  cinematicStatus.textContent = 'Enregistrement annulé.';
  renderSequences();
  updateCinematicUI();
}

function startCinematicPreview(take) {
  if (!take || cinematicRecording) return;
  cinematicArmed = false;
  cinematicPlaying = {
    take,
    start: performance.now(),
    view: { position: camera.position.clone(), target: controls.target.clone() },
  };
  controls.enabled = false;
  cinematicStatus.textContent = 'Lecture…';
  updateCinematicUI();
}

function stopCinematicPreview(restore = true) {
  if (!cinematicPlaying) return;
  if (restore) {
    camera.position.copy(cinematicPlaying.view.position);
    controls.target.copy(cinematicPlaying.view.target);
    camera.lookAt(controls.target);
  }
  cinematicPlaying = null;
  controls.enabled = true;
  updateCinematicUI();
}

// Lecture de la séquence : les vidéos MP4 de cet appareil si elles existent, sinon aperçu 3D des mouvements.
async function playSequence(sequence) {
  const circuit = currentCircuit;
  if (!sequence || !circuit) return;
  const stored = await Promise.all(
    sequence.clips.map((_, index) => getCinematicClip(cinematicClipKey(circuit, sequence.id, index)))
  );
  if (circuit !== currentCircuit || selectedSequenceId !== sequence.id) return;
  if (stored.length && stored.every((entry) => entry?.blob)) {
    try {
      cinematicStatus.textContent = 'Préparation de la transition…';
      const merged = await mergeCinematicClips(stored);
      if (circuit === currentCircuit && selectedSequenceId === sequence.id) {
        startVideoPlayback([merged]);
      }
    } catch {
      startVideoPlayback(stored.map((entry) => entry.blob));
    }
    return;
  }
  const take = sequenceTake(sequence);
  if (!take) return;
  startCinematicPreview(take);
  cinematicStatus.textContent = 'Vidéo absente sur cet appareil : aperçu 3D.';
}

function waitForVideoEvent(target, eventName) {
  return new Promise((resolve, reject) => {
    const onEvent = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error('Lecture vidéo impossible.'));
    };
    const cleanup = () => {
      target.removeEventListener(eventName, onEvent);
      target.removeEventListener('error', onError);
    };
    target.addEventListener(eventName, onEvent, { once: true });
    target.addEventListener('error', onError, { once: true });
  });
}

async function mergeCinematicClips(entries) {
  if (typeof MediaRecorder === 'undefined' || typeof document.createElement('canvas').captureStream !== 'function') {
    throw new Error('Fusion vidéo non prise en charge par ce navigateur.');
  }
  const source = document.createElement('video');
  source.muted = true;
  source.playsInline = true;
  source.preload = 'auto';

  const durations = [];
  for (const entry of entries) {
    const url = URL.createObjectURL(entry.blob);
    source.src = url;
    await waitForVideoEvent(source, 'loadedmetadata');
    durations.push(source.duration);
    URL.revokeObjectURL(url);
  }
  const output = document.createElement('canvas');
  output.width = source.videoWidth || 1280;
  output.height = source.videoHeight || 720;
  const context = output.getContext('2d');
  const mime = pickVideoMime();
  if (!context || !mime) throw new Error('Format vidéo MP4 indisponible.');

  const stream = output.captureStream(30);
  const recorder = new MediaRecorder(stream, {
    mimeType: mime,
    videoBitsPerSecond: CINEMATIC_VIDEO_BITS,
  });
  const chunks = [];
  recorder.addEventListener('dataavailable', (event) => {
    if (event.data?.size) chunks.push(event.data);
  });
  const stopped = new Promise((resolve, reject) => {
    recorder.addEventListener('stop', () => resolve(new Blob(chunks, { type: mime })), { once: true });
    recorder.addEventListener('error', () => reject(new Error('Fusion vidéo impossible.')), { once: true });
  });
  recorder.start(250);

  try {
    for (let index = 0; index < entries.length; index++) {
      const entry = entries[index];
      const url = URL.createObjectURL(entry.blob);
      source.src = url;
      await waitForVideoEvent(source, 'loadedmetadata');
      await source.play();
      await new Promise((resolve, reject) => {
        let frame = 0;
        const draw = () => {
          const elapsed = Math.min(source.currentTime, durations[index]);
          const transitionDuration = Math.min(cinematicTransitionDuration, durations[index] / 2);
          let blackOpacity = 0;
          if (transitionDuration > 0 && elapsed < transitionDuration) {
            blackOpacity = 1 - elapsed / transitionDuration;
          }
          if (transitionDuration > 0 && elapsed > durations[index] - transitionDuration) {
            blackOpacity = Math.max(
              blackOpacity,
              (elapsed - (durations[index] - transitionDuration)) / transitionDuration
            );
          }
          if (source.ended) {
            context.drawImage(source, 0, 0, output.width, output.height);
            if (blackOpacity > 0) {
              context.fillStyle = `rgba(0, 0, 0, ${blackOpacity})`;
              context.fillRect(0, 0, output.width, output.height);
            }
            resolve();
            return;
          }
          context.drawImage(source, 0, 0, output.width, output.height);
          if (blackOpacity > 0) {
            context.fillStyle = `rgba(0, 0, 0, ${blackOpacity})`;
            context.fillRect(0, 0, output.width, output.height);
          }
          frame = requestAnimationFrame(draw);
        };
        source.addEventListener('error', () => {
          cancelAnimationFrame(frame);
          reject(new Error('Lecture vidéo impossible.'));
        }, { once: true });
        draw();
        source.addEventListener('ended', () => resolve(), { once: true });
      });
      source.pause();
      URL.revokeObjectURL(url);
    }
  } finally {
    if (recorder.state !== 'inactive') recorder.stop();
    stream.getTracks().forEach((track) => track.stop());
    source.remove();
  }
  return stopped;
}

async function downloadSequence(sequence) {
  if (!sequence || !currentCircuit || cinematicRecording || cinematicArmed || videoPlayback) return;
  downloadButton.disabled = true;
  cinematicStatus.textContent = 'Préparation du téléchargement…';
  try {
    const clips = await Promise.all(
      sequence.clips.map((_, index) =>
        getCinematicClip(cinematicClipKey(currentCircuit, sequence.id, index))
      )
    );
    const available = clips.filter((entry) => entry?.blob);
    if (!available.length) {
      cinematicStatus.textContent = 'Vidéo indisponible sur cet appareil.';
      return;
    }
    const baseName = `ctnrace-${currentCircuit}-${sequence.id}`;
    const merged = available.length === 1 ? available[0].blob : await mergeCinematicClips(available);
    const extension = merged.type.includes('webm') ? 'webm' : 'mp4';
    const url = URL.createObjectURL(merged);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${baseName}.${extension}`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    cinematicStatus.textContent = 'Vidéo téléchargée.';
  } catch (error) {
    cinematicStatus.textContent = error.message || 'Fusion vidéo impossible.';
  } finally {
    updateCinematicUI();
  }
}

function startVideoPlayback(blobs) {
  stopCinematicPreview();
  videoPlayback = { blobs, index: 0, url: '' };
  videoWrap.hidden = false;
  document.body.classList.add('cinematic-video');
  cinematicStatus.textContent = 'Lecture de la vidéo…';
  playVideoClip();
  updateCinematicUI();
}

function playVideoClip() {
  const playback = videoPlayback;
  if (!playback) return;
  const blob = playback.blobs[playback.index];
  if (!blob) {
    stopVideoPlayback(true);
    return;
  }
  if (playback.url) URL.revokeObjectURL(playback.url);
  playback.url = URL.createObjectURL(blob);
  video.src = playback.url;
  video.currentTime = 0;
  video.play()?.catch(() => {});
}

function stopVideoPlayback(finished = false) {
  if (!videoPlayback) return;
  if (videoPlayback.url) URL.revokeObjectURL(videoPlayback.url);
  videoPlayback = null;
  video.pause();
  video.removeAttribute('src');
  video.load();
  videoWrap.hidden = true;
  document.body.classList.remove('cinematic-video');
  if (finished) cinematicStatus.textContent = 'Lecture terminée.';
  updateCinematicUI();
}

video.addEventListener('ended', () => {
  if (!videoPlayback) return;
  videoPlayback.index += 1;
  if (videoPlayback.index < videoPlayback.blobs.length) playVideoClip();
  else stopVideoPlayback(true);
});
video.addEventListener('error', () => {
  if (videoPlayback) stopVideoPlayback(true);
});
videoCloseButton.addEventListener('click', () => {
  stopVideoPlayback();
  cinematicStatus.textContent = 'Lecture arrêtée.';
});

recordButton.addEventListener('click', () => {
  setDecorOpen(false);
  setCinematicOpen(false);
  if (cinematicRecording) {
    void finishCinematicRecording();
    return;
  }
  if (videoPlayback) stopVideoPlayback();
  if (cinematicPlaying) stopCinematicPreview();
  if (cinematicArmed) {
    cinematicArmed = false;
    extendSequenceId = null;
    cinematicStatus.textContent = 'Enregistrement annulé.';
    renderSequences();
  } else {
    cinematicArmed = true;
    extendSequenceId = null;
    cinematicStatus.textContent = 'Maintiens le clic gauche ou droit sur la scène…';
  }
  updateCinematicUI();
});

playButton.addEventListener('click', () => {
  if (videoPlayback) {
    stopVideoPlayback();
    cinematicStatus.textContent = 'Lecture arrêtée.';
    return;
  }
  if (cinematicPlaying) {
    stopCinematicPreview();
    cinematicStatus.textContent = 'Lecture arrêtée.';
    return;
  }
  const sequence = selectedSequence();
  if (sequence) void playSequence(sequence);
});

downloadButton.addEventListener('click', () => {
  const sequence = selectedSequence();
  if (sequence) void downloadSequence(sequence);
});

extendButton.addEventListener('click', () => {
  const sequence = selectedSequence();
  if (!sequence || cinematicRecording || cinematicPlaying || videoPlayback) return;
  stopCinematicPreview();
  // La caméra reste à sa position actuelle : la nouvelle prise commence
  // exactement depuis le point de vue affiché lors du clic sur « Prolonger ».
  cinematicArmed = true;
  extendSequenceId = sequence.id;
  cinematicStatus.textContent = 'Prolonger : maintiens le clic gauche ou droit sur la scène…';
  updateCinematicUI();
});

clearButton.addEventListener('click', () => {
  const sequence = selectedSequence();
  if (!sequence || cinematicRecording || cinematicPlaying || videoPlayback) return;
  const circuit = currentCircuit;
  const next = currentSequences().filter((entry) => entry.id !== sequence.id);
  cinematics = cleanCircuitCinematics({ ...cinematics, [circuit]: { sequences: next } });
  if (!cinematics[circuit]?.sequences.length) delete cinematics[circuit];
  selectedSequenceId = null;
  extendSequenceId = null;
  renderSequences();
  cinematicStatus.textContent = 'Séquence supprimée.';
  updateCinematicUI();
  schedulePersist('Supprimé');
  void deleteCinematicClips(`${circuit}:${sequence.id}:`);
});

function endCinematicHold(event) {
  if (!cinematicRecording || (event && event.pointerId !== cinematicRecording.pointerId)) return;
  void finishCinematicRecording();
}
window.addEventListener('pointerup', endCinematicHold);
window.addEventListener('pointercancel', endCinematicHold);
window.addEventListener('blur', () => {
  if (cinematicRecording) void finishCinematicRecording();
});
// --- Sauvegarde ---
function adminCredentials() {
  try {
    const stored = JSON.parse(sessionStorage.getItem('ctnrace-admin') ?? 'null');
    if (stored) return stored;
  } catch {
    // sessionStorage indisponible : on tente le mode développement ci-dessous
  }
  // Développement local : authentification désactivée côté serveur (vite.config.js), la sauvegarde est partagée
  // avec la map locale sans passer par /admin.
  return import.meta.env.DEV ? { user: 'dev', password: 'dev' } : null;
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
  city_1: () => {
    setDeliveryMap(1);
    const graph = buildGraph();
    const city = createDeliveryCity(world, graph, { buildings: false });
    return { track: null, road: city };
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
  stopVideoPlayback();
  stopCinematicPreview();
  cancelCinematic();
  if (builtFor === circuit.id) {
    renderSequences();
    updateCinematicUI();
    return;
  }
  selectedSequenceId = null;
  extendSequenceId = null;

  if (currentCircuit) syncItems();
  clearWorld();
  const builder = builders[circuit.id];
  if (!builder) {
    builtFor = null;
    currentCircuit = circuit.id;
    status.textContent = `Tracé 3D non disponible pour ${circuit.name}.`;
    status.hidden = false;
    renderSequences();
    updateCinematicUI();
    return;
  }
  ({ track, road } = builder());
  builtFor = circuit.id;
  const isCityMap = circuit.id === 'city_1';
  grid.visible = !isCityMap;
  ground.visible = !isCityMap;
  axesHelper.position.set(isCityMap ? 480 : 0, 0.05, isCityMap ? 390 : 0);
  mapDimensions.hidden = !isCityMap;
  if (isCityMap) mapDimensions.textContent = '960 m × 780 m';
  addLamps();
  frame();
  loadObjectsFor(circuit.id);
  status.hidden = true;
  renderSequences();
  updateCinematicUI();
}

const editorCircuits = [
  ...CIRCUITS,
  { id: 'city_1', name: 'Ville 1 — Carte 3D' },
];
for (const circuit of editorCircuits) {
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
  if (selected && scaleDirection) {
    applyScale(selected.group.scale.x * Math.pow(SCALE_SPEED, scaleDirection * delta));
  }
  if (cinematicRecording) {
    if (cinematicRecording.action === 'pan' && cinematicRecording.actionDirection) {
      // Pan latéral : déplace la caméra et sa cible ensemble, sans tourner autour de la cible.
      camera.updateMatrixWorld();
      cinematicPanRight.setFromMatrixColumn(camera.matrixWorld, 0);
      cinematicPanRight.y = 0;
      if (cinematicPanRight.lengthSq() > 0.0001) {
        cinematicPanRight.normalize().multiplyScalar(
          cinematicRecording.actionDirection * CINEMATIC_PAN_SPEED * delta
        );
        camera.position.add(cinematicPanRight);
        controls.target.add(cinematicPanRight);
      }
    } else if (cinematicRecording.action === 'rotate' && cinematicRecording.actionDirection) {
      cinematicRotationOffset.copy(camera.position).sub(controls.target);
      cinematicRotationOffset.applyAxisAngle(
        cinematicRotationAxis,
        cinematicRecording.actionDirection * CINEMATIC_ROTATION_SPEED * delta
      );
      camera.position.copy(controls.target).add(cinematicRotationOffset);
      camera.lookAt(controls.target);
    }
    sampleCinematicFrame(time);
    timer.textContent = formatDuration(Math.max(0, (time - cinematicRecording.start) / 1000));
  }
  updateLookAtDisplay();
  if (cinematicPlaying) {
    const elapsed = (time - cinematicPlaying.start) / 1000;
    if (elapsed >= cinematicPlaying.take.duration) {
      stopCinematicPreview();
      cinematicStatus.textContent = 'Lecture terminée.';
    } else {
      const sample = sampleCircuitCinematic(cinematicPlaying.take, elapsed);
      if (sample) {
        camera.position.fromArray(sample.position);
        controls.target.fromArray(sample.target);
        camera.lookAt(controls.target);
      }
    }
  }
  controls.update();
  renderer.render(scene, camera);
  applyPendingThumbnail();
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
      scale: Math.round(object.group.scale.x * 100) / 100,
      rotation: Math.round(object.group.rotation.y * 100) / 100,
    })),
    selected: selected?.id ?? null,
    lookAtVisible: Boolean(lookAtMarker?.visible),
    cinematic: (() => {
      const sequences = currentSequences();
      const frames = sequences.reduce(
        (total, sequence) => total + sequence.clips.reduce((sum, clip) => sum + clip.frames.length, 0),
        0
      );
      return {
        sequences: sequences.length,
        clips: sequences.reduce((total, sequence) => total + sequence.clips.length, 0),
        frames,
        duration: sequences.reduce((total, sequence) => total + sequenceDuration(sequence), 0),
        selected: selectedSequenceId,
        armed: cinematicArmed,
        extending: Boolean(extendSequenceId),
        recording: Boolean(cinematicRecording),
        playing: Boolean(cinematicPlaying),
        video: Boolean(videoPlayback),
        videoMime: pickVideoMime(),
        thumbs: sequences.filter((sequence) => Boolean(sequence.thumb)).length,
      };
    })(),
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
selectCircuit(editorCircuits.find((circuit) => circuit.id === requested) ?? editorCircuits[0]);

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
