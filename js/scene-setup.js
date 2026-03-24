import * as THREE from 'three';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';

// Scene
export const scene = new THREE.Scene();
scene.background = new THREE.Color(0x060c14);
scene.fog = new THREE.FogExp2(0x060c14, 0.018);

export const vp = document.getElementById('viewport');
export const canvas = document.getElementById('c');
export const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NoToneMapping;

export const labelRenderer = new CSS2DRenderer();
labelRenderer.domElement.style.cssText = 'position:absolute;top:0;left:0;pointer-events:none';
vp.appendChild(labelRenderer.domElement);

export const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 150);
camera.position.set(-1.567, 2.643, 1.699);
camera.lookAt(-1.187, 2.164, 0.907);

// Lighting
export const ambientLight = new THREE.AmbientLight(0x1a2a3a, 1.2);
scene.add(ambientLight);
export const hemiLight = new THREE.HemisphereLight(0x1a304a, 0x080c10, 1.0);
scene.add(hemiLight);
export const sun = new THREE.DirectionalLight(0x7aaacf, 1.8);
sun.position.set(4, 10, 5);
sun.castShadow = true;
Object.assign(sun.shadow.camera, { near: 0.1, far: 50, left: -15, right: 15, top: 15, bottom: -5 });
sun.shadow.mapSize.set(2048, 2048);
scene.add(sun);

// Floor & grid
export const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(50, 50),
  new THREE.MeshStandardMaterial({ color: 0x080f1a, roughness: 0.9, metalness: 0.1 })
);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

export let grid = new THREE.GridHelper(50, 500, 0x0d2035, 0x0d2035);
grid.position.y = 0.001;
scene.add(grid);

export function replaceGrid(cellSize) {
  scene.remove(grid);
  grid = new THREE.GridHelper(50, Math.round(50 / cellSize), 0x0d2035, 0x0d2035);
  grid.position.y = 0.001;
  scene.add(grid);
  return grid;
}

// Operator ring
export const opRing = new THREE.Mesh(
  new THREE.RingGeometry(0.12, 0.18, 64),
  new THREE.MeshBasicMaterial({ color: 0x3a8acd, side: THREE.DoubleSide, transparent: true, opacity: 0.5 })
);
opRing.rotation.x = -Math.PI / 2;
opRing.position.y = 0.003;

// Layout group — holds monitors + consoles + dimension helpers.
// Moving / rotating this group repositions the entire layout in the room.
export const layoutGroup = new THREE.Group();
scene.add(layoutGroup);
layoutGroup.add(opRing);

// Sub-groups
export const consoleGroup = new THREE.Group();
layoutGroup.add(consoleGroup);

export const monitorGroup = new THREE.Group();
layoutGroup.add(monitorGroup);

export const frameGroup = new THREE.Group();
layoutGroup.add(frameGroup);

export const doorGroup = new THREE.Group();
layoutGroup.add(doorGroup);

export const dimGroup = new THREE.Group();
layoutGroup.add(dimGroup);

// Shared materials
export const matBezel = new THREE.MeshStandardMaterial({ color: 0x1a1a20, roughness: 0.45, metalness: 0.65 });
export const frameMat = new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.35, metalness: 0.85 });
export const casterMat = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.7, metalness: 0.3 });
export const woodMat = new THREE.MeshStandardMaterial({ color: 0x606060, roughness: 0.45, metalness: 0.15 });
export const hingeMat = new THREE.MeshStandardMaterial({ color: 0xc0a030, roughness: 0.3, metalness: 0.8 });

// Screen-glow point lights (only active when room lights are off)
export const screenGlowLights = [];
for (let i = 0; i < 5; i++) {
  const pl = new THREE.PointLight(0x9ac4e0, 0, 4, 2);
  pl.visible = false;
  scene.add(pl);
  screenGlowLights.push(pl);
}

// Top-view camera
export const topCam = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 200);

// Resize
export function resize() {
  const w = vp.clientWidth, h = vp.clientHeight;
  camera.aspect = w / h; camera.updateProjectionMatrix();
  renderer.setSize(w, h); labelRenderer.setSize(w, h);
}
window.addEventListener('resize', resize);
resize();
