// ── Entry Point ──────────────────────────────────────────────────────────
// Imports all modules, wires state change handlers, and runs the animation loop.

import * as THREE from 'three';
import { state } from './js/state.js';
import {
  scene, renderer, camera, labelRenderer, vp,
  layoutGroup, consoleGroup, frameGroup, monitorGroup,
  topCam, resize
} from './js/scene-setup.js';
import {
  oceanScene, oceanCamera, oceanWater, oceanSkyUniforms, oceanRTT
} from './js/ocean.js';
import { buildLayout, arcObjects, updateScreenGlowLights } from './js/monitors.js';
import { buildFrameDispatch, updateFrameWeightLabel } from './js/frames.js';
import {
  orbit, topActive, tickWalk, setCam, fitTopCam,
  applyTopViewToSceneObjects, setRoomModelRef
} from './js/cameras.js';
import {
  loadRoom, loadConsoles, roomModel, tickGarageDoor
} from './js/room.js';
import {
  updateConsoleGroupZ, applyDimLinesVisibility, updateWallDimLines
} from './js/dimensions.js';
import { checkCollisions } from './js/collision.js';
import { updateViewingAngles, applyViewAnglesVisibility, viewAngleGroup } from './js/viewing-angles.js';
import { updateFOVCones, applyFOVVisibility, fovGroup } from './js/fov-cones.js';
import { updateEgressPaths, applyEgressVisibility, egressGroup } from './js/egress.js';
import { updateHeatmap, applyHeatmapVisibility, heatmapGroup } from './js/heatmap.js';
import {
  initUI, loadMonitorModels, loadPresets,
  openShareDialog, closeShareBackdrop, closeShareDialog, copyShareLink,
  openAnalysisDialog, closeAnalysisBackdrop, closeAnalysisDialog,
  changeGridSize, toggleSection, resetLayoutPosition
} from './js/ui.js';
import { generateReport, setReportRefresh } from './js/report.js';
import { exportGLB, exportOBJ, exportDAE, openExportDialog, closeExportDialog, closeExportBackdrop } from './js/export3d.js';
import { initShortcuts, toggleShortcutsHelp, closeShortcutsHelp, closeShortcutsBackdrop } from './js/shortcuts.js';
import { assembleDoor, updateDoorAnimation, clearDoor, toggleDoor, getDoorPivot } from './js/door.js';

// ── Core refresh function ────────────────────────────────────────────────

function refresh() {
  buildLayout();
  assembleDoor();
  updateConsoleGroupZ();
  updateCostLabel();
  applyDimLinesVisibility(arcObjects);
  updateScreenGlowLights();
  checkCollisions();
  updateViewingAngles();
  updateFOVCones();
  updateEgressPaths();
  updateHeatmap();
  if (topActive) { applyTopViewToSceneObjects(arcObjects); fitTopCam(); }
}

function updateCostLabel() {
  document.getElementById('cost-lbl').textContent =
    'TOTAL Cost: ' + (state.get('monitorPrice') * state.get('monitorCount')).toLocaleString('en-US') + ' €';
}

function updateLayoutPosition() {
  layoutGroup.position.x = state.layoutXM;
  layoutGroup.position.z = state.layoutZM;
  layoutGroup.rotation.y = state.layoutRotRad;
  updateWallDimLines();
  checkCollisions();
  if (topActive) fitTopCam();
}

// ── State change handlers ────────────────────────────────────────────────

// Layout-affecting parameters → full refresh
const layoutKeys = ['monitorCount', 'radius', 'elevation', 'orientation',
                    'monitorWidth', 'monitorHeight', 'monitorDepth', 'monitorBezel'];
layoutKeys.forEach(key => {
  state.addEventListener(`change:${key}`, refresh);
});

// Console distance → position update + collision check
state.addEventListener('change:consoleDist', () => {
  updateConsoleGroupZ();
  checkCollisions();
  updateViewingAngles();
  updateFOVCones();
  updateEgressPaths();
  updateHeatmap();
});

// Layout position → move group
['layoutX', 'layoutZ', 'layoutRot'].forEach(key => {
  state.addEventListener(`change:${key}`, () => {
    updateLayoutPosition();
    updateEgressPaths();
    updateHeatmap();
  });
});

// Frame visibility/type → rebuild frame
state.addEventListener('change:frameVisible', () => {
  if (state.get('frameVisible')) {
    frameGroup.visible = true;
    buildFrameDispatch();
  } else {
    frameGroup.visible = false;
    updateFrameWeightLabel();
  }
});
state.addEventListener('change:frameType', () => {
  if (state.get('frameVisible')) buildFrameDispatch();
  assembleDoor();
});

// Dim lines toggle
state.addEventListener('change:dimLinesVisible', () => {
  applyDimLinesVisibility(arcObjects);
});

// Collision toggle
state.addEventListener('change:collisionEnabled', () => {
  checkCollisions();
});

// Viewing angles toggle
state.addEventListener('change:viewAnglesVisible', () => {
  applyViewAnglesVisibility();
  updateViewingAngles();
});

// FOV cones toggle
state.addEventListener('change:fovVisible', () => {
  applyFOVVisibility();
  updateFOVCones();
});

// Egress paths toggle
state.addEventListener('change:egressVisible', () => {
  applyEgressVisibility();
  updateEgressPaths();
});

// Heatmap toggle
state.addEventListener('change:heatmapVisible', () => {
  applyHeatmapVisibility();
  updateHeatmap();
});

// Monitor price change → update cost
state.addEventListener('change:monitorPrice', updateCostLabel);

// ── Expose window globals for HTML onclick attributes ────────────────────

window.setCam = (mode) => setCam(mode, refresh, arcObjects);
window.togglePanel = () => {
  const panel = document.getElementById('panel'), btn = document.getElementById('panel-toggle');
  panel.classList.toggle('hidden');
  btn.textContent = panel.classList.contains('hidden') ? '›' : '‹';
  setTimeout(resize, 260);
};
window.toggleSection = toggleSection;
window.openShareDialog = openShareDialog;
window.closeShareBackdrop = closeShareBackdrop;
window.closeShareDialog = closeShareDialog;
window.copyShareLink = copyShareLink;
window.openAnalysisDialog = openAnalysisDialog;
window.closeAnalysisBackdrop = closeAnalysisBackdrop;
window.closeAnalysisDialog = closeAnalysisDialog;
window.changeGridSize = changeGridSize;
window.resetLayoutPosition = resetLayoutPosition;
window.generateReport = generateReport;
window.exportGLB = exportGLB;
window.exportOBJ = exportOBJ;
window.exportDAE = exportDAE;
window.openExportDialog = openExportDialog;
window.closeExportDialog = closeExportDialog;
window.closeExportBackdrop = closeExportBackdrop;
window.toggleShortcutsHelp = toggleShortcutsHelp;
window.toggleDoor = toggleDoor;
window.closeShortcutsHelp = closeShortcutsHelp;
window.closeShortcutsBackdrop = closeShortcutsBackdrop;

// ── Door click handler (raycasts on canvas double-click) ─────────────────
{
  const raycaster = new THREE.Raycaster();
  const mouse = new THREE.Vector2();
  const canvas = document.getElementById('c');
  canvas.addEventListener('dblclick', (e) => {
    const rect = canvas.getBoundingClientRect();
    mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    const activeCam = topActive ? topCam : camera;
    raycaster.setFromCamera(mouse, activeCam);
    const doorPivot = getDoorPivot();
    if (!doorPivot || doorPivot.children.length === 0) return;
    const hits = raycaster.intersectObjects(doorPivot.children, true);
    if (hits.length > 0) {
      toggleDoor();
      markDirty();
    }
  });
}

// ── Initialize ───────────────────────────────────────────────────────────

initUI();
setReportRefresh(refresh);
initShortcuts({
  setCam: (mode) => setCam(mode, refresh, arcObjects),
  refresh,
  getArcObjects: () => arcObjects,
  changeGridSize,
  resetLayoutPosition,
  openReport: generateReport,
  openExport: openExportDialog,
});
loadConsoles(() => {
  updateConsoleGroupZ();
  checkCollisions();
});
loadRoom();
loadMonitorModels().then(() => {
  // After models load and apply, do initial refresh + layout position
  refresh();
  updateLayoutPosition();
});
loadPresets();

// Pass room model reference to cameras for top-view fitting
// (checked periodically since room loads async)
const _roomRefInterval = setInterval(() => {
  if (roomModel) {
    setRoomModelRef(roomModel);
    clearInterval(_roomRefInterval);
  }
}, 500);

// ── On-demand rendering for simple display mode ─────────────────────────

// In simple mode, we only render when something changes (camera interaction,
// state change, resize, etc.) then keep rendering for a short damping period
// to let OrbitControls damping settle, then stop — saving significant GPU.
let renderCountdown = 0;
const DAMPING_FRAMES = 90; // frames to keep rendering after last interaction

function markDirty() { renderCountdown = DAMPING_FRAMES; }

// Camera interaction triggers re-render
orbit.addEventListener('change', markDirty);
renderer.domElement.addEventListener('pointerdown', markDirty);
renderer.domElement.addEventListener('wheel', markDirty, { passive: true });
window.addEventListener('resize', markDirty);

// Any state change triggers re-render
state.addEventListener('batch', markDirty);
['monitorCount','radius','elevation','orientation','consoleDist',
 'monitorWidth','monitorHeight','monitorDepth','monitorBezel',
 'layoutX','layoutZ','layoutRot','frameVisible','frameType',
 'dimLinesVisible','collisionEnabled','viewAnglesVisible','fovVisible',
 'egressVisible','heatmapVisible','consoleTransparent','cameraMode',
 'simpleDisplay','monitorPrice','roomLightsOn','gridCellSize',
 'sunElevation','sunAzimuth','exposure','distortion','waveSize',
 'bloomStrength','bloomRadius','cloudCoverage','cloudDensity','cloudElevation'
].forEach(key => state.addEventListener(`change:${key}`, markDirty));

// ── Animation Loop ───────────────────────────────────────────────────────

let lastTs = 0;
(function animate(ts) {
  const dt = Math.min((ts - lastTs) / 1000, 0.05);
  lastTs = ts;
  requestAnimationFrame(animate);

  const simple = state.get('simpleDisplay');

  tickGarageDoor(dt);
  if (updateDoorAnimation()) markDirty();

  // In simple mode, skip rendering entirely when nothing has changed
  if (simple && renderCountdown <= 0) return;
  if (simple) renderCountdown--;

  // Ocean animation (skip when simple display is active for performance)
  if (!simple) {
    oceanWater.material.uniforms['time'].value += 1.0 / 60.0;
    if (oceanSkyUniforms['time']) oceanSkyUniforms['time'].value = ts / 1000;
    renderer.setRenderTarget(oceanRTT); renderer.clear();
    renderer.render(oceanScene, oceanCamera);
    renderer.setRenderTarget(null);
  }

  // Camera update
  if (state.get('cameraMode') === 'orbit') orbit.update();
  if (state.get('cameraMode') === 'walk') tickWalk(dt);

  // Render
  const activeCam = topActive ? topCam : camera;
  renderer.render(scene, activeCam);
  labelRenderer.render(scene, activeCam);

  // Camera HUD
  if (!topActive) {
    const p = camera.position, dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    const lookAt = p.clone().addScaledVector(dir, 1);
    const mode = state.get('cameraMode');
    document.getElementById('cam-mode-lbl').textContent =
      `Mode: ${mode === 'orbit' ? 'Orbit' : mode === 'fp' ? 'First-Person' : 'Walk'}`;
    document.getElementById('cam-pos-lbl').textContent =
      `Pos  X ${(p.x*100).toFixed(1)} cm  Y ${(p.y*100).toFixed(1)} cm  Z ${(p.z*100).toFixed(1)} cm`;
    document.getElementById('cam-look-lbl').textContent =
      `Look X ${(lookAt.x*100).toFixed(1)} cm  Y ${(lookAt.y*100).toFixed(1)} cm  Z ${(lookAt.z*100).toFixed(1)} cm`;
    document.getElementById('cam-fov-lbl').textContent = `FOV ${camera.fov.toFixed(0)}°`;
  }
})(0);
