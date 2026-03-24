// ── PDF Report Export ────────────────────────────────────────────────────────
// Captures a viewport screenshot, gathers configuration + analysis data,
// and opens a print-ready HTML page that the user can save as PDF.

import * as THREE from 'three';
import { state } from './state.js';
import { renderer, camera, labelRenderer, scene, topCam, vp } from './scene-setup.js';
import { topActive, enterTopView, exitTopView, applyTopViewToSceneObjects, fitTopCam, orbit } from './cameras.js';
import { arcObjects } from './monitors.js';
import { analyzeLayout } from './analysis.js';
import { fmtCm } from './dimensions.js';

// Refresh callback — set by the entry point so we can restore after top-view capture
let _refreshFn = null;
export function setReportRefresh(fn) { _refreshFn = fn; }

// ── Label style config for each CSS class ───────────────────────────────────
// Font sizes are in canvas pixels — the canvas is typically 2× CSS pixels (devicePixelRatio).
// Use bold + large sizes so labels are clearly readable when the image is scaled down to A4.
const LABEL_STYLES = {
  'dim-label':      { bg: 'rgba(255,255,240,0.95)', border: '#b0a030', color: '#604a00', font: 'bold 24px Consolas, monospace' },
  'horizon-label':  { bg: 'rgba(240,255,255,0.95)', border: '#4aaaba', color: '#0a5a6a', font: 'bold 24px Consolas, monospace' },
  'angle-label':    { bg: 'rgba(0,0,0,0.55)',        border: null,      color: '#fff',     font: 'bold 22px Consolas, monospace' },
  'dist-label':     { bg: 'rgba(255,248,240,0.95)', border: '#c07020', color: '#703a00', font: 'bold 24px Consolas, monospace' },
  'depth-label':    { bg: 'rgba(240,255,240,0.95)', border: '#30a050', color: '#0a5a20', font: 'bold 24px Consolas, monospace' },
  'wall-dim-label': { bg: 'rgba(240,248,255,0.95)', border: '#40a0d0', color: '#0a4a70', font: 'bold 24px Consolas, monospace' },
};

/**
 * Composite the WebGL canvas with CSS2D labels drawn on top.
 * Returns a data URL with labels burned in.
 */
function compositeWithLabels(activeCam) {
  renderer.render(scene, activeCam);
  labelRenderer.render(scene, activeCam);

  const glCanvas = renderer.domElement;
  const w = glCanvas.width, h = glCanvas.height;

  // Create composite canvas
  const comp = document.createElement('canvas');
  comp.width = w;
  comp.height = h;
  const ctx = comp.getContext('2d');
  ctx.drawImage(glCanvas, 0, 0);

  // Collect all visible CSS2DObjects and draw their labels
  const vpW = vp.clientWidth, vpH = vp.clientHeight;
  const vec = new THREE.Vector3();

  scene.traverse(obj => {
    if (!obj.isCSS2DObject || !obj.visible) return;
    if (!obj.element || !obj.element.textContent.trim()) return;

    // Check parent visibility
    let p = obj.parent;
    while (p) { if (!p.visible) return; p = p.parent; }

    // Project world position to screen
    vec.setFromMatrixPosition(obj.matrixWorld);
    vec.project(activeCam);

    // Skip if behind camera
    if (vec.z > 1) return;

    const sx = (vec.x * 0.5 + 0.5) * w;
    const sy = (-vec.y * 0.5 + 0.5) * h;

    // Skip if off-screen
    if (sx < -100 || sx > w + 100 || sy < -50 || sy > h + 50) return;

    const text = obj.element.textContent.trim();
    const className = obj.element.className || '';

    // Find matching style
    let style = null;
    for (const [cls, s] of Object.entries(LABEL_STYLES)) {
      if (className.includes(cls)) { style = s; break; }
    }
    if (!style) style = { bg: 'rgba(255,255,255,0.90)', border: '#888', color: '#333', font: 'bold 24px Consolas, monospace' };

    ctx.font = style.font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const metrics = ctx.measureText(text);
    const tw = metrics.width;
    const th = 28;
    const px = 10, py = 6;

    if (style.bg) {
      // Draw background pill
      const rx = sx - tw / 2 - px, ry = sy - th / 2 - py;
      const rw = tw + px * 2, rh = th + py * 2, r = 6;
      ctx.fillStyle = style.bg;
      ctx.beginPath();
      ctx.moveTo(rx + r, ry);
      ctx.lineTo(rx + rw - r, ry);
      ctx.quadraticCurveTo(rx + rw, ry, rx + rw, ry + r);
      ctx.lineTo(rx + rw, ry + rh - r);
      ctx.quadraticCurveTo(rx + rw, ry + rh, rx + rw - r, ry + rh);
      ctx.lineTo(rx + r, ry + rh);
      ctx.quadraticCurveTo(rx, ry + rh, rx, ry + rh - r);
      ctx.lineTo(rx, ry + r);
      ctx.quadraticCurveTo(rx, ry, rx + r, ry);
      ctx.closePath();
      ctx.fill();
      if (style.border) {
        ctx.strokeStyle = style.border;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }

    ctx.fillStyle = style.color;
    ctx.fillText(text, sx, sy);
  });

  return comp.toDataURL('image/png');
}

/**
 * Capture the current viewport as a data URL with labels composited.
 */
function captureScreenshot() {
  const activeCam = topActive ? topCam : camera;
  return compositeWithLabels(activeCam);
}

/**
 * Capture a top-view screenshot without permanently changing the camera mode.
 * Enters top view, renders with labels, captures, then restores.
 */
function captureTopView() {
  const wasTopActive = topActive;

  if (!wasTopActive) {
    enterTopView();
    applyTopViewToSceneObjects(arcObjects);
  } else {
    fitTopCam();
  }

  const dataUrl = compositeWithLabels(topCam);

  if (!wasTopActive && _refreshFn) {
    exitTopView(_refreshFn);
    // Restore orbit controls if that was the active camera mode
    if (state.get('cameraMode') === 'orbit') {
      orbit.enabled = true;
    }
  }

  return dataUrl;
}

/**
 * Gather all current configuration values into a structured object.
 */
function gatherConfig() {
  const model = state.get('monitorModel');
  const N = state.get('monitorCount');
  const orient = state.get('orientation');
  const R = state.get('radius');
  const elev = state.get('elevation');
  const cdist = state.get('consoleDist');
  const mW = state.mW, mH = state.mH, D = state.D, BZ = state.BZ;

  const thetaStep = 2 * Math.atan(mW / (2 * (R / 100)));
  const totalArc = N * thetaStep;
  const totalArcDeg = totalArc * 180 / Math.PI;

  return {
    monitorModel: model ? (model.Model + ' (' + model.Size + ')') : 'Unknown',
    monitorCount: N,
    orientation: orient === 'landscape' ? 'Landscape' : 'Portrait',
    radius: R,
    elevation: elev,
    consoleDist: cdist,
    layoutX: state.get('layoutX'),
    layoutZ: state.get('layoutZ'),
    layoutRot: state.get('layoutRot'),
    frameType: state.get('frameType'),
    monitorWidth: state.get('monitorWidth'),
    monitorHeight: state.get('monitorHeight'),
    monitorDepth: state.get('monitorDepth'),
    monitorBezel: state.get('monitorBezel'),
    totalArcDeg,
    totalCost: state.get('monitorPrice') * N,
    price: state.get('monitorPrice'),
    chordWidth: document.getElementById('i-tw')?.textContent || '—',
    sagitta: document.getElementById('i-sag')?.textContent || '—',
    monitorH: document.getElementById('i-mh')?.textContent || '—',
    totalHeight: document.getElementById('i-th')?.textContent || '—',
    layoutDepth: document.getElementById('i-layout-depth')?.textContent || '—',
  };
}

/**
 * Generate and open the PDF report.
 */
export function generateReport() {
  const screenshot = captureScreenshot();
  const topViewShot = captureTopView();
  const config = gatherConfig();
  const analysis = analyzeLayout();
  const now = new Date();
  const dateStr = now.toLocaleDateString('en-GB', { year: 'numeric', month: 'long', day: 'numeric' });
  const timeStr = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Bridge Simulator Report – ${dateStr}</title>
<style>
  @page { size: A4; margin: 18mm 16mm; }
  @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: 'Segoe UI', system-ui, Arial, sans-serif; color: #1a1a1a; line-height: 1.5; padding: 24px; }
  .header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #1a5a98; padding-bottom: 12px; margin-bottom: 20px; }
  .header h1 { font-size: 20px; color: #1a5a98; }
  .header .meta { font-size: 11px; color: #666; text-align: right; }
  .view-block { margin-bottom: 18px; }
  .view-block .view-label { font-size: 10px; color: #888; text-transform: uppercase; letter-spacing: 0.8px; margin-bottom: 4px; }
  .view-block img { width: 100%; border: 1px solid #ddd; border-radius: 6px; }
  .section { margin-bottom: 18px; page-break-inside: avoid; }
  .section h2 { font-size: 14px; color: #1a5a98; text-transform: uppercase; letter-spacing: 1px; border-bottom: 1px solid #ddd; padding-bottom: 4px; margin-bottom: 10px; }
  .config-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 24px; font-size: 12px; }
  .config-row { display: flex; justify-content: space-between; padding: 3px 0; border-bottom: 1px solid #f0f0f0; }
  .config-row .label { color: #666; }
  .config-row .value { font-weight: 600; color: #111; font-family: 'Consolas', monospace; }
  .cost-box { background: #f0f8ff; border: 1px solid #c0d8e8; border-radius: 6px; padding: 12px 16px; margin-top: 10px; font-size: 14px; }
  .cost-box .total { font-size: 20px; font-weight: 700; color: #1a5a98; }
  .analysis-summary { background: #f8f8f8; border: 1px solid #ddd; border-radius: 6px; padding: 12px 16px; margin-bottom: 12px; font-size: 13px; }
  .score { font-size: 28px; font-weight: 700; margin-right: 12px; vertical-align: middle; }
  .score.good { color: #208050; }
  .score.fair { color: #a08020; }
  .score.poor { color: #c02020; }
  .analysis-section { margin-bottom: 12px; }
  .analysis-section-title { font-size: 12px; font-weight: 700; color: #1a5a98; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 6px; padding-bottom: 3px; border-bottom: 1px solid #e0e0e0; }
  .analysis-item { display: flex; align-items: flex-start; gap: 8px; padding: 4px 0; font-size: 12px; line-height: 1.5; border-bottom: 1px solid #f5f5f5; }
  .analysis-badge { display: inline-block; flex-shrink: 0; width: 18px; height: 18px; border-radius: 50%; text-align: center; line-height: 18px; font-size: 10px; font-weight: 700; margin-top: 1px; }
  .analysis-badge.pass { background: #d0f0d8; color: #208050; }
  .analysis-badge.warn { background: #f8f0d0; color: #a08020; }
  .analysis-badge.fail { background: #f8d0d0; color: #c02020; }
  .analysis-badge.info { background: #d8e8f8; color: #2060a0; }
  .analysis-item-text { flex: 1; }
  .analysis-item-text .label { font-weight: 600; color: #333; }
  .analysis-item-text .detail { color: #666; margin-top: 1px; }
  .analysis-suggestion { background: #f0f8ff; border-left: 3px solid #1a5a98; padding: 8px 12px; margin-top: 6px; font-size: 12px; color: #444; border-radius: 0 4px 4px 0; }
  .footer { margin-top: 24px; padding-top: 10px; border-top: 1px solid #ddd; font-size: 10px; color: #999; text-align: center; }
  @media print { .no-print { display: none; } }
  .print-bar { background: #1a5a98; color: white; padding: 10px 20px; text-align: center; margin: -24px -24px 20px -24px; font-size: 13px; }
  .print-bar button { background: white; color: #1a5a98; border: none; padding: 6px 20px; border-radius: 4px; font-size: 13px; font-weight: 600; cursor: pointer; margin-left: 12px; }
  .print-bar button:hover { background: #e0f0ff; }
</style>
</head>
<body>
<div class="print-bar no-print">
  Save this page as PDF using your browser's print function
  <button onclick="window.print()">Print / Save as PDF</button>
</div>

<div class="header">
  <div>
    <h1>Bridge Simulator – Video Wall Layout Report</h1>
    <div style="font-size:12px;color:#444;margin-top:4px">${config.monitorCount} × ${config.monitorModel} · ${config.orientation}</div>
  </div>
  <div class="meta">
    ${dateStr} · ${timeStr}<br>
    MOL Training Center (Europe) LLC
  </div>
</div>

<div class="view-block">
  <div class="view-label">3D Preview</div>
  <img src="${screenshot}" alt="3D Layout Preview">
</div>
<div class="view-block">
  <div class="view-label">Top View (Plan)</div>
  <img src="${topViewShot}" alt="Top View Layout">
</div>

<div class="section">
  <h2>Configuration</h2>
  <div class="config-grid">
    <div class="config-row"><span class="label">Monitor Model</span><span class="value">${config.monitorModel}</span></div>
    <div class="config-row"><span class="label">Monitor Count</span><span class="value">${config.monitorCount}</span></div>
    <div class="config-row"><span class="label">Orientation</span><span class="value">${config.orientation}</span></div>
    <div class="config-row"><span class="label">Total Arc Span</span><span class="value">${config.totalArcDeg.toFixed(1)}°</span></div>
    <div class="config-row"><span class="label">Radius to Front</span><span class="value">${config.radius} cm</span></div>
    <div class="config-row"><span class="label">Elevation</span><span class="value">${config.elevation} cm</span></div>
    <div class="config-row"><span class="label">Console Distance</span><span class="value">${config.consoleDist} cm</span></div>
    <div class="config-row"><span class="label">Monitor Dimensions</span><span class="value">${config.monitorWidth} × ${config.monitorHeight} × ${config.monitorDepth} mm</span></div>
    <div class="config-row"><span class="label">Bezel Width</span><span class="value">${config.monitorBezel} mm</span></div>
    <div class="config-row"><span class="label">Stand Type</span><span class="value">${config.frameType === 'custom' ? 'Custom Steel Frame' : config.frameType === 'sr560m' ? 'Cart (4 curved legs)' : config.frameType === 'woodframe' ? 'Wood Frame (plywood)' : 'Cart (3 straight legs)'}</span></div>
  </div>
</div>

<div class="section">
  <h2>Dimensions</h2>
  <div class="config-grid">
    <div class="config-row"><span class="label">Chord Width (W)</span><span class="value">${config.chordWidth}</span></div>
    <div class="config-row"><span class="label">Arc Depth / Sagitta (D)</span><span class="value">${config.sagitta}</span></div>
    <div class="config-row"><span class="label">Monitor Height (H)</span><span class="value">${config.monitorH}</span></div>
    <div class="config-row"><span class="label">Total Height</span><span class="value">${config.totalHeight}</span></div>
    <div class="config-row"><span class="label">Layout Depth</span><span class="value">${config.layoutDepth}</span></div>
    <div class="config-row"><span class="label">Position Offset</span><span class="value">X: ${config.layoutX} cm, Z: ${config.layoutZ} cm, Rot: ${config.layoutRot}°</span></div>
  </div>
  <div class="cost-box">
    Unit price: ${config.price.toLocaleString('en-US')} € × ${config.monitorCount} monitors =
    <span class="total">${config.totalCost.toLocaleString('en-US')} €</span>
  </div>
</div>

<div class="section">
  <h2>Ergonomic Analysis</h2>
  <div class="analysis-summary">${analysis.summary}</div>
  ${analysis.body}
</div>

<div class="footer">
  Generated by Bridge Simulator · Video Wall Layout Tool · MOL Training Center (Europe) LLC
</div>
</body>
</html>`;

  const win = window.open('', '_blank');
  if (win) {
    win.document.write(html);
    win.document.close();
  }
}
