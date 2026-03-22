// SOLAS egress path visualization.
// Shows walkable floor zones between consoles, monitors, and walls,
// color-coded by passage width: green (>= 80 cm), yellow (60-80 cm), red (< 60 cm).

import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { state } from './state.js';
import { scene, consoleGroup, monitorGroup } from './scene-setup.js';

const GOOD_CM = 80;   // >= 80 cm: comfortable passage
const MIN_CM  = 60;   // >= 60 cm: minimum SOLAS passage width
                       // < 60 cm: non-compliant

const ZONE_Y = 0.004; // slightly above floor to prevent z-fighting

const COLORS = {
  good: { fill: 0x40c060, opacity: 0.18 },
  warn: { fill: 0xf0c030, opacity: 0.22 },
  poor: { fill: 0xe04040, opacity: 0.25 },
};

export const egressGroup = new THREE.Group();
egressGroup.visible = false;
scene.add(egressGroup);

let egressLabels = [];

function clearEgress() {
  egressLabels.forEach(o => {
    if (o.isCSS2DObject && o.element) o.element.remove();
  });
  egressLabels = [];
  while (egressGroup.children.length) {
    const c = egressGroup.children[0];
    if (c.geometry) c.geometry.dispose();
    if (c.material) c.material.dispose();
    egressGroup.remove(c);
  }
}

function getZoneColor(widthCm) {
  if (widthCm >= GOOD_CM) return COLORS.good;
  if (widthCm >= MIN_CM)  return COLORS.warn;
  return COLORS.poor;
}

function getZoneCategory(widthCm) {
  if (widthCm >= GOOD_CM) return 'good';
  if (widthCm >= MIN_CM)  return 'warn';
  return 'poor';
}

function createZoneRect(x, z, w, d, widthCm, label) {
  const col = getZoneColor(widthCm);
  const geo = new THREE.PlaneGeometry(w, d);
  const mat = new THREE.MeshBasicMaterial({
    color: col.fill, transparent: true, opacity: col.opacity,
    side: THREE.DoubleSide, depthWrite: false
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, ZONE_Y, z);
  mesh.renderOrder = 50;
  egressGroup.add(mesh);

  // Border outline
  const cat = getZoneCategory(widthCm);
  const borderCol = cat === 'good' ? 0x40c060 : cat === 'warn' ? 0xf0c030 : 0xe04040;
  const pts = [
    new THREE.Vector3(x - w / 2, ZONE_Y + 0.001, z - d / 2),
    new THREE.Vector3(x + w / 2, ZONE_Y + 0.001, z - d / 2),
    new THREE.Vector3(x + w / 2, ZONE_Y + 0.001, z + d / 2),
    new THREE.Vector3(x - w / 2, ZONE_Y + 0.001, z + d / 2),
    new THREE.Vector3(x - w / 2, ZONE_Y + 0.001, z - d / 2),
  ];
  const borderGeo = new THREE.BufferGeometry().setFromPoints(pts);
  const borderMat = new THREE.LineDashedMaterial({
    color: borderCol, transparent: true, opacity: 0.5,
    dashSize: 0.08, gapSize: 0.04, depthTest: false
  });
  const border = new THREE.Line(borderGeo, borderMat);
  border.computeLineDistances();
  border.renderOrder = 51;
  egressGroup.add(border);

  // Width label
  if (label) {
    const div = document.createElement('div');
    div.className = 'egress-label';
    const hexCol = cat === 'good' ? '#40c060' : cat === 'warn' ? '#f0c030' : '#e04040';
    div.style.color = hexCol;
    div.style.borderColor = hexCol + '88';
    div.textContent = label;
    const lbl = new CSS2DObject(div);
    lbl.position.set(x, ZONE_Y + 0.01, z);
    egressGroup.add(lbl);
    egressLabels.push(lbl);
  }
}

export function updateEgressPaths() {
  clearEgress();

  if (!state.get('egressVisible')) return;

  const eastWall  = state.get('eastWallInnerX');
  const northWall = state.get('northWallInnerZ');
  const westWallRaw = state.get('westWallInnerX');
  const southWall = state.get('southWallInnerZ');
  const garageDoorX = state.get('garageDoorEastX');
  // Use garage door east face as effective west boundary (it becomes a wall when lowered)
  const westWall = !isNaN(garageDoorX) ? garageDoorX : westWallRaw;
  const hasRoom = !isNaN(eastWall) && !isNaN(northWall);

  if (consoleGroup.children.length === 0 || monitorGroup.children.length === 0) return;

  // Get world-space bounding boxes
  scene.updateMatrixWorld(true);
  const consoleBB = new THREE.Box3().setFromObject(consoleGroup);
  const monitorBB = new THREE.Box3().setFromObject(monitorGroup);

  // === Zone 1: Main working corridor (console back → monitor front) ===
  // This is the space operators work in between consoles and monitors
  const corridorFrontZ = monitorBB.max.z; // monitor back faces (closest to operator)
  const corridorBackZ  = consoleBB.min.z; // console back edge
  const corridorWidthM = Math.abs(corridorBackZ - corridorFrontZ);
  const corridorWidthCm = corridorWidthM * 100;
  const corridorCenterZ = (corridorFrontZ + corridorBackZ) / 2;
  const corridorSpanX = Math.max(consoleBB.max.x - consoleBB.min.x, monitorBB.max.x - monitorBB.min.x) + 0.2;
  const corridorCenterX = (consoleBB.min.x + consoleBB.max.x) / 2;

  createZoneRect(
    corridorCenterX, corridorCenterZ,
    corridorSpanX, corridorWidthM,
    corridorWidthCm,
    `Working Area  ${Math.round(corridorWidthCm)} cm`
  );

  if (!hasRoom) return;

  // === Zone 2: Right side passage (console right edge → east wall) ===
  const rightGapM = eastWall - consoleBB.max.x;
  const rightGapCm = rightGapM * 100;
  if (rightGapM > 0.05) {
    const passDepth = consoleBB.max.z - consoleBB.min.z;
    createZoneRect(
      consoleBB.max.x + rightGapM / 2,
      (consoleBB.min.z + consoleBB.max.z) / 2,
      rightGapM, passDepth,
      rightGapCm,
      `Side  ${Math.round(rightGapCm)} cm`
    );
  }

  // === Zone 3: Left side passage (west wall → console left edge) ===
  const leftGapM = consoleBB.min.x - westWall;
  const leftGapCm = leftGapM * 100;
  if (leftGapM > 0.05) {
    const passDepth = consoleBB.max.z - consoleBB.min.z;
    createZoneRect(
      westWall + leftGapM / 2,
      (consoleBB.min.z + consoleBB.max.z) / 2,
      leftGapM, passDepth,
      leftGapCm,
      `Side  ${Math.round(leftGapCm)} cm`
    );
  }

  // === Zone 4: Rear passage (console front → south wall) ===
  const rearGapM = southWall - consoleBB.max.z;
  const rearGapCm = rearGapM * 100;
  if (rearGapM > 0.05) {
    const passWidth = eastWall - westWall;
    createZoneRect(
      (eastWall + westWall) / 2,
      consoleBB.max.z + rearGapM / 2,
      passWidth, rearGapM,
      rearGapCm,
      `Rear Passage  ${Math.round(rearGapCm)} cm`
    );
  }

  // === Zone 5: Forward passage (monitor front → north wall) ===
  const fwdGapM = monitorBB.min.z - northWall;
  const fwdGapCm = fwdGapM * 100;
  if (fwdGapM > 0.05) {
    const passWidth = eastWall - westWall;
    createZoneRect(
      (eastWall + westWall) / 2,
      northWall + fwdGapM / 2,
      passWidth, fwdGapM,
      fwdGapCm,
      `Forward  ${Math.round(fwdGapCm)} cm`
    );
  }
}

export function applyEgressVisibility() {
  egressGroup.visible = state.get('egressVisible');
}
