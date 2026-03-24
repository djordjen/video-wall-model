import * as THREE from 'three';
import { state } from './state.js';
import { frameGroup, frameMat, casterMat, woodMat } from './scene-setup.js';
import {
  FRM_POST, FRM_RAIL, FRM_BRK_W, FRM_BRK_D, FRM_BASE_W, FRM_BASE_H,
  STEEL_DENSITY, rhsArea,
  SR_COL_DIA, SR_LEG_W, SR_LEG_H, SR_LEG_LEN,
  SR_CASTER_D, SR_CASTER_W, SR_CASTER_H,
  SR_BRACKET_W, SR_BRACKET_H, SR_BRACKET_D, SR_WEIGHT,
  WOOD_T, WOOD_RAIL_W, WOOD_CROSS_H, WOOD_BASE_D, WOOD_BASE_WING,
  WOOD_SIDE_MARGIN, WOOD_TOP_EXT, WOOD_BOT_GAP, PLYWOOD_DENSITY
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
  const lbl = document.getElementById('i-frame-weight-label');
  if (!row || !el) return;
  if (state.get('frameVisible') && lastFrameWeight > 0) {
    row.style.display = '';
    const n = state.get('monitorCount');
    el.textContent = (lastFrameWeight / n).toFixed(1) + ' kg × ' + n + ' = ' + lastFrameWeight.toFixed(1) + ' kg';
    if (lbl) {
      const ft = state.get('frameType');
      lbl.textContent = ft === 'woodframe' ? 'Wood Frame Weight (est.)' : 'Steel Frame Weight (est.)';
    }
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

// ── Wood Frame (plywood section per ACD-TUS-C-00703-100) ─────────────────
// Each section is a shallow box-cabinet structure made of 16mm plywood.
// Two full-height side panels with depth, horizontal shelves creating
// compartments, a back panel, and a U-shaped base foot for stability.
// Proportions derived from the engineering drawings and scaled to any monitor.
function buildFrameWoodSection() {
  const N = state.get('monitorCount');
  const R_front_m = state.radiusM, elev_m = state.elevationM;
  const mW = state.mW, mH = state.mH, D = state.D;
  const R_back = R_front_m + D;
  const thetaStep = 2 * Math.atan(mW / (2 * R_front_m));
  const T = WOOD_T; // 16mm plywood thickness

  // ── Adaptive frame dimensions ──
  // From drawings: frame is slightly wider than monitor, has ~150mm depth
  const frameW = mW;                                  // frame width matches monitor width exactly
  const frameDepth = 0.160;                            // fixed 160mm box depth
  const frameTopY = elev_m + mH + 0.050;             // 50mm above monitor top
  const totalH = frameTopY;                           // frame goes from floor to top
  const innerW = frameW - 2 * T;                      // space between side panels
  const innerDepth = frameDepth - 2 * T;              // space between front/back faces

  // Monitor protrudes 12mm from the front face of the box.
  // Box front face is at R_front + 0.012, box centre is half the depth behind that.
  const fR = R_front_m + 0.012 + frameDepth / 2;

  // U-base dimensions (stays entirely within the section footprint)
  const baseFootDepth = frameDepth;                   // same depth as frame
  const baseH = T;                                    // base plate thickness

  let vol = 0;

  // Helper: add a box to the section group at a local offset (tangent, Y, radial)
  function addBox(group, w, h, d, tanOff, yOff, radOff, a, px, pz, mat) {
    const radX = Math.sin(a), radZ = -Math.cos(a);
    const tanX = Math.cos(a), tanZ = Math.sin(a);
    const geo = new THREE.BoxGeometry(w, h, d);
    const mesh = new THREE.Mesh(geo, mat || woodMat);
    mesh.position.set(
      px + tanX * tanOff + radX * radOff,
      yOff,
      pz + tanZ * tanOff + radZ * radOff
    );
    mesh.rotation.y = -a;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    vol += w * h * d;
  }

  for (let i = 0; i < N; i++) {
    const a = (i - (N - 1) / 2) * thetaStep;
    const px = fR * Math.sin(a);
    const pz = -fR * Math.cos(a);
    const sec = new THREE.Group();

    // Monitor zone boundaries
    const monitorTopY = elev_m + mH;
    const monitorBotY = elev_m;
    const monitorShelfAbove = monitorTopY + 0.010;    // shelf top face just above monitor
    const monitorShelfBelow = monitorBotY - 0.010;    // shelf bottom face just below monitor

    // ── 1. SIDE PANELS (left & right) — notched at monitor zone ──
    // The side panels are full height but have a front-edge notch cut
    // where the monitor sits, so the monitor fits flush into the box.
    const lowerH = monitorShelfBelow;                           // floor to monitor shelf
    const upperH = frameTopY - monitorShelfAbove;               // monitor shelf to top
    const monitorZoneH = monitorShelfAbove - monitorShelfBelow; // height of notch
    const notchDepth = Math.max(D - 0.012, 0);                 // how deep into the box the monitor extends
    const remainDepth = frameDepth - notchDepth;                // side panel depth at monitor zone
    const remainRadOff = notchDepth / 2;                        // shift back by half the notch

    for (const sign of [-1, 1]) {
      const tanOff = sign * (frameW / 2 - T / 2);
      // Lower section: full depth
      if (lowerH > 0.01) {
        addBox(sec, T, lowerH, frameDepth, tanOff, lowerH / 2, 0, a, px, pz);
      }
      // Upper section: full depth
      if (upperH > 0.01) {
        addBox(sec, T, upperH, frameDepth, tanOff, monitorShelfAbove + upperH / 2, 0, a, px, pz);
      }
      // Monitor zone: reduced depth (back portion only, notch cut from front)
      if (monitorZoneH > 0.01 && remainDepth > 0.01) {
        addBox(sec, T, monitorZoneH, remainDepth, tanOff,
          monitorShelfBelow + monitorZoneH / 2, remainRadOff, a, px, pz);
      }
    }

    // ── 2. BACK PANEL — full width, full height ──
    addBox(sec, innerW, totalH, T, 0, totalH / 2, frameDepth / 2 - T / 2, a, px, pz);

    // ── 3. HORIZONTAL SHELVES spanning full depth ──
    const shelfYs = [
      frameTopY - T / 2,                                // top cap
      monitorShelfAbove + T / 2,                         // just above monitor
      monitorShelfBelow - T / 2,                         // just below monitor
      T / 2,                                             // bottom shelf (floor level)
    ];

    for (const sy of shelfYs) {
      if (sy < 0 || sy > frameTopY) continue;
      addBox(sec, innerW, T, innerDepth, 0, sy, 0, a, px, pz);
    }

    // ── 4. FRONT PANEL — full coverage with monitor cutout ──
    const frontRadOff = -(frameDepth / 2 - T / 2);
    // Bottom section: floor to monitor cutout
    const frontBotH = monitorBotY;
    if (frontBotH > 0.01) {
      addBox(sec, frameW, frontBotH, T, 0, frontBotH / 2, frontRadOff, a, px, pz);
    }
    // Top section: above monitor cutout to frame top
    const frontTopH = frameTopY - monitorTopY;
    if (frontTopH > 0.01) {
      addBox(sec, frameW, frontTopH, T, 0, monitorTopY + frontTopH / 2, frontRadOff, a, px, pz);
    }
    // Left strip: beside monitor cutout
    const sideStripW = (frameW - mW) / 2;
    if (sideStripW > 0.001) {
      for (const sign of [-1, 1]) {
        const tanOff = sign * (frameW / 2 - sideStripW / 2);
        addBox(sec, sideStripW, mH, T, tanOff, monitorBotY + mH / 2, frontRadOff, a, px, pz);
      }
    }

    // ── 6. U-SHAPED BASE FOOT (within frame width) ──
    // Two depth rails (left & right, running front-to-back under each side panel)
    const radX = Math.sin(a), radZ = -Math.cos(a);
    const tanX = Math.cos(a), tanZ = Math.sin(a);
    for (const sign of [-1, 1]) {
      const tanOff = sign * (frameW / 2 - T / 2);
      addBox(sec, T, baseH, baseFootDepth, tanOff, baseH / 2, 0, a, px, pz);
    }

    // Front and back cross-rails connecting the two depth rails
    for (const radSign of [-1, 1]) {
      const radOff = radSign * (baseFootDepth / 2 - T / 2);
      addBox(sec, frameW, baseH, T, 0, baseH / 2, radOff, a, px, pz);
    }

    // ── 7. Floor anchor points (4 dark circles) ──
    const anchorMat2 = new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.8 });
    const holeR = 0.005;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const hx = sx * (frameW / 2 - T);
        const hz = sz * baseFootDepth * 0.3;
        const geo = new THREE.CylinderGeometry(holeR, holeR, baseH + 0.002, 8);
        const mesh = new THREE.Mesh(geo, anchorMat2);
        mesh.position.set(
          px + tanX * hx + radX * hz,
          baseH / 2,
          pz + tanZ * hx + radZ * hz
        );
        sec.add(mesh);
      }
    }

    frameGroup.add(sec);
  }

  lastFrameWeight = vol * PLYWOOD_DENSITY;
  updateFrameWeightLabel();
}

// Dispatcher
export function buildFrameDispatch() {
  clearFrame();
  if (!state.get('frameVisible')) { updateFrameWeightLabel(); return; }
  const ft = state.get('frameType');
  if (ft === 'sr560m') buildFrameSR560M();
  else if (ft === 'cart3leg') buildFrameCart3Leg();
  else if (ft === 'woodframe') buildFrameWoodSection();
  else buildFrame();
}
