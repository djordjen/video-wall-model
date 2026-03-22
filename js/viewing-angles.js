// Per-monitor angle-of-incidence visualization.
// Shows viewing angle from conning officer position to each monitor surface,
// color-coded green/yellow/red based on LCD viewing angle quality.

import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { state } from './state.js';
import { EYE_Y } from './constants.js';
import { layoutGroup, monitorGroup } from './scene-setup.js';

// Thresholds (degrees) for LCD viewing angle quality
const GOOD_MAX = 30;   // 0-30: green — excellent color reproduction
const WARN_MAX = 50;   // 30-50: yellow — acceptable, some color shift
                        // >50: red — significant color/contrast loss

const COLORS = {
  good: { line: 0x40c060, hex: '#40c060', overlay: 0x40c060 },
  warn: { line: 0xf0c030, hex: '#f0c030', overlay: 0xf0c030 },
  poor: { line: 0xe04040, hex: '#e04040', overlay: 0xe04040 },
};

export const viewAngleGroup = new THREE.Group();
viewAngleGroup.visible = false;
layoutGroup.add(viewAngleGroup);

let viewAngleObjects = []; // CSS2DObjects need manual cleanup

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

function getCategory(angleDeg) {
  if (angleDeg <= GOOD_MAX) return 'good';
  if (angleDeg <= WARN_MAX) return 'warn';
  return 'poor';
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

  // Operator (conning officer) position — behind central console
  const consoleDepth = state.get('consoleFrontZLocal') - state.get('consoleBackZLocal');
  const operatorZ = -R_front + state.consoleDistM + consoleDepth;
  const eyePos = new THREE.Vector3(0, EYE_Y, operatorZ);

  for (let i = 0; i < N; i++) {
    const offset = i - (N - 1) / 2;
    const angle = offset * thetaStep;
    const monCenter = new THREE.Vector3(
      R_ctr * Math.sin(angle),
      centerY,
      -R_ctr * Math.cos(angle)
    );

    // Monitor surface normal (points toward viewer)
    const normal = new THREE.Vector3(-Math.sin(angle), 0, Math.cos(angle)).normalize();

    // Direction from monitor to eye
    const toEye = new THREE.Vector3().subVectors(eyePos, monCenter).normalize();

    // Angle of incidence = angle between toEye and normal
    const dot = Math.max(0, toEye.dot(normal));
    const incidenceRad = Math.acos(Math.min(1, dot));
    const incidenceDeg = incidenceRad * 180 / Math.PI;
    const cat = getCategory(incidenceDeg);
    const col = COLORS[cat];

    // Line from operator eye to monitor center (on floor plane, Y=0.006)
    const floorEye = new THREE.Vector3(0, 0.006, operatorZ);
    const floorMon = new THREE.Vector3(
      R_ctr * Math.sin(angle), 0.006, -R_ctr * Math.cos(angle)
    );
    const lineGeo = new THREE.BufferGeometry().setFromPoints([floorEye, floorMon]);
    const lineMat = new THREE.LineDashedMaterial({
      color: col.line, transparent: true, opacity: 0.6,
      dashSize: 0.06, gapSize: 0.03, depthTest: false
    });
    const line = new THREE.Line(lineGeo, lineMat);
    line.computeLineDistances();
    line.renderOrder = 90;
    viewAngleGroup.add(line);

    // Small dot at monitor floor position
    const dotGeo = new THREE.CircleGeometry(0.04, 16);
    const dotMat = new THREE.MeshBasicMaterial({
      color: col.overlay, transparent: true, opacity: 0.7,
      side: THREE.DoubleSide, depthTest: false
    });
    const dotMesh = new THREE.Mesh(dotGeo, dotMat);
    dotMesh.rotation.x = -Math.PI / 2;
    dotMesh.position.copy(floorMon);
    dotMesh.position.y = 0.007;
    dotMesh.renderOrder = 91;
    viewAngleGroup.add(dotMesh);

    // Colored strip on monitor face to indicate angle quality
    const stripH = mH * 0.06;
    const stripW = mW - state.BZ * 4;
    const stripGeo = new THREE.PlaneGeometry(stripW, stripH);
    const stripMat = new THREE.MeshBasicMaterial({
      color: col.overlay, transparent: true, opacity: 0.55,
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

    // CSS2D label with incidence angle
    const div = document.createElement('div');
    div.className = 'view-angle-label';
    div.style.color = col.hex;
    div.style.borderColor = col.hex + '88';
    div.style.textShadow = `0 0 6px ${col.hex}60`;
    div.textContent = `${incidenceDeg.toFixed(0)}°`;
    const lbl = new CSS2DObject(div);
    lbl.position.set(
      R_ctr * Math.sin(angle),
      state.elevationM + mH + stripH + 0.08,
      -R_ctr * Math.cos(angle)
    );
    viewAngleGroup.add(lbl);
    viewAngleObjects.push(lbl);
  }

  // Operator eye marker on floor
  const eyeRingGeo = new THREE.RingGeometry(0.06, 0.10, 32);
  const eyeRingMat = new THREE.MeshBasicMaterial({
    color: 0x60a0ff, transparent: true, opacity: 0.6,
    side: THREE.DoubleSide, depthTest: false
  });
  const eyeRing = new THREE.Mesh(eyeRingGeo, eyeRingMat);
  eyeRing.rotation.x = -Math.PI / 2;
  eyeRing.position.set(0, 0.007, operatorZ);
  eyeRing.renderOrder = 91;
  viewAngleGroup.add(eyeRing);

  // Label at eye position
  const eyeDiv = document.createElement('div');
  eyeDiv.className = 'view-angle-eye-label';
  eyeDiv.textContent = 'CONNING';
  const eyeLbl = new CSS2DObject(eyeDiv);
  eyeLbl.position.set(0, 0.01, operatorZ + 0.18);
  viewAngleGroup.add(eyeLbl);
  viewAngleObjects.push(eyeLbl);
}

export function applyViewAnglesVisibility() {
  viewAngleGroup.visible = state.get('viewAnglesVisible');
}
