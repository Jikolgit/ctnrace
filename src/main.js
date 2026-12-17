import '@fontsource/anton/latin-400.css'; // police étroite des boutons du menu (Anton, intégrée au jeu)
import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { applyWorldBend, bendUniforms } from './worldBend.js';
import { LANE_COUNT, LANE_WIDTH, ROAD_HALF_WIDTH, SIDEWALK_WIDTH, SIDEWALK_HEIGHT, laneX, createRoad } from './road.js';
import { createSmoke } from './smoke.js';
import { createCity } from './city.js';
import { createTrack } from './track.js';
import { createCircuitTrack, createCircuitRoad, createCircuitLamps, CIRCUIT_STRAIGHT } from './circuitTrack.js';
import { CIRCUITS } from './circuitCatalog.js';
import {
  DECOR_ITEMS,
  decorMaterials,
  prepareDecorTemplate,
  makeDecorObject,
  loadCircuitDecor,
} from './circuitDecor.js';
import { loadCircuitCinematics, sampleCircuitCinematic, circuitCinematicTake } from './circuitCinematicData.js';
import { toToon, addOutline } from './toon.js';
import { buildGraph, createNetworkTrack, UTURN } from './network.js';
import { createDeliveryCity } from './deliveryCity.js';
import { createMinimap } from './minimap.js';
import { createCircuitMinimap } from './circuitMinimap.js';
import { createFuelCans } from './fuelCans.js';
import {
  CITY_COUNT,
  MISSIONS_PER_CITY,
  cityName,
  missionCity,
  missionInCity,
  cityMapNumber,
  BIKE_CAPACITY,
  unlockedMission,
  completeMission,
  courseUnlocked,
  unlockCourse,
  missionData,
  missionEnabled,
  missionPlayable,
} from './missions.js';
import { createDeliveryPoints } from './deliveryPoints.js';
import { placeStations } from './stations.js';
import { createGuide } from './guide.js';
import { createTraffic } from './traffic.js';
import { extractVehicles, setVehicleLights } from './vehicles.js';
import { createStreetLights } from './streetLights.js';
import { settings } from './settings.js';
import { splitGameName } from './gameSettings.js';
import { createCameraTuner } from './cameraTuner.js';
import { getMoney, addMoney, setMoney } from './wallet.js';
import { FRIC_PACKS, formatFric, setFric } from './fric.js';
import { STATIONS, MAP_WIDTH, MAP_HEIGHT, setDeliveryMap } from './deliveryMap.js';
import { atlas, characterAtlas, motoAtlas } from './atlas.js';
import { glbLoading, hideLoadingScreen } from './loadingScreen.js';
import { createGarage, savedBike, saveBike } from './garage.js';
import { createSpeedometer, updateSpeedometer, setSpeedometerLimit } from './speedometer.js';
import { createSpeedLines } from './speedLines.js';

const canvas = document.getElementById('game');
const distanceDisplay = document.getElementById('distance');
const moneyDisplay = document.getElementById('money');
const infoPopup = document.getElementById('info-popup');
const infoPopupMessage = document.getElementById('info-popup-message');
const pauseDistance = document.getElementById('pause-distance');
const notice = document.getElementById('notice');
const timerDisplay = document.getElementById('timer');
let timerStarted = false;
const pauseButton = document.getElementById('pause');
const pausePanel = document.getElementById('pause-menu');
const resumeButton = document.getElementById('resume');
const pauseMenuButton = document.getElementById('pause-to-menu');
const gameOverPanel = document.getElementById('gameover');
const gameOverTitle = document.getElementById('gameover-title');
const finalDistance = document.getElementById('final-distance');
const restartButton = document.getElementById('restart');
const arrowLeft = document.getElementById('arrow-left');
const touchLeftButton = document.getElementById('left');

// Met en évidence la commande tactile gauche au départ de la première mission.
function setLeftStartPrompt(active) {
  touchLeftButton?.classList.toggle('start-prompt', active);
}
const arrowRight = document.getElementById('arrow-right');
const arrowUturn = document.getElementById('arrow-uturn');
const downButton = document.getElementById('down');
const lookBackButton = document.getElementById('look-back');
const challengeButton = document.getElementById('mode-challenge');
const deliveryButton = document.getElementById('mode-delivery');
const minimap = createMinimap(document.getElementById('minimap'));
const fuelGauge = document.getElementById('fuel');
if (settings.speedometer) createSpeedometer(); // compteur de vitesse (bas gauche, au-dessus du bouton ◀), réglage de l'admin
const fuelLevel = fuelGauge.querySelector('.level');
const fuelValue = fuelGauge.querySelector('.value');
const gameOverReason = document.getElementById('gameover-reason');
const startHint = document.getElementById('start-hint');
const cargoCount = document.querySelector('#cargo .count');
const unloadingPanel = document.getElementById('unloading');
const unloadingLevel = unloadingPanel.querySelector('.level');
const unloadingLabel = unloadingPanel.querySelector('.label');
const missionPanel = document.getElementById('mission-complete');
const missionSummary = document.getElementById('mission-summary');

// Indication de départ : side = côté du trottoir où attend la moto (+1 droite, -1 gauche), la flèche à presser est
// celle qui ramène vers la route. En Livraison, la moto roule ensuite automatiquement ; en Défi, il faut maintenir
// l'accélérateur (↑ / ▲).
// uturn : ajoute « ↓ demi-tour » (demi-tour possible depuis le trottoir)
let startInfoTimer = 0;
function showStartHint(side, verb, uturn = false) {
  const arrow = side > 0 ? '←' : '→';
  const gasHint = gameMode === 'delivery' ? '' : ' puis ↑';
  const uturnHint = uturn ? ' · ↓ demi-tour' : '';
  const message = `Appui ${arrow}${gasHint} pour ${verb}${uturnHint}`;
  startHint.hidden = true;
  clearTimeout(startInfoTimer);
  // Si un dialogue est encore ouvert, la boîte apparaît juste après sa fin.
  startInfoTimer = setTimeout(() => {
    if (!dialogueActive && !gameOver && !inMenu) showInfoPopup(message);
  }, 0);
}
const menuButton = document.getElementById('to-menu');

// Volume général : réglable dans les Paramètres et conservé sur cet appareil.
// Il multiplie les volumes de base de la musique et du moteur (0 = muet, 1 = normal).
const BASE_MUSIC_VOLUME = 0.28;
const BASE_ENGINE_IDLE_VOLUME = 0.5; // engine_stand à 50 % (avant le réglage global des Paramètres)
const BASE_ENGINE_ACCEL_VOLUME = 0.3; // engine_accel à 30 %
const VOLUME_SETTING_KEY = 'ctnrace-volume';
let masterVolume = 1;
try {
  const storedVolume = localStorage.getItem(VOLUME_SETTING_KEY);
  if (storedVolume !== null && Number.isFinite(Number(storedVolume))) {
    masterVolume = Math.min(1, Math.max(0, Number(storedVolume) / 100));
  }
} catch {
  // Si le stockage est bloqué, le volume reste à 100 % pour cette session.
}

// Musique d'ambiance du menu principal.
// Le navigateur bloque l'autoplay sonore avant la première interaction du joueur.
const menuMusic = new Audio(`${import.meta.env.BASE_URL}cotonou_sprint.mp3`);
menuMusic.loop = true;
menuMusic.preload = 'auto';
menuMusic.volume = BASE_MUSIC_VOLUME * masterVolume;

// Sons du moteur : une seule piste joue à la fois. Les deux sont décodés dans un AudioBuffer afin de boucler
// précisément un fragment : engine_stand de 1 s à 2 s au repos, engine_accel de 3,5 s à 4,2 s en Défi.
const AudioContextClass = window.AudioContext || window.webkitAudioContext;
const audioContext = AudioContextClass ? new AudioContextClass() : null;
const idleGain = audioContext ? audioContext.createGain() : null;
const accelGain = audioContext ? audioContext.createGain() : null;
if (idleGain) {
  idleGain.gain.value = 0;
  idleGain.connect(audioContext.destination);
}
if (accelGain) {
  accelGain.gain.value = 0;
  accelGain.connect(audioContext.destination);
}
let idleBuffer = null;
let idleSource = null;
let idleVolume = 0;
let accelBuffer = null;
let accelSource = null;
let accelVolume = 0;

function loadEngineSound(file, onReady) {
  if (!audioContext) return Promise.resolve();
  return fetch(`${import.meta.env.BASE_URL}${file}`)
    .then((response) => response.arrayBuffer())
    .then((data) => audioContext.decodeAudioData(data))
    .then(onReady)
    .catch((error) => console.warn(`Son ${file} non décodé :`, error));
}
// Le son démarre normalement au début, puis le fragment choisi est bouclé tant que la piste reste active.
const idleReady = loadEngineSound('engine_stand.wav', (buffer) => { idleBuffer = buffer; });
const accelReady = loadEngineSound('engine_accel.wav', (buffer) => { accelBuffer = buffer; });

// Le navigateur n'autorise la lecture qu'après une interaction réelle du joueur.
function resumeAudioContext() {
  if (audioContext?.state === 'suspended') audioContext.resume();
}
for (const event of ['pointerdown', 'keydown', 'touchstart']) {
  document.addEventListener(event, resumeAudioContext, { passive: true });
}

let engineTrack = 'stand'; // 'stand' ou 'accel'
let engineAudioPlaying = false;

function engineBaseVolume() {
  return engineTrack === 'accel' ? BASE_ENGINE_ACCEL_VOLUME : BASE_ENGINE_IDLE_VOLUME;
}

function startIdleEngine() {
  if (!audioContext || idleSource || engineTrack !== 'stand') return;
  idleReady.then(() => {
    // Le joueur a peut-être changé de piste ou quitté la course pendant le décodage.
    if (idleSource || !idleBuffer || engineTrack !== 'stand' || !engineAudioPlaying) return;
    const source = audioContext.createBufferSource();
    source.buffer = idleBuffer;
    source.loop = true;
    source.loopStart = Math.min(1, idleBuffer.duration);
    source.loopEnd = Math.min(2, idleBuffer.duration);
    source.connect(idleGain);
    idleVolume = 0;
    idleGain.gain.value = 0;
    source.start(audioContext.currentTime, 0); // début normal, puis boucle 1 s → 2 s
    idleSource = source;
  });
}

function stopIdleEngine() {
  if (!idleSource) return;
  idleVolume = 0;
  if (idleGain) idleGain.gain.value = 0;
  try { idleSource.stop(); } catch { /* source déjà arrêtée */ }
  idleSource.disconnect();
  idleSource = null;
}

function startAccelEngine() {
  if (!audioContext || accelSource || engineTrack !== 'accel') return;
  accelReady.then(() => {
    // Le joueur a peut-être relâché pendant le décodage, ou un autre démarrage a déjà eu lieu.
    if (accelSource || !accelBuffer || engineTrack !== 'accel' || !engineAudioPlaying) return;
    const source = audioContext.createBufferSource();
    source.buffer = accelBuffer;
    source.loop = true;
    source.loopStart = Math.min(3.5, accelBuffer.duration);
    source.loopEnd = Math.min(4.2, accelBuffer.duration);
    source.connect(accelGain);
    accelVolume = 0;
    accelGain.gain.value = 0;
    source.start(audioContext.currentTime, 0); // début normal, puis boucle 3,5 s → 4,2 s
    accelSource = source;
  });
}

function stopAccelEngine() {
  if (!accelSource) return;
  accelVolume = 0;
  if (accelGain) accelGain.gain.value = 0;
  try { accelSource.stop(); } catch { /* source déjà arrêtée */ }
  accelSource.disconnect();
  accelSource = null;
}

function startEngineAudio() {
  if (engineAudioPlaying || document.visibilityState !== 'visible') return;
  engineAudioPlaying = true;
  if (engineTrack === 'accel') startAccelEngine();
  else startIdleEngine();
}

function stopEngineAudio(reset = false) {
  engineAudioPlaying = false;
  engineTrack = 'stand';
  stopAccelEngine();
  stopIdleEngine();
}

// Remplace la piste jouée : l'ancienne est coupée avant que la nouvelle ne démarre (aucune superposition).
function setEngineTrack(track) {
  if (track === engineTrack) return;
  engineTrack = track;
  if (track === 'accel') {
    stopIdleEngine();
    if (engineAudioPlaying) startAccelEngine();
  } else {
    stopAccelEngine();
    if (engineAudioPlaying) startIdleEngine();
  }
}

function updateEngineAudio(delta, accelerating) {
  const shouldPlay = started && !paused && !gameOver && !inMenu && document.visibilityState === 'visible';
  if (!shouldPlay) {
    if (engineAudioPlaying) stopEngineAudio();
    return;
  }
  if (!engineAudioPlaying) startEngineAudio();

  // Accélération : piste dédiée tant que le gaz est ouvert (↑ / ▲, ou TURBO en Défi).
  setEngineTrack(accelerating ? 'accel' : 'stand');

  // Fondu très court sur la piste active seulement, pour éviter un clic au changement de source.
  const target = engineBaseVolume() * masterVolume;
  if (engineTrack === 'accel') {
    accelVolume += (target - accelVolume) * Math.min(1, delta * 12);
    if (accelGain) accelGain.gain.value = accelVolume;
  } else {
    idleVolume += (target - idleVolume) * Math.min(1, delta * 12);
    if (idleGain) idleGain.gain.value = idleVolume;
  }
}

// La musique et la piste moteur active sont mises à jour immédiatement quand le joueur change le volume.
function applyMasterVolume() {
  menuMusic.volume = BASE_MUSIC_VOLUME * masterVolume;
  if (!engineAudioPlaying) return;
  if (engineTrack === 'accel') {
    accelVolume = BASE_ENGINE_ACCEL_VOLUME * masterVolume;
    if (accelGain) accelGain.gain.value = accelVolume;
  } else {
    idleVolume = BASE_ENGINE_IDLE_VOLUME * masterVolume;
    if (idleGain) idleGain.gain.value = idleVolume;
  }
}

let menuMusicUnlocked = false;
const MUSIC_SETTING_KEY = 'ctnrace-music-enabled';
let musicEnabled = true;
try {
  musicEnabled = localStorage.getItem(MUSIC_SETTING_KEY) !== 'false';
} catch {
  // Si le stockage est bloqué, la musique reste activée par défaut pour cette session.
}
let resumeMenuMusicOnFocus = false;

function playMenuMusic() {
  if (!inMenu || !musicEnabled || document.visibilityState !== 'visible') return;
  const playback = menuMusic.play();
  if (playback?.then) {
    playback.then(() => {
      menuMusicUnlocked = true;
    }).catch((error) => {
      console.warn('Musique du menu non démarrée :', menuMusic.currentSrc, error);
    });
  }
}

function stopMenuMusic() {
  menuMusic.pause();
  menuMusic.currentTime = 0;
  resumeMenuMusicOnFocus = false;
}

function pauseMenuMusicForInactiveWindow() {
  if (menuMusic.paused) return;
  resumeMenuMusicOnFocus = true;
  menuMusic.pause();
}

function resumeMenuMusicForActiveWindow() {
  if (!resumeMenuMusicOnFocus) return;
  resumeMenuMusicOnFocus = false;
  playMenuMusic();
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    pauseMenuMusicForInactiveWindow();
    stopEngineAudio();
  } else {
    resumeMenuMusicForActiveWindow();
    if (started && !paused && !gameOver && !inMenu) startEngineAudio();
  }
});
window.addEventListener('blur', pauseMenuMusicForInactiveWindow);
window.addEventListener('focus', resumeMenuMusicForActiveWindow);
window.addEventListener('blur', stopEngineAudio);
window.addEventListener('focus', () => {
  if (started && !paused && !gameOver && !inMenu) startEngineAudio();
});

// Le clic sur « Jouer » autorise la lecture audio du menu.
document.getElementById('start-game').addEventListener('click', playMenuMusic);

// Renderer
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);

// Scène
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87ceeb); // en jeu : couleur selon l'heure (applySkyColor)

// Brouillard de la couleur du ciel : la route (jusqu'à ~110 m devant) et les voitures (apparition à 90 m)
// surgissent dans le brouillard au lieu d'apparaître d'un coup. Distances depuis la caméra.
const FOG_NEAR = 30;
const FOG_FAR = 85;
// En Défi, aucun brouillard : les bornes sont placées au-delà de la portée de la caméra (far = 200)
// plutôt que de supprimer scene.fog (applySkyColor continue d'utiliser sa couleur pour le ciel,
// et les matériaux ne sont pas recompilés). Valeurs modestes pour rester fiables sur mobile.
const NO_FOG_NEAR = 1000;
const NO_FOG_FAR = 1001;
scene.fog = new THREE.Fog(scene.background, FOG_NEAR, FOG_FAR);

// Caméra
const BASE_FOV = 70;
const camera = new THREE.PerspectiveCamera(
  BASE_FOV,
  window.innerWidth / window.innerHeight,
  0.1,
  200
);
camera.position.set(0, 3, 6);
// Les traînées de vitesse sont des enfants de la caméra : elle doit donc faire partie de la scène.
scene.add(camera);
const speedLines = createSpeedLines(camera);

// Traînées blanches sur les bords + léger élargissement du champ de vision pendant le turbo.
// Le module lisse déjà l'intensité, ce qui fait disparaître les traits progressivement au relâchement.
function applySpeedEffect(delta, target) {
  const intensity = speedLines.update(delta, target);
  const fov = BASE_FOV + 6 * intensity;
  if (Math.abs(camera.fov - fov) > 0.01) {
    camera.fov = THREE.MathUtils.damp(camera.fov, fov, 4, delta);
    camera.updateProjectionMatrix();
  }
}

// Caméra sur un demi-cercle horizontal centré sur le milieu de la route, devant la moto :
// quand la moto change de couloir, la caméra glisse sur l'arc et regarde toujours ce point.
const CAMERA_HEIGHT = 3;
const CAMERA_PIVOT_Z = -12; // milieu de la route, 12 m devant la moto
const CAMERA_RADIUS = 6 - CAMERA_PIVOT_Z; // la caméra reste à z = 6 quand la moto est au centre
const CAMERA_FOLLOW = 0.6; // 1 = la caméra arrive derrière la moto ; 0,6 = elle reste un peu décalée vers le
// centre de la route (côté opposé) quand la moto est sur un couloir latéral : on voit le flanc de la moto
const CAMERA_LOOK_Y = CAMERA_HEIGHT - (CAMERA_HEIGHT - 1) * CAMERA_RADIUS / 6; // garde l'inclinaison vers le bas d'origine
// Écran en portrait (téléphone tenu droit) : le champ de vision horizontal est étroit et la moto, sur un couloir
// latéral ou garée sur le trottoir, sortait de l'image. La caméra vient alors derrière la moto et regarde à
// mi-chemin entre le milieu de la route et la moto.
const CAMERA_FOLLOW_PORTRAIT = 1;
const CAMERA_LOOK_FOLLOW_PORTRAIT = 0.5;
const cameraLookAt = new THREE.Vector3();
let cameraAngle = 0;
// Dans les virages, la caméra tourne avec un léger retard sur la moto (plus doux, on voit la moto pivoter)
let cameraHeading = 0;
const CAMERA_TURN_DAMPING = 5;

// Regard en arrière (touche R maintenue, ou bouton tactile maintenu) : seulement quand la moto est garée sur le
// trottoir, pour voir si une voiture arrive avant de repartir. La caméra passe devant la moto et regarde
// derrière elle ; au relâchement (ou au départ de la moto), elle revient en douceur derrière la moto.
const LOOK_BACK_HEIGHT = 3.2;
const LOOK_BACK_Z = -4; // m devant la moto
const LOOK_BACK_FOLLOW = 0.6; // décalée vers le milieu de la route (la moto est sur le trottoir)
const LOOK_BACK_DISTANCE = 30; // point regardé, m derrière la moto, au milieu de la route
const LOOK_BACK_DAMPING = 8; // vitesse de la bascule
let lookingBack = false; // touche ou bouton maintenu
let lookBackBlend = 0; // 0 = vue normale, 1 = vue arrière
const normalCameraPosition = new THREE.Vector3();
const normalLookAt = new THREE.Vector3();
const lookBackPosition = new THREE.Vector3();
const lookBackTarget = new THREE.Vector3();

// Vue d'hélicoptère (choix de l'utilisateur) : caméra haute, un peu en arrière de la moto, qui regarde vers le
// bas, devant la moto (on voit la rue et les carrefours qui arrivent). HELICOPTER_VIEW = false : vue d'origine,
// derrière la moto, à 3 m de haut.
const HELICOPTER_VIEW = false;
// Valeurs choisies par l'utilisateur avec l'outil ?camera
const HELI_X = -0.5; // m : décalage latéral (< 0 : à gauche de la moto)
const HELI_HEIGHT = 6; // m au-dessus de la route
const HELI_BACK = 7; // m en arrière de la moto
const HELI_LOOK_Y = -2.5; // m : hauteur du point visé (sous la route : regard plus plongeant)
const HELI_LOOK_AHEAD = 7; // m : point visé devant la moto
const HELI_FOLLOW = 0.7; // suit les changements de couloir (1 = à la verticale du couloir de la moto)
let heliX = 0; // décalage latéral de la caméra d'hélicoptère (amorti)
// Placement de la caméra d'hélicoptère, relatif à la moto ; réglable en jeu avec « ?camera » dans l'adresse
const heliCamera = { x: HELI_X, y: HELI_HEIGHT, z: HELI_BACK, lookY: HELI_LOOK_Y, lookZ: -HELI_LOOK_AHEAD };
createCameraTuner(heliCamera);

// Au clic sur GO (Défi) : coupe immédiate sur une vue latérale (caméra de profil, parallèle à la route),
// qui défile lentement en direction du point 2 (droite) depuis le point 1 (gauche) pendant 4 s,
// puis retour en douceur derrière la moto. La caméra reste à ~32 m de la chaussée (28 m sur le côté,
// 16 m de haut) et regarde perpendiculairement la route défiler dans l'image.
const INTRO_CAMERA_DURATION = 4; // s
const INTRO_CAMERA_SIDE_X = 28; // m sur le côté (côté intérieur du circuit)
const INTRO_CAMERA_HEIGHT = 16; // m au-dessus de la route
const INTRO_CAMERA_FADE_OUT = 0.8; // s
// Défilement lent : la caméra part d'un point en arrière de la moto (côté point 1) et avance à vitesse
// réduite, sans parcourir toute la ligne droite. Le retour derrière la moto a toujours lieu à 4 s.
const INTRO_CAMERA_START_Z = CIRCUIT_STRAIGHT / 4; // ~67 m derrière la moto
const INTRO_CAMERA_PAN_SPEED = 18; // m/s (~58 m parcourus avant le retour)
let introCameraTime = 0; // compte à rebours ; 0 = vue normale
const introCameraPosition = new THREE.Vector3();
const introCameraTarget = new THREE.Vector3();
const introCameraFrom = new THREE.Vector3();
const introLookFrom = new THREE.Vector3();

// Cinématique enregistrée dans l'éditeur /circuits (section « Cinématique ») : elle remplace l'introduction
// latérale quand une prise existe pour le circuit choisi. Les points sont enregistrés dans le repère du circuit ;
// en course, le groupe world est tourné/déplacé pour amener la moto à l'origine : on leur applique la même
// transformation via circuitWorld.localToWorld. À la fin, retour en douceur derrière la moto.
const CINEMATIC_FADE_OUT = 0.8; // s
const CINEMATIC_FAR = 5000; // m : l'éditeur cadre le circuit de loin, la caméra de jeu s'arrête à 200 m
const CINEMATIC_TRANSITION_STORAGE_KEY = 'ctnrace-cinematic-transition-duration';
const cinematicOverlay = document.createElement('div');
cinematicOverlay.setAttribute('aria-hidden', 'true');
Object.assign(cinematicOverlay.style, {
  position: 'fixed',
  inset: '0',
  zIndex: '100',
  background: '#000',
  opacity: '0',
  pointerEvents: 'none',
});
document.body.append(cinematicOverlay);

function cinematicTransitionDuration() {
  try {
    const stored = localStorage.getItem(CINEMATIC_TRANSITION_STORAGE_KEY);
    if (stored !== null) {
      const value = Number(stored);
      if (Number.isFinite(value)) return THREE.MathUtils.clamp(value, 0, 3);
    }
  } catch {
    // Valeur par défaut si le stockage est indisponible.
  }
  return 0.5;
}

function setCinematicOverlay(opacity) {
  cinematicOverlay.style.opacity = String(THREE.MathUtils.clamp(opacity, 0, 1));
}

let circuitCinematic = null; // { take, time, fade, fading, revealing, revealTime, transition, far }
const cinematicPosition = new THREE.Vector3();
const cinematicTarget = new THREE.Vector3();
const cinematicEndPosition = new THREE.Vector3();
const cinematicEndTarget = new THREE.Vector3();
const cinematicChasePosition = new THREE.Vector3();
const cinematicChaseTarget = new THREE.Vector3();

function introCameraActive() {
  return introCameraTime > 0 || circuitCinematic !== null;
}

function stopCircuitCinematic() {
  if (!circuitCinematic) return;
  camera.far = circuitCinematic.far;
  camera.updateProjectionMatrix();
  circuitCinematic = null;
  setCinematicOverlay(0);
  document.body.classList.remove('intro-camera');
}

function startCircuitCinematic(take) {
  stopCircuitCinematic();
  circuitCinematic = {
    take,
    time: 0,
    fade: 0,
    fading: false,
    revealing: false,
    revealTime: 0,
    transition: cinematicTransitionDuration(),
    far: camera.far,
  };
  document.body.classList.add('intro-camera');
  introCameraTime = 0;
  setCinematicOverlay(1);
  camera.far = CINEMATIC_FAR;
  camera.updateProjectionMatrix();
  world.updateMatrixWorld(true); // placeWorld vient d'être appelé : la transformation du circuit est à jour
  const sample = sampleCircuitCinematic(take, 0);
  if (sample) {
    cinematicPosition.fromArray(sample.position);
    circuitWorld.localToWorld(cinematicPosition);
    cinematicTarget.fromArray(sample.target);
    circuitWorld.localToWorld(cinematicTarget);
    camera.position.copy(cinematicPosition);
    cameraLookAt.copy(cinematicTarget);
    camera.lookAt(cameraLookAt);
  }
  cameraHeading = playerHeading;
}

function cinematicOverlayOpacity(playback) {
  const transition = playback.transition;
  if (transition <= 0) return 0;
  const segments = playback.take.segments?.length
    ? playback.take.segments
    : [{ start: 0, end: playback.take.duration }];
  const time = playback.time;
  for (const segment of segments) {
    if (time < segment.start) return 1; // noir entre deux cinématiques
    if (time <= segment.end) {
      const duration = Math.min(transition, (segment.end - segment.start) / 2);
      if (duration <= 0) return 0;
      let opacity = 0;
      if (time < segment.start + duration) {
        opacity = 1 - (time - segment.start) / duration;
      }
      if (time > segment.end - duration) {
        opacity = Math.max(opacity, (time - (segment.end - duration)) / duration);
      }
      return opacity;
    }
  }
  return 1;
}

function updateCircuitCinematic(delta) {
  const playback = circuitCinematic;
  if (!playback) return;
  if (playback.revealing) {
    if (!paused) playback.revealTime += delta;
    placeChaseCamera(delta);
    cinematicChasePosition.copy(camera.position);
    cinematicChaseTarget.copy(cameraLookAt);
    setCinematicOverlay(
      playback.transition > 0 ? 1 - playback.revealTime / playback.transition : 0
    );
    if (playback.revealTime >= playback.transition) {
      cameraHeading = playerHeading;
      const follow = camera.aspect < 1 ? CAMERA_FOLLOW_PORTRAIT : CAMERA_FOLLOW;
      cameraAngle = Math.asin(THREE.MathUtils.clamp(player.position.x * follow, -CAMERA_RADIUS, CAMERA_RADIUS) / CAMERA_RADIUS);
      stopCircuitCinematic();
    }
    return;
  }
  if (!paused) playback.time += delta;
  if (playback.time < playback.take.duration) {
    const sample = sampleCircuitCinematic(playback.take, playback.time);
    if (!sample) {
      stopCircuitCinematic();
      return;
    }
    cinematicPosition.fromArray(sample.position);
    circuitWorld.localToWorld(cinematicPosition);
    cinematicTarget.fromArray(sample.target);
    circuitWorld.localToWorld(cinematicTarget);
    camera.position.copy(cinematicPosition);
    cameraLookAt.copy(cinematicTarget);
    camera.lookAt(cameraLookAt);
    setCinematicOverlay(cinematicOverlayOpacity(playback));
    return;
  }
  // Dernière image atteinte : on rejoint la caméra de poursuite en fondu, sans coupure.
  if (!playback.fading) {
    playback.fading = true;
    playback.fade = 0;
    cinematicEndPosition.copy(camera.position);
    cinematicEndTarget.copy(cameraLookAt);
  }
  if (!paused) playback.fade += delta;
  placeChaseCamera(delta);
  cinematicChasePosition.copy(camera.position);
  cinematicChaseTarget.copy(cameraLookAt);
  const blend = THREE.MathUtils.smoothstep(playback.fade, 0, CINEMATIC_FADE_OUT);
  camera.position.lerpVectors(cinematicEndPosition, cinematicChasePosition, blend);
  cameraLookAt.lerpVectors(cinematicEndTarget, cinematicChaseTarget, blend);
  camera.lookAt(cameraLookAt);
  if (playback.fade >= CINEMATIC_FADE_OUT) {
    cameraHeading = playerHeading;
    const follow = camera.aspect < 1 ? CAMERA_FOLLOW_PORTRAIT : CAMERA_FOLLOW;
    cameraAngle = Math.asin(THREE.MathUtils.clamp(player.position.x * follow, -CAMERA_RADIUS, CAMERA_RADIUS) / CAMERA_RADIUS);
    playback.revealing = true;
    playback.revealTime = 0;
    setCinematicOverlay(1);
  }
}

function updateCamera(delta) {
  if (circuitCinematic) {
    updateCircuitCinematic(delta);
    return;
  }
  if (HELICOPTER_VIEW) {
    heliX = THREE.MathUtils.damp(heliX, player.position.x * HELI_FOLLOW, 6, delta);
    camera.position.set(heliX + heliCamera.x, heliCamera.y, heliCamera.z);
    cameraLookAt.set(heliX + heliCamera.x, heliCamera.lookY, heliCamera.lookZ);
  } else {
    placeChaseCamera(delta);
  }

  // Vue latérale dès le clic sur GO : la caméra file parallèlement à la route du point 1 au point 2.
  if (introCameraTime > 0) {
    if (!paused) introCameraTime = Math.max(0, introCameraTime - delta);
    if (introCameraTime === 0) document.body.classList.remove('intro-camera'); // caméra derrière : commandes rendues
    // Vitesse constante et lente ; on s'arrête au début du fondu de retour, à 4 s.
    const elapsed = Math.min(
      INTRO_CAMERA_DURATION - INTRO_CAMERA_FADE_OUT,
      INTRO_CAMERA_DURATION - introCameraTime
    );
    const travelZ = INTRO_CAMERA_START_Z - INTRO_CAMERA_PAN_SPEED * elapsed;
    introCameraPosition.set(INTRO_CAMERA_SIDE_X, INTRO_CAMERA_HEIGHT, travelZ);
    introCameraTarget.set(0, 0, travelZ); // regard perpendiculaire : on voit la route de profil défiler
    const blend = THREE.MathUtils.smoothstep(introCameraTime, 0, INTRO_CAMERA_FADE_OUT);
    introCameraFrom.copy(camera.position);
    introLookFrom.copy(cameraLookAt);
    camera.position.lerpVectors(introCameraFrom, introCameraPosition, blend);
    cameraLookAt.lerpVectors(introLookFrom, introCameraTarget, blend);
  }

  // Bascule vers la vue arrière (moto garée seulement)
  const back = lookingBack && !started && !gameOver && !inMenu ? 1 : 0;
  lookBackBlend = THREE.MathUtils.damp(lookBackBlend, back, LOOK_BACK_DAMPING, delta);
  if (lookBackBlend > 0.001) {
    normalCameraPosition.copy(camera.position);
    normalLookAt.copy(cameraLookAt);
    lookBackPosition.set(player.position.x * LOOK_BACK_FOLLOW, LOOK_BACK_HEIGHT, LOOK_BACK_Z);
    lookBackTarget.set(0, 0.5, LOOK_BACK_DISTANCE);
    camera.position.lerpVectors(normalCameraPosition, lookBackPosition, lookBackBlend);
    cameraLookAt.lerpVectors(normalLookAt, lookBackTarget, lookBackBlend);
  }

  // Retard dans les virages : tout le placement de la caméra pivote autour du joueur
  // Le circuit fermé repasse par le même cap après un tour : theta peut différer de 2π d'un tronçon
  // à l'autre. On place d'abord la caméra dans le même « tour » que la moto ; sans cela, l'amortissement
  // traverserait les 2π et la caméra ferait un tour complet autour du joueur en fin de virage.
  const headingTurns = Math.round((playerHeading - cameraHeading) / (Math.PI * 2));
  cameraHeading += headingTurns * Math.PI * 2;
  cameraHeading = THREE.MathUtils.damp(cameraHeading, playerHeading, CAMERA_TURN_DAMPING, delta);
  const lag = cameraHeading - playerHeading;
  camera.position.applyAxisAngle(Y_AXIS, lag);
  cameraLookAt.applyAxisAngle(Y_AXIS, lag);
  camera.lookAt(cameraLookAt);
}

// Vue d'origine : caméra derrière la moto, sur un arc centré sur le milieu de la route
function placeChaseCamera(delta) {
  // Angle sur l'arc qui amène la caméra au-dessus du couloir de la moto
  const portrait = camera.aspect < 1;
  const follow = portrait ? CAMERA_FOLLOW_PORTRAIT : CAMERA_FOLLOW;
  const targetX = THREE.MathUtils.clamp(player.position.x * follow, -CAMERA_RADIUS, CAMERA_RADIUS);
  const targetAngle = Math.asin(targetX / CAMERA_RADIUS);
  cameraAngle = THREE.MathUtils.damp(cameraAngle, targetAngle, 6, delta);
  camera.position.set(
    CAMERA_RADIUS * Math.sin(cameraAngle),
    CAMERA_HEIGHT,
    CAMERA_PIVOT_Z + CAMERA_RADIUS * Math.cos(cameraAngle)
  );
  cameraLookAt.set(portrait ? player.position.x * CAMERA_LOOK_FOLLOW_PORTRAIT : 0, CAMERA_LOOK_Y, CAMERA_PIVOT_Z);
}

// Caméra libre à la souris (développement) : mettre à true. Désactive la caméra sur l'arc.
const DEBUG_ORBIT = false;
let controls = null;
if (DEBUG_ORBIT) {
  controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 1, 0);
  controls.enableDamping = true;
  controls.update();
}

// Lumières (intensités de jour ; baissées le soir et la nuit en jeu : applySkyColor)
const HEMI_INTENSITY = 1.2;
const SUN_INTENSITY = 2;
const hemiLight = new THREE.HemisphereLight(0xffffff, 0x444444, HEMI_INTENSITY);
scene.add(hemiLight);
const sun = new THREE.DirectionalLight(0xffffff, SUN_INTENSITY);
sun.position.set(5, 10, 5);
scene.add(sun);

// Monde : la route, les bâtiments et les voitures sont posés le long du parcours (track.js), dans ce
// groupe. À chaque image, le groupe est déplacé et tourné pour amener le joueur en (0, 0, 0), face à -Z :
// le joueur et la caméra ne bougent pas, c'est la ville qui défile et pivote dans les virages.
const world = new THREE.Group();
scene.add(world);

// Deux décors dans world, un par mode : la ville infinie du mode Défis (rues créées et recyclées au fil
// du parcours) et la ville fixe du mode Livraison (réseau de deliveryMap.js, construit au premier lancement)
const challengeWorld = new THREE.Group();
const deliveryWorld = new THREE.Group();
deliveryWorld.visible = false;
world.add(challengeWorld, deliveryWorld);

const road = createRoad(challengeWorld);
const city = createCity(scene, challengeWorld);
const track = createTrack({
  add(leg) {
    road.addLeg(leg);
    city.addLeg(leg);
  },
  remove(leg) {
    road.removeLeg(leg);
    city.removeLeg(leg);
  },
});

// Circuit fermé du mode Défi (forme ovale de circuit_1.svg). La ville aléatoire reste construite pour le
// menu, mais la course utilise ce parcours et sa route statique.
const circuitWorld = new THREE.Group();
circuitWorld.visible = false;
world.add(circuitWorld);
const circuitTrack = createCircuitTrack();
const circuitRoad = createCircuitRoad(circuitWorld, circuitTrack);
const circuitMinimap = createCircuitMinimap(document.getElementById('circuit-minimap'), circuitTrack);

// Décor posé dans l'éditeur /circuits, sauvegardé via /api/circuit : château d'eau et station essence.
// Placé dans circuitWorld (comme la piste), donc il suit le déplacement fictif du monde pendant la course.
const circuitDecorGroup = new THREE.Group();
circuitWorld.add(circuitDecorGroup);
const deliveryDecorGroup = new THREE.Group();
deliveryWorld.add(deliveryDecorGroup);
const decorTemplates = new Map();
let savedCircuitDecor = null; // null = pas encore reçu ; le jeu ne doit pas attendre le serveur pour démarrer
function placeCircuitDecorIfReady() {
  if (!decorTemplates.size || !savedCircuitDecor) return;
  for (const child of [...circuitDecorGroup.children]) circuitDecorGroup.remove(child);
  for (const item of savedCircuitDecor) {
    if (item.circuit !== 'circuit_1') continue; // seul Circuit 1 a son tracé 3D pour l'instant
    const template = decorTemplates.get(item.id);
    if (template) circuitDecorGroup.add(makeDecorObject(template, item.x, item.z, item.rotation ?? 0, item.scale ?? 1));
  }
}
function placeDeliveryDecorIfReady() {
  if (!decorTemplates.size || !savedCircuitDecor) return;
  for (const child of [...deliveryDecorGroup.children]) deliveryDecorGroup.remove(child);
  for (const item of savedCircuitDecor) {
    if (item.circuit !== 'city_1') continue;
    const template = decorTemplates.get(item.id);
    if (template) deliveryDecorGroup.add(makeDecorObject(template, item.x, item.z, item.rotation ?? 0, item.scale ?? 1));
  }
}
// Chargement en arrière-plan : sur Vercel, un démarrage à froid de la fonction peut prendre plus d'une seconde.
loadCircuitDecor().then((items) => {
  savedCircuitDecor = items;
  placeCircuitDecorIfReady();
  placeDeliveryDecorIfReady();
});

// Cinématiques de départ : chargées en arrière-plan, comme le décor. Sans prise pour le circuit courant, le jeu
// garde l'introduction latérale existante.
let savedCircuitCinematics = {};
loadCircuitCinematics().then((cinematics) => {
  savedCircuitCinematics = cinematics;
});

const START_S = circuitTrack.start; // position initiale de la moto sur la grille
const FINISH_S = circuitTrack.finish; // damier, 5 m devant la moto
let playerS = START_S;
let lapStart = FINISH_S; // le tour est compté au passage du damier, pas à la position de départ
let playerHeading = 0; // direction du joueur (theta du parcours)
track.update(playerS);

// Mode Livraison : parcours dans le réseau de rues (même interface que track). Le réseau, la ville et tout ce qui
// en dépend sont propres à la carte de la ville jouée (deliveryMap.js : carte 1 ou 2) : voir useCity
let graph = buildGraph();
let network = createNetworkTrack(graph);
let builtMap = 1; // carte actuellement construite (la carte 1 au chargement)
let deliveryCity = null;
let traffic = null; // circulation (Livraison), créée quand la ville et le modèle de voiture sont prêts
let carModels = null; // véhicules car_1, car_2, car_3 (models.glb, vehicles.js), une fois chargés
let fuelCans = null; // bidons d'essence (Livraison), créés avec la ville
let deliveryPoints = null; // flèches de livraison de la mission (Livraison), créées avec la ville
let stationPoints = null; // points d'arrêt bleus devant les stations essence (Livraison)
let guide = null; // ligne de guidage vers l'objectif (premières missions de Livraison)
const GUIDE_MISSIONS = 2; // missions avec ligne de guidage : les 2 premières de chaque ville
let loaded = true; // produits chargés (false tant que le point de chargement de la mission n'est pas atteint)
// Capacité de la moto (BIKE_CAPACITY) : onBoard = produits transportés (leurs points de livraison sont affichés),
// toLoad = produits encore au point de chargement. Moto vide et produits restants : retour au chargement.
let onBoard = [];
let toLoad = [];

// Objectifs de la ligne de guidage : le point de chargement, puis les livraisons restantes
function refreshGuide() {
  if (!guide) return;
  const { pickup, deliveries } = missionData(currentMission);
  if (missionInCity(currentMission) > GUIDE_MISSIONS) guide.setObjectives([]);
  else if (!loaded) guide.setObjectives([pickup]);
  else guide.setObjectives(onBoard.filter((_, i) => deliveryPoints.isActive(i)));
}
let stationTemplate = null; // modèle StationEssence (models.glb), une fois chargé
let lampTemplate = null; // lampadaire (models.glb), gabarit des lampadaires de la ville et du circuit
let streetLights = null; // lampadaires du terre-plein des grandes routes (streetLights.js)
let circuitLights = null; // lampadaires sur les deux bords du Circuit 1 (Défi)
let stationsPlaced = false;

// Pose les bâtiments des stations dès que la ville et le modèle sont prêts (l'un ou l'autre peut arriver en
// premier : chargement du GLB / premier lancement du mode Livraison)
// Lampadaires : placés quand la ville et le modèle sont prêts tous les deux, allumés selon l'heure
function placeLampsIfReady() {
  if (streetLights || !deliveryCity || !lampTemplate) return;
  streetLights = createStreetLights(deliveryWorld, lampTemplate, deliveryCity.userData.lampSpots);
  applySkyColor(cotonouHours());
}

// Lampadaires du Défi : le Circuit 1 est statique, ils sont posés dès que le modèle est disponible.
function placeCircuitLampsIfReady() {
  if (circuitLights || !lampTemplate) return;
  circuitLights = createCircuitLamps(circuitWorld, lampTemplate, circuitTrack);
  applySkyColor(cotonouHours());
}

function placeStationsIfReady() {
  if (stationsPlaced || !deliveryCity || !stationTemplate) return;
  placeStations(deliveryWorld, stationTemplate);
  stationsPlaced = true;
}

// Parcours du mode en cours : circuitTrack (Défis) ou network (Livraison)
let activeTrack = circuitTrack;

// Couloirs de la rue où se trouve le joueur : 3 (petite rue pavée) ou 4 (grande route goudronnée)
const laneCount = () => activeTrack.legAt(playerS).lanes ?? LANE_COUNT;
// Terre-plein central de la rue (grandes routes de Livraison) : les couloirs s'écartent de median / 2 de
// chaque côté, et on ne roule que dans ceux de droite (on roule à droite, comme au Bénin)
const medianOf = () => activeTrack.legAt(playerS).median ?? 0;
// Largeur de couloir de la rue (2 m, 2,5 m sur les grandes routes de Livraison)
const laneWidthNow = () => activeTrack.legAt(playerS).laneWidth ?? LANE_WIDTH;
const laneXOf = (index, count, median = 0, width = LANE_WIDTH) => {
  const x = (index - (count - 1) / 2) * width;
  return x + (Math.sign(x) * median) / 2;
};
// Premier couloir autorisé : avec un terre-plein, seulement la moitié droite de la route
const firstLane = () => (medianOf() > 0 ? laneCount() / 2 : 0);
// Bord de la chaussée (terre-plein compris)
const roadHalfWidth = () => (laneCount() * laneWidthNow() + medianOf()) / 2;

const Y_AXIS = new THREE.Vector3(0, 1, 0);
const playerPoint = new THREE.Vector3();
const minimapPoint = new THREE.Vector3();

// Place le groupe world pour que le point du parcours où se trouve le joueur soit en 0, face à -Z
function placeWorld() {
  playerHeading = activeTrack.pose(playerS, 0, playerPoint);
  world.rotation.y = -playerHeading;
  world.position.copy(playerPoint).applyAxisAngle(Y_AXIS, -playerHeading).negate();
}
placeWorld();

// Virages : dans les TURN_WINDOW derniers mètres avant un carrefour, les flèches possibles clignotent.
// Gauche / droite (ou bas pour le demi-tour) maintenus TURN_HOLD s choisissent le virage ; un appui bref
// change de couloir, comme ailleurs. Sans choix, la moto continue tout droit et percute le mur au bout de la rue.
const TURN_WINDOW = 15;
const TURN_HOLD = 0.5; // s : durée d'appui qui confirme un virage ou un demi-tour
const TURN_CONFIRM_VIBRATION = 40; // ms : vibration quand le virage est confirmé (mobile)

// Rue dont le joueur est dans la fenêtre de virage (choix pas encore fait), sinon null
function turnWindowLeg() {
  const leg = activeTrack.pendingLeg();
  return leg && playerS >= leg.sArcStart - TURN_WINDOW ? leg : null;
}

function updateArrows() {
  const leg = gameOver || inMenu ? null : turnWindowLeg();
  const left = !!leg && leg.options.includes(-1);
  const right = !!leg && leg.options.includes(1);
  if (arrowLeft.hidden === left) arrowLeft.hidden = !left;
  if (arrowRight.hidden === right) arrowRight.hidden = !right;
  const uturn = canUturn(leg);
  if (arrowUturn.hidden === uturn) arrowUturn.hidden = !uturn;
  // L'icône back_ic est dessinée vers la gauche par défaut : on la retourne uniquement
  // lorsque le demi-tour doit partir vers la droite.
  const uturnRight = uturn && player.position.x < 0;
  if (arrowUturn.classList.contains('to-right') !== uturnRight) arrowUturn.classList.toggle('to-right', uturnRight);
  // Les flèches sont invisibles ; pendant l'appui qui confirme un virage, celle du virage se remplit de sa
  // couleur, de la queue vers la pointe (--hold : 0 → 1, plein au bout de TURN_HOLD s, quand le virage est pris)
  const holdArrow = turnHold.dir === null ? null : HOLD_ARROWS[turnHold.dir];
  for (const arrow of HOLD_ARROWS_LIST) {
    const progress = arrow === holdArrow ? Math.min(1, turnHold.time / TURN_HOLD).toFixed(3) : '0';
    if (arrow.style.getPropertyValue('--hold') !== progress) arrow.style.setProperty('--hold', progress);
  }
  const down = uturn || (!gameOver && !inMenu && canParkedUturn());
  if (downButton.hidden === down) downButton.hidden = !down;
  const look = !started && !gameOver && !inMenu;
  if (lookBackButton.hidden === look) lookBackButton.hidden = !look;
  if (!look) lookingBack = false;
}

// Distance parcourue tout droit dans le carrefour avant que l'avant de la moto touche le mur
// (traversée du carrefour + trottoir d'en face)
const WALL_HIT = 2 * ROAD_HALF_WIDTH + SIDEWALK_WIDTH - 0.85;

// Courbure du monde (démo) : coupée à l'approche des carrefours et juste après
function bendFade() {
  const leg = activeTrack.legAt(playerS);
  const toCorner = leg.sArcStart - playerS;
  const fromCorner = playerS - leg.sStart;
  return (
    THREE.MathUtils.clamp((toCorner - 50) / 40, 0, 1) *
    THREE.MathUtils.clamp(fromCorner / 30, 0, 1)
  );
}

// Joueur : groupe déplacé de couloir en couloir, la moto est ajoutée dedans une fois chargée
const player = new THREE.Group();
player.position.set(laneX(1), 0, 0);
scene.add(player);

// Phare de la moto, allumé de HEADLIGHT_ON (20 h) à HEADLIGHT_OFF (6 h), heure de Cotonou : cône de lumière vers
// l'avant (-Z), dans le groupe du joueur (suit les changements de couloir et l'inclinaison). Toujours présent,
// intensité 0 le jour : allumer ou éteindre une lumière ne recompile pas les matériaux.
const HEADLIGHT_INTENSITY = 20; // réduit de 40 à 20 (octobre 2026, demande de l'utilisateur)
const HEADLIGHT_ON = 20;
const HEADLIGHT_OFF = 6;
// Lampadaires de la ville allumés de LAMP_ON (19 h) à LAMP_OFF (6 h)
const LAMP_ON = 19;
const LAMP_OFF = 6;
const headlight = new THREE.SpotLight(0xfff2d0, 0, 45, 0.42, 0.5, 1);
headlight.position.set(0, 1.1, -0.9);
headlight.target.position.set(0, 0, -18);
player.add(headlight, headlight.target);

// Feux de la moto : pièces « bike_N_front_light » et « …back_light » du GLB, qui émettent leur propre lumière
// (emissive). Phare avant allumé la nuit ; feu arrière faible la nuit et vif pendant les freinages (feu stop :
// frein maintenu, arrêt à un point de livraison, panne d'essence), de jour comme de nuit.
const BIKE_HEADLIGHT_GLOW = 1.6;
const BIKE_TAIL_NIGHT = 0.5;
const BIKE_TAIL_BRAKE = 2;
// Un jeu de matériaux par texture de moto (bikeTXT.jpg et all_moto_txt.jpg), créés au chargement du GLB.
let bikeHeadlightMaterials = [];
let bikeTaillightMaterials = [];
let lightsAtNight = false;
let brakeLightOn = false;

const BIKE_TAIL_BRAKE_TINT = new THREE.Color(0xff3020); // le jour, la pièce claire est aussi teintée en rouge
const WHITE = new THREE.Color(0xffffff);

function updateBikeLights() {
  for (const material of bikeHeadlightMaterials) {
    material.emissiveIntensity = lightsAtNight ? BIKE_HEADLIGHT_GLOW : 0;
  }
  for (const material of bikeTaillightMaterials) {
    material.emissiveIntensity = brakeLightOn ? BIKE_TAIL_BRAKE : lightsAtNight ? BIKE_TAIL_NIGHT : 0;
    material.color.copy(brakeLightOn ? BIKE_TAIL_BRAKE_TINT : WHITE);
  }
}

function setBrakeLight(on) {
  if (on === brakeLightOn) return;
  brakeLightOn = on;
  updateBikeLights();
}

const wheels = []; // roues de la moto en cours

// Fumée : sort du bout du pot (repère de la moto : à droite, à l'arrière)
const smoke = createSmoke(scene);
const exhaustWorld = new THREE.Vector3();

// Atlas bikeTXT (Baraj, voitures, décor), charactertxt (new_character) et all_moto_txt (moto_1, moto_2, moto_3, tricycle_1).
// Filtrage lissé pour le visage ; les UV des couleurs visent le centre des cases, donc pas de fondu.
const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
atlas.anisotropy = maxAnisotropy;
motoAtlas.anisotropy = maxAnisotropy;
const atlasMaterial = applyWorldBend(
  new THREE.MeshStandardMaterial({ map: atlas, roughness: 0.65, metalness: 0 })
);
// Bâtiments du circuit : UV sur all_moto_txt, même déformation que la ville pendant la course.
const motoDecorMaterial = applyWorldBend(
  new THREE.MeshStandardMaterial({ map: motoAtlas, roughness: 0.65, metalness: 0 })
);
const toonAtlasMaterial = toToon(new THREE.MeshStandardMaterial({ map: atlas })); // Baraj
const toonMotoMaterial = toToon(new THREE.MeshStandardMaterial({ map: motoAtlas })); // moto_1/2/3, tricycle_1
const toonCharacterMaterial = toToon(new THREE.MeshStandardMaterial({ map: characterAtlas })); // new_character
// Matériaux de feux, un par atlas : le phare et le feu arrière gardent la texture de leur modèle.
const bikeHeadlightMaterial = toToon(new THREE.MeshStandardMaterial({ map: atlas, emissive: 0xfff2d0 }));
const bikeTaillightMaterial = toToon(new THREE.MeshStandardMaterial({ map: atlas, emissive: 0xff2a1a }));
const motoHeadlightMaterial = toToon(new THREE.MeshStandardMaterial({ map: motoAtlas, emissive: 0xfff2d0 }));
const motoTaillightMaterial = toToon(new THREE.MeshStandardMaterial({ map: motoAtlas, emissive: 0xff2a1a }));
bikeHeadlightMaterials = [bikeHeadlightMaterial, motoHeadlightMaterial];
bikeTaillightMaterials = [bikeTaillightMaterial, motoTaillightMaterial];

// Motos jouables : la clé reste l'identifiant sauvegardé, `models` liste les nœuds racine du GLB à regrouper.
// Toutes les motos issues de Blender utilisent all_moto_txt.jpg ; Baraj garde bikeTXT.jpg.
const motoMaterials = {
  bodyMaterial: toonMotoMaterial,
  headlightMaterial: motoHeadlightMaterial,
  taillightMaterial: motoTaillightMaterial,
};
// `new_character` n'a pas la même origine que l'ancien `Character_Rig` : dans Blender sa racine est
// 0,904 m au-dessus de moto_1 et centrée dessus, contre (0, 0.03, 0.355) pour l'ancien pilote.
// Ce décalage conserve les réglages de position propres à chaque moto.
const RIDER_ROOT_OFFSET = new THREE.Vector3(0, 0.874, -0.35);
const BIKES = {
  bike_2: {
    // Baraj (ancienne moto « Moto »)
    models: ['bike_2'],
    wheels: ['bike_2_Wheel_Front', 'bike_2_Wheel_Rear'],
    wheelRadius: 0.31,
    spinSign: -1,
    rotationY: 0,
    exhaust: new THREE.Vector3(0.17, 0.3, 0.95),
    riderPosition: new THREE.Vector3(0, 0.133, 0.355),
    ride: 'Ride_moto_1',
    bodyMaterial: toonAtlasMaterial,
    headlightMaterial: bikeHeadlightMaterial,
    taillightMaterial: bikeTaillightMaterial,
  },
  bike_1: {
    // Rave 110 : Empty plain axes `moto_1` et ses enfants
    models: ['moto_1'],
    wheels: ['moto_1_wheel_1', 'moto_1_wheel_2'], // wheel_1 = avant, wheel_2 = arrière
    wheelRadius: 0.315, // diamètre Blender 0,629 m
    spinSign: -1,
    wheelAxis: 'y', // axes des roues redressés par une rotation -90° autour de Z dans le GLB
    rotationY: 0, // avant vers -Z, comme bike_2
    exhaust: new THREE.Vector3(0.22, 0.3, 0.95),
    riderPosition: new THREE.Vector3(0, 0.03, 0.355),
    ride: 'Ride_moto_1', // pose assise exportée pour new_character
    ...motoMaterials,
  },
  moto_2: {
    models: ['moto_2'],
    wheels: ['moto_2_wheel_1', 'moto_2_wheel_2'],
    wheelRadius: 0.315,
    spinSign: -1,
    wheelAxis: 'y',
    rotationY: 0,
    exhaust: new THREE.Vector3(0.22, 0.3, 0.95),
    riderPosition: new THREE.Vector3(0, 0.03, 0.355),
    ride: 'Ride_moto_1',
    ...motoMaterials,
  },
  moto_3: {
    models: ['moto_3'],
    wheels: ['moto_3_wheel_1', 'moto_3_wheel_2'],
    wheelRadius: 0.355, // rayon des roues du GLB (front 0,351 m / rear 0,367 m)
    spinSign: -1,
    wheelAxis: 'y',
    rotationY: 0,
    exhaust: new THREE.Vector3(0.22, 0.35, 0.9),
    riderPosition: new THREE.Vector3(0, 0.02, 0.35),
    ride: 'Ride_moto_3', // pose assise dédiée exportée pour new_character sur moto_3
    ...motoMaterials,
  },
  tricycle_1: {
    // Nouveau GLB : les roues et la direction sont des enfants de `tricycle_1`.
    models: ['tricycle_1'],
    wheels: ['tricycle_1_Wheel_Front', 'tricycle_1_Wheel_Rear'],
    wheelRadius: 0.285,
    spinSign: 1, // la racine du tricycle est tournée de 180° dans le GLB
    wheelAxis: 'x',
    rotationY: 0,
    exhaust: new THREE.Vector3(0.25, 0.35, 0.85),
    riderPosition: new THREE.Vector3(0, 0.12, 0.2),
    ride: 'Ride_moto_1',
    ...motoMaterials,
  },
};
const DEFAULT_BIKE = 'bike_1';
// En Défi, toutes les motos ont une vitesse normale de 80 km/h et un turbo à 140 km/h.
// En Livraison, seule bike_1 gardait historiquement un cadran 80 km/h.
function speedometerLimitFor(mode, name) {
  return mode === 'challenge' ? 140 : name === 'bike_1' ? 80 : 60;
}
// Écran « Moto » du menu : nom affiché et description de chaque moto
const BIKE_CARDS = [
  { name: 'bike_1', label: 'Rave 110', desc: 'Petite moto rouge, maniable en ville.' },
  { name: 'bike_2', label: 'Baraj', desc: 'La première moto du jeu.' },
  { name: 'moto_2', label: 'Moto 2', desc: 'Une autre moto de la collection.' },
  { name: 'moto_3', label: 'Moto 3', desc: 'Une moto plus imposante.' },
  { name: 'tricycle_1', label: 'Tricycle 1', desc: 'Un tricycle pour varier les balades.' },
];
let bikeName = savedBike(Object.keys(BIKES)) ?? DEFAULT_BIKE;
let bike = BIKES[bikeName];
let selectBike = null; // défini une fois le modèle chargé

new GLTFLoader().load(
  `${import.meta.env.BASE_URL}models.glb`,
  (gltf) => {
    const moto = gltf.scene;

    // Véhicules (car_1, car_2, car_3) : retirés de la scène du joueur, ils servent de gabarits aux voitures des
    // deux modes (texture : atlas bikeTXT)
    const vehicles = extractVehicles(moto, atlasMaterial);

    // Station essence : retirée de la scène du joueur, elle sert de gabarit aux stations de la ville
    // (texture : atlas bikeTXT) et au décor du circuit Défi.
    const station = moto.getObjectByName('StationEssence');
    if (station) {
      station.removeFromParent();
      station.position.set(0, 0, 0); // placée à l'écart dans Blender
      station.traverse((child) => {
        if (child.isMesh) child.material = atlasMaterial;
      });
      stationTemplate = station;
      placeStationsIfReady();
    }

    // Décor du circuit Défi, édité dans /circuits : gabarits issus du GLB, retirés du joueur.
    const decorMaterialsForGame = decorMaterials(atlas, motoAtlas);
    decorMaterialsForGame.atlas = atlasMaterial; // même matériau que la ville (avec world bend)
    decorMaterialsForGame.moto = motoDecorMaterial; // all_moto_txt, avec world bend
    for (const entry of DECOR_ITEMS) {
      const source = entry.node === 'StationEssence' ? station?.clone(true) : moto.getObjectByName(entry.node);
      if (!source) continue;
      decorTemplates.set(entry.id, prepareDecorTemplate(source, entry.style, decorMaterialsForGame));
    }
    placeCircuitDecorIfReady();
    placeDeliveryDecorIfReady();
    // Lampadaire : retiré de la scène du joueur, gardé comme gabarit des lampadaires de la ville (streetLights.js)
    lampTemplate = moto.getObjectByName('lampadaire') ?? null;
    if (lampTemplate) {
      lampTemplate.removeFromParent();
      lampTemplate.position.set(0, 0, 0);
      placeLampsIfReady();
      placeCircuitLampsIfReady();
    }
    // models.glb contient tous les modèles du projet (décor, voitures…), placés côte à côte dans Blender.
    // Seules les motos jouables et le pilote doivent suivre le joueur : on retire tous les autres nœuds racine.
    const PLAYER_MODELS = new Set(['new_character']);
    for (const config of Object.values(BIKES)) {
      for (const name of config.models) PLAYER_MODELS.add(name);
    }
    for (const child of [...moto.children]) {
      if (!PLAYER_MODELS.has(child.name)) moto.remove(child);
    }

    // Chaque moto est regroupée dans un Group (utile si un modèle a plusieurs racines dans le GLB).
    // Les positions Blender sont annulées ; l'orientation propre au modèle est conservée dans chaque racine.
    const bikeGroups = new Map();
    for (const [key, config] of Object.entries(BIKES)) {
      const group = new THREE.Group();
      group.name = `BIKE_${key}`;
      group.rotation.y = config.rotationY;
      for (const name of config.models) {
        const object = moto.getObjectByName(name);
        if (!object) continue;
        object.removeFromParent();
        object.position.set(0, 0, 0); // placées côte à côte dans Blender
        group.add(object);
      }
      moto.add(group);
      bikeGroups.set(key, group);
    }

    const rider = moto.getObjectByName('new_character');
    const riderMeshes = new Set();
    rider?.traverse((child) => { if (child.isMesh) riderMeshes.add(child); });
    const mixer = new THREE.AnimationMixer(moto);

    // Affiche une moto, cache les autres, et assied le pilote avec la pose propre à cette moto
    selectBike = (name) => {
      bikeName = name;
      bike = BIKES[name];
      for (const [key, group] of bikeGroups) group.visible = key === name;
      wheels.length = 0;
      for (const wheelName of bike.wheels) wheels.push(moto.getObjectByName(wheelName));

      rider?.position.copy(bike.riderPosition).add(RIDER_ROOT_OFFSET);
      mixer.stopAllAction();
      const ride = THREE.AnimationClip.findByName(gltf.animations, bike.ride);
      if (ride) {
        mixer.clipAction(ride).play();
        mixer.update(0); // pose figée : inutile de mettre à jour à chaque frame
      }
      setSpeedometerLimit(speedometerLimitFor(gameMode, name));
      updateStopButton();
    };

    // Pièces des motos en style cartoon (aplats + contour noir, voir toon.js) ; pilote en aplats sans contour.
    // Les maillages sont listés d'abord : addOutline ajoute des enfants pendant le parcours.
    // bikeTXT.jpg pour Baraj, all_moto_txt.jpg pour moto_1, moto_2, moto_3 et tricycle_1.
    updateBikeLights();
    const bikeMeshConfig = new Map();
    for (const [key, config] of Object.entries(BIKES)) {
      bikeGroups.get(key)?.traverse((child) => {
        if (child.isMesh) bikeMeshConfig.set(child, config);
      });
    }
    const meshes = [];
    moto.traverse((child) => {
      if (child.isMesh) meshes.push(child);
    });
    for (const child of meshes) {
      const config = bikeMeshConfig.get(child);
      if (config) {
        if (/front_light|front_fire/i.test(child.name)) child.material = config.headlightMaterial;
        else if (/back_light|back_fire/i.test(child.name)) child.material = config.taillightMaterial;
        else child.material = config.bodyMaterial;
        addOutline(child);
      } else if (riderMeshes.has(child)) {
        child.material = toonCharacterMaterial; // new_character : charactertxt.jpg
      } else {
        child.material = atlasMaterial;
      }
    }

    player.add(moto);
    selectBike(bikeName);
    // Copies des motos pour l'aperçu de l'écran « Moto »
    for (const [key, config] of Object.entries(BIKES)) {
      const group = bikeGroups.get(key);
      if (group) garage.addModel(key, group, config.rotationY);
    }

    // Les voitures du GLB servent uniquement au trafic du mode Livraison : aucun véhicule sur le circuit Défi.
    carModels = vehicles;
    modelsReady = true;
    hideLoaderWhenReady();
  },
  glbLoading,
  (error) => {
    console.error('Impossible de charger models.glb', error);
    hideLoadingScreen(); // le menu s'affiche quand même
  }
);

// Écran de chargement retiré quand tout est prêt : modèles, textures (atlas…), police du menu ; les shaders sont
// compilés avant le fondu (sinon la première image du menu se fige un instant)
let modelsReady = false;
let texturesReady = false;
THREE.DefaultLoadingManager.onLoad = () => {
  texturesReady = true;
  hideLoaderWhenReady();
};
async function hideLoaderWhenReady() {
  if (!modelsReady || !texturesReady) return;
  await document.fonts.ready;
  await renderer.compileAsync(scene, camera).catch(() => {});
  requestAnimationFrame(() => requestAnimationFrame(hideLoadingScreen)); // après deux images dessinées
}

// Pause : le jeu se fige et le panneau Pause (Reprendre / Menu principal) remplace le bouton Pause
let paused = false;

function setPaused(value, showPanel = true) {
  paused = value;
  if (paused) stopEngineAudio();
  else if (started && !gameOver && !inMenu) startEngineAudio();
  // Livraison : la distance parcourue n'est plus dans le HUD (remplacée par l'argent), elle est ici
  pauseDistance.textContent = `Distance parcourue : ${Math.floor(distance)} m`;
  pausePanel.hidden = !paused || !showPanel;
  pauseButton.hidden = paused;
  if (paused && showPanel) resumeButton.focus();
  else resumeButton.blur();
}

function togglePause() {
  if (gameOver || inMenu) return;
  setPaused(!paused);
}

// Game over et nouvelle partie
let gameOver = false;

function endGame(reason = '') {
  stopEngineAudio();
  gameOver = true;
  const finished = reason === 'Circuit terminé !';
  gameOverTitle.textContent = finished ? 'Course terminée' : 'Game Over';
  gameOverReason.textContent = reason;
  gameOverReason.hidden = !reason;
  finalDistance.textContent = `${Math.floor(distance)} m`;
  gameOverPanel.hidden = false;
  updateArrows();
  restartButton.focus();
}

function restart() {
  hideInfoPopup();
  setLeftStartPrompt(false);
  clearTimeout(startInfoTimer);
  clearInterval(dialogueTypingTimer);
  dialogueTyping = false;
  dialogueActive = false;
  dialogueEndsMission = false;
  dialogueCompletion = null;
  dialogueIndex = 0;
  dialogueBox.hidden = true;
  document.body.classList.remove('dialogue-active');
  stopCircuitCinematic();
  introCameraTime = 0;
  document.body.classList.remove('intro-camera');
  stopEngineAudio(true);
  setBrakeLight(false);
  distance = 0;
  gameTime = 0;
  resetRoadWave();
  displayedDistance = -1;
  player.rotation.set(0, 0, 0);
  playerS = START_S;
  lapStart = FINISH_S;
  activeTrack.reset(playerS);
  // Départ à l'arrêt sur le trottoir de droite : « couloir » d'indice laneCount() (juste après le dernier)
  currentLeg = activeTrack.legAt(playerS);
  started = false;
  parkedSide = 1;
  turnHold.dir = null;
  deliveryState = null;
  unloadingPanel.hidden = true;
  missionPanel.hidden = true;
  currentLane = laneCount();
  laneChange.from = laneChange.to = sidewalkX();
  laneChange.t = 1;
  player.position.x = laneChange.to;
  player.position.y = SIDEWALK_HEIGHT;
  showStartHint(1, 'partir');
  placeWorld();
  cameraHeading = playerHeading;
  speed = 0;
  throttle = 0;
  gasHeld = false;
  raceTime = 0; // chrono du Défi remis à zéro avant chaque départ
  if (gameMode === 'challenge') updateChronometer();
  speedLimit = SPEED; // vitesse normale de 80 km/h au départ de chaque course
  releaseStop();
  setFuel(FUEL_MAX);
  if (gameMode === 'delivery') {
    activeTrack.pose(playerS, player.position.x, minimapPoint);
    fuelCans.reset(minimapPoint.x, minimapPoint.z);
    const { deliveries, pickup, timeLimit } = missionData(currentMission);
    loaded = !pickup;
    if (pickup) {
      // Il faut d'abord charger les produits : seul le point de chargement est affiché
      toLoad = deliveries.slice();
      onBoard = [];
      deliveryPoints.reset([pickup], 'pickup');
      setCargo(0);
    } else {
      // Produits déjà chargés au départ (réglage de la mission dans l'admin) : tous à bord, même au-delà de
      // BIKE_CAPACITY ; les points de livraison sont affichés tout de suite
      onBoard = deliveries.slice();
      toLoad = [];
      deliveryPoints.reset(onBoard);
      setCargo(onBoard.length);
    }
    setTimeLeft(timeLimit ?? null);
    timerStarted = false;
    stationPoints.reset(STATIONS, 'fuel');
    if (!traffic && carModels) traffic = createTraffic(deliveryWorld, carModels, graph);
    traffic?.reset(minimapPoint.x, minimapPoint.z);
    refreshGuide();
    ignoredStation = -1;
  }
  updateArrows();
  gameOverPanel.hidden = true;
  gameOver = false;
  restartButton.blur();
}

restartButton.addEventListener('click', () => {
  restart();
  playCircuitCinematicIfAny();
});

// Menu principal : affiché au lancement, depuis l'écran Game Over et depuis le panneau Pause. La scène reste figée derrière.
// Modes : 'challenge' (Défis : roule sans fin) ; 'delivery' (Livraison : réseau de rues fixe).
let inMenu = true;
let gameMode = null;

// Choisit la carte de la ville jouée. Si ce n'est pas celle déjà construite : nouvelle carte (deliveryMap.js),
// nouveau réseau, mini-carte redessinée, et tout le décor de la Livraison (ville, bidons, flèches, stations,
// lampadaires, circulation) est supprimé : il sera reconstruit par buildDeliveryCity
function useCity(city) {
  const number = cityMapNumber(city);
  if (number === builtMap) return;
  builtMap = number;
  setDeliveryMap(number);
  graph = buildGraph();
  network = createNetworkTrack(graph);
  minimap.rebuild();
  deliveryCity?.traverse((object) => {
    object.geometry?.dispose();
    object.material?.dispose?.();
  });
  deliveryWorld.clear();
  deliveryWorld.add(deliveryDecorGroup);
  deliveryCity = fuelCans = deliveryPoints = stationPoints = guide = streetLights = traffic = null;
  stationsPlaced = false;
}

// Ville fixe du mode Livraison, construite une seule fois par carte (au lancement : elle sert aussi de fond au menu)
function buildDeliveryCity() {
  if (deliveryCity) return;
  // La ville 1 est éditée depuis l'admin : les bâtiments générés automatiquement
  // ne doivent pas remplacer la scène préparée dans la carte 3D.
  deliveryCity = createDeliveryCity(deliveryWorld, graph, { buildings: builtMap !== 1 });
  placeDeliveryDecorIfReady();
  fuelCans = createFuelCans(deliveryWorld, graph);
  deliveryPoints = createDeliveryPoints(deliveryWorld);
  stationPoints = createDeliveryPoints(deliveryWorld);
  guide = createGuide(deliveryWorld);
  placeStationsIfReady();
  placeLampsIfReady();
}

// Fond du menu : survol de la ville de Livraison, comme depuis un hélicoptère. La caméra tourne lentement sur une
// ellipse autour du centre de la carte, en regardant le sol devant elle ; la circulation roule en dessous.
// Moto, flèches de livraison et ligne de guidage sont cachées ; le brouillard est repoussé pour voir loin.
const MENU_FLY_RADIUS_X = 150; // m : demi-axes de l'ellipse pour une carte de 640 × 520 m (proportionnels aux autres cartes)
const MENU_FLY_RADIUS_Z = 110;
const MENU_FLY_SPEED = 7; // m/s
const MENU_FLY_HEIGHT = 60; // m (au-dessus des toits)
const MENU_LOOK_AHEAD = 70; // m : point regardé, au sol, devant la caméra
const MENU_FOG_NEAR = 90;
const MENU_FOG_FAR = 190; // < camera.far (200)
const MENU_SIDE_LANDSCAPE = 0.32; // part libre de l'écran (style.css : colonne .menu-side, rangée en portrait)
const MENU_SIDE_PORTRAIT = 0.34;
let menuFlyAngle = Math.random() * Math.PI * 2;
const ground = scene.getObjectByName('ground'); // sol uni (city.js)
const menuFocus = new THREE.Vector3(); // point regardé (repère de la carte : x, z)

function showMenuScene() {
  buildDeliveryCity();
  challengeWorld.visible = false;
  circuitWorld.visible = false;
  deliveryWorld.visible = true;
  player.visible = false;
  deliveryPoints.reset([]);
  stationPoints.reset([], 'fuel');
  guide.setObjectives([]);
  bendUniforms.uBend.value = 0;
  scene.fog.near = MENU_FOG_NEAR;
  scene.fog.far = MENU_FOG_FAR;
  applySkyColor(cotonouHours()); // ciel, brouillard et lumière selon l'heure de Cotonou, comme en jeu
  world.position.set(0, 0, 0); // la carte est posée telle quelle : la caméra vole dans son repère
  world.rotation.set(0, 0, 0);
  placeMenuCamera(0);
  traffic?.reset(menuFocus.x, menuFocus.z);
}

function placeMenuCamera(delta) {
  const rx = MENU_FLY_RADIUS_X * (MAP_WIDTH / 640);
  const rz = MENU_FLY_RADIUS_Z * (MAP_HEIGHT / 520);
  // Vitesse constante sur l'ellipse : l'angle avance de (distance / longueur de la tangente)
  let tx = -rx * Math.sin(menuFlyAngle);
  let tz = rz * Math.cos(menuFlyAngle);
  menuFlyAngle += (MENU_FLY_SPEED * delta) / Math.hypot(tx, tz);
  tx = -rx * Math.sin(menuFlyAngle);
  tz = rz * Math.cos(menuFlyAngle);
  const length = Math.hypot(tx, tz);
  const x = MAP_WIDTH / 2 + rx * Math.cos(menuFlyAngle);
  const z = MAP_HEIGHT / 2 + rz * Math.sin(menuFlyAngle);
  camera.position.set(x, MENU_FLY_HEIGHT, z);
  ground?.position.set(x, -0.03, z); // le sol uni suit la caméra (600 m de côté)
  menuFocus.set(x + (tx / length) * MENU_LOOK_AHEAD, 0, z + (tz / length) * MENU_LOOK_AHEAD);
  camera.lookAt(menuFocus);
  // Le panneau du menu couvre la droite (ordinateur : 68 %) ou le bas (téléphone : 66 %) : le centre de la vue
  // (point regardé) est décalé au milieu de la partie libre de l'écran
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (camera.aspect <= 1) camera.setViewOffset(w, h, 0, (0.5 - MENU_SIDE_PORTRAIT / 2) * h, w, h);
  else camera.setViewOffset(w, h, (0.5 - MENU_SIDE_LANDSCAPE / 2) * w, 0, w, h);
}

// Lance toutes les cinématiques enregistrées pour le circuit choisi, dans leur ordre d'affichage.
function playCircuitCinematicIfAny() {
  if (gameMode !== 'challenge') return false;
  const take = circuitCinematicTake(savedCircuitCinematics, selectedCircuit.id);
  if (!take) return false;
  startCircuitCinematic(take);
  return true;
}

function startGame(mode) {
  stopMenuMusic();
  document.body.classList.remove('intro-camera');
  gameMode = mode;
  setSpeedometerLimit(speedometerLimitFor(mode, bikeName));
  const delivery = mode === 'delivery';
  if (delivery) {
    useCity(missionCity(currentMission)); // la carte de la ville de la mission
    buildDeliveryCity();
  }
  player.visible = true; // cachée pendant le survol du menu
  camera.clearViewOffset();
  ground?.position.set(0, -0.03, 0); // de retour sous la moto
  // Le brouillard reste en Livraison ; en Défi la piste est visible sans brume.
  scene.fog.near = delivery ? FOG_NEAR : NO_FOG_NEAR;
  scene.fog.far = delivery ? FOG_FAR : NO_FOG_FAR;
  applySkyColor(cotonouHours()); // ciel et brouillard selon l'heure de Cotonou
  activeTrack = delivery ? network : circuitTrack;
  challengeWorld.visible = false; // ville aléatoire : plus utilisée en course
  circuitWorld.visible = !delivery;
  deliveryWorld.visible = delivery;
  document.body.classList.toggle('delivery', delivery); // affiche la mini-carte du quartier
  document.body.classList.toggle('challenge', !delivery); // affiche la carte du circuit en pause
  bendUniforms.uBend.value = 0; // rues droites en Livraison ; le circuit tourne déjà dans sa géométrie
  restart();
  inMenu = false;
  if (mode === 'challenge') {
    updateChronometer(); // le bandeau du haut affiche le chrono, plus l'heure
    // En Défi, la caméra reste directement en vue de poursuite au démarrage.
    // La première cinématique enregistrée est jouée avant le départ.
    playCircuitCinematicIfAny();
  }
  document.body.classList.remove('in-menu', 'in-missions', 'in-circuits');
  updateStopButton(); // TURBO en Défi (toutes motos), STOP sinon
  if (delivery) startDeliveryDialogue();
}

function finalizeFinishedMission() {
  gameOver = true;
  guide?.setObjectives([]); // plus d'objectif : la ligne disparaît
  completeMission(currentMission);
  const { deliveries, reward } = missionData(currentMission);
  const total = deliveries.length;
  missionSummary.textContent = `${total} produits livrés en ${Math.floor(distance)} m : +${formatFric(total * reward)} Fric.`;
  if (currentMission === 6) {
    unlockCourse();
    updateCourseAccess();
  }
  missionPanel.hidden = false;
  startHint.hidden = true;
  updateArrows();
  document.getElementById('complete-missions').focus();
}

// Tous les produits livrés : la mission est validée immédiatement ou après sa scène de fin.
function finishMission() {
  gameOver = true; // fige la partie pendant l'éventuel dialogue de fin
  guide?.setObjectives([]);
  const hasEndDialogue = Boolean(DELIVERY_DIALOGUES[currentMission]?.end);
  if (hasEndDialogue) {
    missionPanel.hidden = true;
    startHint.hidden = true;
    updateArrows();
    startDeliveryEndDialogue(finalizeFinishedMission);
  } else {
    finalizeFinishedMission();
  }
}

function activateJuniorObjective() {
  const objective = missionData(currentMission).objective;
  if (currentMission !== 6 || !objective || !deliveryPoints) return;
  deliveryPoints.reset([objective], 'junior');
  guide?.setObjectives([]);
  showStartHint(parkedSide, 'rejoindre Junior');
  showNotice('Rejoins Junior à l’autre bout de la ville.');
}

function completeMissionAfterDialogue() {
  finalizeFinishedMission();
}

document.getElementById('complete-missions').addEventListener('click', () => {
  showMenu();
  showMissions();
});
document.getElementById('complete-menu').addEventListener('click', showMenu);

function showMenu() {
  restart(); // repart d'une scène propre derrière le menu
  setPaused(false);
  inMenu = true;
  updateClock(); // réaffiche l'heure de Cotonou à la place du chrono du Défi
  playMenuMusic();
  showMenuScene();
  document.body.classList.add('in-menu');
  document.body.classList.remove('in-missions', 'in-circuits');
  challengeButton.focus();
}

// Écran Paramètres : le choix de musique et le volume sont conservés sur cet appareil.
const musicToggle = document.getElementById('music-toggle');
function updateMusicToggle() {
  musicToggle.setAttribute('aria-checked', String(musicEnabled));
  musicToggle.querySelector('.toggle-label').textContent = musicEnabled ? 'Activée' : 'Désactivée';
}
updateMusicToggle();

document.getElementById('open-settings').addEventListener('click', () => {
  document.body.classList.add('in-settings');
  musicToggle.focus();
});
document.getElementById('settings-back').addEventListener('click', () => {
  document.body.classList.remove('in-settings');
  challengeButton.focus();
});
musicToggle.addEventListener('click', () => {
  musicEnabled = !musicEnabled;
  try {
    localStorage.setItem(MUSIC_SETTING_KEY, String(musicEnabled));
  } catch {
    // Le réglage reste valable pour cette session si le stockage est indisponible.
  }
  updateMusicToggle();
  if (musicEnabled) playMenuMusic();
  else {
    resumeMenuMusicOnFocus = false;
    menuMusic.pause();
    menuMusic.currentTime = 0;
  }
});

// Volume général : le curseur s'applique immédiatement à toutes les pistes et reste sur cet appareil.
const volumeSlider = document.getElementById('volume-slider');
const volumeValue = document.getElementById('volume-value');
function updateVolumeSetting() {
  const percent = Math.round(masterVolume * 100);
  volumeSlider.value = String(percent);
  volumeValue.textContent = `${percent} %`;
  applyMasterVolume();
}
updateVolumeSetting();
volumeSlider.addEventListener('input', () => {
  masterVolume = Math.min(1, Math.max(0, Number(volumeSlider.value) / 100));
  try {
    localStorage.setItem(VOLUME_SETTING_KEY, String(Math.round(masterVolume * 100)));
  } catch {
    // Le réglage reste valable pour cette session si le stockage est indisponible.
  }
  updateVolumeSetting();
});

// Écran des missions (Livraison) : une case par mission, seules les missions débloquées sont jouables.
// Un clic choisit la mission (description à gauche) ; le bouton Démarrer lance la mission narrative sélectionnée.
const missionGrid = document.querySelector('#missions .grid');
const missionTitle = document.getElementById('mission-title');
const missionDescription = document.getElementById('mission-description');
const missionStart = document.getElementById('mission-start');
const dialogueBox = document.getElementById('dialogue-box');
const dialogueSkip = document.getElementById('dialogue-skip');
const dialogueName = document.getElementById('dialogue-name');
const dialoguePortrait = document.getElementById('dialogue-portrait');
const dialogueText = document.getElementById('dialogue-text');
const LOCK_ICON = `<svg class="lock" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10V7a5 5 0 0 1 10 0v3"
  fill="none" stroke="#1b1b1b" stroke-width="2.5"/><rect x="4" y="10" width="16" height="12" rx="2" fill="#1b1b1b"/></svg>`;
let currentMission = 1;
let selectedMission = null; // mission choisie dans l'écran Livraison ; Démarrer la lance
let dialogueActive = false;
let dialogueIndex = 0;
let dialogueTyping = false;
let dialogueTypingTimer = 0;
let activeDialogue = null;
let dialogueEndsMission = false;
let dialogueCompletion = null;
const DELIVERY_DIALOGUES = {
  1: {
    name: 'Mr ADJOVI',
    portrait: '/adjovi_mini.webp',
    lines: [
      "Alors, c'est toi le petit dont Koffi m'a parlé ?",
      'On va voir ce que tu vaux.',
      "Commence déjà par me livrer ce colis à l'autre bout de la rue.",
      "Le client t'attend. Ne traîne pas !",
    ],
  },
  2: {
    start: {
      name: 'Mr ADJOVI',
      portrait: '/adjovi_mini.webp',
      lines: [
        "Le client vient de m'appeler. Il a bien reçu son colis.",
        "C'est bien pour un début, voici deux autres livraisons pour toi.",
        "Dépêche-toi et ne te trompe pas d'adresse.",
      ],
    },
  },
  3: {
    end: {
      name: 'Junior',
      portrait: '/junior_mini.webp',
      lines: [
        'Super, mon colis !',
        'Mais attendez une minute...',
        "J'ai l'impression de vous connaître.",
        'Vous connaissez le quartier de Sègbèya ?',
        "Moi aussi, j'ai passé mon enfance là-bas.",
        "C'est juste que votre tête me rappelle des souvenirs.",
        "Dossou, c'est toi, Dossou ?",
        "Oui, c'est bien toi ! Moi, c'est Junior. On était voisins.",
        'Waouh, quelle surprise ! Cotonou est vraiment petit.',
        "Je crois que ça doit faire dix ans qu'on a quitté le quartier. Bref, tu deviens quoi dans ce pays ?",
        "OK, je vois. Tu fais des livraisons pour te dépanner... Ce n'est pas mal.",
        'Moi, je suis dans les business.',
        "Actuellement, je suis sur des plans juteux.",
        "Ton job est super, mais crois-moi, tu n'iras nulle part avec ça.",
        'Rejoins-moi pour te faire du VRAI CASH !',
        "Quoi ? T'es pas intéressé ?",
        'Tu es sûr de toi ?',
        "Tu crois vraiment t'en sortir avec ton boulot de livreur ?",
        'MDR, bonne chance alors.',
        "Mais si tu changes d'avis, n'hésite pas à me faire signe.",
      ],
    },
  },
  4: {
    start: {
      name: 'Mr ADJOVI',
      portrait: '/adjovi_mini.webp',
      lines: [
        "Tu commences à maîtriser le boulot, c'est bien.",
        "Tu n'as plus besoin que je te dise quoi faire.",
        "Désormais, tu iras directement chercher les colis à livrer dans mes boutiques.",
      ],
    },
  },
  5: {
    end: {
      name: 'Baba',
      portrait: null,
      lines: [
        "Ah, mon petit Dossou, c'est bien toi ?",
        'Ça fait longtemps.',
        'Et les parents, ils vont bien ?',
        "D'accord... Je t'ai cherché partout.",
        "Alors, qu'est-ce que tu fais de ta vie ?",
        'Quoi ? Tu es livreur ?',
        "Après tout ce temps passé sur les bancs, tu n'as pas pu trouver mieux à faire que ça ?",
        "C'est dommage...",
        "Mais bon, c'est la vie.",
        "On n'a pas toujours ce que l'on veut.",
        "Mais tomber sur toi aujourd'hui, c'est quelque chose que je voulais depuis un moment.",
        'Alors, et mon argent ? Quand est-ce que tu vas me rembourser ?',
        "Quoi ? Tu as commencé ce job il y a quelques jours ?",
        "Et alors ? Où est mon problème ?",
        "Tu n'as pas assez d'argent ?",
        "Je m'en fous !",
        'Débrouille-toi pour me trouver mon argent.',
        "Sinon, notre prochaine rencontre ne sera pas aussi amicale.",
      ],
    },
  },
  6: {
    start: {
      name: 'Junior',
      portrait: '/junior_mini.webp',
      lines: [
        'Allô !',
        'Dossou, comment tu vas ?',
        'Tu veux me voir ?',
        "OK, pas de souci, je t'attends. Je suis à l'autre bout de la ville.",
      ],
    },
    end: {
      name: 'Junior',
      portrait: '/junior_mini.webp',
      lines: [
        'Alors, on dit quoi ?',
        'Quoi ?',
        'Tu veux que je te branche dans mes business ?',
        "MDR ! Je croyais que tu t'en sortais avec ton job de livreur.",
        'On dirait que les réalités de la vie sont en train de te rattraper.',
        'De toute façon, je savais que tu reviendrais.',
        "Bref, y a pas de souci, on est ensemble.",
        "Reviens demain soir, j'ai une livraison pour toi.",
      ],
    },
  },
};

function showNextDialogue() {
  const dialogue = activeDialogue;
  if (!dialogue) return;
  clearInterval(dialogueTypingTimer);
  dialogueTyping = false;
  if (dialogueIndex >= dialogue.lines.length) {
    dialogueActive = false;
    activeDialogue = null;
    const showMissionPanel = dialogueEndsMission;
    const onComplete = dialogueCompletion;
    dialogueEndsMission = false;
    dialogueCompletion = null;
    dialogueBox.hidden = true;
    document.body.classList.remove('dialogue-active');
    if (showMissionPanel) {
      missionPanel.hidden = false;
      document.getElementById('complete-missions').focus();
    }
    onComplete?.();
    return;
  }
  dialogueName.textContent = dialogue.name;
  dialoguePortrait.hidden = !dialogue.portrait;
  if (dialogue.portrait) dialoguePortrait.src = dialogue.portrait;
  const line = dialogue.lines[dialogueIndex++];
  let character = 0;
  dialogueText.textContent = '';
  dialogueTyping = true;
  dialogueTypingTimer = setInterval(() => {
    character += 1;
    dialogueText.textContent = line.slice(0, character);
    if (character >= line.length) {
      clearInterval(dialogueTypingTimer);
      dialogueTyping = false;
    }
  }, 28);
}

function skipDeliveryDialogue() {
  clearInterval(dialogueTypingTimer);
  dialogueTyping = false;
  dialogueActive = false;
  activeDialogue = null;
  const showMissionPanel = dialogueEndsMission;
  const onComplete = dialogueCompletion;
  dialogueEndsMission = false;
  dialogueCompletion = null;
  dialogueBox.hidden = true;
  document.body.classList.remove('dialogue-active');
  if (showMissionPanel) {
    missionPanel.hidden = false;
    document.getElementById('complete-missions').focus();
  }
  onComplete?.();
}

function startDialogue(dialogue, endsMission = false, onComplete = null) {
  if (!dialogue) return false;
  activeDialogue = dialogue;
  dialogueEndsMission = endsMission;
  dialogueCompletion = onComplete;
  dialogueIndex = 0;
  dialogueActive = true;
  dialogueBox.hidden = false;
  document.body.classList.add('dialogue-active');
  showNextDialogue();
  return true;
}

function startDeliveryDialogue() {
  const dialogue = currentMission === 1
    ? DELIVERY_DIALOGUES[1]
    : currentMission === 2
      ? DELIVERY_DIALOGUES[2].start
      : currentMission === 4
        ? DELIVERY_DIALOGUES[4].start
        : currentMission === 6
          ? DELIVERY_DIALOGUES[6].start
          : null;
  const onComplete =
    currentMission === 1
      ? () => {
          showInfoPopup('Appui ← pour aller sur la voie', true);
          setLeftStartPrompt(true);
        }
      : currentMission === 2 || currentMission === 4
        ? () => showStartHint(parkedSide, 'partir')
        : currentMission === 6
          ? activateJuniorObjective
        : null;
  return startDialogue(dialogue, false, onComplete);
}

function startDeliveryEndDialogue(onComplete = null) {
  const dialogue = DELIVERY_DIALOGUES[currentMission]?.end ?? null;
  return startDialogue(dialogue, Boolean(dialogue), onComplete);
}

dialogueBox.addEventListener('click', () => {
  advanceDialogueInput();
});

function advanceDialogueInput() {
  if (dialogueTyping) {
    clearInterval(dialogueTypingTimer);
    dialogueText.textContent = activeDialogue.lines[dialogueIndex - 1];
    dialogueTyping = false;
    return;
  }
  showNextDialogue();
}

dialogueSkip.addEventListener('click', (event) => {
  event.stopPropagation();
  skipDeliveryDialogue();
});

// Choisit une mission dans la grille : met la vignette en avant et affiche sa description à gauche.
function selectMission(n, number, button) {
  selectedMission = n;
  const mission = missionData(n);
  missionTitle.textContent = mission.title || `Mission ${number}`;
  missionTitle.hidden = false;
  missionDescription.textContent = mission.description || 'Description indisponible.';
  missionStart.hidden = false;
  missionStart.disabled = false;
  for (const tile of missionGrid.children) {
    const active = tile === button;
    tile.classList.toggle('selected', active);
    tile.setAttribute('aria-pressed', String(active));
  }
}

// Ville affichée dans l'écran Missions (flèches ◀ ▶ sous le titre) ; au premier affichage, celle de la dernière
// mission débloquée
let shownCity = 0;
const cityLabel = document.getElementById('city-name');
const cityPrev = document.getElementById('city-prev');
const cityNext = document.getElementById('city-next');

function showMissions(city = shownCity || missionCity(unlockedMission())) {
  shownCity = city;
  cityLabel.textContent = cityName(city);
  cityPrev.disabled = city <= 1;
  cityNext.disabled = city >= CITY_COUNT;
  missionGrid.replaceChildren();
  for (let i = 1; i <= MISSIONS_PER_CITY; i++) {
    const n = (city - 1) * MISSIONS_PER_CITY + i; // numéro global de la mission
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'mission';
    button.dataset.mission = String(n);
    button.dataset.number = String(i);
    button.setAttribute('aria-pressed', 'false');
    button.innerHTML = `<span class="num">${i}</span><span class="label">Mission</span>`;
    if (!missionEnabled(n)) {
      // Désactivée dans l'interface admin : grise, sans cadenas, non jouable
      button.disabled = true;
      button.classList.add('off');
      button.querySelector('.label').textContent = 'Indisponible';
      button.setAttribute('aria-label', `${cityName(city)}, mission ${i} (indisponible)`);
    } else if (!missionPlayable(n)) {
      button.disabled = true;
      button.insertAdjacentHTML('beforeend', LOCK_ICON);
      button.setAttribute('aria-label', `${cityName(city)}, mission ${i} (verrouillée)`);
    } else {
      button.setAttribute('aria-label', `${cityName(city)}, mission ${i}`);
      button.addEventListener('click', () => selectMission(n, i, button));
    }
    missionGrid.append(button);
  }
  missionGrid.scrollTop = 0;
  // Aucune mission présélectionnée : la description invite à choisir et Démarrer reste inactif tant qu'on n'a
  // pas cliqué sur une mission jouable.
  selectedMission = null;
  for (const tile of missionGrid.children) {
    tile.classList.remove('selected');
    tile.setAttribute('aria-pressed', 'false');
  }
  const anyPlayable = Boolean(missionGrid.querySelector('.mission:not(:disabled)'));
  missionTitle.textContent = '';
  missionTitle.hidden = true;
  missionDescription.textContent = anyPlayable ? 'Sélectionnez une mission' : 'Aucune mission disponible.';
  missionStart.hidden = true;
  missionStart.disabled = true;
  document.body.classList.add('in-missions');
  missionGrid.querySelector('.mission:not(:disabled)')?.focus();
}

missionStart.addEventListener('click', () => {
  if (!selectedMission || !missionPlayable(selectedMission)) return;
  currentMission = selectedMission;
  startGame('delivery');
});

cityPrev.addEventListener('click', () => showMissions(Math.max(1, shownCity - 1)));
cityNext.addEventListener('click', () => showMissions(Math.min(CITY_COUNT, shownCity + 1)));

document.getElementById('missions-back').addEventListener('click', () => {
  document.body.classList.remove('in-missions');
  deliveryButton.focus();
});

// Écran Défis : choix du circuit (liste partagée dans src/circuitCatalog.js avec l'admin et le visualiseur).
let selectedCircuit = CIRCUITS[0];
const circuitList = document.getElementById('circuit-list');
const circuitImage = document.getElementById('circuit-image');
const circuitName = document.getElementById('circuit-name');
const circuitDesc = document.getElementById('circuit-desc');

function selectCircuit(circuit) {
  selectedCircuit = circuit;
  for (const card of circuitList.children) {
    const active = card.dataset.circuit === circuit.id;
    card.classList.toggle('selected', active);
    card.setAttribute('aria-pressed', String(active));
  }
  circuitImage.src = circuit.image;
  circuitImage.alt = `Aperçu du ${circuit.name}`;
  circuitName.textContent = circuit.name;
  circuitDesc.textContent = circuit.desc;
}

function showCircuits() {
  if (!courseUnlocked()) {
    showNotice('Le mode Course sera débloqué après la mission 6.');
    return;
  }
  if (!circuitList.children.length) {
    for (const circuit of CIRCUITS) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'circuit-card';
      card.dataset.circuit = circuit.id;
      card.innerHTML = `<img src="${circuit.image}" alt="" /><span class="circuit-card-name">${circuit.name}</span>`;
      card.addEventListener('click', () => selectCircuit(circuit));
      circuitList.append(card);
    }
  }
  selectCircuit(selectedCircuit);
  document.body.classList.add('in-circuits');
  circuitList.querySelector('.circuit-card.selected')?.focus();
}

document.getElementById('circuits-back').addEventListener('click', () => {
  document.body.classList.remove('in-circuits');
  challengeButton.focus();
});

document.getElementById('circuit-go').addEventListener('click', () => {
  if (!courseUnlocked()) return;
  startGame('challenge');
});

function updateCourseAccess() {
  const unlocked = courseUnlocked();
  challengeButton.disabled = !unlocked;
  challengeButton.setAttribute('aria-disabled', String(!unlocked));
  challengeButton.title = unlocked ? '' : 'Débloqué après la mission 6';
}
updateCourseAccess();

// Solde de Fric affiché en haut du menu et de la Boutique. Depuis octobre 2026 (demande de l'utilisateur), les Fric
// sont l'argent gagné en livrant (wallet.js, gardé sur l'appareil) : voir showMoney
const fricAmounts = document.querySelectorAll('.fric-amount');
function showFricBalance() {
  for (const label of fricAmounts) label.textContent = formatFric(getMoney());
}

// Boutique et compte en ligne désactivés pour le moment (octobre 2026, demande de l'utilisateur) : vignette Boutique
// cachée, pas de retour de paiement, pas de connexion Google ni de sauvegarde Firebase (Firebase n'est même pas
// chargé) ; les données restent sur l'appareil (localStorage). Le code reste en place : remettre true pour rebrancher.
const SHOP_ENABLED = false;
const ONLINE_ENABLED = false;

// Boutique : packs de Fric à acheter avec de l'argent réel, payés avec FedaPay (buyPack, plus bas)
const shopButton = document.getElementById('mode-shop');
shopButton.hidden = !SHOP_ENABLED;
const shopNote = document.querySelector('#shop .shop-note');
const packList = document.querySelector('#shop .packs');
for (const pack of FRIC_PACKS) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'pack-tile';
  button.setAttribute('aria-label', `${formatFric(pack.fric)} Fric pour ${formatFric(pack.price)} FCFA`);
  button.innerHTML = `<span class="coins"><img src="/fric.svg" alt="" /><img src="/fric.svg" alt="" /><img src="/fric.svg" alt="" /></span>
    <span class="amount">${formatFric(pack.fric)}</span><span class="unit">Fric</span>
    <span class="price">${formatFric(pack.price)} FCFA</span>`;
  button.addEventListener('click', () => buyPack(pack));
  packList.append(button);
}
function showShopNote(text) {
  shopNote.textContent = text;
  shopNote.hidden = false;
}
shopButton.addEventListener('click', () => {
  shopNote.hidden = true;
  document.body.classList.add('in-shop');
  packList.querySelector('.pack-tile')?.focus();
});
document.getElementById('shop-back').addEventListener('click', () => {
  document.body.classList.remove('in-shop');
  shopButton.focus();
});

// Écran « Moto » : choix de la moto (appliqué tout de suite, gardé pour les parties suivantes)
const garage = createGarage(
  document.getElementById('garage-preview'),
  document.querySelector('#garage .bikes'),
  document.querySelector('#garage .bike-desc'),
  BIKE_CARDS,
  (name) => {
    selectBike?.(name);
    bikeName = name; // si le modèle n'est pas encore chargé, selectBike(bikeName) l'appliquera
    saveBike(name);
  }
);
garage.select(bikeName);

// Écran Moto : ouvert par la vignette Moto du menu
const bikeTile = document.getElementById('mode-bike-tile');
bikeTile.addEventListener('click', () => {
  document.body.classList.add('in-garage');
  garage.show();
});
document.getElementById('garage-back').addEventListener('click', () => {
  document.body.classList.remove('in-garage');
  garage.hide();
  bikeTile.focus();
});

challengeButton.addEventListener('click', showCircuits);
deliveryButton.addEventListener('click', () => showMissions());
menuButton.addEventListener('click', showMenu);

pauseButton.addEventListener('click', () => {
  togglePause();
  pauseButton.blur(); // évite que Espace / Entrée ne re-déclenche le bouton
});
resumeButton.addEventListener('click', () => {
  hideInfoPopup(true);
  setPaused(false);
});
pauseMenuButton.addEventListener('click', showMenu);

// Déplacement entre couloirs
let currentLane = 1;
let currentLeg = null; // rue du parcours où se trouve le joueur (pour remettre la moto dans un couloir
// quand le nombre de couloirs change d'une rue à l'autre)

// Changement de couloir : durée fixe, inclinaison et orientation de l'avant
const LANE_CHANGE_DURATION = 1; // secondes
const MAX_STEER = THREE.MathUtils.degToRad(20); // rotation de l'avant
const STEER_END = 0.6; // l'avant pivote pendant les 60 % premiers du changement
const MAX_LEAN = THREE.MathUtils.degToRad(25); // inclinaison
const TURN_LEAN = THREE.MathUtils.degToRad(30); // inclinaison dans les virages à 90°
const LEAN_START = 0.15; // l'inclinaison commence à 15 % du changement, après l'avant
player.rotation.order = 'YXZ'; // l'avant tourne d'abord, puis la moto se penche sur son propre axe

// Transition en cours : départ, arrivée et avancement (0 -> 1)
const laneChange = { from: laneX(currentLane), to: laneX(currentLane), t: 1 };

function startLaneChange() {
  laneChange.from = player.position.x; // repart de la position actuelle, même en plein changement
  laneChange.to = laneTarget(currentLane);
  laneChange.t = 0;
}

// Accélère puis ralentit (courbe sinus) : départ et arrivée en douceur
const easeInOut = (t) => 0.5 - 0.5 * Math.cos(Math.PI * t);

window.addEventListener('keydown', (event) => {
  if (event.repeat) return;
  if (event.target.closest?.('#camera-tuner')) return; // flèches sur un curseur de réglage de la caméra
  if (inMenu) return; // le menu se pilote avec ses boutons (Tab / Entrée au clavier)
  if (dialogueActive) {
    if (event.key === ' ') {
      event.preventDefault();
      advanceDialogueInput();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      skipDeliveryDialogue();
    }
    return;
  }

  if (gameOver) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault(); // le bouton recevrait aussi la touche : une seule relance
      restart();
      playCircuitCinematicIfAny();
    }
    return;
  }

  if (event.key === 'p' || event.key === 'P' || event.key === 'Escape') {
    togglePause();
    return;
  }

  if (paused) return;
  if (introCameraActive()) return; // pendant le travelling, la moto reste immobile (Pause reste accessible)

  // M : change de moto (le pilote prend la pose propre à chaque moto)
  if ((event.key === 'm' || event.key === 'M') && selectBike) {
    const names = Object.keys(BIKES);
    selectBike(names[(names.indexOf(bikeName) + 1) % names.length]);
    saveBike(bikeName);
    garage.select(bikeName);
    return;
  }

  if (event.key === 'r' || event.key === 'R') lookingBack = true;
  else if (event.key === 'ArrowLeft') {
    setLeftStartPrompt(false);
    pressDirection(-1);
  }
  else if (event.key === 'ArrowRight') pressDirection(1);
  else if (event.key === 'ArrowDown') {
    event.preventDefault(); // pas de défilement de la page
    pressDirection(UTURN);
  } else if (event.key === 'ArrowUp') {
    event.preventDefault(); // pas de défilement de la page
    pressGas();
  } else if (event.key === 'w' || event.key === 'W') pressGas();
  else if (event.key === ' ') {
    event.preventDefault(); // pas de clic sur un bouton qui aurait le focus
    startStopAction();
  }
});

window.addEventListener('keyup', (event) => {
  if (event.key === 'ArrowLeft') releaseDirection(-1);
  else if (event.key === 'ArrowRight') releaseDirection(1);
  else if (event.key === 'ArrowDown') releaseDirection(UTURN);
  else if (event.key === 'ArrowUp' || event.key === 'w' || event.key === 'W') releaseGas();
  if (event.key === ' ') releaseStop();
  if (event.key === 'r' || event.key === 'R') lookingBack = false;
});
// Fenêtre qui perd le focus : on ne recevra pas le relâchement de la touche
window.addEventListener('blur', () => {
  releaseStop();
  releaseGas();
  turnHold.dir = null; // appui abandonné : ni virage ni changement de couloir
  lookingBack = false;
});

// Espace / bouton tactile STOP maintenu. En Défi (toutes motos), il ouvre aussi le gaz et fait monter le plafond
// de vitesse de 80 à 140 km/h en 5 s, puis le ramène à 80 km/h au relâchement. En Livraison, c'est le frein
// habituel (arrêt progressif en BRAKE_DISTANCE m). Le gaz se contrôle aussi avec ↑ / W / ▲ (voir pressGas).
// `braking` et `boosting` sont calculés à chaque image dans animate().
let stopHeld = false;

function startStopAction() {
  if (dialogueActive || paused || gameOver || inMenu || introCameraActive() || !started) return;
  stopHeld = true;
}
function releaseStop() {
  stopHeld = false;
}

// Accélérateur : ↑ / W au clavier, bouton ▲ sur écran tactile (et TURBO en Défi). Maintenu = gaz ouvert ;
// la vitesse monte progressivement puis redescend doucement au relâchement (voir animate).
function pressGas() {
  if (dialogueActive || paused || gameOver || inMenu || introCameraActive()) return;
  gasHeld = true;
}
function releaseGas() {
  gasHeld = false;
}

// Bas (clavier ↓ et bouton tactile ▼, affiché seulement quand c'est possible) : demi-tour au prochain
// carrefour, dans la fenêtre de virage :
//  - grande route goudronnée : seulement depuis le couloir qui longe le terre-plein (on ne coupe pas la voie) ;
//  - rue pavée à 3 couloirs : depuis le couloir de gauche ou de droite, pas celui du milieu ;
//  - ruelle : jamais.
// Dans la fenêtre de virage, gauche / droite choisissent le virage : il faut donc être dans le bon couloir avant.
function canUturn(leg) {
  if (!leg || !leg.options.includes(UTURN)) return false;
  if (leg.median > 0) return currentLane === firstLane();
  return currentLane !== (laneCount() - 1) / 2; // pas le couloir du milieu
}

// Moto garée sur le trottoir (après une livraison, un chargement ou un plein) : demi-tour possible sur une rue
// pavée (pas sur une grande route, à cause du terre-plein, ni dans une ruelle), pas pendant l'arrêt lui-même
function canParkedUturn() {
  if (started || deliveryState || !activeTrack.uturnHere) return false;
  const leg = activeTrack.legAt(playerS);
  return leg.road?.type === 'small' && playerS <= leg.sArcStart;
}

// Demi-tour depuis le trottoir : la moto fait demi-tour vers l'intérieur de la rue et repart dans le couloir
// du même côté (couloir de droite du nouveau sens si elle était garée à droite)
function parkedUturn() {
  if (paused || gameOver || inMenu || introCameraActive() || !canParkedUturn()) return;
  if (!activeTrack.uturnHere(playerS, parkedSide)) return;
  started = true;
  startEngineAudio();
  startRaceChronometer();
  // L'indication reste affichée jusqu'au premier mètre parcouru : elle rappelle le nouvel accélérateur (↑ / ▲).
  currentLane = parkedSide > 0 ? laneCount() - 1 : firstLane();
  startLaneChange();
}

// Appui en cours qui peut confirmer un virage : dir = -1 / +1 (gauche / droite) ou UTURN (bas), time = durée
// de l'appui (s). dir = null : aucun.
const turnHold = { dir: null, time: 0 };
const HOLD_ARROWS = { [-1]: arrowLeft, 1: arrowRight, [UTURN]: arrowUturn };
const HOLD_ARROWS_LIST = Object.values(HOLD_ARROWS);

// Le virage dir est-il possible au carrefour de leg ?
function canTurn(leg, dir) {
  if (!leg) return false;
  return dir === UTURN ? canUturn(leg) : leg.options.includes(dir);
}

// Appui sur gauche / droite / bas (clavier et boutons tactiles)
function pressDirection(dir) {
  if (paused || gameOver || inMenu || introCameraActive()) return;
  // Sur le trottoir : départ (gauche / droite) ou demi-tour (bas), tout de suite
  if (!started) {
    if (dir === UTURN) parkedUturn();
    else steer(dir);
    return;
  }
  // Dans la fenêtre de virage, vers un virage possible : on attend de savoir si l'appui est bref ou maintenu
  if (canTurn(turnWindowLeg(), dir)) {
    turnHold.dir = dir;
    turnHold.time = 0;
    return;
  }
  if (dir !== UTURN) steer(dir); // ailleurs : changement de couloir immédiat
}

// Relâchement : un appui bref dans la fenêtre de virage change de couloir (le bas ne fait rien)
function releaseDirection(dir) {
  if (turnHold.dir !== dir) return; // virage déjà confirmé, ou appui commencé hors de la fenêtre
  turnHold.dir = null;
  if (paused || gameOver || inMenu) return;
  if (dir !== UTURN) steer(dir);
}

// Appelé à chaque image avant d'avancer de step : l'appui maintenu TURN_HOLD s confirme le virage. S'il est
// encore maintenu quand la moto entre dans le carrefour, le virage est pris aussi (sinon un appui commencé
// dans les 6 derniers mètres enverrait dans le mur).
function updateTurnHold(delta, step) {
  if (turnHold.dir === null) return;
  const leg = turnWindowLeg();
  if (!canTurn(leg, turnHold.dir)) {
    turnHold.dir = null;
    return;
  }
  turnHold.time += delta;
  if (turnHold.time >= TURN_HOLD || playerS + step >= leg.sArcStart) {
    if (turnHold.dir === UTURN) {
      // Vers la gauche depuis un couloir de droite, vers la droite depuis un couloir de gauche
      activeTrack.choose(UTURN, player.position.x >= 0 ? 1 : -1);
    } else {
      activeTrack.choose(turnHold.dir);
    }
    turnHold.dir = null;
    navigator.vibrate?.(TURN_CONFIRM_VIBRATION);
    updateArrows();
  }
}

// Gauche / droite : -1 = gauche, +1 = droite. Sur le trottoir : départ ; sinon : change de couloir.
function steer(direction) {
  if (dialogueActive || paused || gameOver || inMenu) return;
  // Départ : la flèche gauche fait descendre la moto du trottoir vers le couloir de droite, et elle démarre
  if (!started) {
    if (deliveryState || direction !== -parkedSide) return; // pas pendant la livraison
    started = true;
    startEngineAudio();
    startRaceChronometer();
    // L'indication reste affichée jusqu'au premier mètre parcouru : elle rappelle le nouvel accélérateur (↑ / ▲).
    currentLane = parkedSide > 0 ? laneCount() - 1 : firstLane();
    startLaneChange();
    return;
  }
  const lane = currentLane;
  currentLane = Math.min(laneCount() - 1, Math.max(firstLane(), currentLane + direction));
  if (currentLane !== lane) startLaneChange();
}

// Boutons tactiles (mobile) : pointerdown réagit dès le contact, sans attendre le relâchement.
// Légère vibration à chaque appui (API Vibration : Android ; ignorée là où elle n'existe pas, ex. iPhone)
const BUTTON_VIBRATION = 15; // millisecondes
const brakeButton = document.getElementById('brake');
// Le bouton STOP affiche TURBO quand il sert d'accélérateur (Défi, toutes motos).
function updateStopButton() {
  const turbo = gameMode === 'challenge';
  brakeButton.textContent = turbo ? 'TURBO' : 'STOP';
  brakeButton.setAttribute('aria-label', turbo ? 'Accélérer' : 'Frein');
}

const TOUCH_ACTIONS = {
  up: pressGas,
  left: () => pressDirection(-1),
  right: () => pressDirection(1),
  down: () => pressDirection(UTURN),
  brake: startStopAction,
  'look-back': () => {
    if (!paused && !introCameraActive()) lookingBack = true;
  },
};
for (const [id, action] of Object.entries(TOUCH_ACTIONS)) {
  document.getElementById(id).addEventListener('pointerdown', (event) => {
    event.preventDefault(); // pas de zoom / sélection / clic fantôme
    // Certains navigateurs refusent la vibration sans vrai geste utilisateur (et logguent une erreur).
    if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(BUTTON_VIBRATION);
    if (id === 'left') setLeftStartPrompt(false);
    action();
  });
}
// STOP / TURBO relâché (ou doigt qui glisse hors du bouton) : fin du freinage ou du turbo
for (const type of ['pointerup', 'pointercancel', 'pointerleave']) {
  // ◀ ▶ ▼ relâchés : appui bref = changement de couloir, dans la fenêtre de virage (voir releaseDirection)
  for (const [id, dir] of [['left', -1], ['right', 1], ['down', UTURN]]) {
    document.getElementById(id).addEventListener(type, () => releaseDirection(dir));
  }
  brakeButton.addEventListener(type, releaseStop);
  // ▲ accélérateur relâché (ou doigt qui glisse hors du bouton) : le gaz se referme
  document.getElementById('up').addEventListener(type, releaseGas);
  // Bouton « regarder derrière » relâché : la caméra revient derrière la moto
  document.getElementById('look-back').addEventListener(type, () => {
    lookingBack = false;
  });
}

// Redimensionnement
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Progression
const SPEED = 80 / 3.6; // vitesse normale en Défi : 80 km/h (22,22 m/s)
const BOOST_SPEED = 140 / 3.6; // vitesse max du turbo en Défi : 140 km/h (38,89 m/s), toutes motos
const BOOST_RAMP = (BOOST_SPEED - SPEED) / 5; // ~3,33 m/s² : 140 km/h atteint en 5 s, retour en 5 s
// Accélérateur : maintenir ↑ / W / ▲ (et TURBO en Défi) ouvre le gaz progressivement. La moto n'avance plus
// toute seule : elle accélère tant que le gaz est ouvert et ralentit doucement en roue libre au relâchement.
const THROTTLE_OPEN_RATE = 2.8; // 0 → 1 en ~0,36 s
const THROTTLE_CLOSE_RATE = 4; // 1 → 0 en 0,25 s (le gaz se referme plus vite qu'il ne s'ouvre)
const ENGINE_BRAKE = 3.2; // m/s² en roue libre : ~7 s pour passer de 80 km/h à l'arrêt
let throttle = 0; // position de l'accélérateur : 0 fermé, 1 plein gaz
let gasHeld = false; // ↑ / W / ▲ maintenus (en Défi, TURBO ouvre aussi le gaz)
let speedLimit = SPEED; // plafond courant : 22,22 → 38,89 pendant le turbo, puis retour à 22,22
let speed = 0; // vitesse actuelle (m/s), toujours comprise entre 0 et speedLimit
let started = false; // la moto roule (false : garée sur un trottoir, au départ ou pour une livraison)
let parkedSide = 1; // trottoir où la moto est garée : +1 droite, -1 gauche

// Livraison : rouler sur une flèche → la moto freine en montant sur le trottoir le plus proche
// ('braking'), puis le produit est livré en UNLOAD_TIME s ('unloading'), puis elle attend le départ.
// Même chose au point de chargement (stopKind 'pickup') : les produits sont chargés en UNLOAD_TIME s, puis les
// points de livraison apparaissent.
const DELIVERY_BRAKE = 10; // m/s² : arrêt en un peu plus d'1 s
const UNLOAD_TIME = 2; // secondes
const REFUEL_TIME = 3; // plein à la station essence (secondes)
const STATION_REARM_DISTANCE = 20; // m : la flèche réapparaît (et le plein redevient possible) à cette distance
let stopDuration = UNLOAD_TIME; // durée de l'arrêt en cours
let stationIndex = -1; // station où l'on fait le plein
let ignoredStation = -1; // station qu'on vient de quitter (pas de nouveau plein tant qu'on est dessus)
let fuelAtStop = 0; // essence à l'arrivée à la station (la jauge monte jusqu'à 100 pendant le plein)
let deliveryState = null; // null, 'braking' ou 'unloading'
let stopKind = 'delivery'; // arrêt en cours : 'delivery' (livraison), 'pickup' (chargement) ou 'fuel' (plein)
let unloadTimer = 0;
let cargo = 0; // produits encore à livrer

// Argent (Livraison) : affiché à la place du compteur de distance ; petit grossissement à chaque changement
function showMoney(pop = false) {
  moneyDisplay.innerHTML = `<img src="/fric.svg" alt="Fric" />${formatFric(getMoney())}`;
  showFricBalance();
  if (!pop) return;
  moneyDisplay.classList.remove('pop');
  void moneyDisplay.offsetWidth; // relance l'animation CSS
  moneyDisplay.classList.add('pop');
}
showMoney();

// Message bref au centre de l'écran (ex. pas assez d'argent pour le plein)
let noticeTimeout = 0;
function showNotice(text) {
  notice.textContent = text;
  notice.hidden = false;
  clearTimeout(noticeTimeout);
  noticeTimeout = setTimeout(() => {
    notice.hidden = true;
  }, 2500);
}

let infoPopupTimeout = 0;
let infoPopupHideTimer = 0;
let infoPopupPausesGame = false;
function hideInfoPopup(resumeGame = false) {
  clearTimeout(infoPopupTimeout);
  clearTimeout(infoPopupHideTimer);
  document.body.classList.remove('info-popup-paused');
  if (infoPopup.hidden) return;
  const shouldResume = resumeGame && infoPopupPausesGame;
  infoPopupPausesGame = false;
  infoPopup.classList.remove('info-popup-visible');
  infoPopup.classList.remove('info-popup-persistent');
  infoPopup.classList.add('info-popup-hiding');
  infoPopupHideTimer = setTimeout(() => {
    infoPopup.hidden = true;
    infoPopup.classList.remove('info-popup-hiding');
  }, 420);
  if (shouldResume) setPaused(false);
}

function showInfoPopup(text, pauseGame = false) {
  clearTimeout(infoPopupTimeout);
  clearTimeout(infoPopupHideTimer);
  infoPopupPausesGame = pauseGame;
  infoPopupMessage.textContent = text;
  infoPopup.hidden = false;
  infoPopup.classList.remove('info-popup-hiding');
  infoPopup.classList.toggle('info-popup-persistent', pauseGame);
  document.body.classList.toggle('info-popup-paused', pauseGame);
  // Relance l'animation d'entrée et la barre des cinq secondes à chaque nouvelle information.
  void infoPopup.offsetWidth;
  infoPopup.classList.add('info-popup-visible');
  if (pauseGame) {
    setPaused(true, false);
    infoPopup.focus();
  }
  else infoPopupTimeout = setTimeout(hideInfoPopup, 5000);
}

infoPopup.addEventListener('click', () => hideInfoPopup(true));
infoPopup.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  event.preventDefault();
  hideInfoPopup(true);
});

// Délai de la mission (Livraison, timeLimit dans missions.js) : chronomètre en haut au centre ; à 0, Game Over.
// Il démarre quand la moto quitte le trottoir pour la première fois.
let timeLeft = null; // secondes restantes, ou null si la mission n'a pas de délai
let shownSeconds = -1;
function setTimeLeft(value) {
  timeLeft = value;
  timerDisplay.hidden = value === null;
  shownSeconds = -1;
  if (value !== null) updateTimer();
}
function updateTimer() {
  const seconds = Math.ceil(timeLeft);
  if (seconds === shownSeconds) return;
  shownSeconds = seconds;
  timerDisplay.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  timerDisplay.classList.toggle('urgent', seconds <= 20);
}

function setCargo(value) {
  cargo = value;
  cargoCount.textContent = cargo;
}

// Position latérale visée pour l'indice de couloir i (-1 : trottoir de gauche, laneCount() : trottoir de droite)
function laneTarget(i) {
  const count = laneCount();
  if (i >= count) return sidewalkX();
  if (i < 0) return -sidewalkX();
  return laneXOf(i, count, medianOf(), laneWidthNow());
}

// Position latérale du trottoir de droite (milieu du trottoir) sur la rue où se trouve le joueur
const sidewalkX = () => roadHalfWidth() + SIDEWALK_WIDTH / 2;
let distance = 0;

// Essence (Livraison) : réservoir de FUEL_MAX points, consommé en roulant. Un bidon ramassé en donne
// CAN_FUEL. À 0, la moto ralentit (BRAKE) jusqu'à l'arrêt : Game Over.
const FUEL_MAX = 100;
const FUEL_PER_METER = FUEL_MAX / 1000; // réservoir plein : environ 1000 m (83 s)
const CAN_FUEL = 30;
const BRAKE = 6; // décélération (m/s²) en panne : arrêt en 2 s
const ACCELERATION = 6; // m/s² à plein gaz : 80 km/h atteint en ~3,7 s ; moins si le gaz n'est qu'entrouvert
const BRAKE_DISTANCE = 5; // m : distance d'arrêt depuis la pleine vitesse, frein maintenu
const BRAKE_DECELERATION = (SPEED * SPEED) / (2 * BRAKE_DISTANCE); // 14,4 m/s²
let fuel = FUEL_MAX;
let displayedFuel = -1;

function setFuel(value) {
  fuel = THREE.MathUtils.clamp(value, 0, FUEL_MAX);
  const shown = Math.ceil(fuel);
  if (shown === displayedFuel) return; // le DOM n'est mis à jour que si la valeur affichée change
  displayedFuel = shown;
  fuelLevel.style.transform = `scaleY(${fuel / FUEL_MAX})`;
  fuelValue.textContent = shown;
  fuelGauge.classList.toggle('medium', shown <= 50 && shown > 25);
  fuelGauge.classList.toggle('low', shown <= 25);
}
let gameTime = 0; // temps de jeu, figé pendant la pause
let raceTime = 0; // chrono du Défi, figé lui aussi pendant la pause

// Ondulation de la route (courbure du monde) : une ligne droite d'au moins BEND_STRAIGHT_MIN mètres,
// puis une ondulation d'un seul côté (au hasard) qui se forme et s'efface sur BEND_CURVE_MIN à
// BEND_CURVE_MAX mètres, puis de nouveau une ligne droite, et ainsi de suite.
// Toujours coupée autour des carrefours (bendFade).
const BEND_STRAIGHT_MIN = 50;
const BEND_STRAIGHT_MAX = 80;
const BEND_CURVE_MIN = 60;
const BEND_CURVE_MAX = 100;
const BEND_AMOUNT = 0.003; // courbure maximale
const randomBetween = (min, max) => min + Math.random() * (max - min);
const roadWave = { curving: false, length: 0, done: 0, side: 1 };

function resetRoadWave() {
  roadWave.curving = false;
  roadWave.length = randomBetween(BEND_STRAIGHT_MIN, BEND_STRAIGHT_MAX);
  roadWave.done = 0;
}
resetRoadWave();

// step : distance parcourue depuis l'image précédente
function updateRoadWave(step) {
  roadWave.done += step;
  if (roadWave.done >= roadWave.length) {
    roadWave.done -= roadWave.length;
    roadWave.curving = !roadWave.curving;
    roadWave.length = roadWave.curving
      ? randomBetween(BEND_CURVE_MIN, BEND_CURVE_MAX)
      : randomBetween(BEND_STRAIGHT_MIN, BEND_STRAIGHT_MAX);
    if (roadWave.curving) roadWave.side = Math.random() < 0.5 ? -1 : 1;
  }
  // Ondulation : monte puis redescend en douceur (demi-sinus), toujours du même côté
  const shape = roadWave.curving ? Math.sin((Math.PI * roadWave.done) / roadWave.length) : 0;
  bendUniforms.uBend.value = roadWave.side * BEND_AMOUNT * shape * bendFade();
}
let displayedDistance = -1;

// Boucle de jeu
const timer = new THREE.Timer();
timer.connect(document); // ignore le temps passé onglet caché

// Heure de Cotonou (fuseau du Bénin, UTC+1 sans heure d'été), affichée en haut au centre (menu, écrans Missions et
// Moto, jeu), quelle que soit l'heure de l'appareil. Mise à jour chaque seconde, hors boucle de jeu.
// Test : ?heure=19.5 dans l'adresse impose une heure (19 h 30) à l'horloge et à la couleur du ciel.
const clockLabel = document.getElementById('clock');
const clockFormat = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Africa/Porto-Novo',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
// Sinon, heure fixe choisie dans l'interface admin (/admin, réglage « hour » : null = heure réelle)
const urlHour = Number.parseFloat(new URLSearchParams(location.search).get('heure'));
const forcedHour = Number.isFinite(urlHour) ? urlHour : (settings.hour ?? NaN);

// Heure de Cotonou en heures décimales (14 h 30 → 14,5)
function cotonouHours() {
  if (Number.isFinite(forcedHour)) return ((forcedHour % 24) + 24) % 24;
  const parts = clockFormat.formatToParts(new Date());
  const value = (type) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  return value('hour') + value('minute') / 60;
}

function updateClock() {
  const hours = cotonouHours();
  const h = Math.floor(hours);
  const m = Math.floor((hours - h) * 60);
  // En Défi, le bandeau du haut est réservé au chrono ; l'heure reste utilisée pour le ciel et les phares.
  if (gameMode !== 'challenge' || inMenu) {
    clockLabel.textContent = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    clockLabel.setAttribute('aria-label', 'Heure à Cotonou');
  }
  applySkyColor(hours); // menu et jeu
}

// Chronomètre du Défi : même emplacement que l'heure, mais il ne démarre qu'au moment où la moto
// quitte le trottoir pour s'engager sur la piste. Il se fige pendant la pause et s'arrête au dernier tour.
function formatChronometer(seconds) {
  const centiseconds = Math.floor(seconds * 100);
  const minutes = Math.floor(centiseconds / 6000);
  const secs = Math.floor(centiseconds / 100) % 60;
  const cs = centiseconds % 100;
  return `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function updateChronometer() {
  if (gameMode !== 'challenge' || inMenu) return;
  clockLabel.textContent = formatChronometer(raceTime);
  clockLabel.setAttribute('aria-label', 'Chronomètre du Défi');
}

function startRaceChronometer() {
  if (gameMode !== 'challenge') return;
  raceTime = 0;
  updateChronometer();
}

// Couleur du ciel et du brouillard en jeu selon l'heure de Cotonou (lever ~6 h 15, coucher ~18 h 30 toute l'année,
// près de l'équateur) : couleurs clés, fondues entre elles. Aussi dans le survol du menu.
const SKY_COLOR = 0x87ceeb;
const SKY_KEYS = [
  [0, 0x0b1430], // nuit
  [5, 0x0b1430],
  [6, 0xf0a37a], // aube
  [7.5, 0xa9d4f0],
  [9, SKY_COLOR], // jour
  [14.5, SKY_COLOR], // transition courte : le mélange bleu / doré tire sur le gris
  // De 15 h à 18 h : ciel doré puis orangé (couleurs relevées sur une photo de Cotonou donnée par l'utilisateur)
  [15, 0xf3d59c], // doré clair
  [16.5, 0xf8c878], // doré
  [18, 0xf3a65c], // orangé
  [18.5, 0xe0703f], // coucher du soleil
  [19.5, 0x2a2a55], // crépuscule
  [21, 0x0b1430], // nuit
  [24, 0x0b1430],
].map(([hour, color]) => [hour, new THREE.Color(color)]);

// Lumière du jour (part des intensités de jour) selon l'heure : pleine de 8 h à 16 h, faible la nuit
const LIGHT_KEYS = [
  [0, 0.25], // nuit
  [5, 0.25],
  [6.5, 0.6], // aube
  [8, 1], // jour
  [16, 1],
  [18.5, 0.7], // coucher du soleil
  [19.5, 0.4], // crépuscule
  [21, 0.25], // nuit
  [24, 0.25],
];

// Clé précédente et suivante de keys ([heure, valeur]) autour de hours, et position entre les deux (0..1)
function keyBlend(keys, hours) {
  let i = 1;
  while (i < keys.length - 1 && keys[i][0] <= hours) i++;
  const [h0, a] = keys[i - 1];
  const [h1, b] = keys[i];
  return { a, b, t: (hours - h0) / (h1 - h0) };
}

function applySkyColor(hours) {
  const sky = keyBlend(SKY_KEYS, hours);
  scene.fog.color.lerpColors(sky.a, sky.b, sky.t);
  scene.background.copy(scene.fog.color); // ciel de la même couleur : les bâtiments lointains s'y fondent
  const light = keyBlend(LIGHT_KEYS, hours);
  const level = THREE.MathUtils.lerp(light.a, light.b, light.t);
  hemiLight.intensity = HEMI_INTENSITY * level;
  sun.intensity = SUN_INTENSITY * level;
  const night = hours >= HEADLIGHT_ON || hours < HEADLIGHT_OFF;
  headlight.intensity = night ? HEADLIGHT_INTENSITY : 0;
  setVehicleLights(night); // phares et feux arrière des voitures
  const lampsOn = hours >= LAMP_ON || hours < LAMP_OFF;
  streetLights?.setOn(lampsOn);
  circuitLights?.setOn(lampsOn);
  if (night !== lightsAtNight) {
    lightsAtNight = night;
    updateBikeLights(); // phare et feu arrière de la moto
  }
}

updateClock();
setInterval(updateClock, 1000);

function animate(timestamp) {
  timer.update(timestamp);
  // Plafonné pour éviter un grand saut après un onglet resté en arrière-plan
  const delta = Math.min(timer.getDelta(), 0.1);
  circuitRoad.userData.updateFlag?.(timestamp * 0.001); // vague horizontale du drapeau du Défi
  let speedEffect = 0; // intensité des traînées : 0 sauf turbo en Défi
  let engineAccelerating = false; // gaz ouvert : piste moteur « accélération »

  // Écran Moto ou Livraison ouvert : la ville n'est plus dessinée (canvas #game caché, fond bleu foncé) ; sur
  // l'écran Moto seul l'aperçu de la moto (garage.js, son propre renderer) tourne. Le survol et la circulation
  // reprennent à la fermeture.
  if (document.body.classList.contains('in-garage') || document.body.classList.contains('in-missions')) {
    applySpeedEffect(delta, 0);
    requestAnimationFrame(animate);
    return;
  }

  if (!paused && !gameOver && !inMenu) {
    // Démo : la route ondule entre virage gauche et virage droit
    gameTime += delta;
    if (gameMode === 'challenge' && started) {
      raceTime += delta;
      updateChronometer();
    }
    const delivery = gameMode === 'delivery';

    // En Livraison, la moto roule automatiquement dès qu'elle a quitté le trottoir ; STOP / Espace reste le frein.
    // En Défi, ↑ / W / ▲ commande le gaz et TURBO fait aussi monter le plafond de 80 à 140 km/h.
    const turbo = gameMode === 'challenge';
    const boosting = turbo && stopHeld;
    const gas = gasHeld || boosting; // en Défi, TURBO accélère aussi
    const braking = stopHeld && !turbo;
    const automaticDelivery = delivery && started && !braking;
    engineAccelerating = gas || automaticDelivery; // piste moteur « accélération » pendant la traction
    speedLimit = boosting
      ? Math.min(BOOST_SPEED, speedLimit + BOOST_RAMP * delta)
      : Math.max(SPEED, speedLimit - BOOST_RAMP * delta);

    // Panne d'essence : la moto ralentit jusqu'à l'arrêt, puis Game Over
    if (deliveryState === 'braking') {
      throttle = 0; // le gaz est coupé pendant l'arrêt sur le trottoir
      speed = Math.max(0, speed - DELIVERY_BRAKE * delta);
      if (speed === 0) {
        deliveryState = 'unloading';
        stopDuration = stopKind === 'fuel' ? REFUEL_TIME : stopKind === 'junior' ? 0.8 : UNLOAD_TIME;
        unloadTimer = stopDuration;
        fuelAtStop = fuel;
        unloadingLevel.style.transform = 'scaleX(1)';
        unloadingPanel.hidden = false;
      }
    } else if (deliveryState === 'unloading') {
      throttle = 0;
      unloadTimer = Math.max(0, unloadTimer - delta);
        unloadingLevel.style.transform = `scaleX(${unloadTimer / stopDuration})`;
        // Station essence : la jauge se remplit pendant le plein
        if (stopKind === 'fuel') setFuel(fuelAtStop + (FUEL_MAX - fuelAtStop) * (1 - unloadTimer / stopDuration));
        if (unloadTimer === 0) {
          deliveryState = null;
          unloadingPanel.hidden = true;
          if (stopKind === 'junior') {
            startDeliveryEndDialogue(completeMissionAfterDialogue);
          } else if (stopKind === 'fuel') {
          setFuel(FUEL_MAX);
          showStartHint(parkedSide, 'repartir', canParkedUturn());
        } else if (stopKind === 'pickup') {
          // Produits chargés (BIKE_CAPACITY au plus) : leurs points de livraison apparaissent
          onBoard = toLoad.splice(0, BIKE_CAPACITY);
          setCargo(onBoard.length);
          deliveryPoints.reset(onBoard);
          loaded = true;
          refreshGuide();
          showStartHint(parkedSide, 'repartir', canParkedUturn());
        } else {
          // Produit livré : gain de la mission (réglable dans l'admin)
          addMoney(missionData(currentMission).reward);
          showMoney(true);
          setCargo(cargo - 1);
          if (cargo === 0 && toLoad.length === 0) finishMission();
          else {
            if (cargo === 0) {
              // Moto vide mais il reste des produits : retour au point de chargement
              loaded = false;
              deliveryPoints.reset([missionData(currentMission).pickup], 'pickup');
              refreshGuide();
              showNotice(`Retourne au chargement : encore ${toLoad.length} produit${toLoad.length > 1 ? 's' : ''}`);
            }
            showStartHint(parkedSide, 'repartir', canParkedUturn());
          }
        }
      }
    } else if (delivery && fuel <= 0) {
      throttle = 0; // plus de gaz sans essence
      speed = Math.max(0, speed - BRAKE * delta);
      if (speed === 0) endGame("Panne d'essence !");
    } else if (started) {
      if (braking) {
        // Frein maintenu (Espace ou STOP en Livraison) : arrêt progressif, gaz coupé
        throttle = 0;
        speed = Math.max(0, speed - BRAKE_DECELERATION * delta);
      } else if (automaticDelivery) {
        // Livraison : accélération automatique jusqu'à 80 km/h après le départ du trottoir.
        throttle = 1;
        speed = Math.min(speedLimit, speed + ACCELERATION * delta);
      } else if (gas) {
        // Défi : le gaz s'ouvre pendant l'appui et se referme au relâchement.
        throttle = Math.min(1, Math.max(0, throttle + THROTTLE_OPEN_RATE * delta));
        // Gaz ouvert : montée vers le plafond du mode (turbo en Défi) ; à demi-gaz, l'accélération est plus douce
        speed = Math.min(speedLimit, speed + ACCELERATION * throttle * delta);
      } else {
        throttle = Math.max(0, throttle - THROTTLE_CLOSE_RATE * delta);
        // Gaz relâché : roue libre, la moto ralentit doucement au lieu de garder sa vitesse
        speed = Math.max(0, speed - ENGINE_BRAKE * delta);
      }
      // Turbo relâché alors que la moto roule au-dessus du plafond : retour progressif vers ce plafond
      if (speed > speedLimit) speed = Math.max(speedLimit, speed - BOOST_RAMP * delta);
    }
    // L'indication de départ reste affichée tant que la moto n'a pas vraiment avancé
    if (started && speed > 0.5) startHint.hidden = true;
    // Feu stop : allumé pendant les freinages
    setBrakeLight((started && braking) || deliveryState === 'braking' || (delivery && fuel <= 0 && speed > 0));
    updateSpeedometer(speed * 3.6); // m/s → km/h
    // Les traînées suivent la vitesse réelle : faibles au début de l'accélération, pleines à 140 km/h,
    // puis elles s'estompent avec la vitesse quand on relâche Espace / TURBO.
    speedEffect = turbo
      ? THREE.MathUtils.clamp((speed - SPEED) / (BOOST_SPEED - SPEED), 0, 1)
      : 0;
    const step = speed * delta; // distance parcourue pendant cette image
    updateTurnHold(delta, step); // virage confirmé par un appui maintenu

    // Le circuit possède déjà ses courbures : l'ondulation de la ville infinie reste désactivée
    if (!delivery && activeTrack === track) updateRoadWave(step);
    else bendUniforms.uBend.value = 0;

    // Le joueur avance sur le parcours ; le monde est replacé autour de lui
    playerS += step;
    activeTrack.update(playerS);
    placeWorld();
    distance += step;
    if (!delivery && playerS >= lapStart + circuitTrack.length) endGame('Circuit terminé !');
    if (delivery) setFuel(fuel - step * FUEL_PER_METER);

    // Délai de la mission : le chronomètre tourne dès le premier départ (arrêts compris)
    if (delivery && timeLeft !== null) {
      if (started) timerStarted = true;
      if (timerStarted) {
        timeLeft = Math.max(0, timeLeft - delta);
        updateTimer();
        if (timeLeft === 0 && !gameOver) endGame('Temps écoulé !');
      }
    }
    updateArrows();

    // Pas de virage choisi et tout droit impossible : la moto traverse le carrefour jusqu'au mur
    // (en Livraison, tout droit est possible aux carrefours en croix)
    const crossing = activeTrack.legAt(playerS);
    if (
      crossing.turn === 0 &&
      !crossing.options.includes(0) &&
      playerS > crossing.sArcStart + (crossing.wallHit ?? WALL_HIT)
    ) {
      endGame();
    }

    // Nouvelle rue : si les couloirs changent (2, 3 ou 4 couloirs, terre-plein ou non), la moto glisse vers
    // le couloir autorisé le plus proche (avec un terre-plein : un des 2 couloirs de droite)
    if (crossing !== currentLeg) {
      const lanes = crossing.lanes ?? LANE_COUNT;
      const median = crossing.median ?? 0;
      const width = crossing.laneWidth ?? LANE_WIDTH;
      const changed =
        lanes !== (currentLeg?.lanes ?? LANE_COUNT) ||
        median !== (currentLeg?.median ?? 0) ||
        width !== (currentLeg?.laneWidth ?? LANE_WIDTH);
      currentLeg = crossing;
      if (changed && started) {
        let nearest = firstLane();
        for (let i = firstLane(); i < lanes; i++) {
          const gap = Math.abs(laneXOf(i, lanes, median, width) - player.position.x);
          if (gap < Math.abs(laneXOf(nearest, lanes, median, width) - player.position.x)) nearest = i;
        }
        currentLane = nearest;
        startLaneChange();
      }
    }

    const meters = Math.floor(distance);
    if (meters !== displayedDistance) {
      displayedDistance = meters;
      distanceDisplay.textContent = `${meters} m`;
    }

    // Roues : roulement sans glissement, angle = distance parcourue / rayon
    // (rotation négative autour de X = le haut de la roue part vers l'avant, -Z)
    const spin = step / bike.wheelRadius / 2; // réduit de moitié
    for (const wheel of wheels) {
      if (bike.wheelAxis === 'y') wheel.rotateY(bike.spinSign * spin);
      else wheel.rotateX(bike.spinSign * spin);
    }

    // Fumée : émise une fois la moto chargée, suit le couloir du joueur
    if (wheels.length) {
      exhaustWorld.copy(bike.exhaust);
      player.localToWorld(exhaustWorld); // suit aussi l'inclinaison de la moto
      smoke.update(delta, speed, exhaustWorld);
    }

    // Glissement vers le couloir cible, en LANE_CHANGE_DURATION secondes
    laneChange.t = Math.min(1, laneChange.t + delta / LANE_CHANGE_DURATION);
    const t = laneChange.t;
    const shift = laneChange.to - laneChange.from;
    player.position.x = laneChange.from + shift * easeInOut(t);
    // Sur le trottoir, la moto est posée sur sa bordure (hauteur SIDEWALK_HEIGHT) ; elle en descend en
    // passant le bord de la route
    const roadEdge = roadHalfWidth();
    player.position.y =
      SIDEWALK_HEIGHT * THREE.MathUtils.clamp((Math.abs(player.position.x) - roadEdge + 0.3) / 0.6, 0, 1);

    // Sens et ampleur du changement (1 = un couloir entier)
    const amount = THREE.MathUtils.clamp(shift / LANE_WIDTH, -1, 1);

    // 1) L'avant pivote d'abord vers le couloir visé (rotation autour de l'axe vertical) :
    //    pic au premier quart, redressé avant l'arrivée
    const steerPhase = THREE.MathUtils.clamp(t / STEER_END, 0, 1);
    const targetSteer = -amount * MAX_STEER * Math.sin(Math.PI * steerPhase);
    player.rotation.y = THREE.MathUtils.damp(player.rotation.y, targetSteer, 20, delta);

    // 2) Puis la moto se penche (rotation autour de l'axe avant ; pivot au sol) :
    //    démarre après l'avant, pic après le milieu, revient droite à l'arrivée
    const leanPhase = THREE.MathUtils.clamp((t - LEAN_START) / (1 - LEAN_START), 0, 1);
    let targetLean = -amount * MAX_LEAN * Math.sin(Math.PI * leanPhase);

    // 3) Dans un virage du parcours, la moto se penche vers l'intérieur.
    // Le circuit est fermé : playerS continue de croître après un tour alors que legAt() raisonne modulo
    // la longueur du circuit. Sans ce modulo ici, la phase du virage dépasserait 1 et son sinus changerait
    // de signe : la moto se pencherait à gauche juste après le deuxième virage.
    const trackLength = activeTrack.length;
    const trackS = trackLength ? ((playerS % trackLength) + trackLength) % trackLength : playerS;
    const leg = activeTrack.legAt(trackS);
    if (trackS > leg.sArcStart) {
      const turnPhase = (trackS - leg.sArcStart) / (leg.sEnd - leg.sArcStart);
      const turnSide = leg.turn === UTURN ? -leg.uturnSide : leg.turn; // sens du demi-tour
      targetLean += -turnSide * TURN_LEAN * Math.sin(Math.PI * turnPhase);
    }
    player.rotation.z = THREE.MathUtils.damp(player.rotation.z, targetLean, 20, delta);

    // Bidons d'essence (Livraison) : ramassés en roulant dessus (position de la moto sur la carte)
    if (delivery) {
      activeTrack.pose(playerS, player.position.x, minimapPoint);
      const picked = fuelCans.update(gameTime, minimapPoint.x, minimapPoint.z);
      if (picked) {
        setFuel(fuel + picked * CAN_FUEL);
        // Petit grossissement de la jauge (on relance l'animation CSS)
        fuelGauge.classList.remove('refuel');
        void fuelGauge.offsetWidth;
        fuelGauge.classList.add('refuel');
      }

      // Flèche de livraison : déclenchée dans les deux sens. La moto s'arrête sur le trottoir le plus
      // proche (celui de gauche si elle arrive à contresens) pour livrer
      const hit = deliveryPoints.update(gameTime, minimapPoint.x, minimapPoint.z);
      if (hit >= 0 && started && !deliveryState) {
        stopKind = deliveryPoints.kindOf(hit);
        unloadingLabel.textContent =
          stopKind === 'pickup' ? 'Chargement en cours' : stopKind === 'junior' ? 'Rencontre en cours' : 'Livraison en cours';
        deliveryPoints.remove(hit);
        refreshGuide(); // vers l'objectif suivant
        deliveryState = 'braking';
        started = false;
        parkedSide = player.position.x >= 0 ? 1 : -1;
        currentLane = parkedSide > 0 ? laneCount() : -1;
        startLaneChange();
      }

      // Station essence : arrêt sur le point bleu, plein en REFUEL_TIME s. La station qu'on vient de quitter
      // est ignorée jusqu'à ce qu'on s'en soit éloigné (la moto repart en passant sur le point)
      if (ignoredStation >= 0 && stationPoints.distanceTo(ignoredStation, minimapPoint.x, minimapPoint.z) > STATION_REARM_DISTANCE) {
        ignoredStation = -1;
      }
      const station = stationPoints.update(gameTime, minimapPoint.x, minimapPoint.z, ignoredStation);
      if (station >= 0 && started && !deliveryState && getMoney() < missionData(currentMission).fuelPrice) {
        // Pas assez d'argent : pas de plein (la moto continue) ; message une seule fois par passage
        ignoredStation = station;
        showNotice(`Pas assez de Fric pour le plein (${missionData(currentMission).fuelPrice} Fric)`);
      } else if (station >= 0 && started && !deliveryState) {
        // Plein payé à l'arrivée sur le point
        addMoney(-missionData(currentMission).fuelPrice);
        showMoney(true);
        stopKind = 'fuel';
        stationIndex = station;
        ignoredStation = station; // flèche cachée pendant le plein : la caméra passerait dedans
        unloadingLabel.textContent = 'Plein en cours';
        deliveryState = 'braking';
        started = false;
        parkedSide = player.position.x >= 0 ? 1 : -1;
        currentLane = parkedSide > 0 ? laneCount() : -1;
        startLaneChange();
      }
    }

    // Circulation (Livraison) : les voitures roulent dans le réseau ; percuter une voiture = Game Over
    if (delivery) {
      if (!traffic && carModels && deliveryCity) {
        traffic = createTraffic(deliveryWorld, carModels, graph);
        traffic.reset(minimapPoint.x, minimapPoint.z);
      }
      if (traffic) {
        // Tant que la moto est garée sur le trottoir, elle ne bloque pas la circulation
        // et ne peut pas provoquer d'accident avec les voitures qui passent.
        traffic.update(delta, minimapPoint.x, minimapPoint.z, false, started);
        if (started && traffic.hits(minimapPoint.x, minimapPoint.z)) endGame('Accident !');
      }
    }

  }

  // Ligne de guidage (premières missions de Livraison)
  if (gameMode === 'delivery' && !inMenu && !gameOver && guide) guide.update(activeTrack, playerS, gameTime);

  // Carte (Livraison), affichée seulement dans le panneau Pause : position de la moto, couloir compris
  // (x → x de la carte, z → y)
  if (gameMode === 'delivery' && !inMenu && paused) {
    const theta = activeTrack.pose(playerS, player.position.x, minimapPoint);
    minimap.update(minimapPoint.x, minimapPoint.z, theta, deliveryPoints.active(), stationPoints.active());
  }
  // Carte du circuit (Défi), affichée seulement dans le panneau Pause
  if (gameMode === 'challenge' && !inMenu && paused) {
    const theta = activeTrack.pose(playerS, player.position.x, minimapPoint);
    circuitMinimap.update(minimapPoint.x, minimapPoint.z, theta);
  }

  if (controls) controls.update();
  else if (inMenu) {
    placeMenuCamera(delta);
    // Circulation du survol : les voitures restent autour du point regardé et ne s'y arrêtent pas
    if (!traffic && carModels) {
      traffic = createTraffic(deliveryWorld, carModels, graph);
      traffic.reset(menuFocus.x, menuFocus.z);
    }
    traffic?.update(delta, menuFocus.x, menuFocus.z, true);
  } else updateCamera(delta);

  applySpeedEffect(delta, speedEffect);
  updateEngineAudio(delta, engineAccelerating);
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

// Sauvegarde des joueurs dans Firebase (cloudSave.js : compte anonyme, document Firestore players/{uid}). Chargée à
// part pour ne pas retarder le démarrage ; sans réseau, le jeu garde sa sauvegarde du navigateur (localStorage).
// Si la sauvegarde du serveur est plus récente, elle remplace celle du navigateur : argent, moto, missions.
function restoreSave(data) {
  setMoney(data.money);
  showMoney();
  const name = savedBike(Object.keys(BIKES));
  if (name && name !== bikeName) {
    bikeName = name;
    selectBike?.(name);
    garage.select(name);
  }
  if (document.body.classList.contains('in-missions')) showMissions();
}
// Compte du joueur (bouton en haut du menu) : anonyme au départ, à lier à Google pour ne pas perdre sa
// sauvegarde et ses Fric (navigateur vidé, autre appareil). Messages dans #account-note.
const accountButton = document.getElementById('account-button');
accountButton.hidden = !ONLINE_ENABLED;
const accountNote = document.getElementById('account-note');
let account = { linked: false };
let accountNoteTimer = 0;
function showAccountNote(text, duration = 6000) {
  accountNote.textContent = text;
  accountNote.hidden = false;
  clearTimeout(accountNoteTimer);
  if (duration) accountNoteTimer = setTimeout(() => (accountNote.hidden = true), duration);
}
function showAccount(info) {
  account = info;
  accountButton.classList.toggle('linked', info.linked);
  const photo = accountButton.querySelector('.account-photo');
  const initial = accountButton.querySelector('.account-initial');
  photo.hidden = !(info.linked && info.photo);
  if (info.linked && info.photo) photo.src = info.photo;
  initial.hidden = !info.linked || Boolean(info.photo);
  initial.textContent = (info.name || info.email || '?').charAt(0).toUpperCase();
  accountButton.title = info.linked ? `Connecté avec Google : ${info.email}` : 'Se connecter avec Google';
}
// Messages des erreurs de connexion Google les plus courantes
const GOOGLE_ERRORS = {
  'auth/popup-closed-by-user': 'Connexion annulée.',
  'auth/cancelled-popup-request': 'Connexion annulée.',
  'auth/popup-blocked': 'La fenêtre de connexion a été bloquée : autorise les fenêtres pop-up pour ce site, puis réessaie.',
  'auth/operation-not-allowed': 'La connexion Google n’est pas encore activée pour ce jeu.',
  'auth/unauthorized-domain': 'Ce site n’est pas encore autorisé pour la connexion Google.',
  'auth/network-request-failed': 'Pas de connexion internet : réessaie plus tard.',
  'auth/web-storage-unsupported': 'Ce navigateur bloque la connexion : ouvre le jeu dans Chrome ou Safari.',
};
accountButton.addEventListener('click', async () => {
  if (account.linked) {
    showAccountNote(`Connecté avec Google (${account.email}) : ta progression et tes Fric sont sauvegardés sur ce compte.`);
    return;
  }
  // cloudApi plutôt que « await cloud » : la fenêtre Google doit s'ouvrir sans attente après le clic, sinon
  // le navigateur la bloque (Safari surtout)
  const api = cloudApi;
  if (!api) return showAccountNote('Sauvegarde pas encore prête : réessaie dans quelques secondes.');
  showAccountNote('Connexion à Google…', 0);
  try {
    const result = await api.linkGoogle((fric) =>
      window.confirm(
        'Ce compte Google a déjà une partie (sur un autre appareil). La charger ? La progression de cet appareil sera remplacée' +
          (fric > 0 ? ` et les ${formatFric(fric)} Fric de cet appareil resteront sur l’ancien compte.` : '.')
      )
    );
    if (result === 'linked') showAccountNote('Compte Google lié : ta progression et tes Fric sont maintenant sauvegardés.');
    else if (result === 'switched') showAccountNote('Partie du compte Google chargée.');
    else showAccountNote('Connexion annulée : tu restes sur la partie de cet appareil.');
  } catch (error) {
    console.warn('Connexion Google impossible', error.code ?? error);
    showAccountNote(GOOGLE_ERRORS[error.code] ?? `Connexion impossible pour le moment (${error.code ?? error.message}).`);
  }
});

// cloud : { idToken, reloadFric, linkGoogle } (cloudSave.js), ou null si Firebase n'a pas pu se charger
let cloudApi = null; // même chose, une fois chargé
const cloud = ONLINE_ENABLED
  ? import('./cloudSave.js')
      .then(({ startCloudSave }) => (cloudApi = startCloudSave(restoreSave, setFric, showAccount)))
      .catch((error) => {
        console.warn('Sauvegarde Firebase indisponible', error);
        return null;
      })
  : Promise.resolve(null);

// Appel d'une fonction serveur de la Boutique (api/*.js sur Vercel), avec le jeton Firebase du joueur
async function shopRequest(path, body) {
  const api = await cloud;
  const token = await api?.idToken();
  if (!token) throw new Error('Connexion au compte impossible');
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? `Erreur ${response.status}`);
  return data;
}

// Achat d'un pack : le serveur crée le paiement FedaPay, le joueur part sur la page de paiement (même onglet)
async function buyPack(pack) {
  showShopNote(`Ouverture du paiement : ${formatFric(pack.fric)} Fric pour ${formatFric(pack.price)} FCFA…`);
  try {
    const { url } = await shopRequest('/api/create-payment', { packId: pack.id });
    window.location.href = url;
  } catch (error) {
    showShopNote(`Paiement impossible pour le moment (${error.message}). Réessaie plus tard.`);
  }
}

// Retour de la page de paiement FedaPay (?paiement=fedapay&id=…&status=…) : la Boutique s'ouvre, le serveur
// vérifie la transaction auprès de FedaPay et crédite les Fric, puis le solde est relu
async function checkPaymentReturn() {
  const params = new URLSearchParams(location.search);
  if (params.get('paiement') !== 'fedapay') return;
  history.replaceState(null, '', location.pathname); // adresse propre (pas de nouvelle vérification au rechargement)
  const id = params.get('id');
  document.body.classList.add('in-shop');
  if (!id) return showShopNote('Paiement annulé.');
  showShopNote('Paiement en cours de vérification…');
  try {
    const result = await shopRequest('/api/confirm-payment', { id });
    await (await cloud)?.reloadFric();
    if (result.credited) showShopNote(`Paiement réussi : +${formatFric(result.fric)} Fric !`);
    else if (result.status === 'pending') showShopNote('Paiement en attente : tes Fric arriveront dès sa validation.');
    else showShopNote("Paiement non abouti : aucun montant n'a été crédité.");
  } catch (error) {
    showShopNote(`Vérification impossible pour le moment (${error.message}). Tes Fric arriveront dès que le paiement sera confirmé.`);
  }
}
if (SHOP_ENABLED) checkPaymentReturn();

// Nom du jeu choisi dans l'admin (réglage gameName ; « ctnRacer » = nom de développement) : logo du menu, écran de
// chargement et onglet du navigateur
function showGameName(name) {
  const [first, second] = splitGameName(name);
  for (const title of document.querySelectorAll('#menu .title, #loader .loader-title')) {
    title.textContent = first;
    if (second) title.appendChild(document.createElement('span')).textContent = second;
    title.classList.remove('pending');
  }
  document.title = name;
}
showGameName(settings.gameName);

if (import.meta.env.DEV) {
  // Aide au réglage du décor des circuits : permet de vérifier que la map sauvegardée est bien rejouée.
  window.__gameDebug = () => ({
    mode: gameMode,
    speedKmh: Math.round(speed * 3.6),
    speedLimitKmh: Math.round(speedLimit * 3.6),
    throttle: Math.round(throttle * 100), // position du gaz en %
    gasHeld,
    cinematic: circuitCinematic
      ? {
          time: Math.round(circuitCinematic.time * 100) / 100,
          duration: circuitCinematic.take.duration,
          fading: circuitCinematic.fading,
          camera: camera.position.toArray().map((value) => Math.round(value)),
        }
      : null,
    cinematics: Object.keys(savedCircuitCinematics),
    decor: circuitDecorGroup.children.map((object) => ({
      position: object.position.toArray(),
      scale: object.scale.x,
      visible: circuitWorld.visible,
    })),
  });
}

showMenuScene(); // le jeu s'ouvre sur le menu : survol de la ville
animate();
