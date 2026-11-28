import * as THREE from 'three';
import {
  createPavedMaterial,
  ROAD_HALF_WIDTH,
  ROAD_REPEAT,
  LANE_COUNT,
  LANE_WIDTH,
  CHUNK_LENGTH,
} from './road.js';
import { applyWorldBend } from './worldBend.js';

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
export const CIRCUIT_START = STRAIGHT / 2; // milieu de la ligne droite du haut, comme dans circuit_1.svg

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
    lanes: LANE_COUNT,
    laneWidth: LANE_WIDTH,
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

// Route du circuit : une bande continue (pavés de l'atlas), des bordures rouge/blanc et une ligne
// de départ en damier. Tout est statique ; le monde entier est ensuite déplacé/tourné par placeWorld().
export function createCircuitRoad(world, track) {
  const group = new THREE.Group();
  world.add(group);

  const half = ROAD_HALF_WIDTH;
  const roadWidth = 2 * half;
  const curbWidth = 1.2;
  const paveTile = 2;
  const sampleCount = Math.ceil(CIRCUIT_LENGTH / 4);
  const textureTurns = Math.round(CIRCUIT_LENGTH / CHUNK_LENGTH);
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
    roadUvs.push(roadWidth / paveTile, v);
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
  const roadMaterial = createPavedMaterial(
    new THREE.Vector2(roadWidth / paveTile, ROAD_REPEAT.y)
  );
  group.add(new THREE.Mesh(roadGeometry, roadMaterial));

  // --- Bordures, ligne médiane et ligne de départ (couleurs par sommet) ---
  const colorPositions = [];
  const colorValues = [];
  const colorIndices = [];
  const white = new THREE.Color(0xffffff);
  const red = new THREE.Color(0xe53935);
  const yellow = new THREE.Color(0xffd45e);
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

  // Ligne médiane pointillée
  const dashStep = 8;
  for (let s = 0; s < CIRCUIT_LENGTH; s += dashStep) {
    strip(s, Math.min(s + dashStep * 0.55, CIRCUIT_LENGTH), -0.12, 0.12, yellow);
  }

  // Départ / arrivée : damier 8 × 4 traversant la route
  const startDepth = 2.4;
  const cols = 8;
  const rows = 4;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const s0 = CIRCUIT_START - startDepth / 2 + (row * startDepth) / rows;
      const s1 = CIRCUIT_START - startDepth / 2 + ((row + 1) * startDepth) / rows;
      const l0 = -half + (col * roadWidth) / cols;
      const l1 = -half + ((col + 1) * roadWidth) / cols;
      strip(s0, s1, l0, l1, (row + col) % 2 ? black : white);
    }
  }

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
