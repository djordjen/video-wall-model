// Centralized application state with change events.
// All configuration parameters live here; modules listen for changes
// rather than reading DOM elements directly.

class AppState extends EventTarget {
  #data = {};

  constructor(defaults) {
    super();
    this.#data = { ...defaults };
  }

  get(key) {
    return this.#data[key];
  }

  set(key, value) {
    if (this.#data[key] === value) return;
    const old = this.#data[key];
    this.#data[key] = value;
    this.dispatchEvent(new CustomEvent(`change:${key}`, { detail: { value, old } }));
  }

  // Batch update — fires individual change:key events then a single 'batch' event.
  update(obj) {
    const changes = [];
    for (const [key, value] of Object.entries(obj)) {
      if (this.#data[key] !== value) {
        const old = this.#data[key];
        this.#data[key] = value;
        changes.push({ key, value, old });
      }
    }
    if (changes.length > 0) {
      changes.forEach(c => {
        this.dispatchEvent(new CustomEvent(`change:${c.key}`, { detail: { value: c.value, old: c.old } }));
      });
      this.dispatchEvent(new CustomEvent('batch', { detail: { changes } }));
    }
  }

  // Computed properties — monitor dimensions in metres
  get W()  { return this.#data.monitorWidth / 1000; }
  get H()  { return this.#data.monitorHeight / 1000; }
  get D()  { return this.#data.monitorDepth / 1000; }
  get BZ() { return this.#data.monitorBezel / 1000; }
  get mW() { return this.#data.orientation === 'landscape' ? this.H : this.W; }
  get mH() { return this.#data.orientation === 'landscape' ? this.W : this.H; }

  get radiusM()      { return this.#data.radius / 100; }
  get elevationM()   { return this.#data.elevation / 100; }
  get consoleDistM() { return this.#data.consoleDist / 100; }
  get layoutXM()     { return (this.#data.layoutX || 0) / 100; }
  get layoutZM()     { return (this.#data.layoutZ || 0) / 100; }
  get layoutRotRad() { return -(this.#data.layoutRot || 0) * Math.PI / 180; }
}

export const state = new AppState({
  // Layout
  monitorCount: 7,
  radius: 205,           // cm
  elevation: 110,        // cm
  consoleDist: 80,       // cm
  layoutX: 0,            // cm
  layoutZ: 0,            // cm
  layoutRot: 0,          // degrees
  orientation: 'portrait',

  // Monitor model raw dimensions (mm)
  monitorWidth: 681.3,
  monitorHeight: 1210.5,
  monitorDepth: 103,
  monitorBezel: 1,
  monitorModel: null,    // full model object from webhook
  monitorPrice: 0,

  // Frame
  frameType: 'woodframe',
  frameVisible: true,

  // Options
  consoleTransparent: true,
  dimLinesVisible: true,
  collisionEnabled: true,
  viewAnglesVisible: false,
  egressVisible: false,
  fovVisible: false,
  heatmapVisible: false,
  simpleDisplay: false,

  // Camera
  cameraMode: 'orbit',

  // Environment
  sunElevation: 21.5,
  sunAzimuth: 180,
  exposure: 0.08,
  distortion: 3.7,
  waveSize: 1.0,
  bloomStrength: 0,
  bloomRadius: 0,
  cloudCoverage: 0.40,
  cloudDensity: 0.90,
  cloudElevation: 0.70,

  // Room geometry (set once after room model loads)
  eastWallInnerX: NaN,
  northWallInnerZ: NaN,
  westWallInnerX: NaN,
  southWallInnerZ: NaN,
  roomCeilingInnerY: NaN,
  garageDoorEastX: NaN,

  // Console geometry (set once after console FBX loads)
  consoleBackZLocal: 0,
  consoleFrontZLocal: 0,

  // Room interactive state
  roomLightsOn: true,

  // Grid
  gridCellSize: 0.1,    // metres
});
