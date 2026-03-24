import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { state } from './state.js';
import { layoutGroup, dimGroup, consoleGroup, monitorGroup, doorGroup, scene } from './scene-setup.js';

export function fmtCm(m) { return (m * 100).toFixed(1) + ' cm'; }

// Dimension line materials
const DIM_COL = 0xf0d046;
const dimSolidMat = new THREE.LineDashedMaterial({ color: DIM_COL, depthTest: false, transparent: true, opacity: 0.95, dashSize: 0.06, gapSize: 0.03 });
const dimFaintMat = new THREE.LineDashedMaterial({ color: DIM_COL, depthTest: false, transparent: true, opacity: 0.28, dashSize: 0.06, gapSize: 0.03 });

function dimLine(p1, p2, mat) {
  const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([p1.clone(), p2.clone()]), mat);
  l.computeLineDistances();
  l.renderOrder = 100;
  dimGroup.add(l);
}
function dimTick(pt, dir, halfLen = 0.09) {
  dimLine(pt.clone().addScaledVector(dir, -halfLen), pt.clone().addScaledVector(dir, halfLen), dimSolidMat);
}
function dimLabel(pos, text) {
  const div = document.createElement('div');
  div.className = 'dim-label';
  div.textContent = text;
  const obj = new CSS2DObject(div);
  obj.position.copy(pos);
  dimGroup.add(obj);
}

export function rebuildDimLines(N, R_front_m, elev_m, thetaStep, totalArc) {
  while (dimGroup.children.length > 0) {
    const c = dimGroup.children[0];
    if (c.isCSS2DObject && c.element) c.element.remove();
    dimGroup.remove(c);
  }
  const mW = state.mW, mH = state.mH, D = state.D;
  const R_front = R_front_m, R_ctr = R_front_m + D / 2;
  const halfArc = totalArc / 2;
  const θ_outer = ((N - 1) / 2) * thetaStep;
  const DY = 0.025;
  const UP = new THREE.Vector3(0, 1, 0), RIGHT = new THREE.Vector3(1, 0, 0), FWD = new THREE.Vector3(0, 0, 1);

  const halfChord = R_front * Math.sin(θ_outer) + Math.cos(θ_outer) * mW / 2;
  const wL = new THREE.Vector3(-halfChord, DY, -R_front), wR = new THREE.Vector3(halfChord, DY, -R_front);
  dimLine(wL, wR, dimSolidMat);
  dimTick(wL, UP); dimTick(wR, UP);
  dimLine(new THREE.Vector3(-halfChord, DY, -R_front), new THREE.Vector3(-halfChord, elev_m, -R_front), dimFaintMat);
  dimLine(new THREE.Vector3(halfChord, DY, -R_front), new THREE.Vector3(halfChord, elev_m, -R_front), dimFaintMat);
  dimLabel(new THREE.Vector3(0, DY + 0.14, -R_front), `W  ${fmtCm(halfChord * 2)}`);

  const sag = R_front * (1 - Math.cos(halfArc));
  if (sag > 0.005) {
    const sx = halfChord + 0.22;
    const pDeep = new THREE.Vector3(sx, DY, -R_front), pShallow = new THREE.Vector3(sx, DY, -R_front + sag);
    dimLine(pDeep, pShallow, dimSolidMat);
    dimTick(pDeep, RIGHT); dimTick(pShallow, RIGHT);
    dimLine(new THREE.Vector3(0, DY, -R_front), pDeep, dimFaintMat);
    dimLine(new THREE.Vector3(R_front * Math.sin(halfArc), DY, -R_front * Math.cos(halfArc)), pShallow, dimFaintMat);
    dimLabel(new THREE.Vector3(sx + 0.16, DY + 0.14, (-R_front - R_front + sag) / 2), `D  ${fmtCm(sag)}`);
  }

  const totalH = elev_m + mH;
  const hx = halfChord + (sag > 0.005 ? 0.76 : 0.38);
  const hz = -R_ctr * Math.cos(θ_outer);
  const monRightX = R_ctr * Math.sin(θ_outer) + Math.cos(θ_outer) * mW / 2;
  dimLine(new THREE.Vector3(hx, 0, hz), new THREE.Vector3(hx, totalH, hz), dimSolidMat);
  dimTick(new THREE.Vector3(hx, 0, hz), FWD, 0.08);
  dimTick(new THREE.Vector3(hx, elev_m, hz), FWD, 0.06);
  dimTick(new THREE.Vector3(hx, totalH, hz), FWD, 0.08);
  dimLine(new THREE.Vector3(monRightX, elev_m, hz), new THREE.Vector3(hx, elev_m, hz), dimFaintMat);
  dimLine(new THREE.Vector3(monRightX, totalH, hz), new THREE.Vector3(hx, totalH, hz), dimFaintMat);
  if (elev_m > 0.015) dimLabel(new THREE.Vector3(hx + 0.10, elev_m / 2, hz), `elev  ${fmtCm(elev_m)}`);
  dimLabel(new THREE.Vector3(hx + 0.10, elev_m + mH / 2, hz), `H  ${fmtCm(mH)}`);
  dimLabel(new THREE.Vector3(hx + 0.10, totalH + 0.14, hz), `TOT  ${fmtCm(totalH)}`);
}

// ── Orange distance line (console back → monitor front) ──────────────────
const distLineGeo = new THREE.BufferGeometry();
distLineGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, -1], 3));
export const distLine = new THREE.Line(distLineGeo,
  new THREE.LineDashedMaterial({ color: 0xff8800, depthTest: false, transparent: true, opacity: 0.95, dashSize: 0.06, gapSize: 0.03 }));
layoutGroup.add(distLine);
const distLabelDiv = document.createElement('div');
distLabelDiv.className = 'dist-label';
distLabelDiv.textContent = 'dist —';
const distLabelObj = new CSS2DObject(distLabelDiv);
distLabelObj.position.set(0, 1.0, -0.5);
layoutGroup.add(distLabelObj);

// ── Green layout-depth line (console front → monitor back) ───────────────
const depthSegsGeo = new THREE.BufferGeometry();
depthSegsGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(18), 3));
const depthSegs = new THREE.LineSegments(depthSegsGeo,
  new THREE.LineDashedMaterial({ color: 0x40c060, depthTest: false, transparent: true, opacity: 0.9, dashSize: 0.06, gapSize: 0.03 }));
depthSegs.renderOrder = 100;
layoutGroup.add(depthSegs);
const depthLabelDiv = document.createElement('div');
depthLabelDiv.className = 'depth-label';
depthLabelDiv.textContent = 'Layout Depth —';
const depthLabelObj = new CSS2DObject(depthLabelDiv);
layoutGroup.add(depthLabelObj);

// ── Light-blue wall clearance lines (console → room walls) ───────────────
const WALL_DIM_COL = 0x60c8ff;
const wallDimMat = new THREE.LineDashedMaterial({ color: WALL_DIM_COL, depthTest: false, transparent: true, opacity: 0.9, dashSize: 0.06, gapSize: 0.03 });

// Right-side of consoles → east wall
const wallRightSegsGeo = new THREE.BufferGeometry();
wallRightSegsGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(18), 3));
const wallRightSegs = new THREE.LineSegments(wallRightSegsGeo, wallDimMat);
wallRightSegs.renderOrder = 100;
wallRightSegs.visible = false;
scene.add(wallRightSegs);
const wallRightLabelDiv = document.createElement('div');
wallRightLabelDiv.className = 'wall-dim-label';
wallRightLabelDiv.textContent = '—';
const wallRightLabelObj = new CSS2DObject(wallRightLabelDiv);
wallRightLabelObj.visible = false;
scene.add(wallRightLabelObj);

// Back-side of consoles → north wall
const wallBackSegsGeo = new THREE.BufferGeometry();
wallBackSegsGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(18), 3));
const wallBackSegs = new THREE.LineSegments(wallBackSegsGeo, wallDimMat);
wallBackSegs.renderOrder = 100;
wallBackSegs.visible = false;
scene.add(wallBackSegs);
const wallBackLabelDiv = document.createElement('div');
wallBackLabelDiv.className = 'wall-dim-label';
wallBackLabelDiv.textContent = '—';
const wallBackLabelObj = new CSS2DObject(wallBackLabelDiv);
wallBackLabelObj.visible = false;
scene.add(wallBackLabelObj);

export function updateDepthLine() {
  const R_front = state.radiusM, D = state.D, R_back = R_front + D;
  const consoleFrontWorldZ = consoleGroup.position.z + state.get('consoleFrontZLocal');
  const monitorBackWorldZ = -R_back;
  const N = state.get('monitorCount'), mW = state.mW;
  const thetaStep = 2 * Math.atan(mW / (2 * R_front));
  const halfChord = R_front * Math.sin(((N - 1) / 2) * thetaStep) + Math.cos(((N - 1) / 2) * thetaStep) * mW / 2;
  const dx = -(halfChord + 0.45), DY = 0.006, TK = 0.10;
  const p = depthSegsGeo.attributes.position;
  p.setXYZ(0, dx, DY, consoleFrontWorldZ); p.setXYZ(1, dx, DY, monitorBackWorldZ);
  p.setXYZ(2, dx - TK, DY, consoleFrontWorldZ); p.setXYZ(3, dx + TK, DY, consoleFrontWorldZ);
  p.setXYZ(4, dx - TK, DY, monitorBackWorldZ); p.setXYZ(5, dx + TK, DY, monitorBackWorldZ);
  p.needsUpdate = true;
  depthSegs.computeLineDistances();
  depthLabelObj.position.set(dx - 0.05, DY + 0.12, (consoleFrontWorldZ + monitorBackWorldZ) / 2);
  depthLabelDiv.textContent = `Layout Depth  ${fmtCm(consoleFrontWorldZ - monitorBackWorldZ)}`;
  const el = document.getElementById('i-layout-depth');
  if (el) el.textContent = consoleGroup.children.length > 0 ? fmtCm(consoleFrontWorldZ - monitorBackWorldZ) : '—';
}

export function updateWallDimLines() {
  const eastWallInnerX = state.get('eastWallInnerX');
  const northWallInnerZ = state.get('northWallInnerZ');
  const hasData = !isNaN(eastWallInnerX) && !isNaN(northWallInnerZ) && consoleGroup.children.length > 0;
  const show = hasData && state.get('dimLinesVisible');
  wallRightSegs.visible = show;
  wallRightLabelObj.visible = show;
  wallBackSegs.visible = show;
  wallBackLabelObj.visible = show;
  if (!hasData) return;

  consoleGroup.updateWorldMatrix(true, true);
  const cb = new THREE.Box3().setFromObject(consoleGroup);
  const consoleRightX = cb.max.x;
  const consoleBackZ  = cb.min.z;
  const DY = 0.006, TK = 0.10;

  // Right-side → east wall
  const p1 = wallRightSegsGeo.attributes.position;
  p1.setXYZ(0, consoleRightX, DY, consoleBackZ); p1.setXYZ(1, eastWallInnerX, DY, consoleBackZ);
  p1.setXYZ(2, consoleRightX, DY, consoleBackZ - TK); p1.setXYZ(3, consoleRightX, DY, consoleBackZ + TK);
  p1.setXYZ(4, eastWallInnerX, DY, consoleBackZ - TK); p1.setXYZ(5, eastWallInnerX, DY, consoleBackZ + TK);
  p1.needsUpdate = true;
  wallRightSegs.computeLineDistances();
  const rightDist = eastWallInnerX - consoleRightX;
  wallRightLabelObj.position.set((consoleRightX + eastWallInnerX) / 2, DY + 0.12, consoleBackZ);
  wallRightLabelDiv.textContent = `Side  ${Math.round(rightDist * 100)} cm`;

  // Back-side → north wall
  const p2 = wallBackSegsGeo.attributes.position;
  p2.setXYZ(0, consoleRightX, DY, consoleBackZ); p2.setXYZ(1, consoleRightX, DY, northWallInnerZ);
  p2.setXYZ(2, consoleRightX - TK, DY, consoleBackZ); p2.setXYZ(3, consoleRightX + TK, DY, consoleBackZ);
  p2.setXYZ(4, consoleRightX - TK, DY, northWallInnerZ); p2.setXYZ(5, consoleRightX + TK, DY, northWallInnerZ);
  p2.needsUpdate = true;
  wallBackSegs.computeLineDistances();
  const backDist = consoleBackZ - northWallInnerZ;
  wallBackLabelObj.position.set(consoleRightX, DY + 0.12, (consoleBackZ + northWallInnerZ) / 2);
  wallBackLabelDiv.textContent = `Rear  ${Math.round(backDist * 100)} cm`;
}

export function applyDimLinesVisibility(arcObjects) {
  const show = state.get('dimLinesVisible');
  // Yellow dimension lines & labels
  dimGroup.visible = show;
  dimGroup.traverse(c => { c.visible = show; });
  // Orange distance line & label
  distLine.visible = show;
  distLabelObj.visible = show;
  // Green layout-depth line & label
  depthSegs.visible = show;
  depthLabelObj.visible = show;
  // Light-blue wall clearance lines & labels
  const eastWallInnerX = state.get('eastWallInnerX');
  const wallShow = show && !isNaN(eastWallInnerX) && consoleGroup.children.length > 0;
  wallRightSegs.visible = wallShow;
  wallRightLabelObj.visible = wallShow;
  wallBackSegs.visible = wallShow;
  wallBackLabelObj.visible = wallShow;
  // Arc objects: horizon line, horizon label, arc lines, FOV lines
  arcObjects.forEach(o => { o.visible = show; });
  // Angle labels on each monitor (including door-reparented one)
  monitorGroup.traverse(c => { if (c.isCSS2DObject) c.visible = show; });
  doorGroup.traverse(c => { if (c.isCSS2DObject) c.visible = show; });
}

export function updateConsoleGroupZ() {
  const R_front = state.radiusM;
  const consoleBackZLocal = state.get('consoleBackZLocal');
  consoleGroup.position.z = -R_front + state.consoleDistM - consoleBackZLocal;
  const monFrontZ = -R_front, conBackZ = consoleGroup.position.z + consoleBackZLocal;
  const pos = distLineGeo.attributes.position;
  pos.setXYZ(0, 0, 1.0, conBackZ); pos.setXYZ(1, 0, 1.0, monFrontZ); pos.needsUpdate = true;
  distLine.computeLineDistances();
  distLabelObj.position.set(0, 1.12, (conBackZ + monFrontZ) / 2);
  distLabelDiv.textContent = `dist  ${Math.round(state.get('consoleDist'))} cm`;
  updateDepthLine();
  updateWallDimLines();
}
