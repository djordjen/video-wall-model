// ── 3D Scene Export ──────────────────────────────────────────────────────────
// Exports the layout (monitors, frames, consoles) to GLB or OBJ format
// for import into SketchUp, AutoCAD, Revit, Blender, etc.

import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/addons/exporters/OBJExporter.js';
import { layoutGroup, monitorGroup, consoleGroup, frameGroup } from './scene-setup.js';
import { state } from './state.js';

/**
 * Prepare a clean clone of the layout for export.
 * Removes CSS2D labels and shader materials (replaced with basic colors).
 */
function prepareExportScene() {
  const exportGroup = new THREE.Group();
  exportGroup.name = 'BridgeSimulator_Layout';

  // Clone and clean each sub-group
  const sources = [
    { group: monitorGroup, name: 'Monitors' },
    { group: frameGroup, name: 'Frame' },
    { group: consoleGroup, name: 'Consoles' },
  ];

  for (const { group, name } of sources) {
    if (group.children.length === 0) continue;
    const clone = group.clone(true);
    clone.name = name;

    // Remove CSS2D objects and fix shader materials
    const toRemove = [];
    clone.traverse(child => {
      if (child.isCSS2DObject) {
        toRemove.push(child);
        return;
      }
      if (child.isMesh && child.material) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        const fixed = mats.map(m => {
          if (m.isShaderMaterial) {
            // Replace shader material (ocean screen) with a dark blue standard material
            return new THREE.MeshStandardMaterial({
              color: 0x0a1a2a,
              roughness: 0.3,
              metalness: 0.1,
              name: 'Screen',
            });
          }
          // Clone standard materials so originals aren't affected
          if (m.clone) {
            const c = m.clone();
            c.transparent = false;
            c.opacity = 1;
            return c;
          }
          return m;
        });
        child.material = Array.isArray(child.material) ? fixed : fixed[0];
      }
    });
    toRemove.forEach(obj => {
      if (obj.parent) obj.parent.remove(obj);
    });

    exportGroup.add(clone);
  }

  // Apply the layout group's world transform to the export group
  exportGroup.position.copy(layoutGroup.position);
  exportGroup.rotation.copy(layoutGroup.rotation);
  exportGroup.updateMatrixWorld(true);

  return exportGroup;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function getFilenameBase() {
  const N = state.get('monitorCount');
  const orient = state.get('orientation');
  const model = state.get('monitorModel');
  const modelName = model ? model.Model.replace(/[^a-zA-Z0-9]/g, '_') : 'Unknown';
  return `BridgeLayout_${N}x_${modelName}_${orient}`;
}

/**
 * Export as GLB (binary glTF) — best for SketchUp, Blender, AutoCAD.
 */
export function exportGLB() {
  const exportGroup = prepareExportScene();
  const exporter = new GLTFExporter();

  // Add scale metadata: scene is in metres
  exportGroup.userData = {
    units: 'metres',
    generator: 'Bridge Simulator – Video Wall Layout Tool',
    monitorCount: state.get('monitorCount'),
    radius_cm: state.get('radius'),
    elevation_cm: state.get('elevation'),
  };

  exporter.parse(exportGroup, (result) => {
    const blob = new Blob([result], { type: 'application/octet-stream' });
    downloadBlob(blob, getFilenameBase() + '.glb');
    showExportSuccess('GLB');
  }, (error) => {
    console.error('GLB export failed:', error);
    showExportError('GLB');
  }, { binary: true });
}

/**
 * Export as OBJ — most universal format, works with everything.
 */
export function exportOBJ() {
  const exportGroup = prepareExportScene();
  const exporter = new OBJExporter();
  const result = exporter.parse(exportGroup);
  const blob = new Blob([result], { type: 'text/plain' });
  downloadBlob(blob, getFilenameBase() + '.obj');
  showExportSuccess('OBJ');
}

function showExportSuccess(format) {
  const btn = document.getElementById('export-status');
  if (btn) {
    btn.textContent = `${format} exported`;
    btn.className = 'export-status show success';
    setTimeout(() => { btn.className = 'export-status'; }, 2500);
  }
}

function showExportError(format) {
  const btn = document.getElementById('export-status');
  if (btn) {
    btn.textContent = `${format} export failed`;
    btn.className = 'export-status show error';
    setTimeout(() => { btn.className = 'export-status'; }, 3000);
  }
}

// Dialog open/close
export function openExportDialog() {
  document.getElementById('export-backdrop').classList.add('open');
}

export function closeExportDialog() {
  document.getElementById('export-backdrop').classList.remove('open');
}

export function closeExportBackdrop(e) {
  if (e.target === document.getElementById('export-backdrop'))
    document.getElementById('export-backdrop').classList.remove('open');
}
