// Floor visibility heat map.
// Colors the floor by how many monitors are visible from each point,
// weighted by viewing angle quality. Shows optimal and dead zones.

import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { state } from './state.js';
import { EYE_Y } from './constants.js';
import { scene, monitorGroup } from './scene-setup.js';

const CELL_SIZE = 0.15; // metres — grid resolution
const MAP_Y = 0.003;    // just above floor

export const heatmapGroup = new THREE.Group();
heatmapGroup.visible = false;
scene.add(heatmapGroup);

let heatmapLabels = [];

function clearHeatmap() {
  heatmapLabels.forEach(o => {
    if (o.isCSS2DObject && o.element) o.element.remove();
  });
  heatmapLabels = [];
  while (heatmapGroup.children.length) {
    const c = heatmapGroup.children[0];
    if (c.geometry) c.geometry.dispose();
    if (c.material) c.material.dispose();
    heatmapGroup.remove(c);
  }
}

// 2D line-segment intersection test (returns true if segments AB and CD cross)
function segmentsIntersect(ax, az, bx, bz, cx, cz, dx, dz) {
  const s1x = bx - ax, s1z = bz - az;
  const s2x = dx - cx, s2z = dz - cz;
  const denom = -s2x * s1z + s1x * s2z;
  if (Math.abs(denom) < 1e-10) return false; // parallel
  const s = (-s1z * (ax - cx) + s1x * (az - cz)) / denom;
  const t = ( s2x * (az - cz) - s2z * (ax - cx)) / denom;
  return s > 0 && s < 1 && t > 0 && t < 1;
}

// Score: 0 = no monitors visible, 1 = all monitors visible head-on
function visibilityScore(px, pz, monitors, N) {
  let score = 0;
  for (let i = 0; i < monitors.length; i++) {
    const mon = monitors[i];
    // Direction from point to monitor center
    const dx = mon.x - px;
    const dz = mon.z - pz;
    const dist = Math.sqrt(dx * dx + dz * dz);
    if (dist < 0.01) continue;

    // Angle between view direction and monitor normal
    const toMonX = dx / dist, toMonZ = dz / dist;
    const dot = -(toMonX * mon.nx + toMonZ * mon.nz);
    if (dot <= 0) continue;

    const incidence = Math.acos(Math.min(1, Math.abs(dot)));
    const incDeg = incidence * 180 / Math.PI;
    if (incDeg >= 90) continue;

    // Occlusion: check if any other monitor blocks the line of sight
    let occluded = false;
    for (let j = 0; j < monitors.length; j++) {
      if (j === i) continue;
      const other = monitors[j];
      if (segmentsIntersect(px, pz, mon.x, mon.z,
                            other.lx, other.lz, other.rx, other.rz)) {
        occluded = true;
        break;
      }
    }
    if (occluded) continue;

    const w = Math.cos(incidence);
    score += w;
  }
  return N > 0 ? score / N : 0;
}

// Map score 0-1 to color: red → yellow → green
function scoreToColor(s) {
  const r = s < 0.5 ? 1.0 : 1.0 - (s - 0.5) * 2;
  const g = s < 0.5 ? s * 2 : 1.0;
  const b = 0;
  return new THREE.Color(r, g, b);
}

export function updateHeatmap() {
  clearHeatmap();

  if (!state.get('heatmapVisible') || monitorGroup.children.length === 0) return;

  const eastWall  = state.get('eastWallInnerX');
  const northWall = state.get('northWallInnerZ');
  const westWall  = state.get('westWallInnerX');
  const southWall = state.get('southWallInnerZ');
  const hasRoom = !isNaN(eastWall) && !isNaN(northWall);
  if (!hasRoom) return;

  const garageDoorX = state.get('garageDoorEastX');
  const effectiveWest = !isNaN(garageDoorX) ? garageDoorX : westWall;

  // Compute monitor positions and normals in world space
  scene.updateMatrixWorld(true);
  const N = state.get('monitorCount');
  const R_front = state.radiusM;
  const D = state.D;
  const mW = state.mW;
  const R_ctr = R_front + D / 2;
  const thetaStep = 2 * Math.atan(mW / (2 * R_front));

  // Get layout group world transform
  const layoutMat = monitorGroup.parent.matrixWorld;
  const monitors = [];
  for (let i = 0; i < N; i++) {
    const offset = i - (N - 1) / 2;
    const angle = offset * thetaStep;
    // Local positions
    const lx = R_ctr * Math.sin(angle);
    const lz = -R_ctr * Math.cos(angle);
    // Transform to world
    const wp = new THREE.Vector3(lx, 0, lz).applyMatrix4(layoutMat);
    // Normal in local space: (-sin(a), 0, cos(a))
    const ln = new THREE.Vector3(-Math.sin(angle), 0, Math.cos(angle));
    // Transform normal (rotation only)
    const normalMat = new THREE.Matrix3().getNormalMatrix(layoutMat);
    ln.applyMatrix3(normalMat).normalize();
    // Left/right edge positions on floor (perpendicular to normal)
    const halfW = mW / 2;
    // Tangent direction (perpendicular to normal on floor): rotate normal 90° CW
    const tx = -ln.z, tz = ln.x;
    monitors.push({
      x: wp.x, z: wp.z, nx: ln.x, nz: ln.z,
      lx: wp.x - tx * halfW, lz: wp.z - tz * halfW,
      rx: wp.x + tx * halfW, rz: wp.z + tz * halfW,
    });
  }

  // Grid bounds (room interior, padded slightly)
  const pad = CELL_SIZE;
  const x0 = effectiveWest + pad, x1 = eastWall - pad;
  const z0 = northWall + pad, z1 = southWall - pad;
  const cols = Math.max(1, Math.floor((x1 - x0) / CELL_SIZE));
  const rows = Math.max(1, Math.floor((z1 - z0) / CELL_SIZE));
  const cellW = (x1 - x0) / cols;
  const cellD = (z1 - z0) / rows;

  // Create a plane with per-vertex colors
  const geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0, cols, rows);
  const colors = new Float32Array((cols + 1) * (rows + 1) * 3);
  let bestScore = 0, bestX = 0, bestZ = 0;

  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c <= cols; c++) {
      const px = x0 + c * cellW;
      const pz = z0 + r * cellD;
      const s = visibilityScore(px, pz, monitors, N);
      if (s > bestScore) { bestScore = s; bestX = px; bestZ = pz; }
      const color = scoreToColor(s);
      const idx = (r * (cols + 1) + c) * 3;
      colors[idx] = color.r;
      colors[idx + 1] = color.g;
      colors[idx + 2] = color.b;
    }
  }

  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));

  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, opacity: 0.25,
    side: THREE.DoubleSide, depthWrite: false
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set((x0 + x1) / 2, MAP_Y, (z0 + z1) / 2);
  mesh.renderOrder = 30;
  heatmapGroup.add(mesh);

  // Legend
  const legendDiv = document.createElement('div');
  legendDiv.className = 'heatmap-legend';
  legendDiv.innerHTML =
    '<span style="color:#e04040">Poor</span> ' +
    '<span style="color:#c0c030">—</span> ' +
    '<span style="color:#40c060">Good</span> ' +
    '<span style="color:#888"> monitor visibility</span>';
  const legendLbl = new CSS2DObject(legendDiv);
  legendLbl.position.set((x0 + x1) / 2, MAP_Y + 0.01, z1 + 0.15);
  heatmapGroup.add(legendLbl);
  heatmapLabels.push(legendLbl);

  // Best spot marker
  if (bestScore > 0) {
    const markerGeo = new THREE.RingGeometry(0.08, 0.12, 32);
    const markerMat = new THREE.MeshBasicMaterial({
      color: 0x40c060, transparent: true, opacity: 0.7,
      side: THREE.DoubleSide, depthTest: false
    });
    const marker = new THREE.Mesh(markerGeo, markerMat);
    marker.rotation.x = -Math.PI / 2;
    marker.position.set(bestX, MAP_Y + 0.002, bestZ);
    marker.renderOrder = 31;
    heatmapGroup.add(marker);

    const bestDiv = document.createElement('div');
    bestDiv.className = 'heatmap-best-label';
    bestDiv.textContent = `Best spot: ${Math.round(bestScore * 100)}%`;
    const bestLbl = new CSS2DObject(bestDiv);
    bestLbl.position.set(bestX, MAP_Y + 0.01, bestZ + 0.18);
    heatmapGroup.add(bestLbl);
    heatmapLabels.push(bestLbl);
  }
}

export function applyHeatmapVisibility() {
  heatmapGroup.visible = state.get('heatmapVisible');
}
