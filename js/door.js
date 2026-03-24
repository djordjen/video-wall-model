import * as THREE from 'three';
import { state } from './state.js';
import { doorGroup, monitorGroup, frameGroup, hingeMat } from './scene-setup.js';

// ── Door Section ─────────────────────────────────────────────────────────
// One section acts as a hinged door for maintenance access.
// The pivot is at the south-west corner of the section.
// The entire section (frame + monitor) swings open as one unit.

const DOOR_SECTION_INDEX = 2;                        // Section #3 from left (0-based)
const DOOR_OPEN_ANGLE = 110 * Math.PI / 180;         // swing 110° outward
const DOOR_ANIM_MS = 800;
const HINGE_R = 0.012;
const HINGE_H = 0.08;

let doorPivot = null;
let baseRotY = 0;          // the section's base rotation (= -angle)
let doorOpen = false;
let animating = false;
let animStart = 0;
let animFrom = 0;
let animTo = 0;

export function isDoorOpen() { return doorOpen; }
export function getDoorPivot() { return doorPivot; }

// Called after buildLayout + buildFrameDispatch to assemble the door.
// Uses THREE.Object3D.attach() so meshes keep their world transforms.
export function assembleDoor() {
  clearDoor();
  const ft = state.get('frameType');
  if (ft !== 'woodframe') return;

  const N = state.get('monitorCount');
  if (DOOR_SECTION_INDEX >= N) return;

  const R_front_m = state.radiusM;
  const mW = state.mW, mH = state.mH, D = state.D;
  const elev_m = state.elevationM;
  const thetaStep = 2 * Math.atan(mW / (2 * R_front_m));
  const frameDepth = 0.160;
  const fR = R_front_m + 0.012 + frameDepth / 2;

  const i = DOOR_SECTION_INDEX;
  const a = (i - (N - 1) / 2) * thetaStep;

  // Pivot point: south-west corner = left edge, back face of the section
  const radX = Math.sin(a), radZ = -Math.cos(a);
  const tanX = Math.cos(a), tanZ = Math.sin(a);
  const pivotTanOff = -mW / 2;
  const pivotRadOff = frameDepth / 2;

  const pivotX = fR * radX + tanX * pivotTanOff + radX * pivotRadOff;
  const pivotZ = -fR * Math.cos(a) + tanZ * pivotTanOff + radZ * pivotRadOff;

  // Create pivot group at the hinge point
  doorPivot = new THREE.Group();
  doorPivot.position.set(pivotX, 0, pivotZ);
  doorPivot.rotation.y = -a;
  baseRotY = -a;
  doorGroup.add(doorPivot);

  // Force world matrix update before attach()
  doorGroup.updateMatrixWorld(true);
  monitorGroup.updateMatrixWorld(true);
  frameGroup.updateMatrixWorld(true);

  // Reparent the monitor — attach() preserves world transform
  if (DOOR_SECTION_INDEX < monitorGroup.children.length) {
    const monMesh = monitorGroup.children[DOOR_SECTION_INDEX];
    doorPivot.attach(monMesh);
  }

  // Reparent the frame section
  if (DOOR_SECTION_INDEX < frameGroup.children.length) {
    const frameSec = frameGroup.children[DOOR_SECTION_INDEX];
    doorPivot.attach(frameSec);
  }

  // Add hinges along the pivot edge (three hinges: bottom, middle, top)
  const frameTopY = elev_m + mH + 0.050;
  const hingeYs = [0.15, frameTopY * 0.5, frameTopY - 0.15];
  for (const hy of hingeYs) {
    const geo = new THREE.CylinderGeometry(HINGE_R, HINGE_R, HINGE_H, 12);
    const hinge = new THREE.Mesh(geo, hingeMat);
    hinge.position.set(0, hy, 0);
    hinge.castShadow = true;
    doorPivot.add(hinge);
  }

  // Door indicator strips on the back face (near hinge edge)
  const stripMat = new THREE.MeshStandardMaterial({ color: 0xe8c020, roughness: 0.4, metalness: 0.5 });
  const stripW = 0.035, stripH = 0.25;
  for (const sy of [elev_m + mH * 0.35, elev_m + mH * 0.65]) {
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(stripW, stripH, 0.004),
      stripMat
    );
    strip.position.set(0.06, sy, 0.003);
    doorPivot.add(strip);
  }

  // Arrow triangle pointing outward (open direction) on back face
  const arrowShape = new THREE.Shape();
  arrowShape.moveTo(0, -0.06);
  arrowShape.lineTo(0.08, 0);
  arrowShape.lineTo(0, 0.06);
  arrowShape.closePath();
  const arrowGeo = new THREE.ExtrudeGeometry(arrowShape, { depth: 0.003, bevelEnabled: false });
  const arrow = new THREE.Mesh(arrowGeo, stripMat);
  arrow.position.set(0.03, elev_m + mH * 0.5, 0.003);
  arrow.rotation.x = 0;
  arrow.rotation.z = -Math.PI / 2; // point downward = toward open direction
  doorPivot.add(arrow);

  doorOpen = false;
  animating = false;
}

export function clearDoor() {
  while (doorGroup.children.length) {
    const c = doorGroup.children[0];
    c.traverse(o => {
      if (o.isCSS2DObject && o.element) o.element.remove();
      if (o.geometry) o.geometry.dispose();
      if (o.material && !o.material._shared) o.material.dispose?.();
    });
    doorGroup.remove(c);
  }
  doorPivot = null;
  doorOpen = false;
  animating = false;
}

export function toggleDoor() {
  if (!doorPivot || animating) return;
  animating = true;
  animFrom = doorOpen ? DOOR_OPEN_ANGLE : 0;
  animTo = doorOpen ? 0 : DOOR_OPEN_ANGLE;
  animStart = performance.now();
  doorOpen = !doorOpen;
}

// Call in the render loop
export function updateDoorAnimation() {
  if (!animating || !doorPivot) return false;
  const elapsed = performance.now() - animStart;
  const t = Math.min(elapsed / DOOR_ANIM_MS, 1);
  // Ease in-out cubic
  const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const swing = (1 - ease) * animFrom + ease * animTo;
  doorPivot.rotation.y = baseRotY + swing;
  if (t >= 1) animating = false;
  return true; // signal that a render is needed
}
