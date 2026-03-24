import { state } from './state.js';
import { consoleGroup, replaceGrid } from './scene-setup.js';
import { analyzeLayout } from './analysis.js';
import { tweenMultiple } from './transitions.js';

// ── Share Dialog ─────────────────────────────────────────────────────────

export function openShareDialog() {
  const params = new URLSearchParams();
  params.set('n', state.get('monitorCount'));
  params.set('orient', state.get('orientation'));
  params.set('r', state.get('radius'));
  params.set('elev', state.get('elevation'));
  params.set('cdist', state.get('consoleDist'));
  const modelSel = document.getElementById('monitor-model-select');
  params.set('model', modelSel.value);
  params.set('lx', state.get('layoutX'));
  params.set('lz', state.get('layoutZ'));
  params.set('lr', state.get('layoutRot'));
  document.getElementById('share-url').value = location.origin + location.pathname + '?' + params;
  const orient = params.get('orient');
  document.getElementById('share-params').innerHTML = [
    ['Monitors', params.get('n')],
    ['Orientation', orient === 'landscape' ? '↔ Landscape' : '↕ Portrait'],
    ['Radius to front of monitors', params.get('r') + ' cm'],
    ['Elevation', params.get('elev') + ' cm'],
    ['Distance to central monitor', params.get('cdist') + ' cm'],
    ['Monitor model', modelSel.options[modelSel.selectedIndex]?.text || '—'],
    ['Shift X', params.get('lx') + ' cm'],
    ['Shift Z', params.get('lz') + ' cm'],
    ['Rotation', params.get('lr') + '°'],
  ].map(([k, v]) => `<div class="share-row"><span>${k}</span><span>${v}</span></div>`).join('');
  document.getElementById('share-copy-btn').textContent = 'Copy Link';
  document.getElementById('share-backdrop').classList.add('open');
}

export function closeShareBackdrop(e) {
  if (e.target === document.getElementById('share-backdrop'))
    document.getElementById('share-backdrop').classList.remove('open');
}

export function closeShareDialog() {
  document.getElementById('share-backdrop').classList.remove('open');
}

export function copyShareLink() {
  const val = document.getElementById('share-url').value;
  navigator.clipboard.writeText(val).then(() => {
    const btn = document.getElementById('share-copy-btn');
    btn.textContent = '✓ Copied!';
    setTimeout(() => { btn.textContent = 'Copy Link'; }, 2000);
  }).catch(() => { document.getElementById('share-url').select(); document.execCommand('copy'); });
}

// ── Analysis Dialog ──────────────────────────────────────────────────────

export function openAnalysisDialog() {
  const analysis = analyzeLayout();
  document.getElementById('analysis-summary').innerHTML = analysis.summary;
  document.getElementById('analysis-body').innerHTML = analysis.body;
  document.getElementById('analysis-backdrop').classList.add('open');
}

export function closeAnalysisBackdrop(e) {
  if (e.target === document.getElementById('analysis-backdrop'))
    document.getElementById('analysis-backdrop').classList.remove('open');
}

export function closeAnalysisDialog() {
  document.getElementById('analysis-backdrop').classList.remove('open');
}

// ── Grid Control ─────────────────────────────────────────────────────────

export function changeGridSize(delta) {
  const cur = state.get('gridCellSize');
  const stops = [0.01, 0.05, 0.1]; // 1cm, 5cm, 10cm
  const idx = stops.findIndex(s => Math.abs(s - cur) < 0.001);
  let next;
  if (delta < 0) {
    next = idx > 0 ? stops[idx - 1] : idx === 0 ? stops[0] : stops[stops.length - 2];
  } else {
    next = idx >= 0 && idx < stops.length - 1 ? stops[idx + 1] : idx === stops.length - 1 ? stops[stops.length - 1] : stops[1];
  }
  if (next === cur) return;
  state.set('gridCellSize', next);
  replaceGrid(next);
  document.getElementById('grid-size-label').textContent = 'Grid: ' + Math.round(next * 100) + ' cm';
}

// ── Panel Toggle ─────────────────────────────────────────────────────────

// togglePanel is defined in the entry point (needs resize reference)

export function toggleSection(titleEl) {
  titleEl.classList.toggle('collapsed');
  titleEl.nextElementSibling.classList.toggle('collapsed');
}

// ── Sync pair (number + range slider) ────────────────────────────────────

function syncPair(numId, rngId, stateKey) {
  const num = document.getElementById(numId), rng = document.getElementById(rngId);
  num.addEventListener('input', () => {
    rng.value = num.value;
    state.set(stateKey, parseFloat(num.value));
  });
  rng.addEventListener('input', () => {
    num.value = rng.value;
    state.set(stateKey, parseFloat(rng.value));
  });
}

function syncEnvPair(numId, rngId, stateKey) {
  const num = document.getElementById(numId), rng = document.getElementById(rngId);
  if (!num || !rng) return;
  num.addEventListener('input', () => {
    rng.value = num.value;
    state.set(stateKey, parseFloat(num.value));
  });
  rng.addEventListener('input', () => {
    num.value = rng.value;
    state.set(stateKey, parseFloat(rng.value));
  });
}

// ── Wire all UI controls ─────────────────────────────────────────────────

export function initUI() {
  // Monitor count
  document.querySelectorAll('input[name="cnt"]').forEach(r =>
    r.addEventListener('change', () => state.set('monitorCount', parseInt(r.value)))
  );

  // Orientation
  document.querySelectorAll('input[name="orient"]').forEach(r =>
    r.addEventListener('change', () => {
      const orient = document.getElementById('o-landscape').checked ? 'landscape' : 'portrait';
      state.set('orientation', orient);
      const label = orient === 'landscape' ? 'Landscape' : 'Portrait';
      document.getElementById('spec-orient').textContent = label;
      document.getElementById('overlay-orient').textContent = label;
    })
  );

  // Layout sliders
  syncPair('r-num', 'r-rng', 'radius');
  syncPair('elev-num', 'elev-rng', 'elevation');
  syncPair('cdist-num', 'cdist-rng', 'consoleDist');
  syncPair('lx-num', 'lx-rng', 'layoutX');
  syncPair('lz-num', 'lz-rng', 'layoutZ');
  syncPair('lr-num', 'lr-rng', 'layoutRot');

  // Options toggles
  document.getElementById('opt-simple-display').addEventListener('change', e => {
    state.set('simpleDisplay', e.target.checked);
  });

  document.getElementById('opt-cons-transp').addEventListener('change', e => {
    state.set('consoleTransparent', e.target.checked);
    const transparent = e.target.checked;
    consoleGroup.traverse(c => {
      if (c.isMesh && c.material) {
        (Array.isArray(c.material) ? c.material : [c.material]).forEach(m => {
          m.transparent = transparent;
          m.opacity = transparent ? 0.45 : 1;
          m.needsUpdate = true;
        });
      }
    });
  });

  document.getElementById('opt-dim-lines').addEventListener('change', e => {
    state.set('dimLinesVisible', e.target.checked);
  });

  document.getElementById('opt-collision').addEventListener('change', e => {
    state.set('collisionEnabled', e.target.checked);
  });

  document.getElementById('opt-view-angles').addEventListener('change', e => {
    state.set('viewAnglesVisible', e.target.checked);
  });

  document.getElementById('opt-fov').addEventListener('change', e => {
    state.set('fovVisible', e.target.checked);
  });

  document.getElementById('opt-egress').addEventListener('change', e => {
    state.set('egressVisible', e.target.checked);
  });

  document.getElementById('opt-heatmap').addEventListener('change', e => {
    state.set('heatmapVisible', e.target.checked);
  });

  document.getElementById('opt-frame').addEventListener('change', e => {
    state.set('frameVisible', e.target.checked);
  });

  document.getElementById('opt-frame-type').addEventListener('change', e => {
    state.set('frameType', e.target.value);
  });
  // Sync HTML select value to state (fixes ES module caching of old defaults)
  state.set('frameType', document.getElementById('opt-frame-type').value);

  // Environment sliders
  syncEnvPair('env-elevation',     'env-elevation-rng',     'sunElevation');
  syncEnvPair('env-azimuth',       'env-azimuth-rng',       'sunAzimuth');
  syncEnvPair('env-exposure',      'env-exposure-rng',      'exposure');
  syncEnvPair('env-distortion',    'env-distortion-rng',    'distortion');
  syncEnvPair('env-wavesize',      'env-wavesize-rng',      'waveSize');
  syncEnvPair('env-bloom-strength','env-bloom-strength-rng', 'bloomStrength');
  syncEnvPair('env-bloom-radius',  'env-bloom-radius-rng',  'bloomRadius');
  syncEnvPair('env-cloud-coverage','env-cloud-coverage-rng', 'cloudCoverage');
  syncEnvPair('env-cloud-density', 'env-cloud-density-rng',  'cloudDensity');
  syncEnvPair('env-cloud-elevation','env-cloud-elevation-rng','cloudElevation');
}

// ── Monitor Model Loader ─────────────────────────────────────────────────

export function loadMonitorModels() {
  return fetch('https://n8n.moltce.net/webhook/0712ce49-6bcb-4e42-a1ef-ae98b34e240a')
    .then(r => r.json())
    .then(models => {
      const sel = document.getElementById('monitor-model-select');
      sel.innerHTML = '';
      const modelById = {};
      models.forEach((m, i) => {
        const mid = m.id !== undefined ? String(m.id) : String(i);
        modelById[mid] = m;
        const opt = document.createElement('option');
        opt.value = mid; opt.textContent = m.Model + ' (' + m.Size + ')';
        sel.appendChild(opt);
      });
      sel.addEventListener('change', () => applyMonitorModel(modelById[sel.value]));

      const urlP = new URLSearchParams(location.search);
      let initialModelId = sel.options[0]?.value;
      if (urlP.has('model')) {
        const qm = urlP.get('model');
        if (modelById[qm]) initialModelId = qm;
      }
      sel.value = initialModelId;

      // Apply URL params
      if (urlP.has('n')) {
        const r = document.querySelector(`input[name="cnt"][value="${urlP.get('n')}"]`);
        if (r) { r.checked = true; state.set('monitorCount', parseInt(urlP.get('n'))); }
      }
      [['r','r-num','r-rng','radius'], ['elev','elev-num','elev-rng','elevation'],
       ['cdist','cdist-num','cdist-rng','consoleDist'],
       ['lx','lx-num','lx-rng','layoutX'], ['lz','lz-num','lz-rng','layoutZ'],
       ['lr','lr-num','lr-rng','layoutRot']]
        .forEach(([key, numId, rngId, stateKey]) => {
          if (urlP.has(key)) {
            const v = parseFloat(urlP.get(key));
            document.getElementById(numId).value = urlP.get(key);
            document.getElementById(rngId).value = urlP.get(key);
            state.set(stateKey, v);
          }
        });

      applyMonitorModel(modelById[initialModelId]);

      if (urlP.has('orient')) {
        const r = document.querySelector(`input[name="orient"][value="${urlP.get('orient')}"]`);
        if (r && !r.checked) {
          r.checked = true;
          state.set('orientation', urlP.get('orient'));
          const label = urlP.get('orient') === 'landscape' ? 'Landscape' : 'Portrait';
          document.getElementById('spec-orient').textContent = label;
          document.getElementById('overlay-orient').textContent = label;
        }
      }
    })
    .catch(() => {
      document.getElementById('monitor-model-select').innerHTML = '<option value="">Failed to load models</option>';
    });
}

function applyMonitorModel(m) {
  if (!m) return;
  state.update({
    monitorWidth: m.Width,
    monitorHeight: m.Height,
    monitorDepth: m.Depth,
    monitorBezel: m.Bezel,
    monitorModel: m,
    monitorPrice: m.Price || 0,
  });
  document.getElementById('spec-size').textContent    = m.Size + ' diagonal';
  document.getElementById('spec-width').textContent   = m.Width + ' mm';
  document.getElementById('spec-height').textContent  = m.Height + ' mm';
  document.getElementById('spec-depth').textContent   = m.Depth + ' mm';
  document.getElementById('spec-bezel').textContent   = m.Bezel + ' mm';
  document.getElementById('spec-link').innerHTML = m.Link
    ? `<a href="${m.Link}" target="_blank" rel="noopener noreferrer">URL</a>` : '—';
  document.getElementById('overlay-model').textContent = m.Model + ' · ' + m.Size;
  document.getElementById('cost-comment').textContent  = m.Comment || '';
}

// ── Layout Presets ───────────────────────────────────────────────────────

export function loadPresets() {
  fetch('https://n8n.moltce.net/webhook/bc46ce2e-82f8-4cfb-856c-cf23015be174')
    .then(r => r.json())
    .then(presets => {
      const sel = document.getElementById('preset-select');
      sel.innerHTML = '<option value="">— Select a preset —</option>';
      presets.forEach((p, i) => {
        const opt = document.createElement('option');
        opt.value = i;
        opt.textContent = p.name;
        sel.appendChild(opt);
      });
      const applyPreset = (idx) => {
        sel.value = idx;
        const p = presets[idx];
        if (!p) return;

        // Monitor count — set immediately (discrete value)
        const cntRadio = document.querySelector(`input[name="cnt"][value="${p.n}"]`);
        if (cntRadio) cntRadio.checked = true;
        if (p.n !== undefined) state.set('monitorCount', parseInt(p.n));

        // Build tweened updates for numeric sliders
        const tweenTargets = {};
        const mapping = [
          ['r',    'r-num',    'r-rng',    'radius'],
          ['elev', 'elev-num', 'elev-rng', 'elevation'],
          ['lx',   'lx-num',   'lx-rng',  'layoutX'],
          ['lz',   'lz-num',   'lz-rng',  'layoutZ'],
          ['lr',   'lr-num',   'lr-rng',  'layoutRot'],
        ];
        mapping.forEach(([key, numId, rngId, stateKey]) => {
          if (p[key] !== undefined) {
            tweenTargets[stateKey] = parseFloat(p[key]);
          }
        });

        if (p.dist !== undefined) {
          tweenTargets.consoleDist = parseFloat(p.dist);
        }

        // Animate numeric parameters smoothly
        tweenMultiple(tweenTargets, 350);

        // Keep UI sliders in sync during animation
        const syncSliders = () => {
          mapping.forEach(([key, numId, rngId, stateKey]) => {
            if (tweenTargets[stateKey] !== undefined) {
              const v = state.get(stateKey);
              document.getElementById(numId).value = Math.round(v * 10) / 10;
              document.getElementById(rngId).value = Math.round(v * 10) / 10;
            }
          });
          if (tweenTargets.consoleDist !== undefined) {
            const v = state.get('consoleDist');
            document.getElementById('cdist-num').value = Math.round(v * 10) / 10;
            document.getElementById('cdist-rng').value = Math.round(v * 10) / 10;
          }
        };
        const syncInterval = setInterval(syncSliders, 20);
        setTimeout(() => {
          clearInterval(syncInterval);
          syncSliders(); // final sync to exact targets
        }, 400);

        // Monitor model (triggers its own events)
        if (p.model !== undefined) {
          const modelSel = document.getElementById('monitor-model-select');
          const mid = String(p.model);
          if ([...modelSel.options].some(o => o.value === mid)) {
            modelSel.value = mid;
            modelSel.dispatchEvent(new Event('change'));
          }
        }

        // Orientation
        if (p.orient) {
          const oRadio = document.querySelector(`input[name="orient"][value="${p.orient}"]`);
          if (oRadio && !oRadio.checked) {
            oRadio.checked = true;
            state.set('orientation', p.orient);
            const label = p.orient === 'landscape' ? 'Landscape' : 'Portrait';
            document.getElementById('spec-orient').textContent = label;
            document.getElementById('overlay-orient').textContent = label;
          }
        }
      };

      sel.addEventListener('change', () => {
        if (sel.value === '') return;
        applyPreset(parseInt(sel.value));
      });

      // Auto-select preset #2: "9 x 65" (index 2) if no URL params override
      if (!location.search || location.search === '?') {
        applyPreset(2);
      }
    })
    .catch(() => {
      document.getElementById('preset-select').innerHTML =
        '<option value="">Failed to load presets</option>';
    });
}

// ── Reset Layout Position ────────────────────────────────────────────────

export function resetLayoutPosition() {
  ['lx-num','lx-rng','lz-num','lz-rng','lr-num','lr-rng'].forEach(id => {
    document.getElementById(id).value = 0;
  });
  state.update({ layoutX: 0, layoutZ: 0, layoutRot: 0 });
}
