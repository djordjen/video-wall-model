// Per-monitor angle-of-incidence visualization.
// Shows viewing angle from ALL operator positions to each monitor surface,
// color-coded green/yellow/red based on LCD viewing angle quality.
// Also shows pixels-per-degree (PPD) for each monitor.

import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { state } from './state.js';
import { EYE_Y } from './constants.js';
import { layoutGroup, monitorGroup } from './scene-setup.js';

// Thresholds (degrees) for LCD viewing angle quality
const GOOD_MAX = 30;   // 0-30: green — excellent color reproduction
const WARN_MAX = 50;   // 30-50: yellow — acceptable, some color shift
                        // >50: red — significant color/contrast loss

// PPD thresholds (pixels per degree)
const PPD_GOOD = 60;   // >= 60: retina-like, excellent detail
const PPD_WARN = 30;   // 30-60: good, minor pixel visibility
                        // < 30: poor, pixels clearly visible

const ANGLE_COLORS = {
  good: { line: 0x40c060, hex: '#40c060' },
  warn: { line: 0xf0c030, hex: '#f0c030' },
  poor: { line: 0xe04040, hex: '#e04040' },
};

// Operator station colors (muted, distinguishable)
const OPERATOR_STYLES = {
  conning: { color: 0x60a0ff, hex: '#60a0ff', label: 'CONNING' },
  radar:   { color: 0x40d0d0, hex: '#40d0d0', label: 'RADAR' },
  ecdis:   { color: 0xc070e0, hex: '#c070e0', label: 'ECDIS' },
};

// Console positions (matches analysis.js)
const CENTRAL_W = 0.80, SIDE_W = 0.60;
const CX = CENTRAL_W / 2 + SIDE_W / 2;
const CONSOLE_POSITIONS = [
  { name: 'ECDIS (P)', x: -(CX + SIDE_W), role: 'ecdis' },
  { name: 'RADAR (P)', x: -CX,            role: 'radar' },
  { name: 'Conning',   x: 0,              role: 'conning' },
  { name: 'RADAR (S)', x: +CX,            role: 'radar' },
  { name: 'ECDIS (S)', x: +(CX + SIDE_W), role: 'ecdis' },
];

// 4K resolution
const RES_W = 3840, RES_H = 2160;

export const viewAngleGroup = new THREE.Group();
viewAngleGroup.visible = false;
layoutGroup.add(viewAngleGroup);

let viewAngleObjects = [];

function clearViewAngles() {
  viewAngleObjects.forEach(o => {
    if (o.isCSS2DObject && o.element) o.element.remove();
  });
  viewAngleObjects = [];
  while (viewAngleGroup.children.length) {
    const c = viewAngleGroup.children[0];
    if (c.geometry) c.geometry.dispose();
    if (c.material) c.material.dispose();
    viewAngleGroup.remove(c);
  }
}

function getAngleCategory(angleDeg) {
  if (angleDeg <= GOOD_MAX) return 'good';
  if (angleDeg <= WARN_MAX) return 'warn';
  return 'poor';
}

function getPPDCategory(ppd) {
  if (ppd >= PPD_GOOD) return 'good';
  if (ppd >= PPD_WARN) return 'warn';
  return 'poor';
}

function calcIncidence(eyePos, monCenter, monAngle) {
  const normal = new THREE.Vector3(-Math.sin(monAngle), 0, Math.cos(monAngle));
  const toEye = new THREE.Vector3().subVectors(eyePos, monCenter).normalize();
  const dot = Math.max(0, toEye.dot(normal));
  return Math.acos(Math.min(1, dot)) * 180 / Math.PI;
}

export function updateViewingAngles() {
  clearViewAngles();

  if (!state.get('viewAnglesVisible') || monitorGroup.children.length === 0) return;

  const N = state.get('monitorCount');
  const R_front = state.radiusM;
  const D = state.D;
  const mW = state.mW, mH = state.mH;
  const R_ctr = R_front + D / 2;
  const centerY = state.elevationM + mH / 2;
  const thetaStep = 2 * Math.atan(mW / (2 * R_front));
  const landscape = state.get('orientation') === 'landscape';

  // Operator Z position (behind console front)
  const consoleDepth = state.get('consoleFrontZLocal') - state.get('consoleBackZLocal');
  const operatorZ = -R_front + state.consoleDistM + consoleDepth;

  // Pixels per degree from conning position (horizontal)
  const hPixels = landscape ? RES_W : RES_H;  // pixels across monitor width
  const thetaStepDeg = thetaStep * 180 / Math.PI;
  const ppd = hPixels / thetaStepDeg;

  // Build operator eye positions
  const operators = CONSOLE_POSITIONS.map(cp => ({
    ...cp,
    eye: new THREE.Vector3(cp.x, EYE_Y, operatorZ),
    style: OPERATOR_STYLES[cp.role],
  }));

  // Per-monitor: compute worst angle across all operators, draw lines
  for (let i = 0; i < N; i++) {
    const offset = i - (N - 1) / 2;
    const angle = offset * thetaStep;
    const monCenter = new THREE.Vector3(
      R_ctr * Math.sin(angle), centerY, -R_ctr * Math.cos(angle)
    );
    const floorMon = new THREE.Vector3(
      R_ctr * Math.sin(angle), 0.006, -R_ctr * Math.cos(angle)
    );

    let worstAngle = 0;

    // Draw line from each operator to this monitor
    operators.forEach(op => {
      const incDeg = calcIncidence(op.eye, monCenter, angle);
      worstAngle = Math.max(worstAngle, incDeg);

      const floorEye = new THREE.Vector3(op.x, 0.006, operatorZ);
      const isConning = op.role === 'conning';
      const lineGeo = new THREE.BufferGeometry().setFromPoints([floorEye, floorMon]);
      const lineMat = new THREE.LineDashedMaterial({
        color: op.style.color, transparent: true,
        opacity: isConning ? 0.5 : 0.2,
        dashSize: 0.06, gapSize: 0.03, depthTest: false
      });
      const line = new THREE.Line(lineGeo, lineMat);
      line.computeLineDistances();
      line.renderOrder = 90;
      viewAngleGroup.add(line);
    });

    // Small dot at monitor floor position colored by worst angle
    const cat = getAngleCategory(worstAngle);
    const col = ANGLE_COLORS[cat];
    const dotGeo = new THREE.CircleGeometry(0.04, 16);
    const dotMat = new THREE.MeshBasicMaterial({
      color: col.line, transparent: true, opacity: 0.7,
      side: THREE.DoubleSide, depthTest: false
    });
    const dotMesh = new THREE.Mesh(dotGeo, dotMat);
    dotMesh.rotation.x = -Math.PI / 2;
    dotMesh.position.copy(floorMon);
    dotMesh.position.y = 0.007;
    dotMesh.renderOrder = 91;
    viewAngleGroup.add(dotMesh);

    // Colored strip on monitor top edge — colored by WORST incidence angle
    const stripH = mH * 0.05;
    const stripW = mW - state.BZ * 4;
    const stripGeo = new THREE.PlaneGeometry(stripW, stripH);
    const stripMat = new THREE.MeshBasicMaterial({
      color: col.line, transparent: true, opacity: 0.55,
      side: THREE.DoubleSide, depthWrite: false, depthTest: false
    });
    const strip = new THREE.Mesh(stripGeo, stripMat);
    strip.position.set(
      R_ctr * Math.sin(angle),
      state.elevationM + mH + stripH / 2 + 0.005,
      -R_ctr * Math.cos(angle)
    );
    strip.rotation.y = -angle;
    strip.renderOrder = 92;
    viewAngleGroup.add(strip);

    // Worst-angle label above monitor
    const angleDiv = document.createElement('div');
    angleDiv.className = 'view-angle-label';
    angleDiv.style.color = col.hex;
    angleDiv.style.borderColor = col.hex + '88';
    angleDiv.style.textShadow = `0 0 6px ${col.hex}60`;
    angleDiv.textContent = `${worstAngle.toFixed(0)}°`;
    const angleLbl = new CSS2DObject(angleDiv);
    angleLbl.position.set(
      R_ctr * Math.sin(angle),
      state.elevationM + mH + stripH + 0.06,
      -R_ctr * Math.cos(angle)
    );
    viewAngleGroup.add(angleLbl);
    viewAngleObjects.push(angleLbl);

    // PPD label below the angle label
    const ppdCat = getPPDCategory(ppd);
    const ppdCol = ANGLE_COLORS[ppdCat];
    const ppdDiv = document.createElement('div');
    ppdDiv.className = 'view-angle-ppd-label';
    ppdDiv.style.color = ppdCol.hex;
    ppdDiv.textContent = `${ppd.toFixed(0)} ppd`;
    const ppdLbl = new CSS2DObject(ppdDiv);
    ppdLbl.position.set(
      R_ctr * Math.sin(angle),
      state.elevationM - 0.06,
      -R_ctr * Math.cos(angle)
    );
    viewAngleGroup.add(ppdLbl);
    viewAngleObjects.push(ppdLbl);
  }

  // Operator eye markers on floor
  operators.forEach(op => {
    const ringGeo = new THREE.RingGeometry(0.06, 0.10, 32);
    const ringMat = new THREE.MeshBasicMaterial({
      color: op.style.color, transparent: true, opacity: 0.6,
      side: THREE.DoubleSide, depthTest: false
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(op.x, 0.007, operatorZ);
    ring.renderOrder = 91;
    viewAngleGroup.add(ring);

    const div = document.createElement('div');
    div.className = 'view-angle-eye-label';
    div.style.color = op.style.hex;
    div.textContent = op.name;
    const lbl = new CSS2DObject(div);
    lbl.position.set(op.x, 0.01, operatorZ + 0.18);
    viewAngleGroup.add(lbl);
    viewAngleObjects.push(lbl);
  });

  // PPD legend label (once, at bottom)
  const legendDiv = document.createElement('div');
  legendDiv.className = 'view-angle-legend';
  const ppdCatAll = getPPDCategory(ppd);
  legendDiv.innerHTML =
    `<span style="color:${ANGLE_COLORS[ppdCatAll].hex}">${ppd.toFixed(0)} px/°</span> ` +
    `<span style="color:#888">4K ${landscape ? '3840' : '2160'}px ÷ ${thetaStepDeg.toFixed(1)}°/mon</span>`;
  const legendLbl = new CSS2DObject(legendDiv);
  legendLbl.position.set(0, state.elevationM - 0.15, -R_ctr);
  viewAngleGroup.add(legendLbl);
  viewAngleObjects.push(legendLbl);
}

export function applyViewAnglesVisibility() {
  viewAngleGroup.visible = state.get('viewAnglesVisible');
}
