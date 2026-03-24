// ── Keyboard Shortcuts ──────────────────────────────────────────────────────
// Global keyboard shortcuts for common actions.
// Disabled when an input/select/textarea has focus or when in walk mode.

import { state } from './state.js';

let _setCam = null;
let _refreshFn = null;
let _arcObjectsFn = null;
let _changeGridSize = null;
let _resetLayoutPosition = null;
let _openReport = null;
let _openExport = null;
let _toggleDoor = null;

export function initShortcuts(deps) {
  _setCam = deps.setCam;
  _refreshFn = deps.refresh;
  _arcObjectsFn = deps.getArcObjects;
  _changeGridSize = deps.changeGridSize;
  _resetLayoutPosition = deps.resetLayoutPosition;
  _openReport = deps.openReport;
  _openExport = deps.openExport;
  _toggleDoor = deps.toggleDoor;

  window.addEventListener('keydown', handleKey);
}

const MONITOR_COUNTS = [3, 5, 7, 9, 11];

function handleKey(e) {
  // Don't intercept when typing in inputs
  const tag = e.target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

  // Don't intercept movement keys in walk mode
  if (state.get('cameraMode') === 'walk') {
    if (['KeyW','KeyS','KeyA','KeyD','KeyE','KeyQ',
         'ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)) return;
  }

  let handled = true;

  switch (e.key) {
    // Camera modes
    case '1': _setCam('orbit'); break;
    case '2': _setCam('walk'); break;
    case '3': _setCam('top'); break;

    // Monitor count
    case '+':
    case '=': {
      const cur = state.get('monitorCount');
      const idx = MONITOR_COUNTS.indexOf(cur);
      if (idx < MONITOR_COUNTS.length - 1) {
        const next = MONITOR_COUNTS[idx + 1];
        state.set('monitorCount', next);
        const radio = document.querySelector(`input[name="cnt"][value="${next}"]`);
        if (radio) radio.checked = true;
      }
      break;
    }
    case '-':
    case '_': {
      const cur = state.get('monitorCount');
      const idx = MONITOR_COUNTS.indexOf(cur);
      if (idx > 0) {
        const next = MONITOR_COUNTS[idx - 1];
        state.set('monitorCount', next);
        const radio = document.querySelector(`input[name="cnt"][value="${next}"]`);
        if (radio) radio.checked = true;
      }
      break;
    }

    // Reset layout position
    case 'r':
    case 'R':
      if (!e.ctrlKey && !e.metaKey) _resetLayoutPosition();
      else handled = false;
      break;

    // Grid size
    case '[': _changeGridSize(-0.1); break;
    case ']': _changeGridSize(+0.1); break;

    // Toggle dimension lines
    case 'd':
    case 'D': {
      const cb = document.getElementById('opt-dim-lines');
      cb.checked = !cb.checked;
      state.set('dimLinesVisible', cb.checked);
      break;
    }

    // Toggle collision detection
    case 'c':
    case 'C': {
      if (!e.ctrlKey && !e.metaKey) {
        const cb = document.getElementById('opt-collision');
        cb.checked = !cb.checked;
        state.set('collisionEnabled', cb.checked);
      } else handled = false;
      break;
    }

    // Toggle viewing angles
    case 'v':
    case 'V': {
      const cb = document.getElementById('opt-view-angles');
      cb.checked = !cb.checked;
      state.set('viewAnglesVisible', cb.checked);
      break;
    }

    // Toggle FOV cones
    case 'o':
    case 'O': {
      const cb = document.getElementById('opt-fov');
      cb.checked = !cb.checked;
      state.set('fovVisible', cb.checked);
      break;
    }

    // Toggle egress paths
    case 'g':
    case 'G': {
      const cb = document.getElementById('opt-egress');
      cb.checked = !cb.checked;
      state.set('egressVisible', cb.checked);
      break;
    }

    // Toggle visibility map
    case 'm':
    case 'M': {
      const cb = document.getElementById('opt-heatmap');
      cb.checked = !cb.checked;
      state.set('heatmapVisible', cb.checked);
      break;
    }

    // Toggle display stands
    case 'f':
    case 'F': {
      const cb = document.getElementById('opt-frame');
      cb.checked = !cb.checked;
      state.set('frameVisible', cb.checked);
      break;
    }

    // Toggle door (hinged section)
    case 't':
    case 'T':
      if (_toggleDoor) _toggleDoor();
      break;

    // Toggle panel
    case 'p':
    case 'P':
      if (!e.ctrlKey && !e.metaKey && window.togglePanel) window.togglePanel();
      else handled = false;
      break;

    // Export report
    case 'e':
    case 'E':
      if (!e.ctrlKey && !e.metaKey && _openReport) _openReport();
      else handled = false;
      break;

    // Export 3D
    case 'x':
    case 'X':
      if (!e.ctrlKey && !e.metaKey && _openExport) _openExport();
      else handled = false;
      break;

    // Help overlay
    case '?':
    case 'h':
    case 'H':
      if (!e.ctrlKey && !e.metaKey) toggleShortcutsHelp();
      else handled = false;
      break;

    // Close help on Escape
    case 'Escape':
      closeShortcutsHelp();
      break;

    default:
      handled = false;
  }

  if (handled) e.preventDefault();
}

// ── Help Overlay ────────────────────────────────────────────────────────────

export function toggleShortcutsHelp() {
  const el = document.getElementById('shortcuts-backdrop');
  if (el) el.classList.toggle('open');
}

export function closeShortcutsHelp() {
  const el = document.getElementById('shortcuts-backdrop');
  if (el) el.classList.remove('open');
}

export function closeShortcutsBackdrop(e) {
  if (e.target === document.getElementById('shortcuts-backdrop'))
    document.getElementById('shortcuts-backdrop').classList.remove('open');
}
