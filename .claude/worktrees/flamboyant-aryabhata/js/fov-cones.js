// FOV (field of view) cone overlay.
// Shows the comfortable human visual field (120°) from each operator position
// as colored sectors on the floor, making it obvious which monitors fall
// within natural vision without head turning.

import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { state } from './state.js';
import { EYE_Y } from './constants.js';
import { layoutGroup, monitorGroup } from './scene-setup.js';

const COMFORT_FOV = 120; // degrees — comfortable binocular field
const HALF_FOV = (COMFORT_FOV / 2) * Math.PI / 180;

// Console positions (same as viewing-angles.js)
const CENTRAL_W = 0.80, SIDE_W = 0.60;
const CX = CENTRAL_W / 2 + SIDE_W / 2;
const OPERATORS = [
  { name: 'ECDIS (P)', x: -(CX + SIDE_W), role: 'ecdis', color: 0xc070e0, hex: '#c070e0' },
  { name: 'RADAR (P)', x: -CX,            role: 'radar', color: 0x40d0d0, hex: '#40d0d0' },
  { name: 'Conning',   x: 0,              role: 'conning', color: 0x60a0ff, hex: '#60a0ff' },
  { name: 'RADAR (S)', x: +CX,            role: 'radar', color: 0x40d0d0, hex: '#40d0d0' },
  { name: 'ECDIS (S)', x: +(CX + SIDE_W), role: 'ecdis', color: 0xc070e0, hex: '#c070e0' },
];

export const fovGroup = new THREE.Group();
fovGroup.visible = false;
layoutGroup.add(fovGroup);

let fovLabels = [];

function clearFOV() {
  fovLabels.forEach(o => {
    if (o.isCSS2DObject && o.element) o.element.remove();
  });
  fovLabels = [];
  while (fovGroup.children.length) {
    const c = fovGroup.children[0];
    if (c.geometry) c.geometry.dispose();
    if (c.material) c.material.dispose();
    fovGroup.remove(c);
  }
}

function createFOVSector(opX, opZ, fovRadius, color, opacity) {
  // Create a filled arc sector on the floor
  // Operator looks toward negative Z (toward monitors)
  const segments = 48;
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  for (let s = 0; s <= segments; s++) {
    const a = -HALF_FOV + (s / segments) * COMFORT_FOV * Math.PI / 180;
    // In 2D shape: x = sin(a), y = -cos(a) (forward is -Z, mapped to +Y in shape)
    shape.lineTo(Math.sin(a) * fovRadius, -Math.cos(a) * fovRadius);
  }
  shape.closePath();

  const geo = new THREE.ShapeGeometry(shape);
  const mat = new THREE.MeshBasicMaterial({
    color, transparent: true, opacity,
    side: THREE.DoubleSide, depthWrite: false
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(opX, 0.005, opZ);
  mesh.renderOrder = 40;
  return mesh;
}

function createFOVBorder(opX, opZ, fovRadius, color) {
  const segments = 48;
  const pts = [];
  pts.push(new THREE.Vector3(opX, 0.006, opZ));
  for (let s = 0; s <= segments; s++) {
    const a = -HALF_FOV + (s / segments) * COMFORT_FOV * Math.PI / 180;
    pts.push(new THREE.Vector3(
      opX + Math.sin(a) * fovRadius,
      0.006,
      opZ - Math.cos(a) * fovRadius
    ));
  }
  pts.push(new THREE.Vector3(opX, 0.006, opZ));

  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = new THREE.LineDashedMaterial({
    color, transparent: true, opacity: 0.4,
    dashSize: 0.08, gapSize: 0.04, depthTest: false
  });
  const line = new THREE.Line(geo, mat);
  line.computeLineDistances();
  line.renderOrder = 41;
  return line;
}

export function updateFOVCones() {
  clearFOV();

  if (!state.get('fovVisible') || monitorGroup.children.length === 0) return;

  const R_front = state.radiusM;
  const consoleDepth = state.get('consoleFrontZLocal') - state.get('consoleBackZLocal');
  const operatorZ = -R_front + state.consoleDistM + consoleDepth;

  // FOV radius extends from operator to monitor front face
  const fovRadius = R_front - state.consoleDistM - consoleDepth;

  OPERATORS.forEach(op => {
    const isConning = op.role === 'conning';

    // Filled sector
    const sector = createFOVSector(
      op.x, operatorZ, fovRadius,
      op.color, isConning ? 0.08 : 0.04
    );
    fovGroup.add(sector);

    // Border arc
    const border = createFOVBorder(op.x, operatorZ, fovRadius, op.color);
    fovGroup.add(border);

    // Left and right FOV boundary lines (longer, to show the edges clearly)
    const edgeLen = fovRadius * 1.1;
    [-HALF_FOV, HALF_FOV].forEach(a => {
      const edgeGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(op.x, 0.006, operatorZ),
        new THREE.Vector3(
          op.x + Math.sin(a) * edgeLen,
          0.006,
          operatorZ - Math.cos(a) * edgeLen
        )
      ]);
      const edgeMat = new THREE.LineDashedMaterial({
        color: op.color, transparent: true, opacity: 0.3,
        dashSize: 0.04, gapSize: 0.04, depthTest: false
      });
      const edge = new THREE.Line(edgeGeo, edgeMat);
      edge.computeLineDistances();
      edge.renderOrder = 42;
      fovGroup.add(edge);
    });

    // Operator label
    const div = document.createElement('div');
    div.className = 'fov-label';
    div.style.color = op.hex;
    div.textContent = `${op.name} ${COMFORT_FOV}°`;
    const lbl = new CSS2DObject(div);
    lbl.position.set(op.x, 0.01, operatorZ + 0.22);
    fovGroup.add(lbl);
    fovLabels.push(lbl);
  });
}

export function applyFOVVisibility() {
  fovGroup.visible = state.get('fovVisible');
}
