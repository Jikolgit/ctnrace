import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// Première étape du nouvel éditeur : une surface vierge avec le même sol et la même grille
// que le visualiseur du Circuit 1. Aucun tracé ni décor n'est créé pour le moment.
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x15181c);
scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 1.4));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(120, 260, 90);
scene.add(sun);

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(1000, 1000).rotateX(-Math.PI / 2),
  new THREE.MeshStandardMaterial({ color: 0x2b3130, roughness: 1 })
);
ground.position.y = -0.03;
scene.add(ground);

const grid = new THREE.GridHelper(800, 80, 0x3a4048, 0x262b31);
grid.position.y = 0.01;
scene.add(grid);

const camera = new THREE.PerspectiveCamera(45, 1, 0.5, 4000);
camera.position.set(520, 430, 520);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.autoRotate = false;
controls.maxPolarAngle = Math.PI / 2 - 0.02;
controls.target.set(0, 0, 0);
controls.update();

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

renderer.setAnimationLoop(() => {
  controls.update();
  renderer.render(scene, camera);
});
