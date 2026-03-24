import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { state } from './state.js';
import { ROOM_WALL_THICK, GARAGE_DOOR_DURATION } from './constants.js';
import { scene, renderer, camera, consoleGroup, ambientLight, hemiLight, sun, screenGlowLights } from './scene-setup.js';
import { setWallBoxes } from './collision.js';
import { updateWallDimLines } from './dimensions.js';
import { updateScreenGlowLights } from './monitors.js';

function loadFBX(path) {
  return new Promise((resolve, reject) => new FBXLoader().load(path, resolve, undefined, reject));
}

// ── Console FBX loading ──────────────────────────────────────────────────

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

export function loadConsoles(onReady) {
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
      state.set('consoleBackZLocal', central.position.z + boxC.min.z);
      state.set('consoleFrontZLocal', central.position.z + boxC.max.z);
      const sideTZ = state.get('consoleBackZLocal') + sizeS.z / 2;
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
      if (onReady) onReady();
    }).catch(err => console.error('Console load error:', err));
}

// ── Room model ───────────────────────────────────────────────────────────

export let roomModel = null;

// Garage door state
let garageDoorProgress = 1;
let garageDoorMesh = null;

export function tickGarageDoor(dt) {
  const target = state.get('roomLightsOn') ? 1 : garageDoorProgress; // independent of lights
  // Use a dedicated target variable tracked via open/close functions
  if (garageDoorProgress === _garageDoorTarget) return;
  const speed = 1 / GARAGE_DOOR_DURATION;
  if (_garageDoorTarget > garageDoorProgress) {
    garageDoorProgress = Math.min(garageDoorProgress + speed * dt, 1);
  } else {
    garageDoorProgress = Math.max(garageDoorProgress - speed * dt, 0);
  }
  updateGarageDoorMesh();
}

let _garageDoorTarget = 1;
export function openGarageDoor()  { _garageDoorTarget = 1; }
export function closeGarageDoor() { _garageDoorTarget = 0; }

function updateGarageDoorMesh() {
  const roomCeilingInnerY = state.get('roomCeilingInnerY');
  if (!garageDoorMesh || isNaN(roomCeilingInnerY)) return;
  const beamH = garageDoorMesh.userData.beamHeight || 0.30;
  const closedHeight = roomCeilingInnerY;
  const openHeight = beamH;
  garageDoorMesh.scale.y = openHeight + (closedHeight - openHeight) * (1 - garageDoorProgress);
}

// ── Light switch ─────────────────────────────────────────────────────────

const switchGroup = new THREE.Group();
const switchPlate = new THREE.Mesh(
  new THREE.BoxGeometry(0.07, 0.11, 0.008),
  new THREE.MeshStandardMaterial({ color: 0xd8d8d0, roughness: 0.5, metalness: 0.1 })
);
switchGroup.add(switchPlate);
const switchToggle = new THREE.Mesh(
  new THREE.BoxGeometry(0.025, 0.04, 0.012),
  new THREE.MeshStandardMaterial({ color: 0xe8e8e0, roughness: 0.4, metalness: 0.1 })
);
switchToggle.position.set(0, 0.012, 0.006);
switchGroup.add(switchToggle);
const switchLedMat = new THREE.MeshBasicMaterial({ color: 0x40ff40 });
const switchLed = new THREE.Mesh(new THREE.SphereGeometry(0.004, 8, 8), switchLedMat);
switchLed.position.set(0, -0.035, 0.005);
switchGroup.add(switchLed);
switchGroup.position.set(2.10, 1.30, 1.10);
switchGroup.rotation.y = -Math.PI / 2;
scene.add(switchGroup);

// ── Garage door switch ───────────────────────────────────────────────────

const garageSwitchGroup = new THREE.Group();
const garageSwitchPlate = new THREE.Mesh(
  new THREE.BoxGeometry(0.07, 0.11, 0.008),
  new THREE.MeshStandardMaterial({ color: 0xd8d8d0, roughness: 0.5, metalness: 0.1 })
);
garageSwitchGroup.add(garageSwitchPlate);
const garageUpBtn = new THREE.Mesh(
  new THREE.BoxGeometry(0.04, 0.035, 0.008),
  new THREE.MeshStandardMaterial({ color: 0x40aa40, roughness: 0.4 })
);
garageUpBtn.position.set(0, 0.025, 0.006);
garageUpBtn.name = 'garageUp';
garageSwitchGroup.add(garageUpBtn);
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
const garageDownBtn = new THREE.Mesh(
  new THREE.BoxGeometry(0.04, 0.035, 0.008),
  new THREE.MeshStandardMaterial({ color: 0xcc3030, roughness: 0.4 })
);
garageDownBtn.position.set(0, -0.025, 0.006);
garageDownBtn.name = 'garageDown';
garageSwitchGroup.add(garageDownBtn);
const arrowDownMesh = new THREE.Mesh(
  new THREE.ShapeGeometry(arrowUp),
  new THREE.MeshBasicMaterial({ color: 0xffffff })
);
arrowDownMesh.rotation.z = Math.PI;
arrowDownMesh.position.set(0, -0.025, 0.011);
arrowDownMesh.name = 'garageDown';
garageSwitchGroup.add(arrowDownMesh);
garageSwitchGroup.position.set(2.10, 1.30, 0.95);
garageSwitchGroup.rotation.y = -Math.PI / 2;
scene.add(garageSwitchGroup);

// ── Saved lighting for toggle ────────────────────────────────────────────

const SAVED_LIGHT = {
  ambientIntensity: ambientLight.intensity,
  ambientColor: ambientLight.color.clone(),
  hemiIntensity: hemiLight.intensity,
  sunIntensity: sun.intensity,
  bgColor: null,
};

export function toggleRoomLights() {
  const on = !state.get('roomLightsOn');
  state.set('roomLightsOn', on);
  if (!SAVED_LIGHT.bgColor && scene.background && scene.background.isColor) {
    SAVED_LIGHT.bgColor = scene.background.clone();
  }
  if (on) {
    ambientLight.color.copy(SAVED_LIGHT.ambientColor);
    ambientLight.intensity = SAVED_LIGHT.ambientIntensity;
    hemiLight.intensity = SAVED_LIGHT.hemiIntensity;
    sun.intensity = SAVED_LIGHT.sunIntensity;
    if (SAVED_LIGHT.bgColor) scene.background.copy(SAVED_LIGHT.bgColor);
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
    ambientLight.color.set(0x050810);
    ambientLight.intensity = 0.15;
    hemiLight.intensity = 0;
    sun.intensity = 0;
    scene.background = new THREE.Color(0x000000);
    scene.traverse(c => {
      if (c.isLight && c !== ambientLight && c !== hemiLight && c !== sun
          && !screenGlowLights.includes(c)) {
        c.visible = false;
      }
    });
    switchToggle.position.y = -0.012;
    switchLedMat.color.set(0xff4040);
    screenGlowLights.forEach(pl => { pl.intensity = 0.15; pl.visible = true; });
    updateScreenGlowLights();
  }
}
window.toggleRoomLights = toggleRoomLights;

// ── Switch raycasting ────────────────────────────────────────────────────

const switchRaycaster = new THREE.Raycaster();
const switchMouse = new THREE.Vector2();
let _switchDownX = 0, _switchDownY = 0;
renderer.domElement.addEventListener('pointerdown', e => {
  _switchDownX = e.clientX; _switchDownY = e.clientY;
});
renderer.domElement.addEventListener('pointerup', e => {
  if (state.get('cameraMode') === 'top') return;
  if (Math.abs(e.clientX - _switchDownX) > 4 || Math.abs(e.clientY - _switchDownY) > 4) return;
  const rect = renderer.domElement.getBoundingClientRect();
  switchMouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  switchMouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  switchRaycaster.setFromCamera(switchMouse, camera);
  const hits = switchRaycaster.intersectObjects(switchGroup.children, true);
  if (hits.length > 0) { toggleRoomLights(); return; }
  const gHits = switchRaycaster.intersectObjects(garageSwitchGroup.children, true);
  if (gHits.length > 0) {
    const nm = gHits[0].object.name;
    if (nm === 'garageUp') openGarageDoor();
    else if (nm === 'garageDown') closeGarageDoor();
  }
});
renderer.domElement.addEventListener('pointermove', e => {
  if (state.get('cameraMode') === 'top') return;
  const rect = renderer.domElement.getBoundingClientRect();
  switchMouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  switchMouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  switchRaycaster.setFromCamera(switchMouse, camera);
  const hits = switchRaycaster.intersectObjects(switchGroup.children, true);
  const gHits = switchRaycaster.intersectObjects(garageSwitchGroup.children, true);
  renderer.domElement.style.cursor = (hits.length > 0 || gHits.length > 0) ? 'pointer' : '';
});

// ── Room model loading ───────────────────────────────────────────────────

function updateSwitchPositions() {
  const eastX = state.get('eastWallInnerX');
  if (!isNaN(eastX)) {
    switchGroup.position.x = eastX - 0.005;
    garageSwitchGroup.position.x = eastX - 0.005;
  }
}

export function loadRoom() {
  loadFBX('RoomModel.fbx').then(fbx => {
    fbx.scale.setScalar(0.01);
    fbx.traverse(child => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
    roomModel = fbx;

    const bb = new THREE.Box3().setFromObject(roomModel);
    const eastInnerX  = 1.600 + 0.51;
    const northInnerZ = -1.247 - 1.26;
    roomModel.position.set(
      (eastInnerX + ROOM_WALL_THICK) - bb.max.x,
      -bb.min.y,
      (northInnerZ - ROOM_WALL_THICK) - bb.min.z
    );
    scene.add(roomModel);

    // Compute static wall collision boxes
    roomModel.updateWorldMatrix(true, true);
    const rb = new THREE.Box3().setFromObject(roomModel);
    const WT = ROOM_WALL_THICK;
    setWallBoxes([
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
    ]);

    // Store inner wall positions
    state.update({
      eastWallInnerX:  rb.max.x - WT,
      northWallInnerZ: rb.min.z + WT,
      westWallInnerX:  rb.min.x + WT,
      southWallInnerZ: rb.max.z - WT,
      roomCeilingInnerY: rb.max.y - WT,
    });

    updateSwitchPositions();
    updateWallDimLines();

    // ── Find garage door beam position ─────────────────────────────────
    const northWallInnerZ = state.get('northWallInnerZ');
    const southWallInnerZ = state.get('southWallInnerZ');
    const westWallInnerX  = state.get('westWallInnerX');
    const roomCeilingInnerY = state.get('roomCeilingInnerY');
    const roomMidZ = (northWallInnerZ + southWallInnerZ) / 2;
    const gdRay = new THREE.Raycaster();

    gdRay.set(new THREE.Vector3(0, roomCeilingInnerY - 0.15, roomMidZ), new THREE.Vector3(-1, 0, 0));
    const gdHitsE = gdRay.intersectObject(roomModel, true);
    const beamEastX = gdHitsE.length > 0 ? gdHitsE[0].point.x : westWallInnerX;

    gdRay.set(new THREE.Vector3(rb.min.x - 1, roomCeilingInnerY - 0.15, roomMidZ), new THREE.Vector3(1, 0, 0));
    const gdHitsW = gdRay.intersectObject(roomModel, true);
    const beamWestX = gdHitsW.length > 0 ? gdHitsW[0].point.x : westWallInnerX;

    state.set('garageDoorEastX', beamEastX);
    const beamCenterX = (beamEastX + beamWestX) / 2;
    gdRay.set(new THREE.Vector3(beamCenterX, 0, roomMidZ), new THREE.Vector3(0, 1, 0));
    const gdHitsB = gdRay.intersectObject(roomModel, true);
    const beamBottomHit = gdHitsB.filter(h => h.point.y > roomCeilingInnerY * 0.5);
    const beamBottomY = beamBottomHit.length > 0 ? beamBottomHit[0].point.y : roomCeilingInnerY - 0.30;
    const beamHeight = roomCeilingInnerY - beamBottomY;
    const beamThick = beamEastX - beamWestX;

    // ── Create garage door mesh ──────────────────────────────────────
    const doorZSpan = southWallInnerZ - northWallInnerZ;
    const doorThick = Math.max(beamThick, 0.03);
    const doorGeo = new THREE.BoxGeometry(doorThick, 1, doorZSpan);
    doorGeo.translate(0, -0.5, 0);
    garageDoorMesh = new THREE.Mesh(doorGeo, new THREE.MeshStandardMaterial({
      color: 0xf0f0f0, roughness: 0.55, metalness: 0.15, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
    }));
    garageDoorMesh.position.set(beamCenterX + 0.01, roomCeilingInnerY, roomMidZ);
    garageDoorMesh.userData.beamHeight = beamHeight;
    scene.add(garageDoorMesh);

    // Panel lines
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

    // Handle
    const handleW = 0.15, handleH = 0.02, handleD = 0.025;
    const handleMat = new THREE.MeshStandardMaterial({ color: 0x404040, roughness: 0.3, metalness: 0.7 });
    const handleBar = new THREE.Mesh(new THREE.BoxGeometry(handleD, handleH, handleW), handleMat);
    handleBar.position.set(doorThick / 2 + handleD / 2, -0.98, 0);
    garageDoorMesh.add(handleBar);
    const bracketGeo = new THREE.BoxGeometry(handleD, 0.005, 0.012);
    const bracketL = new THREE.Mesh(bracketGeo, handleMat);
    bracketL.position.set(doorThick / 2 + handleD / 2, -0.97, -handleW / 2 + 0.01);
    garageDoorMesh.add(bracketL);
    const bracketR = new THREE.Mesh(bracketGeo, handleMat);
    bracketR.position.set(doorThick / 2 + handleD / 2, -0.97, handleW / 2 - 0.01);
    garageDoorMesh.add(bracketR);

    updateGarageDoorMesh();
  }).catch(err => console.error('Room model load error:', err));
}
