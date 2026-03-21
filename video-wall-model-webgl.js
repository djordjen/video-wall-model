import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { OBB } from 'three/addons/math/OBB.js';
import { Water } from 'three/addons/objects/Water.js';
import { Sky } from 'three/addons/objects/Sky.js';

// Monitor dimensions in metres (updated when model changes)
let W = 0.6813, H = 1.2105, D = 0.103, BZ = 0.001;
const EYE_Y = 1.65;
let mW = W, mH = H; // effective dims (swapped for landscape)

// Steel frame constants (metres)
const FRM_POST  = 0.050;   // RHS 50×50mm vertical posts
const FRM_RAIL  = 0.040;   // RHS 40×40mm horizontal rails
const FRM_BRK_W = 0.040;   // bracket width
const FRM_BRK_D = 0.005;   // bracket depth (flat bar)
const FRM_BASE_W = 0.150;  // base plate 150mm
const FRM_BASE_H = 0.010;  // base plate 10mm thick
const FRM_BRACE = 0.030;   // RHS 30×30mm diagonal braces
const FRM_OVERHANG = 0.100; // post extends 10cm above monitors
const FRM_WALL_T = 0.003;   // 3mm wall thickness for hollow RHS
const STEEL_DENSITY = 7850; // kg/m³
// Cross-section area of hollow RHS: s²-(s-2t)² = 4t(s-t)
function rhsArea(s) { return 4 * FRM_WALL_T * (s - FRM_WALL_T); }

// Peerless SR560M cart constants (metres) — from spec sheet
// Overall: 888mm W × 1736mm H × 737mm D, weight 30 kg, display cap 68 kg
const SR_COL_DIA   = 0.060;  // central column diameter ~60mm round tube
const SR_COL_WALL  = 0.003;  // 3mm tube wall
const SR_LEG_W     = 0.060;  // leg tube width
const SR_LEG_H     = 0.025;  // leg tube height (flat profile)
const SR_LEG_LEN   = 0.380;  // leg length from column centre (~380mm)
const SR_CASTER_D  = 0.102;  // 4" (102mm) caster wheel diameter
const SR_CASTER_W  = 0.032;  // caster wheel width
const SR_CASTER_H  = 0.050;  // caster fork height above wheel centre
const SR_BRACKET_W = 0.600;  // VESA mounting bracket width
const SR_BRACKET_H = 0.060;  // bracket bar height
const SR_BRACKET_D = 0.005;  // bracket bar depth
const SR_SHELF_W   = 0.350;  // accessory shelf width
const SR_SHELF_D   = 0.250;  // accessory shelf depth
const SR_SHELF_T   = 0.005;  // shelf thickness
const SR_WEIGHT    = 30;     // cart weight in kg (from spec)

// Scene
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x060c14);
scene.fog = new THREE.FogExp2(0x060c14, 0.018);

const vp = document.getElementById('viewport');
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NoToneMapping;

const labelRenderer = new CSS2DRenderer();
labelRenderer.domElement.style.cssText = 'position:absolute;top:0;left:0;pointer-events:none';
vp.appendChild(labelRenderer.domElement);

const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 150);
camera.position.set(-1.567, 2.643, 1.699);
camera.lookAt(-1.187, 2.164, 0.907);

// Lighting
const ambientLight = new THREE.AmbientLight(0x1a2a3a, 1.2);
scene.add(ambientLight);
const hemiLight = new THREE.HemisphereLight(0x1a304a, 0x080c10, 1.0);
scene.add(hemiLight);
const sun = new THREE.DirectionalLight(0x7aaacf, 1.8);
sun.position.set(4, 10, 5);
sun.castShadow = true;
Object.assign(sun.shadow.camera, { near: 0.1, far: 50, left: -15, right: 15, top: 15, bottom: -5 });
sun.shadow.mapSize.set(2048, 2048);
scene.add(sun);

// ── Garage door (west wall) ──────────────────────────────────────────────────
let garageDoorOpen = true;       // starts open (matches existing beam)
let garageDoorProgress = 1;      // 1 = fully open, 0 = fully closed
let garageDoorTarget = 1;        // animation target
const GARAGE_DOOR_DURATION = 7;  // seconds for full travel
let garageDoorMesh = null;
let westWallInnerX = NaN;
let southWallInnerZ = NaN;
let roomCeilingInnerY = NaN;

// ── Light switch (east wall, near door) ─────────────────────────────────────
let roomLightsOn = true;
const SAVED_LIGHT = {
  ambientIntensity: ambientLight.intensity,
  ambientColor: ambientLight.color.clone(),
  hemiIntensity: hemiLight.intensity,
  sunIntensity: sun.intensity,
  bgColor: null, // captured on first toggle
};

// 3D light switch model
const switchGroup = new THREE.Group();
// Back plate (wall plate)
const switchPlate = new THREE.Mesh(
  new THREE.BoxGeometry(0.07, 0.11, 0.008),
  new THREE.MeshStandardMaterial({ color: 0xd8d8d0, roughness: 0.5, metalness: 0.1 })
);
switchGroup.add(switchPlate);
// Toggle rocker
const switchToggle = new THREE.Mesh(
  new THREE.BoxGeometry(0.025, 0.04, 0.012),
  new THREE.MeshStandardMaterial({ color: 0xe8e8e0, roughness: 0.4, metalness: 0.1 })
);
switchToggle.position.set(0, 0.012, 0.006); // "up" = on
switchGroup.add(switchToggle);
// LED indicator (small dot)
const switchLedMat = new THREE.MeshBasicMaterial({ color: 0x40ff40 });
const switchLed = new THREE.Mesh(new THREE.SphereGeometry(0.004, 8, 8), switchLedMat);
switchLed.position.set(0, -0.035, 0.005);
switchGroup.add(switchLed);

// Position: east inner wall, ~1.3m height, Z ≈ 0.7m (near door)
// Will be repositioned once the room loads (eastWallInnerX known).
switchGroup.position.set(2.10, 1.30, 0.70);
switchGroup.rotation.y = -Math.PI / 2; // face inward from east wall
scene.add(switchGroup);

// ── Garage door switch (east wall, next to light switch) ─────────────────────
const garageSwitchGroup = new THREE.Group();
const garageSwitchPlate = new THREE.Mesh(
  new THREE.BoxGeometry(0.07, 0.11, 0.008),
  new THREE.MeshStandardMaterial({ color: 0xd8d8d0, roughness: 0.5, metalness: 0.1 })
);
garageSwitchGroup.add(garageSwitchPlate);
// Up button (green)
const garageUpBtn = new THREE.Mesh(
  new THREE.BoxGeometry(0.04, 0.035, 0.008),
  new THREE.MeshStandardMaterial({ color: 0x40aa40, roughness: 0.4 })
);
garageUpBtn.position.set(0, 0.025, 0.006);
garageUpBtn.name = 'garageUp';
garageSwitchGroup.add(garageUpBtn);
// Up arrow (white triangle)
const arrowUp = new THREE.Shape();
arrowUp.moveTo(0, 0.009);
arrowUp.lineTo(-0.009, -0.006);
arrowUp.lineTo(0.009, -0.006);
arrowUp.closePath();
const arrowUpMesh = new THREE.Mesh(
  new THREE.ShapeGeometry(arrowUp),
  new THREE.MeshBasicMaterial({ color: 0xffffff })
);
arrowUpMesh.position.set(0, 0.025, 0.011);
arrowUpMesh.name = 'garageUp';
garageSwitchGroup.add(arrowUpMesh);
// Down button (red)
const garageDownBtn = new THREE.Mesh(
  new THREE.BoxGeometry(0.04, 0.035, 0.008),
  new THREE.MeshStandardMaterial({ color: 0xcc3030, roughness: 0.4 })
);
garageDownBtn.position.set(0, -0.025, 0.006);
garageDownBtn.name = 'garageDown';
garageSwitchGroup.add(garageDownBtn);
// Down arrow (white triangle, flipped)
const arrowDownMesh = new THREE.Mesh(
  new THREE.ShapeGeometry(arrowUp),
  new THREE.MeshBasicMaterial({ color: 0xffffff })
);
arrowDownMesh.rotation.z = Math.PI;
arrowDownMesh.position.set(0, -0.025, 0.011);
arrowDownMesh.name = 'garageDown';
garageSwitchGroup.add(arrowDownMesh);
// Position next to light switch (15cm further along wall)
garageSwitchGroup.position.set(2.10, 1.30, 0.85);
garageSwitchGroup.rotation.y = -Math.PI / 2;
scene.add(garageSwitchGroup);

function updateGarageSwitchPosition() {
  if (!isNaN(eastWallInnerX)) {
    garageSwitchGroup.position.x = eastWallInnerX - 0.005;
  }
}

// Screen-glow point lights (3 lights spread across the monitor arc)
// Only active when room lights are off.
const screenGlowLights = [];
for (let i = 0; i < 5; i++) {
  const pl = new THREE.PointLight(0x9ac4e0, 0, 4, 2);
  pl.visible = false;
  scene.add(pl);
  screenGlowLights.push(pl);
}

function updateSwitchPosition() {
  if (!isNaN(eastWallInnerX)) {
    switchGroup.position.x = eastWallInnerX - 0.005;
  }
}

function toggleRoomLights() {
  roomLightsOn = !roomLightsOn;
  if (!SAVED_LIGHT.bgColor && scene.background && scene.background.isColor) {
    SAVED_LIGHT.bgColor = scene.background.clone();
  }
  if (roomLightsOn) {
    // Restore lights
    ambientLight.color.copy(SAVED_LIGHT.ambientColor);
    ambientLight.intensity = SAVED_LIGHT.ambientIntensity;
    hemiLight.intensity = SAVED_LIGHT.hemiIntensity;
    sun.intensity = SAVED_LIGHT.sunIntensity;
    if (SAVED_LIGHT.bgColor) scene.background.copy(SAVED_LIGHT.bgColor);
    // Re-enable any FBX-embedded lights
    scene.traverse(c => {
      if (c.isLight && c !== ambientLight && c !== hemiLight && c !== sun
          && !screenGlowLights.includes(c)) {
        c.visible = true;
      }
    });
    switchToggle.position.y = 0.012;
    switchLedMat.color.set(0x40ff40);
    screenGlowLights.forEach(pl => { pl.visible = false; });
  } else {
    // Near-black: disable ALL lights, only monitor screens illuminate the space
    ambientLight.color.set(0x050810);
    ambientLight.intensity = 0.15;
    hemiLight.intensity = 0;
    sun.intensity = 0;
    scene.background = new THREE.Color(0x000000);
    // Disable any FBX-embedded lights (SketchUp exports ambient lights)
    scene.traverse(c => {
      if (c.isLight && c !== ambientLight && c !== hemiLight && c !== sun
          && !screenGlowLights.includes(c)) {
        c.visible = false;
      }
    });
    switchToggle.position.y = -0.012;
    switchLedMat.color.set(0xff4040);
    // Enable screen glow lights (simulate monitor illumination)
    screenGlowLights.forEach(pl => { pl.intensity = 0.15; pl.visible = true; });
    updateScreenGlowLights();
  }
}

// Update glow light positions when layout changes (called from buildLayout)
function updateScreenGlowLights() {
  if (monitorGroup.children.length === 0) return;
  const worldPos = new THREE.Vector3();
  const count = monitorGroup.children.length;
  const numLights = screenGlowLights.length;
  // Spread lights evenly across the monitor arc
  for (let i = 0; i < numLights; i++) {
    const idx = Math.min(Math.round(i * (count - 1) / (numLights - 1)), count - 1);
    const mon = monitorGroup.children[idx];
    if (!mon) continue;
    mon.getWorldPosition(worldPos);
    // Push light forward from the screen face (toward viewer)
    const fwd = new THREE.Vector3(0, 0, D / 2 + 0.25);
    fwd.applyQuaternion(mon.getWorldQuaternion(new THREE.Quaternion()));
    screenGlowLights[i].position.copy(worldPos).add(fwd);
  }
}

window.toggleRoomLights = toggleRoomLights;

// ── Garage door control functions ────────────────────────────────────────────
function openGarageDoor() {
  garageDoorTarget = 1;
}
function closeGarageDoor() {
  garageDoorTarget = 0;
}
function tickGarageDoor(dt) {
  if (garageDoorProgress === garageDoorTarget) return;
  const speed = 1 / GARAGE_DOOR_DURATION;
  if (garageDoorTarget > garageDoorProgress) {
    garageDoorProgress = Math.min(garageDoorProgress + speed * dt, 1);
  } else {
    garageDoorProgress = Math.max(garageDoorProgress - speed * dt, 0);
  }
  updateGarageDoorMesh();
}
function updateGarageDoorMesh() {
  if (!garageDoorMesh || isNaN(roomCeilingInnerY)) return;
  // Door geometry has top-pinned pivot (top at y=0, extends downward).
  // scale.y controls visible height.
  // When open (progress=1): height = beam height (matches FBX beam)
  // When closed (progress=0): height = roomCeilingInnerY (reaches floor)
  const beamH = garageDoorMesh.userData.beamHeight || 0.30;
  const closedHeight = roomCeilingInnerY;
  const openHeight = beamH;
  garageDoorMesh.scale.y = openHeight + (closedHeight - openHeight) * (1 - garageDoorProgress);
}

// Raycaster for light switch click detection
const switchRaycaster = new THREE.Raycaster();
const switchMouse = new THREE.Vector2();
let _switchDownX = 0, _switchDownY = 0;
renderer.domElement.addEventListener('pointerdown', e => {
  _switchDownX = e.clientX; _switchDownY = e.clientY;
});
renderer.domElement.addEventListener('pointerup', e => {
  if (topActive) return;
  // Ignore drags (only respond to clicks)
  if (Math.abs(e.clientX - _switchDownX) > 4 || Math.abs(e.clientY - _switchDownY) > 4) return;
  const rect = renderer.domElement.getBoundingClientRect();
  switchMouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  switchMouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  switchRaycaster.setFromCamera(switchMouse, camera);
  const hits = switchRaycaster.intersectObjects(switchGroup.children, true);
  if (hits.length > 0) { toggleRoomLights(); return; }
  // Garage door switch
  const gHits = switchRaycaster.intersectObjects(garageSwitchGroup.children, true);
  if (gHits.length > 0) {
    const nm = gHits[0].object.name;
    if (nm === 'garageUp') openGarageDoor();
    else if (nm === 'garageDown') closeGarageDoor();
  }
});
// Cursor pointer on hover
renderer.domElement.addEventListener('pointermove', e => {
  if (topActive) return;
  const rect = renderer.domElement.getBoundingClientRect();
  switchMouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  switchMouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  switchRaycaster.setFromCamera(switchMouse, camera);
  const hits = switchRaycaster.intersectObjects(switchGroup.children, true);
  const gHits = switchRaycaster.intersectObjects(garageSwitchGroup.children, true);
  renderer.domElement.style.cursor = (hits.length > 0 || gHits.length > 0) ? 'pointer' : '';
});

// Floor & grid
const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(50, 50),
  new THREE.MeshStandardMaterial({ color: 0x080f1a, roughness: 0.9, metalness: 0.1 })
);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

let gridCellSize = 0.1;
let grid = new THREE.GridHelper(50, 500, 0x0d2035, 0x0d2035);
grid.position.y = 0.001;
scene.add(grid);

const opRing = new THREE.Mesh(
  new THREE.RingGeometry(0.12, 0.18, 64),
  new THREE.MeshBasicMaterial({ color: 0x3a8acd, side: THREE.DoubleSide, transparent: true, opacity: 0.5 })
);
opRing.rotation.x = -Math.PI / 2;
opRing.position.y = 0.003;

// Layout group — holds monitors + consoles + dimension helpers.
// Moving / rotating this group repositions the entire layout in the room.
const layoutGroup = new THREE.Group();
scene.add(layoutGroup);
layoutGroup.add(opRing);

// Console group
const consoleGroup = new THREE.Group();
layoutGroup.add(consoleGroup);
let consoleBackZLocal = 0, consoleFrontZLocal = 0;

// Orange distance line (console back → monitor front)
const distLineGeo = new THREE.BufferGeometry();
distLineGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, -1], 3));
const distLine = new THREE.Line(distLineGeo,
  new THREE.LineDashedMaterial({ color: 0xff8800, depthTest: false, transparent: true, opacity: 0.95, dashSize: 0.06, gapSize: 0.03 }));
layoutGroup.add(distLine);
const distLabelDiv = document.createElement('div');
distLabelDiv.className = 'dist-label';
distLabelDiv.textContent = 'dist —';
const distLabelObj = new CSS2DObject(distLabelDiv);
distLabelObj.position.set(0, 1.0, -0.5);
layoutGroup.add(distLabelObj);

let collisionHelpers = [];
let wallBoxes = []; // Box3 volumes for room walls + ceiling, computed after room loads

// Green layout-depth line (console front → monitor back)
const depthSegsGeo = new THREE.BufferGeometry();
depthSegsGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(18), 3));
const depthSegs = new THREE.LineSegments(depthSegsGeo,
  new THREE.LineDashedMaterial({ color: 0x40c060, depthTest: false, transparent: true, opacity: 0.9, dashSize: 0.06, gapSize: 0.03 }));
depthSegs.renderOrder = 100;
layoutGroup.add(depthSegs);
const depthLabelDiv = document.createElement('div');
depthLabelDiv.className = 'depth-label';
depthLabelDiv.textContent = 'Layout Depth —';
const depthLabelObj = new CSS2DObject(depthLabelDiv);
layoutGroup.add(depthLabelObj);

// Light-blue wall clearance lines (console → room walls)
let eastWallInnerX = NaN;
let northWallInnerZ = NaN;
const WALL_DIM_COL = 0x60c8ff;
const wallDimMat = new THREE.LineDashedMaterial({ color: WALL_DIM_COL, depthTest: false, transparent: true, opacity: 0.9, dashSize: 0.06, gapSize: 0.03 });

// Right-side of consoles → east wall
const wallRightSegsGeo = new THREE.BufferGeometry();
wallRightSegsGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(18), 3));
const wallRightSegs = new THREE.LineSegments(wallRightSegsGeo, wallDimMat);
wallRightSegs.renderOrder = 100;
wallRightSegs.visible = false;
scene.add(wallRightSegs);
const wallRightLabelDiv = document.createElement('div');
wallRightLabelDiv.className = 'wall-dim-label';
wallRightLabelDiv.textContent = '—';
const wallRightLabelObj = new CSS2DObject(wallRightLabelDiv);
wallRightLabelObj.visible = false;
scene.add(wallRightLabelObj);

// Back-side of consoles → north wall
const wallBackSegsGeo = new THREE.BufferGeometry();
wallBackSegsGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(18), 3));
const wallBackSegs = new THREE.LineSegments(wallBackSegsGeo, wallDimMat);
wallBackSegs.renderOrder = 100;
wallBackSegs.visible = false;
scene.add(wallBackSegs);
const wallBackLabelDiv = document.createElement('div');
wallBackLabelDiv.className = 'wall-dim-label';
wallBackLabelDiv.textContent = '—';
const wallBackLabelObj = new CSS2DObject(wallBackLabelDiv);
wallBackLabelObj.visible = false;
scene.add(wallBackLabelObj);

// Console FBX loading
function loadFBX(path) {
  return new Promise((resolve, reject) => new FBXLoader().load(path, resolve, undefined, reject));
}

function prepConsole(fbx, widthM) {
  fbx.rotation.x = -Math.PI / 2;
  const box = new THREE.Box3().setFromObject(fbx);
  const size = new THREE.Vector3(); box.getSize(size);
  fbx.scale.setScalar(widthM / size.x);
  fbx.traverse(child => {
    if (child.isMesh) {
      child.castShadow = child.receiveShadow = true;
      child.material = child.material.clone();
      child.material.transparent = true;
      child.material.opacity = 0.45;
    }
  });
}

function placeOnFloor(fbx, tx, tz) {
  const box = new THREE.Box3().setFromObject(fbx);
  const center = new THREE.Vector3(); box.getCenter(center);
  fbx.position.set(tx - center.x, -box.min.y, tz - center.z);
}

Promise.all([loadFBX('NavSimCentralConsole.fbx'), loadFBX('NavSimConsole.fbx')])
  .then(([central, sideTemplate]) => {
    prepConsole(central, 0.8);
    prepConsole(sideTemplate, 0.6);
    const boxC = new THREE.Box3().setFromObject(central), sizeC = new THREE.Vector3();
    boxC.getSize(sizeC);
    const boxS = new THREE.Box3().setFromObject(sideTemplate), sizeS = new THREE.Vector3();
    boxS.getSize(sizeS);
    placeOnFloor(central, 0, 0);
    consoleGroup.add(central);
    consoleBackZLocal = central.position.z + boxC.min.z;
    consoleFrontZLocal = central.position.z + boxC.max.z;
    const sideTZ = consoleBackZLocal + sizeS.z / 2;
    const cx = sizeC.x / 2 + sizeS.x / 2;
    const sideXCenters = [-(cx + sizeS.x), -cx, +cx, +(cx + sizeS.x)];
    const sides = [sideTemplate, ...Array.from({ length: 3 }, () => {
      const clone = sideTemplate.clone();
      clone.traverse(child => {
        if (child.isMesh) {
          child.material = child.material.clone();
          child.material.transparent = true;
          child.material.opacity = 0.45;
        }
      });
      return clone;
    })];
    sides.forEach((s, i) => { placeOnFloor(s, sideXCenters[i], sideTZ); consoleGroup.add(s); });
    updateConsoleGroupZ();
  }).catch(err => console.error('Console load error:', err));

// Room model (SketchUp FBX export)
// Room is a fixed physical space — positioned once at load, never moves.
let roomModel = null;
const ROOM_WALL_THICK = 0.23;  // 23 cm (local 640→617 east, -557→-534 north)

loadFBX('RoomModel.fbx').then(fbx => {
  fbx.scale.setScalar(0.01);
  fbx.traverse(child => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  roomModel = fbx;

  // Position room once based on default console bounds (maxX=1.600, minZ=-1.247):
  //   east inner wall  = 51 cm right of rightmost console
  //   north inner wall = 126 cm behind consoles' back
  const bb = new THREE.Box3().setFromObject(roomModel);
  const eastInnerX  = 1.600 + 0.51;   // 2.110 m
  const northInnerZ = -1.247 - 1.26;  // -2.507 m
  roomModel.position.set(
    (eastInnerX + ROOM_WALL_THICK) - bb.max.x,
    -bb.min.y,
    (northInnerZ - ROOM_WALL_THICK) - bb.min.z
  );
  scene.add(roomModel);

  // Compute static wall collision boxes (room never moves)
  roomModel.updateWorldMatrix(true, true);
  const rb = new THREE.Box3().setFromObject(roomModel);
  const WT = ROOM_WALL_THICK;
  wallBoxes = [
    new THREE.Box3(new THREE.Vector3(rb.min.x, rb.min.y, rb.min.z),
                    new THREE.Vector3(rb.max.x, rb.max.y, rb.min.z + WT)),  // North
    new THREE.Box3(new THREE.Vector3(rb.min.x, rb.min.y, rb.max.z - WT),
                    new THREE.Vector3(rb.max.x, rb.max.y, rb.max.z)),       // South
    new THREE.Box3(new THREE.Vector3(rb.max.x - WT, rb.min.y, rb.min.z),
                    new THREE.Vector3(rb.max.x, rb.max.y, rb.max.z)),       // East
    new THREE.Box3(new THREE.Vector3(rb.min.x, rb.min.y, rb.min.z),
                    new THREE.Vector3(rb.min.x + WT, rb.max.y, rb.max.z)),  // West
    new THREE.Box3(new THREE.Vector3(rb.min.x, rb.max.y - WT, rb.min.z),
                    new THREE.Vector3(rb.max.x, rb.max.y, rb.max.z)),       // Ceiling
  ];

  // Store inner wall positions for wall-clearance dimension lines
  eastWallInnerX  = rb.max.x - WT;   // east inner face
  northWallInnerZ = rb.min.z + WT;   // north inner face
  westWallInnerX  = rb.min.x + WT;   // west inner face
  southWallInnerZ = rb.max.z - WT;   // south inner face
  roomCeilingInnerY = rb.max.y - WT; // ceiling inner face
  updateSwitchPosition();
  updateGarageSwitchPosition();
  updateWallDimLines();

  // ── Find garage door beam position ─────────────────────────────────────────
  // The beam in the FBX model IS the garage door in its open (up) position.
  // Find the beam's east face, west face, and bottom to match the door to it.
  const roomMidZ = (northWallInnerZ + southWallInnerZ) / 2;
  const gdRay = new THREE.Raycaster();

  // East face of beam: raycast from inside room toward -X at just below ceiling
  gdRay.set(new THREE.Vector3(0, roomCeilingInnerY - 0.15, roomMidZ), new THREE.Vector3(-1, 0, 0));
  const gdHitsE = gdRay.intersectObject(roomModel, true);
  const beamEastX = gdHitsE.length > 0 ? gdHitsE[0].point.x : westWallInnerX;

  // West face of beam: raycast from far west toward +X at same height
  gdRay.set(new THREE.Vector3(rb.min.x - 1, roomCeilingInnerY - 0.15, roomMidZ), new THREE.Vector3(1, 0, 0));
  const gdHitsW = gdRay.intersectObject(roomModel, true);
  const beamWestX = gdHitsW.length > 0 ? gdHitsW[0].point.x : westWallInnerX;

  // Bottom of beam: raycast upward from below at beam center X
  const beamCenterX = (beamEastX + beamWestX) / 2;
  gdRay.set(new THREE.Vector3(beamCenterX, 0, roomMidZ), new THREE.Vector3(0, 1, 0));
  const gdHitsB = gdRay.intersectObject(roomModel, true);
  // Filter to hits in upper portion (the beam bottom, not the floor)
  const beamBottomHit = gdHitsB.filter(h => h.point.y > roomCeilingInnerY * 0.5);
  const beamBottomY = beamBottomHit.length > 0 ? beamBottomHit[0].point.y : roomCeilingInnerY - 0.30;
  const beamHeight = roomCeilingInnerY - beamBottomY;
  const beamThick = beamEastX - beamWestX;

  // Beam detected: eastX, westX, bottomY, height, thickness

  // ── Create garage door mesh ──────────────────────────────────────────────
  // The door geometry uses unit height with top-pinned pivot.
  // scale.y controls visible height: beamHeight when open, full ceiling when closed.
  const doorZSpan = southWallInnerZ - northWallInnerZ;
  const doorThick = Math.max(beamThick, 0.03); // match beam thickness, min 3cm
  const doorGeo = new THREE.BoxGeometry(doorThick, 1, doorZSpan);
  doorGeo.translate(0, -0.5, 0); // top at y=0, bottom at y=-1
  garageDoorMesh = new THREE.Mesh(doorGeo, new THREE.MeshStandardMaterial({
    color: 0xf0f0f0, roughness: 0.55, metalness: 0.15, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
  }));
  // Position: centered on beam but offset 1cm toward room interior (+X) to avoid Z-fighting
  garageDoorMesh.position.set(beamCenterX + 0.01, roomCeilingInnerY, roomMidZ);
  // Store beam height for open-state minimum
  garageDoorMesh.userData.beamHeight = beamHeight;
  scene.add(garageDoorMesh);
  // Add horizontal panel lines for garage door look
  const panelCount = 12;
  const linePositions = [];
  for (let i = 1; i < panelCount; i++) {
    const ly = -i / panelCount;
    linePositions.push(doorThick / 2 + 0.001, ly, -doorZSpan / 2);
    linePositions.push(doorThick / 2 + 0.001, ly,  doorZSpan / 2);
  }
  const panelLinesGeo = new THREE.BufferGeometry();
  panelLinesGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
  const panelLines = new THREE.LineSegments(panelLinesGeo,
    new THREE.LineBasicMaterial({ color: 0xc0c0c0, linewidth: 1 }));
  garageDoorMesh.add(panelLines);
  // Handle at bottom center (room-facing side)
  const handleW = 0.15, handleH = 0.02, handleD = 0.025;
  const handleMat = new THREE.MeshStandardMaterial({ color: 0x404040, roughness: 0.3, metalness: 0.7 });
  const handleBar = new THREE.Mesh(new THREE.BoxGeometry(handleD, handleH, handleW), handleMat);
  handleBar.position.set(doorThick / 2 + handleD / 2, -0.98, 0); // near bottom, room-facing side
  garageDoorMesh.add(handleBar);
  // Two small bracket posts connecting handle to door
  const bracketGeo = new THREE.BoxGeometry(handleD, 0.005, 0.012);
  const bracketL = new THREE.Mesh(bracketGeo, handleMat);
  bracketL.position.set(doorThick / 2 + handleD / 2, -0.97, -handleW / 2 + 0.01);
  garageDoorMesh.add(bracketL);
  const bracketR = new THREE.Mesh(bracketGeo, handleMat);
  bracketR.position.set(doorThick / 2 + handleD / 2, -0.97, handleW / 2 - 0.01);
  garageDoorMesh.add(bracketR);
  // Initial state: fully open (door matches beam height)
  updateGarageDoorMesh();
}).catch(err => console.error('Room model load error:', err));

// Materials
const matBezel = new THREE.MeshStandardMaterial({ color: 0x1a1a20, roughness: 0.45, metalness: 0.65 });

// Ocean scene (RTT displayed on monitor screens)
const OCEAN_W = 2048, OCEAN_H = 512;
const oceanRTT = new THREE.WebGLRenderTarget(OCEAN_W, OCEAN_H, {
  type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter
});
const oceanScene = new THREE.Scene();
const oceanCamera = new THREE.PerspectiveCamera(55, OCEAN_W / OCEAN_H, 1, 20000);
oceanCamera.position.set(30, 30, 100);
const oceanSunVec = new THREE.Vector3();

const oceanWater = new Water(new THREE.PlaneGeometry(10000, 10000), {
  textureWidth: 512, textureHeight: 512,
  waterNormals: new THREE.TextureLoader().load('waternormals.jpg',
    tex => { tex.wrapS = tex.wrapT = THREE.RepeatWrapping; }),
  sunDirection: new THREE.Vector3(),
  sunColor: 0xffffff, waterColor: 0x001e0f, distortionScale: 3.7, fog: false
});
oceanWater.rotation.x = -Math.PI / 2;
oceanScene.add(oceanWater);

// Inject ACES tone-mapping into Sky/Water shaders so the mirror RTT and oceanRTT
// both receive correct 0-1 values rather than clipped HDR.
const _acesGLSL = `
  gl_FragColor.rgb *= oceanTMExposure;
  {
    vec3 _ac = vec3(
      0.59719*gl_FragColor.r + 0.35458*gl_FragColor.g + 0.04823*gl_FragColor.b,
      0.07600*gl_FragColor.r + 0.90834*gl_FragColor.g + 0.01566*gl_FragColor.b,
      0.02840*gl_FragColor.r + 0.13383*gl_FragColor.g + 0.83777*gl_FragColor.b);
    vec3 _an = _ac*(_ac + 0.0245786) - 0.000090537;
    vec3 _ad = _ac*(0.983729*_ac + 0.4329510) + 0.238081;
    _ac = _an / _ad;
    gl_FragColor.rgb = clamp(vec3(
       1.60475*_ac.r - 0.53108*_ac.g - 0.07367*_ac.b,
      -0.10208*_ac.r + 1.10813*_ac.g - 0.00605*_ac.b,
      -0.00327*_ac.r - 0.07276*_ac.g + 1.07602*_ac.b), 0.0, 1.0);
  }`;
function injectOceanACES(material) {
  material.onBeforeCompile = shader => {
    shader.uniforms.oceanTMExposure = oceanExposureUniform;
    shader.fragmentShader = 'uniform float oceanTMExposure;\n' + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <tonemapping_fragment>', _acesGLSL)
      .replace('#include <colorspace_fragment>', '/* colorspace: handled by screen shader */');
  };
}
// ACES is applied in the screen shader; no per-material injection needed

// Restore oceanRTT after Water's internal mirror render resets it to null
{
  const _orig = oceanWater.onBeforeRender.bind(oceanWater);
  oceanWater.onBeforeRender = function (renderer, scene, camera, geometry, material, group) {
    _orig(renderer, scene, camera, geometry, material, group);
    if (renderer.getRenderTarget() === null && scene === oceanScene)
      renderer.setRenderTarget(oceanRTT);
  };
}

const oceanSky = new Sky();
oceanSky.scale.setScalar(10000);
oceanScene.add(oceanSky);

const oceanSkyUniforms = oceanSky.material.uniforms;
oceanSkyUniforms['turbidity'].value = 10;
oceanSkyUniforms['rayleigh'].value = 2;
oceanSkyUniforms['mieCoefficient'].value = 0.005;
oceanSkyUniforms['mieDirectionalG'].value = 0.8;
if (oceanSkyUniforms['cloudCoverage']) oceanSkyUniforms['cloudCoverage'].value = 0.40;
if (oceanSkyUniforms['cloudDensity'])  oceanSkyUniforms['cloudDensity'].value  = 0.90;
if (oceanSkyUniforms['cloudElevation']) oceanSkyUniforms['cloudElevation'].value = 0.70;

const oceanEnvParams = { elevation: 21.5, azimuth: 180, exposure: 0.08 };
const oceanExposureUniform = { value: oceanEnvParams.exposure };
const oceanBloomStrengthUniform = { value: 0.0 };
const oceanBloomRadiusUniform = { value: 1.0 };
const oceanHalfArcUniform = { value: Math.PI / 3 }; // updated in buildLayout

const oceanPMREM = new THREE.PMREMGenerator(renderer);
const oceanPMREMScene = new THREE.Scene();
let oceanEnvMap;

function updateOceanSun() {
  const phi = THREE.MathUtils.degToRad(90 - oceanEnvParams.elevation);
  const theta = THREE.MathUtils.degToRad(oceanEnvParams.azimuth);
  oceanSunVec.setFromSphericalCoords(1, phi, theta);
  oceanSkyUniforms['sunPosition'].value.copy(oceanSunVec);
  oceanWater.material.uniforms['sunDirection'].value.copy(oceanSunVec).normalize();
  if (oceanEnvMap !== undefined) oceanEnvMap.dispose();
  oceanPMREMScene.add(oceanSky);
  oceanEnvMap = oceanPMREM.fromScene(oceanPMREMScene);
  oceanScene.add(oceanSky);
  oceanScene.environment = oceanEnvMap.texture;
}
updateOceanSun();

// Monitor factory
// uStart/uWidth are cylindrical UV coords [0,1] across the full arc.
// vStart/vHeight crop the RTT vertically so each monitor's content aspect matches its physical aspect.
// The shader converts cylindrical u → perspective u using halfArc so the ocean image is undistorted.
function createMonitor(angle_rad, thetaStep_rad, angle_deg, uStart = 0, uWidth = 1, vStart = 0, vHeight = 1) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(mW, mH, D), matBezel);
  body.castShadow = body.receiveShadow = true;
  g.add(body);

  const scrW = mW - BZ * 2, scrH = mH - BZ * 2;
  const scrMat = new THREE.ShaderMaterial({
    uniforms: {
      map: { value: oceanRTT.texture },
      uStart: { value: uStart }, uWidth: { value: uWidth },
      vStart: { value: vStart }, vHeight: { value: vHeight },
      halfArc: oceanHalfArcUniform,
      uBloomStrength: oceanBloomStrengthUniform, uBloomRadius: oceanBloomRadiusUniform,
      uExposure: oceanExposureUniform
    },
    vertexShader: `varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform sampler2D map;
      uniform float uStart, uWidth, vStart, vHeight, halfArc, uBloomStrength, uBloomRadius, uExposure;
      varying vec2 vUv;
      vec3 tap(vec2 uv) { return texture2D(map, uv).rgb; }
      vec3 linearToSRGB(vec3 c) {
        return mix(c * 12.92, 1.055 * pow(clamp(c, 0.0, 1.0), vec3(0.41667)) - 0.055,
                   step(vec3(0.0031308), c));
      }
      vec3 acesFilmic(vec3 c) {
        c *= uExposure / 0.6; // match THREE.js ACESFilmicToneMapping which internally divides by 0.6
        vec3 a = vec3(0.59719*c.r+0.35458*c.g+0.04823*c.b, 0.07600*c.r+0.90834*c.g+0.01566*c.b, 0.02840*c.r+0.13383*c.g+0.83777*c.b);
        vec3 n = a*(a+0.0245786)-0.000090537, d = a*(0.983729*a+0.4329510)+0.238081; a = n/d;
        return clamp(vec3(1.60475*a.r-0.53108*a.g-0.07367*a.b, -0.10208*a.r+1.10813*a.g-0.00605*a.b, -0.00327*a.r-0.07276*a.g+1.07602*a.b), 0.0, 1.0);
      }
      void main() {
        // Cylindrical u → perspective u: gives each monitor equal angular width with correct perspective
        float u_cyl = uStart + vUv.x * uWidth;
        float angle = (u_cyl - 0.5) * 2.0 * halfArc;
        float u_persp = 0.5 + tan(angle) / (2.0 * tan(halfArc));
        vec2 uv = vec2(u_persp, vStart + vUv.y * vHeight);
        vec3 base = tap(uv);
        float rx = uBloomRadius / 2048.0, ry = uBloomRadius / 512.0;
        vec3 bloom = base
          + tap(uv+vec2(-rx* 2., 0.)) + tap(uv+vec2( rx* 2., 0.))
          + tap(uv+vec2(  0., -ry* 2.)) + tap(uv+vec2(  0.,  ry* 2.))
          + tap(uv+vec2(-rx*10., 0.)) + tap(uv+vec2( rx*10., 0.))
          + tap(uv+vec2(  0., -ry*10.)) + tap(uv+vec2(  0.,  ry*10.))
          + tap(uv+vec2(-rx*28., 0.)) + tap(uv+vec2( rx*28., 0.))
          + tap(uv+vec2(  0., -ry*28.)) + tap(uv+vec2(  0.,  ry*28.));
        bloom /= 13.0;
        gl_FragColor = vec4(linearToSRGB(acesFilmic(base + bloom * uBloomStrength)), 1.0);
      }`,
    toneMapped: false
  });
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(scrW, scrH), scrMat);
  scr.position.z = D / 2 + 0.001;
  g.add(scr);

  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(scrW + 0.008, scrH + 0.008),
    new THREE.MeshBasicMaterial({ color: 0x1a5080, transparent: true, opacity: 0.05,
      blending: THREE.AdditiveBlending, depthWrite: false })
  );
  glow.position.z = D / 2 + 0.002;
  g.add(glow);

  const txt = Math.abs(angle_deg) < 0.05 ? '0°' : (angle_deg > 0 ? '+' : '') + angle_deg.toFixed(1) + '°';
  const aDiv = document.createElement('div');
  aDiv.className = 'angle-label';
  aDiv.textContent = txt;
  const aLbl = new CSS2DObject(aDiv);
  aLbl.position.set(0, -(mH / 2 + 0.07), 0);
  g.add(aLbl);
  return g;
}

// Dimension lines
const dimGroup = new THREE.Group();
layoutGroup.add(dimGroup);
const DIM_COL = 0xf0d046;
const dimSolidMat = new THREE.LineDashedMaterial({ color: DIM_COL, depthTest: false, transparent: true, opacity: 0.95, dashSize: 0.06, gapSize: 0.03 });
const dimFaintMat = new THREE.LineDashedMaterial({ color: DIM_COL, depthTest: false, transparent: true, opacity: 0.28, dashSize: 0.06, gapSize: 0.03 });

function fmtCm(m) { return (m * 100).toFixed(1) + ' cm'; }

function dimLine(p1, p2, mat) {
  const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([p1.clone(), p2.clone()]), mat);
  l.computeLineDistances();
  l.renderOrder = 100;
  dimGroup.add(l);
}
function dimTick(pt, dir, halfLen = 0.09) {
  dimLine(pt.clone().addScaledVector(dir, -halfLen), pt.clone().addScaledVector(dir, halfLen), dimSolidMat);
}
function dimLabel(pos, text) {
  const div = document.createElement('div');
  div.className = 'dim-label';
  div.textContent = text;
  const obj = new CSS2DObject(div);
  obj.position.copy(pos);
  dimGroup.add(obj);
}

function rebuildDimLines(N, R_front_m, elev_m, thetaStep, totalArc) {
  while (dimGroup.children.length > 0) {
    const c = dimGroup.children[0];
    if (c.isCSS2DObject && c.element) c.element.remove();
    dimGroup.remove(c);
  }
  const R_front = R_front_m, R_ctr = R_front_m + D / 2;
  const halfArc = totalArc / 2;
  const θ_outer = ((N - 1) / 2) * thetaStep;
  const DY = 0.025;
  const UP = new THREE.Vector3(0, 1, 0), RIGHT = new THREE.Vector3(1, 0, 0), FWD = new THREE.Vector3(0, 0, 1);

  const halfChord = R_front * Math.sin(θ_outer) + Math.cos(θ_outer) * mW / 2;
  const wL = new THREE.Vector3(-halfChord, DY, -R_front), wR = new THREE.Vector3(halfChord, DY, -R_front);
  dimLine(wL, wR, dimSolidMat);
  dimTick(wL, UP); dimTick(wR, UP);
  dimLine(new THREE.Vector3(-halfChord, DY, -R_front), new THREE.Vector3(-halfChord, elev_m, -R_front), dimFaintMat);
  dimLine(new THREE.Vector3(halfChord, DY, -R_front), new THREE.Vector3(halfChord, elev_m, -R_front), dimFaintMat);
  dimLabel(new THREE.Vector3(0, DY + 0.14, -R_front), `W  ${fmtCm(halfChord * 2)}`);

  const sag = R_front * (1 - Math.cos(halfArc));
  if (sag > 0.005) {
    const sx = halfChord + 0.22;
    const pDeep = new THREE.Vector3(sx, DY, -R_front), pShallow = new THREE.Vector3(sx, DY, -R_front + sag);
    dimLine(pDeep, pShallow, dimSolidMat);
    dimTick(pDeep, RIGHT); dimTick(pShallow, RIGHT);
    dimLine(new THREE.Vector3(0, DY, -R_front), pDeep, dimFaintMat);
    dimLine(new THREE.Vector3(R_front * Math.sin(halfArc), DY, -R_front * Math.cos(halfArc)), pShallow, dimFaintMat);
    dimLabel(new THREE.Vector3(sx + 0.16, DY + 0.14, (-R_front - R_front + sag) / 2), `D  ${fmtCm(sag)}`);
  }

  const totalH = elev_m + mH;
  const hx = halfChord + (sag > 0.005 ? 0.76 : 0.38);
  const hz = -R_ctr * Math.cos(θ_outer);
  const monRightX = R_ctr * Math.sin(θ_outer) + Math.cos(θ_outer) * mW / 2;
  dimLine(new THREE.Vector3(hx, 0, hz), new THREE.Vector3(hx, totalH, hz), dimSolidMat);
  dimTick(new THREE.Vector3(hx, 0, hz), FWD, 0.08);
  dimTick(new THREE.Vector3(hx, elev_m, hz), FWD, 0.06);
  dimTick(new THREE.Vector3(hx, totalH, hz), FWD, 0.08);
  dimLine(new THREE.Vector3(monRightX, elev_m, hz), new THREE.Vector3(hx, elev_m, hz), dimFaintMat);
  dimLine(new THREE.Vector3(monRightX, totalH, hz), new THREE.Vector3(hx, totalH, hz), dimFaintMat);
  if (elev_m > 0.015) dimLabel(new THREE.Vector3(hx + 0.10, elev_m / 2, hz), `elev  ${fmtCm(elev_m)}`);
  dimLabel(new THREE.Vector3(hx + 0.10, elev_m + mH / 2, hz), `H  ${fmtCm(mH)}`);
  dimLabel(new THREE.Vector3(hx + 0.10, totalH + 0.14, hz), `TOT  ${fmtCm(totalH)}`);
}

// Layout
let monitorGroup = new THREE.Group();
layoutGroup.add(monitorGroup);
let arcObjects = [];

// Steel frame
const frameMat = new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.35, metalness: 0.85 });
const casterMat = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.7, metalness: 0.3 });
const frameGroup = new THREE.Group();
layoutGroup.add(frameGroup);
let frameVisible = true;
let lastFrameWeight = 0;
let frameType = 'custom'; // 'custom' or 'sr560m'

function clearArc() {
  arcObjects.forEach(o => { if (o.isCSS2DObject && o.element) o.element.remove(); layoutGroup.remove(o); });
  arcObjects = [];
}

function buildLayout(N, R_front_m, elev_m) {
  while (monitorGroup.children.length) {
    const child = monitorGroup.children[0];
    child.traverse(c => { if (c.isCSS2DObject && c.element) c.element.remove(); });
    monitorGroup.remove(child);
  }
  clearArc();

  const R_front = R_front_m, R_back = R_front_m + D, R_ctr = R_front_m + D / 2;
  const centerY = elev_m + mH / 2;
  const thetaStep = 2 * Math.atan(mW / (2 * R_front));
  const totalArc = N * thetaStep;

  // Update ocean camera to cover the total arc horizontally.
  // Ocean camera aspect = OCEAN_W / OCEAN_H (always 4:1).
  const halfArc = totalArc / 2;
  // tan(halfArc) approaches infinity as halfArc → 90° (arc → 180°), compressing
  // the entire panorama to a tiny center strip on all monitors.  Beyond 90° it
  // flips negative and the camera collapses to 10° FOV (all-white image).
  // Cap at 60° (π/3): tan(60°) ≈ 1.73 keeps the ocean camera at a reasonable
  // ~47° vertical FOV and spreads the panorama naturally across all monitors.
  // Configs with halfArc < 60° (N≤5 for typical monitors) are unaffected.
  const safeHalfArc = Math.min(halfArc, Math.PI / 3);
  oceanHalfArcUniform.value = safeHalfArc;
  const hHalfTan = Math.tan(safeHalfArc);
  const vHalfTan = hHalfTan / (OCEAN_W / OCEAN_H);
  oceanCamera.fov = Math.min(160, Math.max(10, THREE.MathUtils.radToDeg(2 * Math.atan(vHalfTan))));
  oceanCamera.updateProjectionMatrix();

  // Cylindrical UV: every monitor gets 1/N of the RTT width → equal angular slice.
  // vHeight is sized so the sampled RTT region matches the monitor's physical aspect ratio.
  // vStart centres the crop vertically (horizon at monitor centre).
  const uW = 1.0 / N;
  const rawVH = uW * (OCEAN_W / OCEAN_H) * (mH / mW);
  const vH = Math.min(rawVH, 1.0);
  const vS = 0.5 - vH / 2;

  for (let i = 0; i < N; i++) {
    const offset = i - (N - 1) / 2;
    const angle = offset * thetaStep;
    const angleDeg = angle * 180 / Math.PI;
    const uLeft = i / N;
    const mon = createMonitor(angle, thetaStep, angleDeg, uLeft, uW, vS, vH);
    mon.position.set(R_ctr * Math.sin(angle), centerY, -R_ctr * Math.cos(angle));
    mon.rotation.y = -angle;
    monitorGroup.add(mon);
  }

  const arcPts = Array.from({ length: 129 }, (_, s) => {
    const a = -halfArc + (s / 128) * totalArc;
    return new THREE.Vector3(R_front * Math.sin(a), 0.004, -R_front * Math.cos(a));
  });
  const arcLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(arcPts),
    new THREE.LineBasicMaterial({ color: 0x2a6a9a, transparent: true, opacity: 0.5 }));
  layoutGroup.add(arcLine); arcObjects.push(arcLine);

  const fovMat = new THREE.LineBasicMaterial({ color: 0x1a4a7a, transparent: true, opacity: 0.35 });
  [-halfArc, halfArc].forEach(ang => {
    const fovLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.004, 0),
      new THREE.Vector3(R_front * Math.sin(ang), 0.004, -R_front * Math.cos(ang))
    ]), fovMat);
    layoutGroup.add(fovLine); arcObjects.push(fovLine);
  });

  const backPts = Array.from({ length: 129 }, (_, s) => {
    const a = -halfArc + (s / 128) * totalArc;
    return new THREE.Vector3(R_back * Math.sin(a), 0.004, -R_back * Math.cos(a));
  });
  const backLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(backPts),
    new THREE.LineBasicMaterial({ color: 0x1a3a5a, transparent: true, opacity: 0.3 }));
  layoutGroup.add(backLine); arcObjects.push(backLine);

  const horizLineHalfW = R_front * Math.sin(halfArc) + Math.cos(halfArc) * W / 2 + 0.40;
  const horizLine3D = new THREE.Line(new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-horizLineHalfW, centerY, -R_front),
    new THREE.Vector3(horizLineHalfW, centerY, -R_front)
  ]), new THREE.LineDashedMaterial({ color: 0x80e0f0, depthTest: false, transparent: true, opacity: 0.70, dashSize: 0.06, gapSize: 0.03 }));
  horizLine3D.computeLineDistances();
  horizLine3D.renderOrder = 80;
  layoutGroup.add(horizLine3D); arcObjects.push(horizLine3D);

  const hDiv = document.createElement('div');
  hDiv.className = 'horizon-label';
  hDiv.textContent = `horizon  ${fmtCm(centerY)}`;
  const hLbl = new CSS2DObject(hDiv);
  hLbl.position.set(-horizLineHalfW - 0.05, centerY, -R_front);
  layoutGroup.add(hLbl); arcObjects.push(hLbl);

  const θ_outer = ((N - 1) / 2) * thetaStep;
  const halfChord = R_front * Math.sin(θ_outer) + Math.cos(θ_outer) * mW / 2;
  const sag = R_front * (1 - Math.cos(halfArc));
  const R_front_min = mW / (2 * Math.tan(Math.PI / (2 * N)));
  const over180 = totalArc > Math.PI;

  document.getElementById('i-arc').textContent = (totalArc * 180 / Math.PI).toFixed(1) + '°';
  document.getElementById('i-per').textContent = (thetaStep * 180 / Math.PI).toFixed(1) + '°';
  document.getElementById('i-vd').textContent = (R_front * 100).toFixed(0) + ' cm';
  document.getElementById('i-al').textContent = (R_front * totalArc * 100).toFixed(0) + ' cm';
  document.getElementById('i-mr').textContent = (R_front_min * 100).toFixed(0) + ' cm';
  document.getElementById('i-tw').textContent = fmtCm(halfChord * 2);
  document.getElementById('i-sag').textContent = fmtCm(sag);
  document.getElementById('i-mh').textContent = fmtCm(mH);
  document.getElementById('i-th').textContent = fmtCm(elev_m + mH);
  document.getElementById('i-arc').classList.toggle('warn', over180);

  rebuildDimLines(N, R_front_m, elev_m, thetaStep, totalArc);
  buildFrameDispatch(N, R_front_m, elev_m);
}

// ── Steel mounting frame (individual free-standing stands) ────────────────
function buildFrame(N, R_front_m, elev_m) {
  while (frameGroup.children.length) {
    const c = frameGroup.children[0];
    if (c.geometry) c.geometry.dispose();
    frameGroup.remove(c);
  }
  lastFrameWeight = 0;
  if (!frameVisible) { updateFrameWeightLabel(); return; }

  const R_front = R_front_m, R_back = R_front_m + D;
  const thetaStep = 2 * Math.atan(mW / (2 * R_front));
  const centerY = elev_m + mH / 2;
  const postTopY = elev_m + mH;
  const fR = R_back + FRM_POST / 2 + 0.005; // just behind monitors
  let vol = 0;

  // Base foot dimensions — symmetric cross, compact
  const footDepth = Math.max(mW * 0.40, 0.25); // front-back foot half-length
  const footSide  = Math.max(mW * 0.40, 0.25); // side foot half-length

  for (let i = 0; i < N; i++) {
    const a = (i - (N - 1) / 2) * thetaStep;
    const px = fR * Math.sin(a);
    const pz = -fR * Math.cos(a);
    // Radial direction (outward from center) and tangent direction
    const radX = Math.sin(a), radZ = -Math.cos(a);
    const tanX = Math.cos(a), tanZ = Math.sin(a);

    // ── Vertical post ──
    const postH = postTopY;
    const postGeo = new THREE.BoxGeometry(FRM_POST, postH, FRM_POST);
    const post = new THREE.Mesh(postGeo, frameMat);
    post.position.set(px, postH / 2, pz);
    post.rotation.y = -a;
    post.castShadow = true; post.receiveShadow = true;
    frameGroup.add(post);
    vol += rhsArea(FRM_POST) * postH;

    // ── Depth feet (front + back, symmetric) ──
    for (const sign of [-1, 1]) { // -1 = toward operator, +1 = away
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

      // End plate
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

    // ── Side feet (left + right, perpendicular) ──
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

      // End plate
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

    // ── Centre base plate ──
    const plateGeo = new THREE.BoxGeometry(FRM_BASE_W, FRM_BASE_H, FRM_BASE_W);
    const plate = new THREE.Mesh(plateGeo, frameMat);
    plate.position.set(px, FRM_BASE_H / 2, pz);
    plate.rotation.y = -a;
    plate.receiveShadow = true;
    frameGroup.add(plate);
    vol += FRM_BASE_W * FRM_BASE_W * FRM_BASE_H;

    // ── Upper bracket: post top → VESA center ──
    const ubH = postTopY - centerY;
    if (ubH > 0.01) {
      const geo = new THREE.BoxGeometry(FRM_BRK_W, ubH, FRM_BRK_D);
      const m = new THREE.Mesh(geo, frameMat);
      m.position.set(px, centerY + ubH / 2, pz);
      m.rotation.y = -a;
      frameGroup.add(m);
      vol += FRM_BRK_W * ubH * FRM_BRK_D;
    }

    // ── Lower bracket: VESA center → near base ──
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

// ── Peerless SR560M Cart Stand ──
function buildFrameSR560M(N, R_front_m, elev_m) {
  while (frameGroup.children.length) {
    const c = frameGroup.children[0];
    c.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    frameGroup.remove(c);
  }
  lastFrameWeight = 0;
  if (!frameVisible) { updateFrameWeightLabel(); return; }

  const R_front = R_front_m, R_back = R_front_m + D;
  const thetaStep = 2 * Math.atan(mW / (2 * R_front));
  const postTopY = elev_m + mH;
  const centerY = elev_m + mH / 2;
  const fR = R_back + SR_COL_DIA / 2 + 0.005;
  const casterBaseY = SR_CASTER_D / 2 + SR_CASTER_H; // ground clearance from casters
  const columnBaseY = casterBaseY;

  for (let i = 0; i < N; i++) {
    const a = (i - (N - 1) / 2) * thetaStep;
    const px = fR * Math.sin(a);
    const pz = -fR * Math.cos(a);
    const radX = Math.sin(a), radZ = -Math.cos(a);
    const tanX = Math.cos(a), tanZ = Math.sin(a);
    const cartGroup = new THREE.Group();

    // ── Central column (round tube) ──
    const colH = postTopY - columnBaseY;
    const colGeo = new THREE.CylinderGeometry(SR_COL_DIA / 2, SR_COL_DIA / 2, colH, 16);
    const col = new THREE.Mesh(colGeo, frameMat);
    col.position.set(px, columnBaseY + colH / 2, pz);
    col.castShadow = true; col.receiveShadow = true;
    cartGroup.add(col);

    // ── Four curved legs (cross pattern, matching real SR560M photo) ──
    // Legs arch downward from column base to floor level where casters sit.
    // 4 legs at 45°, 135°, 225°, 315° relative to radial (diagonal cross).
    const legAngles = [Math.PI / 4, 3 * Math.PI / 4, -Math.PI / 4, -3 * Math.PI / 4];
    const SEGS = 6;  // segments to approximate the curve
    const legRise = columnBaseY - SR_CASTER_H - SR_CASTER_D / 2; // height the leg curves up
    for (const la of legAngles) {
      const legDirX = radX * Math.cos(la) + tanX * Math.sin(la);
      const legDirZ = radZ * Math.cos(la) + tanZ * Math.sin(la);

      // Build curved leg from caster end up to column base using segments
      const casterFloorY = SR_CASTER_D / 2 + SR_CASTER_H; // top of caster fork
      for (let s = 0; s < SEGS; s++) {
        const t0 = s / SEGS, t1 = (s + 1) / SEGS;
        // Horizontal position: linear from leg tip (t=0) to column centre (t=1)
        const dist0 = (1 - t0) * SR_LEG_LEN + SR_COL_DIA / 2;
        const dist1 = (1 - t1) * SR_LEG_LEN + SR_COL_DIA / 2;
        // Vertical position: smooth curve (quadratic ease) from floor up to column base
        const y0 = casterFloorY + legRise * t0 * t0;
        const y1 = casterFloorY + legRise * t1 * t1;
        // Segment endpoints
        const x0 = px + legDirX * dist0, z0 = pz + legDirZ * dist0;
        const x1 = px + legDirX * dist1, z1 = pz + legDirZ * dist1;
        const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, my = (y0 + y1) / 2;
        const segLen = Math.sqrt((x1 - x0) ** 2 + (y1 - y0) ** 2 + (z1 - z0) ** 2);
        const segGeo = new THREE.BoxGeometry(SR_LEG_W, SR_LEG_H, segLen);
        const seg = new THREE.Mesh(segGeo, frameMat);
        seg.position.set(mx, my, mz);
        // Orient: yaw along leg direction, pitch for the curve
        const yaw = -Math.atan2(legDirX, -legDirZ);
        const pitch = Math.atan2(y1 - y0, Math.sqrt((x1 - x0) ** 2 + (z1 - z0) ** 2));
        seg.rotation.order = 'YXZ';
        seg.rotation.y = yaw;
        seg.rotation.x = -pitch;
        seg.receiveShadow = true;
        cartGroup.add(seg);
      }

      // Caster wheel at leg tip (on the floor)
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

    // ── Column base hub (square plate where legs converge) ──
    const hubGeo = new THREE.BoxGeometry(SR_COL_DIA * 1.8, SR_LEG_H * 1.5, SR_COL_DIA * 1.8);
    const hub = new THREE.Mesh(hubGeo, frameMat);
    hub.position.set(px, columnBaseY, pz);
    hub.rotation.y = -a;
    hub.receiveShadow = true;
    cartGroup.add(hub);

    // ── VESA mounting bracket (horizontal bar at monitor centre) ──
    const brkGeo = new THREE.BoxGeometry(SR_BRACKET_W, SR_BRACKET_H, SR_BRACKET_D);
    const brk = new THREE.Mesh(brkGeo, frameMat);
    brk.position.set(px, centerY, pz);
    brk.rotation.y = -a;
    brk.castShadow = true;
    cartGroup.add(brk);

    frameGroup.add(cartGroup);
  }

  // Use manufacturer weight (30 kg per cart × N)
  lastFrameWeight = SR_WEIGHT * N;
  updateFrameWeightLabel();
}

// ── Generic 3-leg Cart Stand (Y-pattern, straight legs) ──
function buildFrameCart3Leg(N, R_front_m, elev_m) {
  while (frameGroup.children.length) {
    const c = frameGroup.children[0];
    c.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    frameGroup.remove(c);
  }
  lastFrameWeight = 0;
  if (!frameVisible) { updateFrameWeightLabel(); return; }

  const R_front = R_front_m, R_back = R_front_m + D;
  const thetaStep = 2 * Math.atan(mW / (2 * R_front));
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

    // Three straight legs (Y-pattern: 1 rear, 2 front at ±120°)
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

// Dispatcher: calls the right frame builder based on frameType
function buildFrameDispatch(N, R_front_m, elev_m) {
  if (frameType === 'sr560m') {
    buildFrameSR560M(N, R_front_m, elev_m);
  } else if (frameType === 'cart3leg') {
    buildFrameCart3Leg(N, R_front_m, elev_m);
  } else {
    buildFrame(N, R_front_m, elev_m);
  }
}

function updateFrameWeightLabel() {
  const row = document.getElementById('frame-weight-row');
  const el = document.getElementById('i-frame-weight');
  if (!row || !el) return;
  if (frameVisible && lastFrameWeight > 0) {
    row.style.display = '';
    const n = getN();
    el.textContent = (lastFrameWeight / n).toFixed(1) + ' kg × ' + n + ' = ' + lastFrameWeight.toFixed(1) + ' kg';
  } else {
    row.style.display = 'none';
  }
}

// Orbit controls
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.enableDamping = true;
orbit.dampingFactor = 0.06;
orbit.minDistance = 0.3;
orbit.maxDistance = 25;
orbit.target.set(-1.187, 2.164, 0.907);
orbit.maxPolarAngle = Math.PI * 0.88;

// Camera modes
let camMode = 'orbit';
let fpYaw = 0, fpDrag = false, fpLastX = 0;
const walkPos = new THREE.Vector3(0, EYE_Y, 0);
let walkYaw = 0, walkPitch = 0, walkFov = 60;
let walkDrag = false, walkLastX = 0, walkLastY = 0;
const walkKeys = {};

function updateFP() {
  camera.position.set(0, EYE_Y, 0);
  camera.lookAt(Math.sin(fpYaw), EYE_Y, -Math.cos(fpYaw));
}

function updateWalk() {
  camera.position.copy(walkPos);
  const cosP = Math.cos(walkPitch);
  camera.lookAt(walkPos.x + Math.sin(walkYaw) * cosP, walkPos.y + Math.sin(walkPitch), walkPos.z - Math.cos(walkYaw) * cosP);
}

function tickWalk(dt) {
  const spd = 2.5;
  const fwd = new THREE.Vector3(Math.sin(walkYaw), 0, -Math.cos(walkYaw));
  const right = new THREE.Vector3(Math.cos(walkYaw), 0, Math.sin(walkYaw));
  if (walkKeys['KeyW']  || walkKeys['ArrowUp'])    walkPos.addScaledVector(fwd, spd * dt);
  if (walkKeys['KeyS']  || walkKeys['ArrowDown'])  walkPos.addScaledVector(fwd, -spd * dt);
  if (walkKeys['KeyA']  || walkKeys['ArrowLeft'])  walkPos.addScaledVector(right, -spd * dt);
  if (walkKeys['KeyD']  || walkKeys['ArrowRight']) walkPos.addScaledVector(right, spd * dt);
  if (walkKeys['KeyE']) walkPos.y += spd * dt;
  if (walkKeys['KeyQ']) walkPos.y -= spd * dt;
  updateWalk();
}

renderer.domElement.addEventListener('mousedown', e => {
  if (camMode === 'fp')   { fpDrag = true; fpLastX = e.clientX; }
  if (camMode === 'walk') { walkDrag = true; walkLastX = e.clientX; walkLastY = e.clientY; }
});
window.addEventListener('mouseup', () => { fpDrag = false; walkDrag = false; });
window.addEventListener('mousemove', e => {
  if (fpDrag && camMode === 'fp') {
    fpYaw -= (e.clientX - fpLastX) * 0.004;
    fpYaw = Math.max(-Math.PI * 0.6, Math.min(Math.PI * 0.6, fpYaw));
    fpLastX = e.clientX; updateFP();
  }
  if (walkDrag && camMode === 'walk') {
    walkYaw -= (e.clientX - walkLastX) * 0.003;
    walkPitch += (e.clientY - walkLastY) * 0.003;
    walkPitch = Math.max(-Math.PI * 0.44, Math.min(Math.PI * 0.44, walkPitch));
    walkLastX = e.clientX; walkLastY = e.clientY; updateWalk();
  }
});
renderer.domElement.addEventListener('wheel', e => {
  if (camMode !== 'walk') return;
  walkFov = Math.max(20, Math.min(100, walkFov + e.deltaY * 0.05));
  camera.fov = walkFov; camera.updateProjectionMatrix();
}, { passive: true });
window.addEventListener('keydown', e => {
  if (camMode !== 'walk') return;
  walkKeys[e.code] = true;
  if (['KeyW','KeyS','KeyA','KeyD','KeyE','KeyQ','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))
    e.preventDefault();
});
window.addEventListener('keyup', e => { walkKeys[e.code] = false; });
renderer.domElement.addEventListener('touchstart', e => {
  if (camMode === 'fp') { fpDrag = true; fpLastX = e.touches[0].clientX; }
}, { passive: true });
window.addEventListener('touchend', () => { fpDrag = false; });
window.addEventListener('touchmove', e => {
  if (fpDrag && camMode === 'fp') {
    fpYaw -= (e.touches[0].clientX - fpLastX) * 0.004;
    fpYaw = Math.max(-Math.PI * 0.6, Math.min(Math.PI * 0.6, fpYaw));
    fpLastX = e.touches[0].clientX; updateFP();
  }
}, { passive: true });

// Top view
const topCam = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 200);
let topActive = false, _topSaved = null;

function fitTopCam() {
  // Anchor camera center to the room so walls never appear to shift.
  // Expand to include monitors/consoles if they extend beyond the room.
  let box;
  if (roomModel) {
    box = new THREE.Box3().setFromObject(roomModel);
    box.expandByObject(monitorGroup);
    if (consoleGroup.children.length) box.expandByObject(consoleGroup);
  } else {
    box = new THREE.Box3().setFromObject(monitorGroup);
    if (consoleGroup.children.length) box.expandByObject(consoleGroup);
  }
  if (box.isEmpty()) box.set(new THREE.Vector3(-3, 0, -5), new THREE.Vector3(3, 4, 2));
  // Use room center as camera anchor when available, so the room stays fixed on screen.
  const roomBox = roomModel ? new THREE.Box3().setFromObject(roomModel) : box;
  const cx = (roomBox.min.x + roomBox.max.x) / 2, cz = (roomBox.min.z + roomBox.max.z) / 2;
  // Zoom must cover the full combined extent from the room-anchored center.
  const hw = Math.max(cx - box.min.x, box.max.x - cx) + 1;
  const hd = Math.max(cz - box.min.z, box.max.z - cz) + 1;
  const aspect = vp.clientWidth / vp.clientHeight;
  let halfW, halfH;
  if (hw / hd > aspect) { halfW = hw; halfH = hw / aspect; }
  else { halfH = hd; halfW = hd * aspect; }
  topCam.left = -halfW; topCam.right = halfW; topCam.top = halfH; topCam.bottom = -halfH;
  topCam.position.set(cx, 80, cz);
  topCam.up.set(0, 0, -1);
  topCam.lookAt(cx, 0, cz);
  topCam.updateProjectionMatrix();
}

function _applyTopMat(mat, hex, opacity = 1) {
  if (!mat) return;
  if (mat.color) mat.color.set(hex);
  if (mat.emissive) mat.emissive.set(0x000000);
  if (mat.map !== undefined) mat.map = null;
  mat.opacity = opacity; mat.transparent = opacity < 1;
  if (mat.roughness !== undefined) mat.roughness = 0.8;
  if (mat.metalness !== undefined) mat.metalness = 0;
  mat.needsUpdate = true;
}

function applyTopViewToSceneObjects() {
  arcObjects.forEach(o => { if ((o.isLine || o.isMesh) && o.material) _applyTopMat(o.material, 0x666666, 0.9); });
  monitorGroup.traverse(c => {
    if (c.isMesh && c.material && c.material !== matBezel) {
      (Array.isArray(c.material) ? c.material : [c.material]).forEach(m => _applyTopMat(m, 0xdddddd, 1));
    }
  });
}

function enterTopView() {
  orbit.enabled = false; topActive = true;
  _topSaved = {
    bg: scene.background.clone(), fog: scene.fog,
    ambientColor: ambientLight.color.clone(), ambientIntensity: ambientLight.intensity,
    hemiSkyColor: hemiLight.color.clone(), hemiGroundColor: hemiLight.groundColor.clone(), hemiIntensity: hemiLight.intensity,
    sunColor: sun.color.clone(), sunIntensity: sun.intensity,
    floorColor: floor.material.color.clone(), floorRoughness: floor.material.roughness,
    bezelColor: matBezel.color.clone(), bezelRoughness: matBezel.roughness, bezelMetalness: matBezel.metalness,
    frameColor: frameMat.color.clone(), frameRoughness: frameMat.roughness, frameMetalness: frameMat.metalness,
    opRingColor: opRing.material.color.clone(), opRingOpacity: opRing.material.opacity,
    consMats: [],
  };
  consoleGroup.traverse(c => {
    if (c.isMesh && c.material) {
      (Array.isArray(c.material) ? c.material : [c.material]).forEach(m => {
        _topSaved.consMats.push({
          mat: m, color: m.color?.clone() ?? null, emissive: m.emissive?.clone() ?? null,
          map: m.map !== undefined ? m.map : undefined,
          opacity: m.opacity, transparent: m.transparent, roughness: m.roughness, metalness: m.metalness,
        });
        _applyTopMat(m, 0x999999);
      });
    }
  });
  scene.background = new THREE.Color(0xffffff); scene.fog = null;
  ambientLight.color.set(0xffffff); ambientLight.intensity = 3;
  hemiLight.intensity = 0; sun.intensity = 0;
  floor.material.color.set(0xffffff); floor.material.roughness = 0.8; floor.material.needsUpdate = true;
  (Array.isArray(grid.material) ? grid.material : [grid.material]).forEach(m => {
    if (m.color) m.color.set(0xcccccc); m.vertexColors = false; m.needsUpdate = true;
  });
  matBezel.color.set(0x888888); matBezel.roughness = 0.8; matBezel.metalness = 0; matBezel.needsUpdate = true;
  frameMat.color.set(0x777777); frameMat.roughness = 0.8; frameMat.metalness = 0; frameMat.needsUpdate = true;
  opRing.material.color.set(0x444444); opRing.material.opacity = 0.8;
  applyTopViewToSceneObjects();
  fitTopCam();
  document.body.classList.add('top-view');
}

function exitTopView() {
  if (!_topSaved) return;
  topActive = false;
  const s = _topSaved; _topSaved = null;
  scene.background = s.bg; scene.fog = s.fog;
  ambientLight.color.copy(s.ambientColor); ambientLight.intensity = s.ambientIntensity;
  hemiLight.color.copy(s.hemiSkyColor); hemiLight.groundColor.copy(s.hemiGroundColor); hemiLight.intensity = s.hemiIntensity;
  sun.color.copy(s.sunColor); sun.intensity = s.sunIntensity;
  floor.material.color.copy(s.floorColor); floor.material.roughness = s.floorRoughness; floor.material.needsUpdate = true;
  matBezel.color.copy(s.bezelColor); matBezel.roughness = s.bezelRoughness; matBezel.metalness = s.bezelMetalness; matBezel.needsUpdate = true;
  frameMat.color.copy(s.frameColor); frameMat.roughness = s.frameRoughness; frameMat.metalness = s.frameMetalness; frameMat.needsUpdate = true;
  opRing.material.color.copy(s.opRingColor); opRing.material.opacity = s.opRingOpacity;
  s.consMats.forEach(({ mat, color, emissive, map, opacity, transparent, roughness, metalness }) => {
    if (mat.color && color) mat.color.copy(color);
    if (mat.emissive && emissive) mat.emissive.copy(emissive);
    if (map !== undefined) mat.map = map;
    mat.opacity = opacity; mat.transparent = transparent;
    if (roughness !== undefined) mat.roughness = roughness;
    if (metalness !== undefined) mat.metalness = metalness;
    mat.needsUpdate = true;
  });
  scene.remove(grid);
  grid = new THREE.GridHelper(50, Math.round(50 / gridCellSize), 0x0d2035, 0x0d2035);
  grid.position.y = 0.001;
  scene.add(grid);
  refresh();
  document.body.classList.remove('top-view');
}

window.setCam = function (mode) {
  if (topActive) exitTopView();
  camMode = mode;
  ['orb','fp','walk','top'].forEach(id =>
    document.getElementById('btn-' + id).classList.toggle('active', mode === { orb:'orbit', fp:'fp', walk:'walk', top:'top' }[id])
  );
  if (mode === 'top') {
    enterTopView();
    document.getElementById('cam-hint').textContent = 'Top-down orthographic view · print-ready';
    return;
  }
  camera.fov = 60; camera.updateProjectionMatrix();
  if (mode === 'orbit') {
    orbit.enabled = true;
    camera.position.set(-1.567, 2.643, 1.699);
    orbit.target.set(-1.187, 2.164, 0.907);
    document.getElementById('cam-hint').textContent = 'Left-drag to orbit · Scroll to zoom · Right-drag to pan';
  } else if (mode === 'fp') {
    orbit.enabled = false; fpYaw = 0; updateFP();
    document.getElementById('cam-hint').textContent = 'Left-drag (or touch-drag) to look left/right';
  } else {
    orbit.enabled = false;
    walkPos.set(0, EYE_Y, 0); walkYaw = 0; walkPitch = 0; walkFov = 60; updateWalk();
    document.getElementById('cam-hint').textContent = 'WASD to move · Left-drag to look · Scroll to zoom';
  }
};

window.togglePanel = function () {
  const panel = document.getElementById('panel'), btn = document.getElementById('panel-toggle');
  panel.classList.toggle('hidden');
  btn.textContent = panel.classList.contains('hidden') ? '›' : '‹';
  setTimeout(resize, 260);
};

window.toggleSection = function (titleEl) {
  titleEl.classList.toggle('collapsed');
  titleEl.nextElementSibling.classList.toggle('collapsed');
};

// Share dialog
window.openShareDialog = function () {
  const params = new URLSearchParams();
  params.set('n', document.querySelector('input[name="cnt"]:checked').value);
  params.set('orient', document.querySelector('input[name="orient"]:checked').value);
  params.set('r', document.getElementById('r-num').value);
  params.set('elev', document.getElementById('elev-num').value);
  params.set('cdist', document.getElementById('cdist-num').value);
  params.set('model', document.getElementById('monitor-model-select').value);
  const lx = document.getElementById('lx-num').value, lz = document.getElementById('lz-num').value, lr = document.getElementById('lr-num').value;
  params.set('lx', lx);
  params.set('lz', lz);
  params.set('lr', lr);
  document.getElementById('share-url').value = location.origin + location.pathname + '?' + params;
  const sel = document.getElementById('monitor-model-select');
  const orient = params.get('orient');
  document.getElementById('share-params').innerHTML = [
    ['Monitors', params.get('n')],
    ['Orientation', orient === 'landscape' ? '↔ Landscape' : '↕ Portrait'],
    ['Radius to front of monitors', params.get('r') + ' cm'],
    ['Elevation', params.get('elev') + ' cm'],
    ['Distance to central monitor', params.get('cdist') + ' cm'],
    ['Monitor model', sel.options[sel.selectedIndex]?.text || '—'],
    ['Shift X', lx + ' cm'],
    ['Shift Z', lz + ' cm'],
    ['Rotation', lr + '°'],
  ].map(([k, v]) => `<div class="share-row"><span>${k}</span><span>${v}</span></div>`).join('');
  document.getElementById('share-copy-btn').textContent = 'Copy Link';
  document.getElementById('share-backdrop').classList.add('open');
};
window.closeShareBackdrop = e => {
  if (e.target === document.getElementById('share-backdrop'))
    document.getElementById('share-backdrop').classList.remove('open');
};
window.closeShareDialog = () => document.getElementById('share-backdrop').classList.remove('open');
window.copyShareLink = function () {
  const val = document.getElementById('share-url').value;
  navigator.clipboard.writeText(val).then(() => {
    const btn = document.getElementById('share-copy-btn');
    btn.textContent = '✓ Copied!';
    setTimeout(() => { btn.textContent = 'Copy Link'; }, 2000);
  }).catch(() => { document.getElementById('share-url').select(); document.execCommand('copy'); });
};

// ── Layout Ergonomic Analysis ──────────────────────────────────────────────
window.openAnalysisDialog = function () {
  const analysis = analyzeLayout();
  document.getElementById('analysis-summary').innerHTML = analysis.summary;
  document.getElementById('analysis-body').innerHTML = analysis.body;
  document.getElementById('analysis-backdrop').classList.add('open');
};
window.closeAnalysisBackdrop = e => {
  if (e.target === document.getElementById('analysis-backdrop'))
    document.getElementById('analysis-backdrop').classList.remove('open');
};
window.closeAnalysisDialog = () => document.getElementById('analysis-backdrop').classList.remove('open');

function analyzeLayout() {
  const N = getN();
  const R_front = getR();          // metres
  const R_front_cm = R_front * 100;
  const elev = getElev();          // metres
  const elev_cm = elev * 100;
  const consoleDist = getConsoleDist(); // metres
  const consoleDist_cm = consoleDist * 100;
  const landscape = document.getElementById('o-landscape').checked;
  const orient = landscape ? 'Landscape' : 'Portrait';

  // Arc geometry
  const thetaStep = 2 * Math.atan(mW / (2 * R_front));
  const totalArc = N * thetaStep;
  const totalArcDeg = totalArc * 180 / Math.PI;
  const thetaStepDeg = thetaStep * 180 / Math.PI;
  const R_front_min = mW / (2 * Math.tan(Math.PI / (2 * N)));

  // Console positions (matching the FBX layout logic)
  // Central console ~0.8m wide, side consoles ~0.6m wide
  // IMPORTANT: The video wall monitors simulate the view through bridge windows
  // (sea, horizon, vessels, coastline). ECDIS, RADAR, conning instruments and
  // controls are located ON the consoles themselves (screens on top, controls
  // on the work surface), NOT on the video wall monitors.
  const centralW = 0.80, sideW = 0.60;
  const cx = centralW / 2 + sideW / 2; // 0.7m
  const consolePositions = [
    { name: 'ECDIS (port)',      x: -(cx + sideW), role: 'ecdis' },
    { name: 'RADAR (port)',      x: -cx,           role: 'radar' },
    { name: 'Conning (central)', x: 0,             role: 'conning' },
    { name: 'RADAR (stbd)',      x: +cx,           role: 'radar' },
    { name: 'ECDIS (stbd)',      x: +(cx + sideW), role: 'ecdis' },
  ];

  // Monitor model name
  const monSel = document.getElementById('monitor-model-select');
  const monName = monSel.options[monSel.selectedIndex]?.text || 'Unknown';

  // Collect all checks
  const checks = [];
  const suggestions = [];

  // ── 1. ARC SPAN ──────────────────────────────────────────────────────────
  // The video wall simulates the view through bridge windows. A full 180°
  // arc provides a realistic panoramic sea view matching a real bridge.
  const arcStatus = totalArcDeg >= 175 ? 'pass' : totalArcDeg >= 140 ? 'warn' : 'fail';
  checks.push({
    section: 'Window View Coverage',
    badge: arcStatus,
    label: `Total arc span: ${totalArcDeg.toFixed(1)}°`,
    detail: totalArcDeg >= 180
      ? 'Full 180° panoramic sea view achieved — matches a real bridge window layout for complete situational awareness.'
      : totalArcDeg >= 175
        ? 'Near-complete panoramic view. Minimal peripheral blind spots in the simulated window view.'
        : totalArcDeg >= 140
          ? 'Moderate view coverage. Peripheral sea areas not visible — trainees may miss approaching vessels or hazards from the sides.'
          : 'Limited view coverage. Significant blind spots — does not realistically simulate a full bridge window layout.',
  });

  if (totalArcDeg < 175) {
    const neededR = R_front_min * 100;
    suggestions.push(`To achieve a full 180° panoramic sea view with ${N} monitors, reduce the radius to ≤ ${neededR.toFixed(0)} cm (currently ${R_front_cm.toFixed(0)} cm). Alternatively, add more monitors.`);
  }
  if (totalArcDeg > 180) {
    checks.push({
      section: 'Window View Coverage',
      badge: 'warn',
      label: `Arc exceeds 180° (${totalArcDeg.toFixed(1)}°)`,
      detail: 'Monitors wrap past 180° — outermost screens are behind the operator and no longer simulate a natural forward-facing window view. Consider increasing radius or reducing monitor count.',
    });
  }

  // ── 2. VIEWING DISTANCE (window view immersion) ──────────────────────────
  // For window simulation, the monitors should be far enough to feel like
  // windows (not screens pressed against the face), but close enough for
  // the image to fill the visual field convincingly.
  // Real bridge windows are typically 1.5–3 m from the officer.
  const diagM = Math.sqrt(mW * mW + mH * mH);
  const diagCm = diagM * 100;
  const minImmersive = 100, maxImmersive = 300;

  let vdStatus, vdDetail;
  if (R_front_cm >= minImmersive && R_front_cm <= maxImmersive) {
    vdStatus = 'pass';
    vdDetail = `Viewing distance (${R_front_cm.toFixed(0)} cm) is within the realistic range for simulating bridge windows (${minImmersive}–${maxImmersive} cm). ` +
      'The sea view should feel natural and immersive from the operator positions.';
  } else if (R_front_cm < minImmersive) {
    vdStatus = 'warn';
    vdDetail = `Viewing distance (${R_front_cm.toFixed(0)} cm) is very close. ` +
      'Monitors may feel like screens rather than windows. Pixel structure may be visible, breaking immersion.';
    suggestions.push(`Consider increasing the radius to at least ${minImmersive} cm so the monitors feel more like bridge windows than close-up displays.`);
  } else {
    vdStatus = 'warn';
    vdDetail = `Viewing distance (${R_front_cm.toFixed(0)} cm) is far. ` +
      'The sea view may appear small and distant, reducing the immersive window effect.';
    suggestions.push(`For a realistic bridge window feel, consider reducing the radius to ≤ ${maxImmersive} cm.`);
  }
  checks.push({
    section: 'Viewing Distance & Immersion',
    badge: vdStatus,
    label: `Radius to monitor front: ${R_front_cm.toFixed(0)} cm`,
    detail: vdDetail,
  });

  // Diagonal-based check for window immersion
  const diagRatio = R_front_cm / diagCm;
  checks.push({
    section: 'Viewing Distance & Immersion',
    badge: diagRatio >= 0.8 && diagRatio <= 3.0 ? 'pass' : 'warn',
    label: `Viewing distance / diagonal ratio: ${diagRatio.toFixed(1)}× (screen diagonal: ${diagCm.toFixed(0)} cm)`,
    detail: diagRatio >= 0.8 && diagRatio <= 3.0
      ? 'Good ratio — monitors fill enough of the visual field to simulate realistic bridge windows.'
      : diagRatio < 0.8
        ? 'Operator is very close relative to screen size — pixel structure and bezels will be prominent, breaking the window illusion.'
        : 'Monitors subtend a small visual angle at this distance — the sea view may not feel immersive enough for effective training.',
  });

  // ── 3. PER-CONSOLE VIEWING ANALYSIS ──────────────────────────────────────
  // Each operator needs a convincing view of the "sea" through the video wall.
  // We count how many monitors are visible in the operator's forward field of
  // view (within ±90°), and how many are comfortably in front (within ±60°).
  //
  // Coordinate system (Z-axis, looking from above):
  //   Arc center = Z = 0
  //   Monitor fronts at Z = -R_front
  //   Console back at Z = -R_front + consoleDist
  //   Console front at Z = -R_front + consoleDist + consoleDepth
  //   Operator stands at the console front, facing the monitors (looking toward -Z).
  //
  // For the angle calculation, we need the operator's position relative to
  // each monitor. The operator's Z in world coords:
  const consoleDepth = consoleFrontZLocal - consoleBackZLocal;  // from loaded FBX
  const operatorWorldZ = -R_front + consoleDist + consoleDepth;
  // opZ is the distance from the operator to the arc center along Z
  // (positive means the operator is on the +Z side of the arc center)
  const halfArc = totalArc / 2;
  consolePositions.forEach(cp => {
    const opZ = -operatorWorldZ;  // flip sign: distance from center toward monitors

    // For each monitor, compute the viewing angle from this operator's position
    // and categorize: in front (±60°), peripheral (±60–90°), or behind (>90°)
    let monsComfort = 0;   // within ±60° — comfortable viewing
    let monsVisible = 0;   // within ±90° — visible with head turn
    let monsBehind = 0;    // >90° — behind the operator
    const monAngles = [];
    for (let i = 0; i < N; i++) {
      const mAngle = (i - (N - 1) / 2) * thetaStep;
      const mx = R_front * Math.sin(mAngle);
      const mz = -R_front * Math.cos(mAngle);
      const viewAngle = Math.atan2(mx - cp.x, -(mz + opZ)) * 180 / Math.PI;
      const absAngle = Math.abs(viewAngle);
      monAngles.push({ idx: i, angle: viewAngle, absAngle });
      if (absAngle <= 60) monsComfort++;
      if (absAngle <= 90) monsVisible++;
      if (absAngle > 90) monsBehind++;
    }

    // The actual sea view this operator gets is the arc coverage of the monitors
    // they can see (within ±90°). Capped at the total arc span.
    const visibleMonitorArcDeg = Math.min(monsVisible * thetaStepDeg, totalArcDeg);

    let roleAdvice = '';
    let behindNote = '';
    if (monsBehind > 0) {
      behindNote = ` Note: ${monsBehind} monitor${monsBehind !== 1 ? 's are' : ' is'} behind this operator (>90° off-axis) and not practically visible without turning around.`;
    }

    if (cp.role === 'conning') {
      roleAdvice = 'Primary lookout and command position. ';
      if (monsComfort >= 3 && monsVisible >= N - 1) {
        roleAdvice += `${monsComfort} monitors comfortably in front, all ${monsVisible} visible — excellent panoramic sea view for the OOW.`;
      } else if (monsVisible >= N * 0.7) {
        roleAdvice += `${monsVisible} of ${N} monitors visible. Adequate sea view, though peripheral screens require head turning.`;
      } else {
        roleAdvice += `Only ${monsVisible} of ${N} monitors visible from this position — limited situational awareness for the conning officer.`;
      }
    } else if (cp.role === 'radar') {
      roleAdvice = `RADAR operator position (instruments on console). `;
      if (monsVisible >= N * 0.6) {
        roleAdvice += `${monsVisible} of ${N} monitors visible — good for visually correlating RADAR targets with the simulated sea view.`;
      } else {
        roleAdvice += `Only ${monsVisible} of ${N} monitors visible — limited ability to correlate RADAR targets with the outside view.`;
      }
    } else {
      roleAdvice = `ECDIS operator position (chart display on console). `;
      if (monsVisible >= N * 0.4) {
        roleAdvice += `${monsVisible} of ${N} monitors visible. ECDIS operators primarily use their console chart display but can glance up for situational awareness.`;
      } else {
        roleAdvice += `Only ${monsVisible} of ${N} monitors visible. While ECDIS work is console-focused, having almost no window view reduces the operator's situational awareness during training.`;
      }
    }
    if (behindNote) roleAdvice += behindNote;

    // Status: warn if monitors are behind, or if not enough are visible/comfortable
    const stationStatus =
      monsBehind > 0 ||
      (cp.role === 'conning' && (monsComfort < Math.ceil(N * 0.4) || monsVisible < Math.ceil(N * 0.7))) ||
      (cp.role === 'radar'   && (monsComfort < Math.ceil(N * 0.3) || monsVisible < Math.ceil(N * 0.6))) ||
      (cp.role === 'ecdis'   && monsVisible < Math.ceil(N * 0.5))
        ? (monsBehind >= 3 || monsVisible < Math.ceil(N * 0.4) ? 'fail' : 'warn')
        : 'pass';

    checks.push({
      section: 'Per-Console Sea View',
      badge: stationStatus,
      label: `${cp.name}: ${monsComfort} comfortable + ${monsVisible - monsComfort} peripheral = ${monsVisible} of ${N} monitors visible`,
      detail: roleAdvice,
    });
  });

  // ── 4. MONITOR HEIGHT / ELEVATION ────────────────────────────────────────
  // For window simulation, monitors should be positioned where real bridge
  // windows would be — roughly from waist height to above eye level,
  // simulating the view through the bridge front windows.
  const monitorCenterY = elev + mH / 2;   // metres
  const monitorTopY = elev + mH;
  const monitorBottomY = elev;
  const eyeLevel = EYE_Y; // 1.65m

  const centerOffsetCm = (monitorCenterY - eyeLevel) * 100;

  // Real bridge windows typically have their center near eye level or slightly
  // above, with the window sill around waist/chest height (90–120 cm).
  let elevStatus, elevDetail;
  if (monitorBottomY >= 0.80 && monitorBottomY <= 1.30 && monitorTopY >= eyeLevel) {
    elevStatus = 'pass';
    elevDetail = `Monitors span ${elev_cm.toFixed(0)}–${(monitorTopY * 100).toFixed(0)} cm. ` +
      'Bottom edge simulates a realistic window sill height, and monitors extend above eye level — ' +
      'closely matching real bridge window placement.';
  } else if (monitorBottomY < 0.80) {
    elevStatus = 'warn';
    elevDetail = `Monitor bottom at ${elev_cm.toFixed(0)} cm is below typical window sill height (~80–120 cm). ` +
      'Real bridge windows do not extend this low. Consider raising elevation for realism.';
    suggestions.push(`Raise elevation to at least 80 cm to simulate a realistic bridge window sill height.`);
  } else if (monitorTopY < eyeLevel) {
    elevStatus = 'warn';
    elevDetail = `Monitors top out at ${(monitorTopY * 100).toFixed(0)} cm, below eye level (${(eyeLevel * 100).toFixed(0)} cm). ` +
      'Real bridge windows extend above eye level. The sea view will appear unnaturally low.';
    suggestions.push(`Lower the elevation or use taller (portrait) monitors so the top edge extends above eye level (${(eyeLevel * 100).toFixed(0)} cm).`);
  } else if (monitorBottomY > 1.30) {
    elevStatus = 'warn';
    elevDetail = `Monitor bottom at ${elev_cm.toFixed(0)} cm is quite high — the operator must look up. ` +
      'Real bridge windows start around chest height (~90–120 cm).';
    suggestions.push(`Lower elevation to ~90–120 cm for a natural window sill position.`);
  } else {
    elevStatus = 'pass';
    elevDetail = `Monitor placement (${elev_cm.toFixed(0)}–${(monitorTopY * 100).toFixed(0)} cm) is reasonable for bridge window simulation.`;
  }
  checks.push({
    section: 'Window Height & Placement',
    badge: elevStatus,
    label: `Monitors at ${elev_cm.toFixed(0)}–${(monitorTopY * 100).toFixed(0)} cm (eye level: ${(eyeLevel * 100).toFixed(0)} cm)`,
    detail: elevDetail,
  });

  // Vertical viewing angle
  const vertAngleTop = Math.atan2(monitorTopY - eyeLevel, R_front) * 180 / Math.PI;
  const vertAngleBottom = Math.atan2(eyeLevel - monitorBottomY, R_front) * 180 / Math.PI;
  const vertAngleTotal = vertAngleTop + vertAngleBottom;
  checks.push({
    section: 'Window Height & Placement',
    badge: 'info',
    label: `Vertical viewing angle: ${vertAngleTotal.toFixed(1)}° (${vertAngleTop.toFixed(1)}° above, ${vertAngleBottom.toFixed(1)}° below eye line)`,
    detail: `${orient} orientation: ` +
      (orient === 'Portrait'
        ? 'Tall monitors maximize vertical coverage — good for simulating full-height bridge windows that show both sea and sky.'
        : 'Wide monitors cover more horizontal arc per unit but are shorter vertically — may need more monitors for the same arc span.'),
  });

  // ── 5. CONSOLE-TO-MONITOR DISTANCE ────────────────────────────────────────
  // The space between the console back and the monitor front is where
  // the operators stand. It must allow comfortable movement between consoles,
  // clear passage, and enough room for emergency egress (SOLAS requirements).
  let cdistStatus, cdistDetail;
  if (consoleDist_cm >= 60 && consoleDist_cm <= 120) {
    cdistStatus = 'pass';
    cdistDetail = `Standing space (${consoleDist_cm.toFixed(0)} cm) allows comfortable movement between consoles and sufficient room for operators to work at each station.`;
  } else if (consoleDist_cm < 60) {
    cdistStatus = 'warn';
    cdistDetail = `Standing space (${consoleDist_cm.toFixed(0)} cm) is tight. ` +
      'Operators may not have enough room to move between consoles or pass behind each other. ' +
      'Also limits emergency egress paths (SOLAS consideration).';
    suggestions.push('Increase console-to-monitor distance to at least 60 cm to allow operators to stand, move between consoles, and maintain clear egress paths.');
  } else {
    cdistStatus = consoleDist_cm <= 150 ? 'pass' : 'warn';
    cdistDetail = consoleDist_cm <= 150
      ? `Standing space (${consoleDist_cm.toFixed(0)} cm) is generous — good for a training environment where instructors may also need to move around.`
      : `Standing space (${consoleDist_cm.toFixed(0)} cm) is very large. The video wall may feel detached from the consoles, ` +
        'reducing the sense of being on a real bridge.';
  }
  checks.push({
    section: 'Operator Standing Space',
    badge: cdistStatus,
    label: `Console back to monitor front: ${consoleDist_cm.toFixed(0)} cm`,
    detail: cdistDetail,
  });

  // ── 6. MONITOR COUNT & ORIENTATION ────────────────────────────────────────
  checks.push({
    section: 'Configuration Overview',
    badge: 'info',
    label: `${N} × ${monName} in ${orient} orientation`,
    detail: `Each monitor subtends ${thetaStepDeg.toFixed(1)}° of the arc. ` +
      (N >= 7 ? 'Good monitor count for a full panoramic bridge window simulation.' :
        N >= 5 ? 'Moderate count — provides a reasonable sea view but may lack peripheral coverage.' :
          'Low monitor count — the simulated window view will have limited coverage, reducing training realism.'),
  });

  // Bezel impact on immersion
  const bezelMm = BZ * 1000;
  if (bezelMm > 3) {
    checks.push({
      section: 'Configuration Overview',
      badge: 'warn',
      label: `Bezel width: ${bezelMm.toFixed(1)} mm`,
      detail: 'Visible bezels between monitors break the illusion of a continuous window view. ' +
        'For bridge simulation, narrow-bezel or seamless monitors (< 3 mm) are preferred to create a convincing uninterrupted sea panorama.',
    });
    suggestions.push('Consider using narrow-bezel monitors (< 3 mm bezel-to-bezel) for a more seamless and realistic window simulation.');
  } else {
    checks.push({
      section: 'Configuration Overview',
      badge: 'pass',
      label: `Bezel width: ${bezelMm.toFixed(1)} mm`,
      detail: 'Narrow bezels help create a convincing continuous window view with minimal visual interruption between monitors.',
    });
  }

  // ── 7. MINIMUM RADIUS CHECK ────────────────────────────────────────────────
  if (R_front_cm < R_front_min * 100) {
    checks.push({
      section: 'Configuration Overview',
      badge: 'fail',
      label: `Radius (${R_front_cm.toFixed(0)} cm) is below minimum for 180° (${(R_front_min * 100).toFixed(0)} cm)`,
      detail: 'Monitors wrap past 180° — outermost screens are behind the operator and no longer simulate forward-facing windows.',
    });
  }

  // ── 8. TRAINING REALISM NOTES ─────────────────────────────────────────────
  checks.push({
    section: 'Training Realism',
    badge: 'info',
    label: 'Bridge window simulation principles',
    detail: 'The video wall replicates the view through bridge front windows (sea, sky, horizon, vessels, coastline). ' +
      'All navigation instruments (ECDIS, RADAR, conning controls, telegraph, steering) are located on the console surfaces below. ' +
      'For effective training, the sea view should be immersive enough that trainees develop proper lookout habits — ' +
      'scanning the horizon, identifying vessels, and correlating visual observations with their console instruments.',
  });

  // IMO reference
  checks.push({
    section: 'Training Realism',
    badge: 'info',
    label: 'IMO STCW / MSC.191(79) considerations',
    detail: 'Bridge simulators should provide a realistic field of vision to train proper lookout duties (COLREG Rule 5). ' +
      'The panoramic display should cover at least the forward arc visible from the bridge. ' +
      'Monitor placement should not obstruct line of sight between console operators, ' +
      'and the overall layout should replicate realistic bridge ergonomics for effective competency training.',
  });

  // ── SCORING ──────────────────────────────────────────────────────────────
  const passCount = checks.filter(c => c.badge === 'pass').length;
  const warnCount = checks.filter(c => c.badge === 'warn').length;
  const failCount = checks.filter(c => c.badge === 'fail').length;
  const scoredCount = passCount + warnCount + failCount;
  const score = scoredCount > 0 ? Math.round((passCount / scoredCount) * 100) : 0;
  const scoreClass = score >= 75 ? 'good' : score >= 50 ? 'fair' : 'poor';
  const scoreLabel = score >= 75 ? 'Good' : score >= 50 ? 'Fair' : 'Needs Improvement';

  // ── BUILD HTML ───────────────────────────────────────────────────────────
  const summaryHTML = `
    <span class="score ${scoreClass}">${score}%</span>
    <strong>${scoreLabel}</strong> — ${passCount} passed, ${warnCount} warning${warnCount !== 1 ? 's' : ''}, ${failCount} issue${failCount !== 1 ? 's' : ''}
    <br><span style="color:#5a7a9a;font-size:11px">
      ${N} monitors · ${orient} · R = ${R_front_cm.toFixed(0)} cm · Arc = ${totalArcDeg.toFixed(1)}° · Elev = ${elev_cm.toFixed(0)} cm
    </span>`;

  // Group checks by section
  const sections = [];
  const sectionOrder = [];
  checks.forEach(c => {
    if (!sections[c.section]) {
      sections[c.section] = [];
      sectionOrder.push(c.section);
    }
    sections[c.section].push(c);
  });

  let bodyHTML = '';
  sectionOrder.forEach(sec => {
    bodyHTML += `<div class="analysis-section">`;
    bodyHTML += `<div class="analysis-section-title">${sec}</div>`;
    sections[sec].forEach(c => {
      const badgeChar = c.badge === 'pass' ? '✓' : c.badge === 'warn' ? '!' : c.badge === 'fail' ? '✕' : 'i';
      bodyHTML += `<div class="analysis-item">
        <span class="analysis-badge ${c.badge}">${badgeChar}</span>
        <div class="analysis-item-text">
          <div class="label">${c.label}</div>
          <div class="detail">${c.detail}</div>
        </div>
      </div>`;
    });
    bodyHTML += `</div>`;
  });

  if (suggestions.length > 0) {
    bodyHTML += `<div class="analysis-section">`;
    bodyHTML += `<div class="analysis-section-title">Suggestions for Improvement</div>`;
    suggestions.forEach(s => {
      bodyHTML += `<div class="analysis-suggestion"><strong>→</strong> ${s}</div>`;
    });
    bodyHTML += `</div>`;
  }

  return { summary: summaryHTML, body: bodyHTML };
}

window.changeGridSize = function (delta) {
  const next = Math.round((gridCellSize + delta) * 100) / 100;
  if (next < 0.1 || next > 5.0) return;
  gridCellSize = next;
  scene.remove(grid);
  grid = new THREE.GridHelper(50, Math.round(50 / gridCellSize), 0x0d2035, 0x0d2035);
  grid.position.y = 0.001;
  scene.add(grid);
  document.getElementById('grid-size-label').textContent = 'Grid: ' + Math.round(gridCellSize * 100) + ' cm';
};

// Controls wiring
function getN()           { return parseInt(document.querySelector('input[name="cnt"]:checked').value); }
function getR()           { return parseFloat(document.getElementById('r-num').value) / 100; }
function getElev()        { return parseFloat(document.getElementById('elev-num').value) / 100; }
function getConsoleDist() { return parseFloat(document.getElementById('cdist-num').value) / 100; }
function getLayoutX()     { return parseFloat(document.getElementById('lx-num').value) || 0; }
function getLayoutZ()     { return parseFloat(document.getElementById('lz-num').value) || 0; }
function getLayoutRot()   { return parseFloat(document.getElementById('lr-num').value) || 0; }

function updateLayoutPosition() {
  layoutGroup.position.x = getLayoutX() / 100;
  layoutGroup.position.z = getLayoutZ() / 100;
  layoutGroup.rotation.y = -getLayoutRot() * Math.PI / 180;
  updateWallDimLines();
  checkCollisions();
  if (topActive) fitTopCam();
}

function checkCollisions() {
  collisionHelpers.forEach(h => scene.remove(h));
  collisionHelpers = [];

  // Skip if toggle is off
  if (!document.getElementById('opt-collision').checked) {
    document.getElementById('collision-warn').classList.remove('show');
    return;
  }
  if (consoleGroup.children.length === 0 && monitorGroup.children.length === 0) return;

  consoleGroup.updateWorldMatrix(true, true);
  monitorGroup.updateWorldMatrix(true, true);
  const monOBBs = monitorGroup.children.map(mon => {
    const body = mon.children.find(c => c.isMesh) || mon;
    if (!body.geometry.boundingBox) body.geometry.computeBoundingBox();
    const obb = new OBB().fromBox3(body.geometry.boundingBox);
    obb.applyMatrix4(body.matrixWorld);
    return { obb, mon };
  });
  let hasCollision = false;
  const hitMonitors = new Set();

  // Console vs monitor collision (use world-space AABB for consoles,
  // since FBX hierarchies make per-mesh OBB unreliable)
  consoleGroup.children.forEach(obj => {
    const consBox = new THREE.Box3().setFromObject(obj);
    if (consBox.isEmpty()) return;
    let objHits = [];
    for (const { obb, mon } of monOBBs) {
      if (obb.intersectsBox3(consBox)) objHits.push(mon);
    }
    if (objHits.length > 0) {
      hasCollision = true;
      const h = new THREE.Box3Helper(consBox, 0xff2020);
      h.material.depthTest = false;
      scene.add(h); collisionHelpers.push(h);
      objHits.forEach(mon => hitMonitors.add(mon));
    }
  });

  // Wall vs monitor collision
  if (wallBoxes.length > 0) {
    monOBBs.forEach(({ obb, mon }) => {
      for (const wallBox of wallBoxes) {
        if (obb.intersectsBox3(wallBox)) {
          hasCollision = true;
          hitMonitors.add(mon);
          break; // one wall hit is enough per monitor
        }
      }
    });
  }

  // Red helpers for all colliding monitors
  hitMonitors.forEach(mon => {
    const h = new THREE.Box3Helper(new THREE.Box3().setFromObject(mon), 0xff2020);
    h.material.depthTest = false;
    scene.add(h); collisionHelpers.push(h);
  });
  document.getElementById('collision-warn').classList.toggle('show', hasCollision);
}

function updateDepthLine() {
  const R_front = getR(), R_back = R_front + D;
  const consoleFrontWorldZ = consoleGroup.position.z + consoleFrontZLocal;
  const monitorBackWorldZ = -R_back;
  const N = getN(), thetaStep = 2 * Math.atan(mW / (2 * R_front));
  const halfChord = R_front * Math.sin(((N - 1) / 2) * thetaStep) + Math.cos(((N - 1) / 2) * thetaStep) * mW / 2;
  const dx = -(halfChord + 0.45), DY = 0.006, TK = 0.10;
  const p = depthSegsGeo.attributes.position;
  p.setXYZ(0, dx, DY, consoleFrontWorldZ); p.setXYZ(1, dx, DY, monitorBackWorldZ);
  p.setXYZ(2, dx - TK, DY, consoleFrontWorldZ); p.setXYZ(3, dx + TK, DY, consoleFrontWorldZ);
  p.setXYZ(4, dx - TK, DY, monitorBackWorldZ); p.setXYZ(5, dx + TK, DY, monitorBackWorldZ);
  p.needsUpdate = true;
  depthSegs.computeLineDistances();
  depthLabelObj.position.set(dx - 0.05, DY + 0.12, (consoleFrontWorldZ + monitorBackWorldZ) / 2);
  depthLabelDiv.textContent = `Layout Depth  ${fmtCm(consoleFrontWorldZ - monitorBackWorldZ)}`;
  const el = document.getElementById('i-layout-depth');
  if (el) el.textContent = consoleGroup.children.length > 0 ? fmtCm(consoleFrontWorldZ - monitorBackWorldZ) : '—';
}

function updateWallDimLines() {
  const hasData = !isNaN(eastWallInnerX) && !isNaN(northWallInnerZ) && consoleGroup.children.length > 0;
  const show = hasData && document.getElementById('opt-dim-lines').checked;
  wallRightSegs.visible = show;
  wallRightLabelObj.visible = show;
  wallBackSegs.visible = show;
  wallBackLabelObj.visible = show;
  if (!hasData) return;

  consoleGroup.updateWorldMatrix(true, true);
  const cb = new THREE.Box3().setFromObject(consoleGroup);
  const consoleRightX = cb.max.x;
  const consoleBackZ  = cb.min.z;
  const DY = 0.006, TK = 0.10;

  // Right-side → east wall (line along X at console back-right corner)
  const p1 = wallRightSegsGeo.attributes.position;
  p1.setXYZ(0, consoleRightX, DY, consoleBackZ); p1.setXYZ(1, eastWallInnerX, DY, consoleBackZ);
  p1.setXYZ(2, consoleRightX, DY, consoleBackZ - TK); p1.setXYZ(3, consoleRightX, DY, consoleBackZ + TK);
  p1.setXYZ(4, eastWallInnerX, DY, consoleBackZ - TK); p1.setXYZ(5, eastWallInnerX, DY, consoleBackZ + TK);
  p1.needsUpdate = true;
  wallRightSegs.computeLineDistances();
  const rightDist = eastWallInnerX - consoleRightX;
  wallRightLabelObj.position.set((consoleRightX + eastWallInnerX) / 2, DY + 0.12, consoleBackZ);
  wallRightLabelDiv.textContent = `Side  ${Math.round(rightDist * 100)} cm`;

  // Back-side → north wall (line along Z at console right edge)
  const p2 = wallBackSegsGeo.attributes.position;
  p2.setXYZ(0, consoleRightX, DY, consoleBackZ); p2.setXYZ(1, consoleRightX, DY, northWallInnerZ);
  p2.setXYZ(2, consoleRightX - TK, DY, consoleBackZ); p2.setXYZ(3, consoleRightX + TK, DY, consoleBackZ);
  p2.setXYZ(4, consoleRightX - TK, DY, northWallInnerZ); p2.setXYZ(5, consoleRightX + TK, DY, northWallInnerZ);
  p2.needsUpdate = true;
  wallBackSegs.computeLineDistances();
  const backDist = consoleBackZ - northWallInnerZ;
  wallBackLabelObj.position.set(consoleRightX, DY + 0.12, (consoleBackZ + northWallInnerZ) / 2);
  wallBackLabelDiv.textContent = `Rear  ${Math.round(backDist * 100)} cm`;
}

function updateConsoleGroupZ() {
  const R_front = getR();
  consoleGroup.position.z = -R_front + getConsoleDist() - consoleBackZLocal;
  const monFrontZ = -R_front, conBackZ = consoleGroup.position.z + consoleBackZLocal;
  const pos = distLineGeo.attributes.position;
  pos.setXYZ(0, 0, 1.0, conBackZ); pos.setXYZ(1, 0, 1.0, monFrontZ); pos.needsUpdate = true;
  distLine.computeLineDistances();
  distLabelObj.position.set(0, 1.12, (conBackZ + monFrontZ) / 2);
  distLabelDiv.textContent = `dist  ${Math.round(getConsoleDist() * 100)} cm`;
  updateDepthLine();
  updateWallDimLines();
  checkCollisions();
}

function applyDimLinesVisibility() {
  const show = document.getElementById('opt-dim-lines').checked;
  // Yellow dimension lines & labels (CSS2DRenderer uses traverse, not
  // traverseVisible, so we must set visible on each CSS2DObject directly)
  dimGroup.visible = show;
  dimGroup.traverse(c => { c.visible = show; });
  // Orange distance line & label
  distLine.visible = show;
  distLabelObj.visible = show;
  // Green layout-depth line & label
  depthSegs.visible = show;
  depthLabelObj.visible = show;
  // Light-blue wall clearance lines & labels
  const wallShow = show && !isNaN(eastWallInnerX) && consoleGroup.children.length > 0;
  wallRightSegs.visible = wallShow;
  wallRightLabelObj.visible = wallShow;
  wallBackSegs.visible = wallShow;
  wallBackLabelObj.visible = wallShow;
  // Arc objects: horizon line, horizon label, arc lines, FOV lines
  arcObjects.forEach(o => { o.visible = show; });
  // Angle labels on each monitor
  monitorGroup.traverse(c => { if (c.isCSS2DObject) c.visible = show; });
}

function refresh() {
  buildLayout(getN(), getR(), getElev());
  updateConsoleGroupZ();
  updateCostLabel();
  applyDimLinesVisibility();
  updateScreenGlowLights();
  if (topActive) { applyTopViewToSceneObjects(); fitTopCam(); }
}

document.querySelectorAll('input[name="cnt"]').forEach(r => r.addEventListener('change', refresh));
document.querySelectorAll('input[name="orient"]').forEach(r => r.addEventListener('change', () => {
  const landscape = document.getElementById('o-landscape').checked;
  mW = landscape ? H : W; mH = landscape ? W : H;
  const label = landscape ? 'Landscape' : 'Portrait';
  document.getElementById('spec-orient').textContent = label;
  document.getElementById('overlay-orient').textContent = label;
  refresh();
}));

function syncPair(numId, rngId, cb) {
  const num = document.getElementById(numId), rng = document.getElementById(rngId);
  num.addEventListener('input', () => { rng.value = num.value; cb && cb(); });
  rng.addEventListener('input', () => { num.value = rng.value; cb && cb(); });
}
syncPair('r-num', 'r-rng', refresh);
syncPair('elev-num', 'elev-rng', refresh);
syncPair('cdist-num', 'cdist-rng', updateConsoleGroupZ);
syncPair('lx-num', 'lx-rng', updateLayoutPosition);
syncPair('lz-num', 'lz-rng', updateLayoutPosition);
syncPair('lr-num', 'lr-rng', updateLayoutPosition);

window.resetLayoutPosition = function () {
  ['lx-num','lx-rng','lz-num','lz-rng','lr-num','lr-rng'].forEach(id => {
    document.getElementById(id).value = 0;
  });
  updateLayoutPosition();
};

// Options toggles
document.getElementById('opt-cons-transp').addEventListener('change', e => {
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

document.getElementById('opt-dim-lines').addEventListener('change', applyDimLinesVisibility);

document.getElementById('opt-collision').addEventListener('change', () => {
  if (document.getElementById('opt-collision').checked) {
    checkCollisions();
  } else {
    collisionHelpers.forEach(h => scene.remove(h));
    collisionHelpers = [];
    document.getElementById('collision-warn').classList.remove('show');
  }
});

document.getElementById('opt-frame').addEventListener('change', e => {
  frameVisible = e.target.checked;
  if (frameVisible) {
    frameGroup.visible = true;
    buildFrameDispatch(getN(), getR(), getElev());
  } else {
    frameGroup.visible = false;
    lastFrameWeight = 0;
    updateFrameWeightLabel();
  }
});

document.getElementById('opt-frame-type').addEventListener('change', e => {
  frameType = e.target.value;
  if (frameVisible) {
    buildFrameDispatch(getN(), getR(), getElev());
  }
});

// Monitor model loader
let currentMonitorPrice = 0;

function updateCostLabel() {
  document.getElementById('cost-lbl').textContent =
    'TOTAL Cost: ' + (currentMonitorPrice * getN()).toLocaleString('en-US') + ' €';
}

function applyMonitorModel(m) {
  W = m.Width / 1000; H = m.Height / 1000; D = m.Depth / 1000; BZ = m.Bezel / 1000;
  const landscape = document.getElementById('o-landscape').checked;
  mW = landscape ? H : W; mH = landscape ? W : H;
  document.getElementById('spec-size').textContent    = m.Size + ' diagonal';
  document.getElementById('spec-width').textContent   = m.Width + ' mm';
  document.getElementById('spec-height').textContent  = m.Height + ' mm';
  document.getElementById('spec-depth').textContent   = m.Depth + ' mm';
  document.getElementById('spec-bezel').textContent   = m.Bezel + ' mm';
  document.getElementById('spec-link').innerHTML = m.Link
    ? `<a href="${m.Link}" target="_blank" rel="noopener noreferrer">URL</a>` : '—';
  document.getElementById('overlay-model').textContent = m.Model + ' · ' + m.Size;
  document.getElementById('cost-comment').textContent  = m.Comment || '';
  currentMonitorPrice = m.Price;
  refresh();
}

fetch('https://n8n.moltce.net/webhook/0712ce49-6bcb-4e42-a1ef-ae98b34e240a')
  .then(r => r.json())
  .then(models => {
    const sel = document.getElementById('monitor-model-select');
    sel.innerHTML = '';
    // Build id→model lookup; use stable id from web service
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
    // Resolve model from URL: try by id first, fall back to first option
    let initialModelId = sel.options[0]?.value;
    if (urlP.has('model')) {
      const qm = urlP.get('model');
      if (modelById[qm]) initialModelId = qm;
    }
    sel.value = initialModelId;
    if (urlP.has('n')) {
      const r = document.querySelector(`input[name="cnt"][value="${urlP.get('n')}"]`);
      if (r) r.checked = true;
    }
    [['r','r-num','r-rng'], ['elev','elev-num','elev-rng'], ['cdist','cdist-num','cdist-rng'],
     ['lx','lx-num','lx-rng'], ['lz','lz-num','lz-rng'], ['lr','lr-num','lr-rng']]
      .forEach(([key, numId, rngId]) => {
        if (urlP.has(key)) {
          document.getElementById(numId).value = urlP.get(key);
          document.getElementById(rngId).value = urlP.get(key);
        }
      });
    applyMonitorModel(modelById[initialModelId]);
    updateLayoutPosition();
    if (urlP.has('orient')) {
      const r = document.querySelector(`input[name="orient"][value="${urlP.get('orient')}"]`);
      if (r && !r.checked) { r.checked = true; r.dispatchEvent(new Event('change')); }
    }
  })
  .catch(() => {
    document.getElementById('monitor-model-select').innerHTML = '<option value="">Failed to load models</option>';
  });

// ── Layout Presets ────────────────────────────────────────────────────────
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
    sel.addEventListener('change', () => {
      if (sel.value === '') return;
      const p = presets[parseInt(sel.value)];

      // Monitor count
      const cntRadio = document.querySelector(`input[name="cnt"][value="${p.n}"]`);
      if (cntRadio) cntRadio.checked = true;

      // Numeric + range pairs
      const mapping = [
        ['r',    'r-num',    'r-rng'],
        ['elev', 'elev-num', 'elev-rng'],
        ['lx',   'lx-num',   'lx-rng'],
        ['lz',   'lz-num',   'lz-rng'],
        ['lr',   'lr-num',   'lr-rng'],
      ];
      mapping.forEach(([key, numId, rngId]) => {
        if (p[key] !== undefined) {
          document.getElementById(numId).value = p[key];
          document.getElementById(rngId).value = p[key];
        }
      });

      // Console distance (preset uses "dist", UI uses "cdist")
      if (p.dist !== undefined) {
        document.getElementById('cdist-num').value = p.dist;
        document.getElementById('cdist-rng').value = p.dist;
      }

      // Monitor model (by id)
      if (p.model !== undefined) {
        const modelSel = document.getElementById('monitor-model-select');
        const mid = String(p.model);
        // Match by id; if not found keep current selection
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
          oRadio.dispatchEvent(new Event('change'));
        } else if (oRadio && oRadio.checked) {
          // Model already triggers refresh via dispatchEvent above;
          // if orientation didn't change we still need a refresh
          refresh();
        }
      } else {
        refresh();
      }
      updateLayoutPosition();
      updateConsoleGroupZ();
    });
  })
  .catch(() => {
    document.getElementById('preset-select').innerHTML =
      '<option value="">Failed to load presets</option>';
  });

// Environment sliders
function wireEnvSlider(numId, rngId, cb) {
  const num = document.getElementById(numId), rng = document.getElementById(rngId);
  if (!num || !rng) return;
  num.addEventListener('input', () => { rng.value = num.value; cb(parseFloat(num.value)); });
  rng.addEventListener('input', () => { num.value = rng.value; cb(parseFloat(rng.value)); });
}
[
  ['env-elevation',     'env-elevation-rng',     v => { oceanEnvParams.elevation = v; updateOceanSun(); }],
  ['env-azimuth',       'env-azimuth-rng',       v => { oceanEnvParams.azimuth = v; updateOceanSun(); }],
  ['env-exposure',      'env-exposure-rng',      v => { oceanEnvParams.exposure = v; oceanExposureUniform.value = v; }],
  ['env-distortion',    'env-distortion-rng',    v => { oceanWater.material.uniforms['distortionScale'].value = v; }],
  ['env-wavesize',      'env-wavesize-rng',      v => { oceanWater.material.uniforms['size'].value = v; }],
  ['env-bloom-strength','env-bloom-strength-rng',v => { oceanBloomStrengthUniform.value = v; }],
  ['env-bloom-radius',  'env-bloom-radius-rng',  v => { oceanBloomRadiusUniform.value = 1.0 + v * 4.0; }],
  ['env-cloud-coverage','env-cloud-coverage-rng',v => { if (oceanSkyUniforms['cloudCoverage']) oceanSkyUniforms['cloudCoverage'].value = v; }],
  ['env-cloud-density', 'env-cloud-density-rng', v => { if (oceanSkyUniforms['cloudDensity'])  oceanSkyUniforms['cloudDensity'].value = v; }],
  ['env-cloud-elevation','env-cloud-elevation-rng',v=>{ if (oceanSkyUniforms['cloudElevation']) oceanSkyUniforms['cloudElevation'].value = v; }],
].forEach(([n, r, cb]) => wireEnvSlider(n, r, cb));

// Resize
function resize() {
  const w = vp.clientWidth, h = vp.clientHeight;
  camera.aspect = w / h; camera.updateProjectionMatrix();
  renderer.setSize(w, h); labelRenderer.setSize(w, h);
  if (topActive) fitTopCam();
}
window.addEventListener('resize', resize);
resize();

// Initial build + render loop
refresh();


let lastTs = 0;
(function animate(ts) {
  const dt = Math.min((ts - lastTs) / 1000, 0.05);
  lastTs = ts;
  requestAnimationFrame(animate);
  tickGarageDoor(dt);
  oceanWater.material.uniforms['time'].value += 1.0 / 60.0;
  if (oceanSkyUniforms['time']) oceanSkyUniforms['time'].value = ts / 1000;
  renderer.setRenderTarget(oceanRTT); renderer.clear();
  renderer.render(oceanScene, oceanCamera);
  renderer.setRenderTarget(null);
  if (camMode === 'orbit') orbit.update();
  if (camMode === 'walk') tickWalk(dt);
  const activeCam = topActive ? topCam : camera;
  renderer.render(scene, activeCam);
  labelRenderer.render(scene, activeCam);
  if (!topActive) {
    const p = camera.position, dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    const lookAt = p.clone().addScaledVector(dir, 1);
    document.getElementById('cam-mode-lbl').textContent =
      `Mode: ${camMode === 'orbit' ? 'Orbit' : camMode === 'fp' ? 'First-Person' : 'Walk'}`;
    document.getElementById('cam-pos-lbl').textContent =
      `Pos  X ${(p.x*100).toFixed(1)} cm  Y ${(p.y*100).toFixed(1)} cm  Z ${(p.z*100).toFixed(1)} cm`;
    document.getElementById('cam-look-lbl').textContent =
      `Look X ${(lookAt.x*100).toFixed(1)} cm  Y ${(lookAt.y*100).toFixed(1)} cm  Z ${(lookAt.z*100).toFixed(1)} cm`;
    document.getElementById('cam-fov-lbl').textContent = `FOV ${camera.fov.toFixed(0)}°`;
  }
})(0);
