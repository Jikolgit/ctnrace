import * as THREE from 'three';
import { applyWorldBend } from './worldBend.js';
import { createStreetLights } from './streetLights.js';
import { createAsphaltTexture, ASPHALT_TILE } from './deliveryCity.js';

// Circuit fermé du mode Défi : un « stade » (deux lignes droites reliées par deux demi-cercles),
// calqué sur le SVG circuit_1.svg. Contrairement à track.js, il n'y a ni carrefour ni choix de virage :
// la route tourne en continu, le joueur reste sur la ligne médiane du parcours.
//
// Repère : theta = rotation autour de Y, direction = (-sin θ, 0, -cos θ) (θ = 0 : vers -Z),
// droite = (cos θ, 0, -sin θ). Le sens de course est celui des aiguilles d'une montre vu du ciel.

const RADIUS = 65; // rayon de la ligne médiane dans les virages (m)
// Même rapport que circuit_1.svg : ligne droite de 700 px pour un rayon de 170 px.
const STRAIGHT = (700 / 170) * RADIUS; // longueur de chaque ligne droite (m)
export const CIRCUIT_RADIUS = RADIUS;
export const CIRCUIT_STRAIGHT = STRAIGHT;
const ARC = Math.PI * RADIUS; // longueur d'un demi-cercle (m)
export const CIRCUIT_LENGTH = 2 * STRAIGHT + 2 * ARC;
export const CIRCUIT_START = STRAIGHT / 2; // position de départ de la moto, au milieu de la ligne droite du haut
export const CIRCUIT_FINISH = CIRCUIT_START + 5; // damier de départ/arrivée, 5 m devant la moto
export const CIRCUIT_HALF_WIDTH = 6; // chaussée du circuit : 12 m de large (indépendante de la Livraison)
const CIRCUIT_LANES = 3;
const CIRCUIT_LANE_WIDTH = (2 * CIRCUIT_HALF_WIDTH) / CIRCUIT_LANES; // 3 couloirs de 4 m

const rightOf = (theta) => ({ x: Math.cos(theta), z: -Math.sin(theta) });
const wrap = (s) => ((s % CIRCUIT_LENGTH) + CIRCUIT_LENGTH) % CIRCUIT_LENGTH;

function makeSegment(kind, sStart, poseEnd, sEnd, sArcStart, theta, compute) {
  return {
    kind,
    sStart,
    poseEnd,
    sEnd, // fin du virage qui suit ce tronçon (utilisé par obstacles.js)
    sArcStart, // entrée dans le virage : -Infinity sur une ligne droite
    length: poseEnd - sStart,
    theta,
    turn: 1, // virage à droite : évite aussi qu'obstacles.js attende un choix de carrefour
    options: [1],
    lanes: CIRCUIT_LANES,
    laneWidth: CIRCUIT_LANE_WIDTH,
    median: 0,
    compute,
  };
}

const segments = [
  // Ligne droite du haut : de gauche à droite, face à +X (theta = -π/2)
  makeSegment('straight', 0, STRAIGHT, STRAIGHT + ARC, STRAIGHT, -Math.PI / 2, (s, lateral, out) => {
    const theta = -Math.PI / 2;
    out.set(-STRAIGHT / 2 + (s - 0), 0, -RADIUS);
    const right = rightOf(theta);
    out.x += lateral * right.x;
    out.z += lateral * right.z;
    return theta;
  }),
  // Virage de droite : centre (STRAIGHT/2, 0), angle φ de -π/2 à +π/2, theta de -π/2 à -3π/2
  makeSegment('arc', STRAIGHT, STRAIGHT + ARC, STRAIGHT + ARC, STRAIGHT, -Math.PI / 2, (s, lateral, out) => {
    const phi = -Math.PI / 2 + (s - STRAIGHT) / RADIUS;
    const theta = -Math.PI - phi;
    out.set(STRAIGHT / 2 + RADIUS * Math.cos(phi), 0, RADIUS * Math.sin(phi));
    const right = rightOf(theta);
    out.x += lateral * right.x;
    out.z += lateral * right.z;
    return theta;
  }),
  // Ligne droite du bas : de droite à gauche, face à -X (theta = +π/2)
  makeSegment(
    'bottom',
    STRAIGHT + ARC,
    STRAIGHT + ARC + STRAIGHT,
    2 * STRAIGHT + 2 * ARC,
    2 * STRAIGHT + ARC,
    Math.PI / 2,
    (s, lateral, out) => {
      const theta = Math.PI / 2;
      out.set(STRAIGHT / 2 - (s - (STRAIGHT + ARC)), 0, RADIUS);
      const right = rightOf(theta);
      out.x += lateral * right.x;
      out.z += lateral * right.z;
      return theta;
    }
  ),
  // Virage de gauche : centre (-STRAIGHT/2, 0), angle φ de +π/2 à 3π/2, theta de +π/2 à -π/2
  makeSegment(
    'arc',
    2 * STRAIGHT + ARC,
    CIRCUIT_LENGTH,
    CIRCUIT_LENGTH,
    2 * STRAIGHT + ARC,
    Math.PI / 2,
    (s, lateral, out) => {
      const phi = Math.PI / 2 + (s - (2 * STRAIGHT + ARC)) / RADIUS;
      const theta = Math.PI - phi;
      out.set(-STRAIGHT / 2 + RADIUS * Math.cos(phi), 0, RADIUS * Math.sin(phi));
      const right = rightOf(theta);
      out.x += lateral * right.x;
      out.z += lateral * right.z;
      return theta;
    }
  ),
];

export function createCircuitTrack() {
  function legAt(s) {
    const u = wrap(s);
    return segments.find((segment) => u < segment.poseEnd) ?? segments[segments.length - 1];
  }

  function pose(s, lateral, out) {
    const u = wrap(s);
    const segment = legAt(u);
    return segment.compute(u, lateral, out);
  }

  return {
    length: CIRCUIT_LENGTH,
    start: CIRCUIT_START,
    finish: CIRCUIT_FINISH,
    update() {}, // aucun carrefour : rien à créer ni à recycler en cours de course
    reset() {},
    pose,
    legAt,
    choose() {},
    pendingLeg() {
      return null;
    },
  };
}

// Route du circuit : une bande continue de goudron (même texture que les grandes routes de Livraison),
// des bordures rouge/blanc et un drapeau à damier flottant au-dessus de la ligne d'arrivée. Tout est statique ;
// le monde entier est ensuite déplacé/tourné par placeWorld().
export function createCircuitRoad(world, track) {
  const group = new THREE.Group();
  world.add(group);

  const half = CIRCUIT_HALF_WIDTH;
  const roadWidth = 2 * half;
  const curbWidth = 1.2;
  const sampleCount = Math.ceil(CIRCUIT_LENGTH / 4);
  const textureTurns = Math.max(1, Math.round(CIRCUIT_LENGTH / ASPHALT_TILE)); // motif raccordé au départ
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();

  // --- Chaussée ---
  const roadPositions = [];
  const roadUvs = [];
  const roadIndices = [];
  for (let i = 0; i <= sampleCount; i++) {
    const s = (i * CIRCUIT_LENGTH) / sampleCount;
    const v = (i * textureTurns) / sampleCount; // entier au retour au départ : motif raccordé
    track.pose(s, -half, a);
    roadPositions.push(a.x, a.y, a.z);
    roadUvs.push(0, v);
    track.pose(s, half, b);
    roadPositions.push(b.x, b.y, b.z);
    roadUvs.push(1, v);
    if (i < sampleCount) {
      const p = i * 2;
      roadIndices.push(p, p + 1, p + 3, p, p + 3, p + 2);
    }
  }
  const roadGeometry = new THREE.BufferGeometry();
  roadGeometry.setAttribute('position', new THREE.Float32BufferAttribute(roadPositions, 3));
  roadGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs, 2));
  roadGeometry.setIndex(roadIndices);
  roadGeometry.computeVertexNormals();
  const roadMaterial = applyWorldBend(
    new THREE.MeshStandardMaterial({
      map: createAsphaltTexture(2, 0, CIRCUIT_HALF_WIDTH),
      roughness: 0.95,
      metalness: 0,
    })
  );
  group.add(new THREE.Mesh(roadGeometry, roadMaterial));

  // --- Bordures et ligne de départ (couleurs par sommet) ---
  // Le marquage blanc (bords et tirets médians) vient directement de la texture de goudron, comme en Livraison.
  const colorPositions = [];
  const colorValues = [];
  const colorIndices = [];
  const white = new THREE.Color(0xffffff);
  const red = new THREE.Color(0xe53935);
  const black = new THREE.Color(0x111111);

  function addQuad(p0, p1, p2, p3, color) {
    const start = colorPositions.length / 3;
    for (const p of [p0, p1, p2, p3]) {
      colorPositions.push(p.x, p.y, p.z);
      colorValues.push(color.r, color.g, color.b);
    }
    // Ordre des sommets pour une normale vers le haut (la route est dans le plan XZ)
    const upward =
      (p1.x - p0.x) * (p2.z - p0.z) - (p1.z - p0.z) * (p2.x - p0.x) < 0;
    if (upward) colorIndices.push(start, start + 1, start + 2, start, start + 2, start + 3);
    else colorIndices.push(start, start + 2, start + 1, start, start + 3, start + 2);
  }

  const q0 = new THREE.Vector3();
  const q1 = new THREE.Vector3();
  const q2 = new THREE.Vector3();
  const q3 = new THREE.Vector3();
  function strip(s0, s1, l0, l1, color) {
    track.pose(s0, l0, q0);
    track.pose(s0, l1, q1);
    track.pose(s1, l0, q2);
    track.pose(s1, l1, q3);
    addQuad(q0, q1, q3, q2, color);
  }

  // Bordures alternées de part et d'autre de la chaussée
  const curbStep = 4;
  const curbCount = Math.ceil(CIRCUIT_LENGTH / curbStep);
  for (let i = 0; i < curbCount; i++) {
    const s0 = (i * CIRCUIT_LENGTH) / curbCount;
    const s1 = ((i + 1) * CIRCUIT_LENGTH) / curbCount;
    const color = i % 2 ? white : red;
    strip(s0, s1, -half - curbWidth, -half, color);
    strip(s0, s1, half, half + curbWidth, color);
  }

  // Arrivée : drapeau à damier flottant, 3 m au-dessus du sol, sur toute la largeur de la route.
  // Il remplace l'ancien damier peint au sol, est opaque à 50 %, ondule horizontalement de la droite vers
  // la gauche (côté +latéral vers -latéral) et flotte verticalement sur 20 cm (haut ↔ bas).
  const flagPositions = [];
  const flagColors = [];
  const flagIndices = [];
  const flagLaterals = [];
  const flagBottom = 3;
  const flagHeight = 1.6;
  const checkCols = 8;
  const checkRows = 4;
  const subdiv = 4; // chaque case du damier est découpée en 4 × 4 quads pour une vague fluide
  const flagCols = checkCols * subdiv;
  const flagRows = checkRows * subdiv;
  const flagPoint = new THREE.Vector3();
  function flagCorner(lateral, y) {
    track.pose(CIRCUIT_FINISH, lateral, flagPoint);
    flagPoint.y = y;
    flagLaterals.push(lateral);
    return [flagPoint.x, flagPoint.y, flagPoint.z];
  }
  function addFlagQuad(l0, l1, y0, y1, color) {
    const start = flagPositions.length / 3;
    for (const p of [flagCorner(l0, y0), flagCorner(l1, y0), flagCorner(l1, y1), flagCorner(l0, y1)]) {
      flagPositions.push(...p);
      flagColors.push(color.r, color.g, color.b);
    }
    flagIndices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  }
  for (let row = 0; row < flagRows; row++) {
    const y0 = flagBottom + (row * flagHeight) / flagRows;
    const y1 = flagBottom + ((row + 1) * flagHeight) / flagRows;
    for (let col = 0; col < flagCols; col++) {
      const l0 = -half + (col * roadWidth) / flagCols;
      const l1 = -half + ((col + 1) * roadWidth) / flagCols;
      const checkCol = Math.floor(col / subdiv);
      const checkRow = Math.floor(row / subdiv);
      addFlagQuad(l0, l1, y0, y1, (checkRow + checkCol) % 2 ? black : white);
    }
  }
  const flagGeometry = new THREE.BufferGeometry();
  flagGeometry.setAttribute('position', new THREE.Float32BufferAttribute(flagPositions, 3));
  flagGeometry.setAttribute('color', new THREE.Float32BufferAttribute(flagColors, 3));
  flagGeometry.setIndex(flagIndices);
  flagGeometry.computeVertexNormals();
  const flagMaterial = applyWorldBend(
    new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.9, metalness: 0, side: THREE.DoubleSide,
      transparent: true, opacity: 0.5, depthWrite: false,
    })
  );
  group.add(new THREE.Mesh(flagGeometry, flagMaterial));

  // Onde horizontale : le drapeau ondule dans le sens de la piste, avec une vague qui court le long de sa largeur.
  const flagBase = flagPositions.slice();
  const flagPos = flagGeometry.attributes.position;
  const flagTheta = track.pose(CIRCUIT_FINISH, 0, new THREE.Vector3());
  const waveX = -Math.sin(flagTheta);
  const waveZ = -Math.cos(flagTheta);
  group.userData.updateFlag = (time) => {
    const array = flagPos.array;
    const floatY = 0.1 * Math.sin(time * 1.5); // 20 cm de course totale, du haut vers le bas
    for (let i = 0; i < flagLaterals.length; i++) {
      // + time : la phase décroît en x, donc la vague va de la droite (+latéral) vers la gauche.
      const offset = 0.35 * Math.sin(flagLaterals[i] * 2.1 + time * 4);
      const j = i * 3;
      array[j] = flagBase[j] + waveX * offset;
      array[j + 1] = flagBase[j + 1] + floatY;
      array[j + 2] = flagBase[j + 2] + waveZ * offset;
    }
    flagPos.needsUpdate = true;
    flagGeometry.computeVertexNormals();
  };

  const colorGeometry = new THREE.BufferGeometry();
  colorGeometry.setAttribute('position', new THREE.Float32BufferAttribute(colorPositions, 3));
  colorGeometry.setAttribute('color', new THREE.Float32BufferAttribute(colorValues, 3));
  colorGeometry.setIndex(colorIndices);
  colorGeometry.computeVertexNormals();
  const colorMaterial = applyWorldBend(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 })
  );
  group.add(new THREE.Mesh(colorGeometry, colorMaterial));

  return group;
}

// Lampadaires du Circuit 1 : un tous les 50 m environ, de chaque côté de la route, avec le bras orienté
// vers la chaussée. Le pas est réparti uniformément sur la boucle fermée pour éviter un trou au raccord.
export function createCircuitLamps(world, template, track) {
  const LAMP_STEP = 50; // m entre deux lampadaires d'un même côté
  const LAMP_LATERAL = CIRCUIT_HALF_WIDTH + 1.8; // au-delà des bordures (6 + 1,2 m)
  const count = Math.round(CIRCUIT_LENGTH / LAMP_STEP);
  const spots = [];
  const left = new THREE.Vector3();
  const right = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const s = (i * CIRCUIT_LENGTH) / count;
    // `pose` renvoie theta : le bras du modèle (+X) suit right(theta) = (cos θ, -sin θ).
    // À gauche de la route, on pointe vers +right(theta) ; à droite, vers -right(theta).
    const leftTheta = track.pose(s, -LAMP_LATERAL, left);
    spots.push({ x: left.x, y: 0, z: left.z, angle: leftTheta });
    const rightTheta = track.pose(s, LAMP_LATERAL, right);
    spots.push({ x: right.x, y: 0, z: right.z, angle: rightTheta + Math.PI });
  }
  return createStreetLights(world, template, spots);
}
