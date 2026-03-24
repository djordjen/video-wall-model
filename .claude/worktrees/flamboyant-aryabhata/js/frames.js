import * as THREE from 'three';
import { state } from './state.js';
import { frameGroup, frameMat, casterMat } from './scene-setup.js';
import {
  FRM_POST, FRM_RAIL, FRM_BRK_W, FRM_BRK_D, FRM_BASE_W, FRM_BASE_H,
  STEEL_DENSITY, rhsArea,
  SR_COL_DIA, SR_LEG_W, SR_LEG_H, SR_LEG_LEN,
  SR_CASTER_D, SR_CASTER_W, SR_CASTER_H,
  SR_BRACKET_W, SR_BRACKET_H, SR_BRACKET_D, SR_WEIGHT
} from './constants.js';

let lastFrameWeight = 0;

function clearFrame() {
  while (frameGroup.children.length) {
    const c = frameGroup.children[0];
    c.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    frameGroup.remove(c);
  }
  lastFrameWeight = 0;
}

export function updateFrameWeightLabel() {
  const row = document.getElementById('frame-weight-row');
  const el = document.getElementById('i-frame-weight');
  if (!row || !el) return;
  if (state.get('frameVisible') && lastFrameWeight > 0) {
    row.style.display = '';
    const n = state.get('monitorCount');
    el.textContent = (lastFrameWeight / n).toFixed(1) + ' kg × ' + n + ' = ' + lastFrameWeight.toFixed(1) + ' kg';
  } else {
    row.style.display = 'none';
  }
}

// ── Custom steel frame (4-foot free-standing stands) ─────────────────────
function buildFrame() {
  const N = state.get('monitorCount');
  const R_front_m = state.radiusM, elev_m = state.elevationM;
  const mW = state.mW, mH = state.mH, D = state.D;
  const R_back = R_front_m + D;
  const thetaStep = 2 * Math.atan(mW / (2 * R_front_m));
  const centerY = elev_m + mH / 2;
  const postTopY = elev_m + mH;
  const fR = R_back + FRM_POST / 2 + 0.005;
  let vol = 0;

  const footDepth = Math.max(mW * 0.40, 0.25);
  const footSide  = Math.max(mW * 0.40, 0.25);

  for (let i = 0; i < N; i++) {
    const a = (i - (N - 1) / 2) * thetaStep;
    const px = fR * Math.sin(a);
    const pz = -fR * Math.cos(a);
    const radX = Math.sin(a), radZ = -Math.cos(a);
    const tanX = Math.cos(a), tanZ = Math.sin(a);

    // Vertical post
    const postH = postTopY;
    const postGeo = new THREE.BoxGeometry(FRM_POST, postH, FRM_POST);
    const post = new THREE.Mesh(postGeo, frameMat);
    post.position.set(px, postH / 2, pz);
    post.rotation.y = -a;
    post.castShadow = true; post.receiveShadow = true;
    frameGroup.add(post);
    vol += rhsArea(FRM_POST) * postH;

    // Depth feet (front + back, symmetric)
    for (const sign of [-1, 1]) {
      const fLen = footDepth;
      const geo = new THREE.BoxGeometry(FRM_RAIL, FRM_RAIL, fLen);
      const foot = new THREE.Mesh(geo, frameMat);
      const cx = px + radX * sign * (fLen / 2 + FRM_POST / 2);
      const cz = pz + radZ * sign * (fLen / 2 + FRM_POST / 2);
      foot.position.set(cx, FRM_RAIL / 2, cz);
      foot.rotation.y = -a;
      foot.receiveShadow = true;
      frameGroup.add(foot);
      vol += rhsArea(FRM_RAIL) * fLen;

      const epGeo = new THREE.BoxGeometry(FRM_BASE_W, FRM_BASE_H, FRM_BASE_W);
      const ep = new THREE.Mesh(epGeo, frameMat);
      const epx = px + radX * sign * (fLen + FRM_POST / 2);
      const epz = pz + radZ * sign * (fLen + FRM_POST / 2);
      ep.position.set(epx, FRM_BASE_H / 2, epz);
      ep.rotation.y = -a;
      ep.receiveShadow = true;
      frameGroup.add(ep);
      vol += FRM_BASE_W * FRM_BASE_W * FRM_BASE_H;
    }

    // Side feet (left + right, perpendicular)
    for (const sign of [-1, 1]) {
      const geo = new THREE.BoxGeometry(footSide, FRM_RAIL, FRM_RAIL);
      const sf = new THREE.Mesh(geo, frameMat);
      const cx = px + tanX * sign * (footSide / 2);
      const cz = pz + tanZ * sign * (footSide / 2);
      sf.position.set(cx, FRM_RAIL / 2, cz);
      sf.rotation.y = -a;
      sf.receiveShadow = true;
      frameGroup.add(sf);
      vol += rhsArea(FRM_RAIL) * footSide;

      const epGeo = new THREE.BoxGeometry(FRM_BASE_W, FRM_BASE_H, FRM_BASE_W);
      const ep = new THREE.Mesh(epGeo, frameMat);
      const epx = px + tanX * sign * footSide;
      const epz = pz + tanZ * sign * footSide;
      ep.position.set(epx, FRM_BASE_H / 2, epz);
      ep.rotation.y = -a;
      ep.receiveShadow = true;
      frameGroup.add(ep);
      vol += FRM_BASE_W * FRM_BASE_W * FRM_BASE_H;
    }

    // Centre base plate
    const plateGeo = new THREE.BoxGeometry(FRM_BASE_W, FRM_BASE_H, FRM_BASE_W);
    const plate = new THREE.Mesh(plateGeo, frameMat);
    plate.position.set(px, FRM_BASE_H / 2, pz);
    plate.rotation.y = -a;
    plate.receiveShadow = true;
    frameGroup.add(plate);
    vol += FRM_BASE_W * FRM_BASE_W * FRM_BASE_H;

    // Upper bracket: post top → VESA center
    const ubH = postTopY - centerY;
    if (ubH > 0.01) {
      const geo = new THREE.BoxGeometry(FRM_BRK_W, ubH, FRM_BRK_D);
      const m = new THREE.Mesh(geo, frameMat);
      m.position.set(px, centerY + ubH / 2, pz);
      m.rotation.y = -a;
      frameGroup.add(m);
      vol += FRM_BRK_W * ubH * FRM_BRK_D;
    }

    // Lower bracket: VESA center → near base
    const lowerY = Math.max(elev_m - 0.05, FRM_RAIL / 2);
    const lbH = centerY - lowerY;
    if (lbH > 0.01) {
      const geo = new THREE.BoxGeometry(FRM_BRK_W, lbH, FRM_BRK_D);
      const m = new THREE.Mesh(geo, frameMat);
      m.position.set(px, lowerY + lbH / 2, pz);
      m.rotation.y = -a;
      frameGroup.add(m);
      vol += FRM_BRK_W * lbH * FRM_BRK_D;
    }
  }

  lastFrameWeight = vol * STEEL_DENSITY;
  updateFrameWeightLabel();
}

// ── Peerless SR560M Cart Stand ───────────────────────────────────────────
function buildFrameSR560M() {
  const N = state.get('monitorCount');
  const R_front_m = state.radiusM, elev_m = state.elevationM;
  const mH = state.mH, D = state.D;
  const R_back = R_front_m + D;
  const thetaStep = 2 * Math.atan(state.mW / (2 * R_front_m));
  const postTopY = elev_m + mH;
  const centerY = elev_m + mH / 2;
  const fR = R_back + SR_COL_DIA / 2 + 0.005;
  const casterBaseY = SR_CASTER_D / 2 + SR_CASTER_H;
  const columnBaseY = casterBaseY;

  for (let i = 0; i < N; i++) {
    const a = (i - (N - 1) / 2) * thetaStep;
    const px = fR * Math.sin(a);
    const pz = -fR * Math.cos(a);
    const radX = Math.sin(a), radZ = -Math.cos(a);
    const tanX = Math.cos(a), tanZ = Math.sin(a);
    const cartGroup = new THREE.Group();

    // Central column
    const colH = postTopY - columnBaseY;
    const colGeo = new THREE.CylinderGeometry(SR_COL_DIA / 2, SR_COL_DIA / 2, colH, 16);
    const col = new THREE.Mesh(colGeo, frameMat);
    col.position.set(px, columnBaseY + colH / 2, pz);
    col.castShadow = true; col.receiveShadow = true;
    cartGroup.add(col);

    // Four curved legs (cross pattern)
    const legAngles = [Math.PI / 4, 3 * Math.PI / 4, -Math.PI / 4, -3 * Math.PI / 4];
    const SEGS = 6;
    const legRise = columnBaseY - SR_CASTER_H - SR_CASTER_D / 2;
    for (const la of legAngles) {
      const legDirX = radX * Math.cos(la) + tanX * Math.sin(la);
      const legDirZ = radZ * Math.cos(la) + tanZ * Math.sin(la);
      const casterFloorY = SR_CASTER_D / 2 + SR_CASTER_H;

      for (let s = 0; s < SEGS; s++) {
        const t0 = s / SEGS, t1 = (s + 1) / SEGS;
        const dist0 = (1 - t0) * SR_LEG_LEN + SR_COL_DIA / 2;
        const dist1 = (1 - t1) * SR_LEG_LEN + SR_COL_DIA / 2;
        const y0 = casterFloorY + legRise * t0 * t0;
        const y1 = casterFloorY + legRise * t1 * t1;
        const x0 = px + legDirX * dist0, z0 = pz + legDirZ * dist0;
        const x1 = px + legDirX * dist1, z1 = pz + legDirZ * dist1;
        const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, my = (y0 + y1) / 2;
        const segLen = Math.sqrt((x1 - x0) ** 2 + (y1 - y0) ** 2 + (z1 - z0) ** 2);
        const segGeo = new THREE.BoxGeometry(SR_LEG_W, SR_LEG_H, segLen);
        const seg = new THREE.Mesh(segGeo, frameMat);
        seg.position.set(mx, my, mz);
        const yaw = -Math.atan2(legDirX, -legDirZ);
        const pitch = Math.atan2(y1 - y0, Math.sqrt((x1 - x0) ** 2 + (z1 - z0) ** 2));
        seg.rotation.order = 'YXZ';
        seg.rotation.y = yaw;
        seg.rotation.x = -pitch;
        seg.receiveShadow = true;
        cartGroup.add(seg);
      }

      // Caster wheel
      const casterX = px + legDirX * (SR_LEG_LEN + SR_COL_DIA / 2);
      const casterZ = pz + legDirZ * (SR_LEG_LEN + SR_COL_DIA / 2);
      const wheelGeo = new THREE.CylinderGeometry(SR_CASTER_D / 2, SR_CASTER_D / 2, SR_CASTER_W, 12);
      const wheel = new THREE.Mesh(wheelGeo, casterMat);
      wheel.position.set(casterX, SR_CASTER_D / 2, casterZ);
      wheel.rotation.z = Math.PI / 2;
      wheel.castShadow = true;
      cartGroup.add(wheel);

      // Caster fork
      const forkGeo = new THREE.BoxGeometry(0.015, SR_CASTER_H, 0.015);
      const fork = new THREE.Mesh(forkGeo, frameMat);
      fork.position.set(casterX, SR_CASTER_D / 2 + SR_CASTER_H / 2, casterZ);
      cartGroup.add(fork);
    }

    // Column base hub
    const hubGeo = new THREE.BoxGeometry(SR_COL_DIA * 1.8, SR_LEG_H * 1.5, SR_COL_DIA * 1.8);
    const hub = new THREE.Mesh(hubGeo, frameMat);
    hub.position.set(px, columnBaseY, pz);
    hub.rotation.y = -a;
    hub.receiveShadow = true;
    cartGroup.add(hub);

    // VESA mounting bracket
    const brkGeo = new THREE.BoxGeometry(SR_BRACKET_W, SR_BRACKET_H, SR_BRACKET_D);
    const brk = new THREE.Mesh(brkGeo, frameMat);
    brk.position.set(px, centerY, pz);
    brk.rotation.y = -a;
    brk.castShadow = true;
    cartGroup.add(brk);

    frameGroup.add(cartGroup);
  }

  lastFrameWeight = SR_WEIGHT * N;
  updateFrameWeightLabel();
}

// ── Generic 3-leg Cart Stand (Y-pattern, straight legs) ──────────────────
function buildFrameCart3Leg() {
  const N = state.get('monitorCount');
  const R_front_m = state.radiusM, elev_m = state.elevationM;
  const mH = state.mH, D = state.D;
  const R_back = R_front_m + D;
  const thetaStep = 2 * Math.atan(state.mW / (2 * R_front_m));
  const postTopY = elev_m + mH;
  const centerY = elev_m + mH / 2;
  const fR = R_back + SR_COL_DIA / 2 + 0.005;
  const casterBaseY = SR_CASTER_D / 2 + SR_CASTER_H;
  const columnBaseY = casterBaseY;

  for (let i = 0; i < N; i++) {
    const a = (i - (N - 1) / 2) * thetaStep;
    const px = fR * Math.sin(a);
    const pz = -fR * Math.cos(a);
    const radX = Math.sin(a), radZ = -Math.cos(a);
    const tanX = Math.cos(a), tanZ = Math.sin(a);
    const cartGroup = new THREE.Group();

    // Central column
    const colH = postTopY - columnBaseY;
    const colGeo = new THREE.CylinderGeometry(SR_COL_DIA / 2, SR_COL_DIA / 2, colH, 16);
    const col = new THREE.Mesh(colGeo, frameMat);
    col.position.set(px, columnBaseY + colH / 2, pz);
    col.castShadow = true; col.receiveShadow = true;
    cartGroup.add(col);

    // Three straight legs (Y-pattern)
    const legAngles = [0, 2 * Math.PI / 3, -2 * Math.PI / 3];
    for (const la of legAngles) {
      const legDirX = radX * Math.cos(la) + tanX * Math.sin(la);
      const legDirZ = radZ * Math.cos(la) + tanZ * Math.sin(la);

      const legGeo = new THREE.BoxGeometry(SR_LEG_W, SR_LEG_H, SR_LEG_LEN);
      const leg = new THREE.Mesh(legGeo, frameMat);
      const lx = px + legDirX * (SR_LEG_LEN / 2 + SR_COL_DIA / 2);
      const lz = pz + legDirZ * (SR_LEG_LEN / 2 + SR_COL_DIA / 2);
      leg.position.set(lx, columnBaseY + SR_LEG_H / 2, lz);
      leg.rotation.y = -Math.atan2(legDirX, -legDirZ);
      leg.receiveShadow = true;
      cartGroup.add(leg);

      // Caster wheel
      const casterX = px + legDirX * (SR_LEG_LEN + SR_COL_DIA / 2);
      const casterZ = pz + legDirZ * (SR_LEG_LEN + SR_COL_DIA / 2);
      const wheelGeo = new THREE.CylinderGeometry(SR_CASTER_D / 2, SR_CASTER_D / 2, SR_CASTER_W, 12);
      const wheel = new THREE.Mesh(wheelGeo, casterMat);
      wheel.position.set(casterX, SR_CASTER_D / 2, casterZ);
      wheel.rotation.z = Math.PI / 2;
      wheel.castShadow = true;
      cartGroup.add(wheel);

      // Caster fork
      const forkGeo = new THREE.BoxGeometry(0.015, SR_CASTER_H, 0.015);
      const fork = new THREE.Mesh(forkGeo, frameMat);
      fork.position.set(casterX, SR_CASTER_D / 2 + SR_CASTER_H / 2, casterZ);
      cartGroup.add(fork);
    }

    // Column base hub
    const hubGeo = new THREE.CylinderGeometry(SR_COL_DIA * 0.8, SR_COL_DIA * 0.8, SR_LEG_H, 16);
    const hub = new THREE.Mesh(hubGeo, frameMat);
    hub.position.set(px, columnBaseY + SR_LEG_H / 2, pz);
    hub.receiveShadow = true;
    cartGroup.add(hub);

    // VESA mounting bracket
    const brkGeo = new THREE.BoxGeometry(SR_BRACKET_W, SR_BRACKET_H, SR_BRACKET_D);
    const brk = new THREE.Mesh(brkGeo, frameMat);
    brk.position.set(px, centerY, pz);
    brk.rotation.y = -a;
    brk.castShadow = true;
    cartGroup.add(brk);

    frameGroup.add(cartGroup);
  }

  lastFrameWeight = SR_WEIGHT * N;
  updateFrameWeightLabel();
}

// Dispatcher
export function buildFrameDispatch() {
  clearFrame();
  if (!state.get('frameVisible')) { updateFrameWeightLabel(); return; }
  const ft = state.get('frameType');
  if (ft === 'sr560m') buildFrameSR560M();
  else if (ft === 'cart3leg') buildFrameCart3Leg();
  else buildFrame();
}
