import { CIRCUIT_STRAIGHT } from './circuitTrack.js';

// Mini-carte du mode Défi : elle reprend exactement le tracé de circuit_1.svg (mêmes coordonnées,
// mêmes épaisseurs) et ajoute la flèche du joueur. Ainsi la forme affichée en pause est identique
// à l'aperçu de l'écran de sélection.

const WIDTH = 400; // résolution interne
const HEIGHT = 150; // 1120 × 420 (viewBox du SVG) réduit à 400 px de large

// viewBox="40 200 1120 420" → canvas 400 × 150
const K = WIDTH / 1120; // = HEIGHT / 420 : même échelle en x et en y
const sx = (x) => (x - 40) * K;
const sy = (y) => (y - 200) * K;

// Le circuit 3D et le SVG ont le même rapport : 700 unités SVG pour STRAIGHT mètres.
const SVG_PER_METER = 700 / CIRCUIT_STRAIGHT;

export function createCircuitMinimap(canvas, track) {
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');

  function drawPlan() {
    const plan = document.createElement('canvas');
    plan.width = WIDTH;
    plan.height = HEIGHT;
    const c = plan.getContext('2d');

    // Fond du SVG : transparent dans circuit_1.svg ; on garde un vert discret pour la lisibilité
    c.fillStyle = '#9fc177';
    c.fillRect(0, 0, WIDTH, HEIGHT);

    // Tracé exact du SVG :
    // M 250 240 L 950 240 A 170 170 0 0 1 950 580 L 250 580 A 170 170 0 0 1 250 240 Z
    function traceCircuit() {
      c.beginPath();
      c.moveTo(sx(250), sy(240));
      c.lineTo(sx(950), sy(240));
      c.arc(sx(950), sy(410), 170 * K, -Math.PI / 2, Math.PI / 2, false);
      c.lineTo(sx(250), sy(580));
      c.arc(sx(250), sy(410), 170 * K, Math.PI / 2, (3 * Math.PI) / 2, false);
      c.closePath();
    }

    c.lineJoin = 'round';
    c.lineCap = 'butt';
    traceCircuit();
    c.strokeStyle = '#ffffff';
    c.lineWidth = 62 * K;
    c.stroke();
    c.setLineDash([26 * K, 26 * K]);
    c.strokeStyle = '#e53935';
    c.lineWidth = 62 * K;
    c.stroke();
    c.setLineDash([]);
    c.strokeStyle = '#2f3437';
    c.lineWidth = 46 * K;
    c.stroke();
    c.strokeStyle = '#454b4f';
    c.lineWidth = 40 * K;
    c.globalAlpha = 0.55;
    c.stroke();
    c.globalAlpha = 1;
    c.setLineDash([26 * K, 24 * K]);
    c.strokeStyle = '#ffd45e';
    c.lineWidth = 3 * K;
    c.stroke();
    c.setLineDash([]);

    // Damier de départ (rect x=589 y=209 w=22 h=62 dans le SVG)
    const x0 = sx(589);
    const y0 = sy(209);
    const w = 22 * K;
    const h = 62 * K;
    const cols = 2;
    const rows = 4;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        c.fillStyle = (row + col) % 2 ? '#ffffff' : '#111111';
        c.fillRect(x0 + (col * w) / cols, y0 + (row * h) / rows, w / cols, h / rows);
      }
    }
    return plan;
  }

  const plan = drawPlan();

  // x, z : position du joueur dans le repère du circuit ; theta : direction (0 = vers le nord)
  function update(x, z, theta) {
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    ctx.drawImage(plan, 0, 0);

    const mapX = sx(600 + x * SVG_PER_METER);
    const mapY = sy(410 + z * SVG_PER_METER);

    ctx.save();
    ctx.translate(mapX, mapY);
    ctx.rotate(-theta);
    ctx.beginPath();
    ctx.moveTo(0, -13);
    ctx.lineTo(9, 9);
    ctx.lineTo(0, 4);
    ctx.lineTo(-9, 9);
    ctx.closePath();
    ctx.fillStyle = '#ffd23f';
    ctx.strokeStyle = '#1b1b1b';
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  }

  return { update };
}
