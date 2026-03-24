import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { state } from './state.js';
import { EYE_Y } from './constants.js';
import {
  scene, renderer, camera, vp, floor, opRing, grid, replaceGrid,
  monitorGroup, consoleGroup, layoutGroup, frameGroup,
  ambientLight, hemiLight, sun, matBezel, frameMat, topCam
} from './scene-setup.js';

// Orbit controls
export const orbit = new OrbitControls(camera, renderer.domElement);
orbit.enableDamping = true;
orbit.dampingFactor = 0.06;
orbit.minDistance = 0.3;
orbit.maxDistance = 25;
orbit.target.set(-1.187, 2.164, 0.907);
orbit.maxPolarAngle = Math.PI * 0.88;

// First-person camera state
let fpYaw = 0, fpDrag = false, fpLastX = 0;

// Walk camera state
const walkPos = new THREE.Vector3(0, EYE_Y, 0);
let walkYaw = 0, walkPitch = 0, walkFov = 60;
let walkDrag = false, walkLastX = 0, walkLastY = 0;
const walkKeys = {};

// Top-view state
export let topActive = false;
let _topSaved = null;

function updateFP() {
  camera.position.set(0, EYE_Y, 0);
  camera.lookAt(Math.sin(fpYaw), EYE_Y, -Math.cos(fpYaw));
}

function updateWalk() {
  camera.position.copy(walkPos);
  const cosP = Math.cos(walkPitch);
  camera.lookAt(walkPos.x + Math.sin(walkYaw) * cosP, walkPos.y + Math.sin(walkPitch), walkPos.z - Math.cos(walkYaw) * cosP);
}

export function tickWalk(dt) {
  const spd = 2.5;
  const fwd = new THREE.Vector3(Math.sin(walkYaw), 0, -Math.cos(walkYaw));
  const right = new THREE.Vector3(Math.cos(walkYaw), 0, Math.sin(walkYaw));
  if (walkKeys['KeyW']  || walkKeys['ArrowUp'])    walkPos.addScaledVector(fwd, spd * dt);
  if (walkKeys['KeyS']  || walkKeys['ArrowDown'])  walkPos.addScaledVector(fwd, -spd * dt);
  if (walkKeys['KeyA']  || walkKeys['ArrowLeft'])  walkPos.addScaledVector(right, -spd * dt);
  if (walkKeys['KeyD']  || walkKeys['ArrowRight']) walkPos.addScaledVector(right, spd * dt);
  if (walkKeys['KeyE']) walkPos.y += spd * dt;
  if (walkKeys['KeyQ']) walkPos.y -= spd * dt;
  updateWalk();
}

// Mouse/touch event handlers
renderer.domElement.addEventListener('mousedown', e => {
  if (state.get('cameraMode') === 'fp')   { fpDrag = true; fpLastX = e.clientX; }
  if (state.get('cameraMode') === 'walk') { walkDrag = true; walkLastX = e.clientX; walkLastY = e.clientY; }
});
window.addEventListener('mouseup', () => { fpDrag = false; walkDrag = false; });
window.addEventListener('mousemove', e => {
  if (fpDrag && state.get('cameraMode') === 'fp') {
    fpYaw -= (e.clientX - fpLastX) * 0.004;
    fpYaw = Math.max(-Math.PI * 0.6, Math.min(Math.PI * 0.6, fpYaw));
    fpLastX = e.clientX; updateFP();
  }
  if (walkDrag && state.get('cameraMode') === 'walk') {
    walkYaw -= (e.clientX - walkLastX) * 0.003;
    walkPitch += (e.clientY - walkLastY) * 0.003;
    walkPitch = Math.max(-Math.PI * 0.44, Math.min(Math.PI * 0.44, walkPitch));
    walkLastX = e.clientX; walkLastY = e.clientY; updateWalk();
  }
});
renderer.domElement.addEventListener('wheel', e => {
  if (state.get('cameraMode') !== 'walk') return;
  walkFov = Math.max(20, Math.min(100, walkFov + e.deltaY * 0.05));
  camera.fov = walkFov; camera.updateProjectionMatrix();
}, { passive: true });
window.addEventListener('keydown', e => {
  if (state.get('cameraMode') !== 'walk') return;
  walkKeys[e.code] = true;
  if (['KeyW','KeyS','KeyA','KeyD','KeyE','KeyQ','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))
    e.preventDefault();
});
window.addEventListener('keyup', e => { walkKeys[e.code] = false; });
renderer.domElement.addEventListener('touchstart', e => {
  if (state.get('cameraMode') === 'fp') { fpDrag = true; fpLastX = e.touches[0].clientX; }
}, { passive: true });
window.addEventListener('touchend', () => { fpDrag = false; });
window.addEventListener('touchmove', e => {
  if (fpDrag && state.get('cameraMode') === 'fp') {
    fpYaw -= (e.touches[0].clientX - fpLastX) * 0.004;
    fpYaw = Math.max(-Math.PI * 0.6, Math.min(Math.PI * 0.6, fpYaw));
    fpLastX = e.touches[0].clientX; updateFP();
  }
}, { passive: true });

// ── Top View ─────────────────────────────────────────────────────────────

let roomModel = null;
export function setRoomModelRef(rm) { roomModel = rm; }

export function fitTopCam() {
  let box;
  if (roomModel) {
    box = new THREE.Box3().setFromObject(roomModel);
    box.expandByObject(monitorGroup);
    if (consoleGroup.children.length) box.expandByObject(consoleGroup);
  } else {
    box = new THREE.Box3().setFromObject(monitorGroup);
    if (consoleGroup.children.length) box.expandByObject(consoleGroup);
  }
  if (box.isEmpty()) box.set(new THREE.Vector3(-3, 0, -5), new THREE.Vector3(3, 4, 2));
  const roomBox = roomModel ? new THREE.Box3().setFromObject(roomModel) : box;
  const cx = (roomBox.min.x + roomBox.max.x) / 2, cz = (roomBox.min.z + roomBox.max.z) / 2;
  const hw = Math.max(cx - box.min.x, box.max.x - cx) + 1;
  const hd = Math.max(cz - box.min.z, box.max.z - cz) + 1;
  const aspect = vp.clientWidth / vp.clientHeight;
  let halfW, halfH;
  if (hw / hd > aspect) { halfW = hw; halfH = hw / aspect; }
  else { halfH = hd; halfW = hd * aspect; }
  topCam.left = -halfW; topCam.right = halfW; topCam.top = halfH; topCam.bottom = -halfH;
  topCam.position.set(cx, 80, cz);
  topCam.up.set(0, 0, -1);
  topCam.lookAt(cx, 0, cz);
  topCam.updateProjectionMatrix();
}

function _applyTopMat(mat, hex, opacity = 1) {
  if (!mat) return;
  if (mat.color) mat.color.set(hex);
  if (mat.emissive) mat.emissive.set(0x000000);
  if (mat.map !== undefined) mat.map = null;
  mat.opacity = opacity; mat.transparent = opacity < 1;
  if (mat.roughness !== undefined) mat.roughness = 0.8;
  if (mat.metalness !== undefined) mat.metalness = 0;
  mat.needsUpdate = true;
}

export function applyTopViewToSceneObjects(arcObjects) {
  arcObjects.forEach(o => { if ((o.isLine || o.isMesh) && o.material) _applyTopMat(o.material, 0x666666, 0.9); });
  monitorGroup.traverse(c => {
    if (c.isMesh && c.material && c.material !== matBezel) {
      (Array.isArray(c.material) ? c.material : [c.material]).forEach(m => _applyTopMat(m, 0xdddddd, 1));
    }
  });
}

export function enterTopView() {
  orbit.enabled = false; topActive = true;
  _topSaved = {
    bg: scene.background.clone(), fog: scene.fog,
    ambientColor: ambientLight.color.clone(), ambientIntensity: ambientLight.intensity,
    hemiSkyColor: hemiLight.color.clone(), hemiGroundColor: hemiLight.groundColor.clone(), hemiIntensity: hemiLight.intensity,
    sunColor: sun.color.clone(), sunIntensity: sun.intensity,
    floorColor: floor.material.color.clone(), floorRoughness: floor.material.roughness,
    bezelColor: matBezel.color.clone(), bezelRoughness: matBezel.roughness, bezelMetalness: matBezel.metalness,
    frameColor: frameMat.color.clone(), frameRoughness: frameMat.roughness, frameMetalness: frameMat.metalness,
    opRingColor: opRing.material.color.clone(), opRingOpacity: opRing.material.opacity,
    consMats: [],
  };
  consoleGroup.traverse(c => {
    if (c.isMesh && c.material) {
      (Array.isArray(c.material) ? c.material : [c.material]).forEach(m => {
        _topSaved.consMats.push({
          mat: m, color: m.color?.clone() ?? null, emissive: m.emissive?.clone() ?? null,
          map: m.map !== undefined ? m.map : undefined,
          opacity: m.opacity, transparent: m.transparent, roughness: m.roughness, metalness: m.metalness,
        });
        _applyTopMat(m, 0x999999);
      });
    }
  });
  scene.background = new THREE.Color(0xffffff); scene.fog = null;
  ambientLight.color.set(0xffffff); ambientLight.intensity = 3;
  hemiLight.intensity = 0; sun.intensity = 0;
  floor.material.color.set(0xffffff); floor.material.roughness = 0.8; floor.material.needsUpdate = true;
  (Array.isArray(grid.material) ? grid.material : [grid.material]).forEach(m => {
    if (m.color) m.color.set(0xcccccc); m.vertexColors = false; m.needsUpdate = true;
  });
  matBezel.color.set(0x888888); matBezel.roughness = 0.8; matBezel.metalness = 0; matBezel.needsUpdate = true;
  frameMat.color.set(0x777777); frameMat.roughness = 0.8; frameMat.metalness = 0; frameMat.needsUpdate = true;
  opRing.material.color.set(0x444444); opRing.material.opacity = 0.8;
  fitTopCam();
  document.body.classList.add('top-view');
}

// refreshFn is passed in to avoid circular dependency
export function exitTopView(refreshFn) {
  if (!_topSaved) return;
  topActive = false;
  const s = _topSaved; _topSaved = null;
  scene.background = s.bg; scene.fog = s.fog;
  ambientLight.color.copy(s.ambientColor); ambientLight.intensity = s.ambientIntensity;
  hemiLight.color.copy(s.hemiSkyColor); hemiLight.groundColor.copy(s.hemiGroundColor); hemiLight.intensity = s.hemiIntensity;
  sun.color.copy(s.sunColor); sun.intensity = s.sunIntensity;
  floor.material.color.copy(s.floorColor); floor.material.roughness = s.floorRoughness; floor.material.needsUpdate = true;
  matBezel.color.copy(s.bezelColor); matBezel.roughness = s.bezelRoughness; matBezel.metalness = s.bezelMetalness; matBezel.needsUpdate = true;
  frameMat.color.copy(s.frameColor); frameMat.roughness = s.frameRoughness; frameMat.metalness = s.frameMetalness; frameMat.needsUpdate = true;
  opRing.material.color.copy(s.opRingColor); opRing.material.opacity = s.opRingOpacity;
  s.consMats.forEach(({ mat, color, emissive, map, opacity, transparent, roughness, metalness }) => {
    if (mat.color && color) mat.color.copy(color);
    if (mat.emissive && emissive) mat.emissive.copy(emissive);
    if (map !== undefined) mat.map = map;
    mat.opacity = opacity; mat.transparent = transparent;
    if (roughness !== undefined) mat.roughness = roughness;
    if (metalness !== undefined) mat.metalness = metalness;
    mat.needsUpdate = true;
  });
  replaceGrid(state.get('gridCellSize'));
  refreshFn();
  document.body.classList.remove('top-view');
}

// setCam: switch camera mode. refreshFn needed for exitTopView.
export function setCam(mode, refreshFn, arcObjects) {
  if (topActive) exitTopView(refreshFn);
  state.set('cameraMode', mode);
  ['orb','walk','top'].forEach(id =>
    document.getElementById('btn-' + id).classList.toggle('active', mode === { orb:'orbit', walk:'walk', top:'top' }[id])
  );
  if (mode === 'top') {
    enterTopView();
    applyTopViewToSceneObjects(arcObjects);
    document.getElementById('cam-hint').textContent = 'Top-down orthographic view · print-ready';
    document.getElementById('cam-mode-lbl').textContent = 'Mode: Top View';
    return;
  }
  camera.fov = 60; camera.updateProjectionMatrix();
  if (mode === 'orbit') {
    orbit.enabled = true;
    camera.position.set(-1.567, 2.643, 1.699);
    orbit.target.set(-1.187, 2.164, 0.907);
    document.getElementById('cam-hint').textContent = 'Left-drag to orbit · Scroll to zoom · Right-drag to pan';
    document.getElementById('cam-mode-lbl').textContent = 'Mode: Orbit';
  } else {
    orbit.enabled = false;
    walkPos.set(0, EYE_Y, 0); walkYaw = 0; walkPitch = 0; walkFov = 60; updateWalk();
    document.getElementById('cam-hint').textContent = 'WASD to move · Left-drag to look · Scroll to zoom';
    document.getElementById('cam-mode-lbl').textContent = 'Mode: Walk';
  }
}
