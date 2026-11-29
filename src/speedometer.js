// Compteur de vitesse : fond noir, graduations blanches, aiguille et valeur numérique.
// Construit en SVG. Le cadran peut être regradué (setSpeedometerLimit) : 60 km/h pour les motos
// habituelles en Livraison, 80 km/h en mode Défi (toutes les motos ont le même turbo, 80 km/h en 5 s).
const NS = 'http://www.w3.org/2000/svg';
const CX = 100;
const CY = 100;
let MAX_KMH = 60; // fin du cadran, modifiable par setSpeedometerLimit()
const START_ANGLE = -135; // degrés depuis le haut, sens horaire (0 en bas à gauche)
const END_ANGLE = 135;

const toAngle = (kmh) => START_ANGLE + (Math.min(kmh, MAX_KMH) / MAX_KMH) * (END_ANGLE - START_ANGLE);
const polar = (r, deg) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [CX + r * Math.cos(a), CY + r * Math.sin(a)];
};

function el(name, attrs = {}, parent) {
  const node = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  if (parent) parent.appendChild(node);
  return node;
}

let svg = null;
let graduations = null;
let needle = null;
let valueText = null;
let shownKmh = -1;
let lastKmh = 0;

// Redessine uniquement les graduations, en gardant leur place dans le SVG (derrière l'aiguille).
function drawGraduations() {
  graduations.replaceChildren();
  // Graduations tous les 10 km/h, chiffres tous les 20 km/h
  for (let v = 0; v <= MAX_KMH; v += 10) {
    const a = toAngle(v);
    const [x1, y1] = polar(72, a);
    const [x2, y2] = polar(85, a);
    el('line', { x1, y1, x2, y2, stroke: '#fff', 'stroke-width': 3, 'stroke-linecap': 'round' }, graduations);
    if (v % 20 === 0) {
      const [tx, ty] = polar(58, a);
      const t = el('text', {
        x: tx, y: ty + 5, 'text-anchor': 'middle', 'font-size': 15, 'font-weight': 'bold',
        'font-family': 'system-ui, sans-serif', fill: '#fff',
      }, graduations);
      t.textContent = v;
    }
  }
}

export function createSpeedometer() {
  const root = document.createElement('div');
  root.id = 'speedo';
  root.setAttribute('aria-label', 'Compteur de vitesse');
  svg = el('svg', { viewBox: '0 0 200 200', 'aria-hidden': 'true' }, root);

  // Fond noir
  el('circle', { cx: CX, cy: CY, r: 96, fill: '#000' }, svg);
  graduations = el('g', {}, svg);
  drawGraduations();

  // Valeur numérique et unité
  valueText = el('text', {
    x: CX, y: 138, 'text-anchor': 'middle', 'font-size': 26, 'font-weight': 'bold',
    'font-family': 'system-ui, sans-serif', fill: '#fff',
  }, svg);
  valueText.textContent = '0';
  const unit = el('text', {
    x: CX, y: 156, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 'bold',
    'font-family': 'system-ui, sans-serif', fill: '#aaa',
  }, svg);
  unit.textContent = 'KM/H';

  // Aiguille blanche (tourne autour du centre) et moyeu
  needle = el('g', { transform: `rotate(${START_ANGLE} ${CX} ${CY})` }, svg);
  el('polygon', { points: `${CX - 2},${CY + 10} ${CX + 2},${CY + 10} ${CX},${CY - 78}`, fill: '#fff' }, needle);
  el('circle', { cx: CX, cy: CY, r: 6, fill: '#fff' }, svg);

  // Placé avant le message de départ (#start-hint) : lui et les éléments qui suivent dans la page (boutons tactiles,
  // panneaux Pause, fin de mission...) passent par-dessus le compteur
  document.body.insertBefore(root, document.getElementById('start-hint') ?? document.getElementById('touch-controls'));
  return root;
}

// Change l'échelle du cadran (60 ou 80 km/h) et redessine les graduations.
export function setSpeedometerLimit(maxKmh) {
  if (!svg || !Number.isFinite(maxKmh) || maxKmh <= 0) return;
  const limit = Math.round(maxKmh);
  if (limit === MAX_KMH) return;
  MAX_KMH = limit;
  drawGraduations();
  shownKmh = -1; // force la mise à jour de l'aiguille et du chiffre avec la nouvelle échelle
  updateSpeedometer(lastKmh);
}

// kmh : vitesse à afficher (nombre ≥ 0). L'aiguille suit la valeur exacte, le chiffre est arrondi.
export function updateSpeedometer(kmh) {
  if (!needle) return;
  const value = Math.max(0, kmh);
  lastKmh = value;
  const shown = Math.round(value);
  if (shown !== shownKmh) {
    shownKmh = shown;
    valueText.textContent = shown;
  }
  needle.setAttribute('transform', `rotate(${toAngle(value)} ${CX} ${CY})`);
}
