import * as THREE from 'three';
import { OBB } from 'three/addons/math/OBB.js';
import { state } from './state.js';
import { scene, consoleGroup, monitorGroup } from './scene-setup.js';

let collisionHelpers = [];
export let wallBoxes = []; // Box3 volumes for room walls + ceiling

export function setWallBoxes(boxes) {
  wallBoxes = boxes;
}

/**
 * Creates an OBB-aligned wireframe helper (a rotated box) instead of an AABB.
 * This ensures the red collision box matches the actual monitor orientation.
 */
function createOBBHelper(obb, color = 0xff2020) {
  const geo = new THREE.BoxGeometry(
    obb.halfSize.x * 2,
    obb.halfSize.y * 2,
    obb.halfSize.z * 2
  );
  const mat = new THREE.MeshBasicMaterial({
    color, wireframe: true, depthTest: false, toneMapped: false
  });
  const helper = new THREE.Mesh(geo, mat);
  helper.position.copy(obb.center);
  // Apply OBB rotation: columns of obb.rotation are the local axes
  const m = new THREE.Matrix4();
  m.makeBasis(
    new THREE.Vector3().setFromMatrix3Column(obb.rotation, 0),
    new THREE.Vector3().setFromMatrix3Column(obb.rotation, 1),
    new THREE.Vector3().setFromMatrix3Column(obb.rotation, 2)
  );
  helper.quaternion.setFromRotationMatrix(m);
  helper.renderOrder = 999;
  return helper;
}

export function checkCollisions() {
  collisionHelpers.forEach(h => {
    h.geometry?.dispose();
    h.material?.dispose();
    scene.remove(h);
  });
  collisionHelpers = [];

  if (!state.get('collisionEnabled')) {
    document.getElementById('collision-warn').classList.remove('show');
    return;
  }
  if (consoleGroup.children.length === 0 && monitorGroup.children.length === 0) return;

  // Force full scene matrix update from root down, so all world matrices are current
  scene.updateMatrixWorld(true);

  const monOBBs = monitorGroup.children.map(mon => {
    const body = mon.children.find(c => c.isMesh) || mon;
    if (!body.geometry.boundingBox) body.geometry.computeBoundingBox();
    const obb = new OBB().fromBox3(body.geometry.boundingBox);
    obb.applyMatrix4(body.matrixWorld);
    return { obb, mon };
  });
  let hasCollision = false;
  const hitMonitors = new Set();

  // Console vs monitor collision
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
          break;
        }
      }
    });
  }

  // OBB-aligned helpers for all colliding monitors (rotated to match monitor orientation)
  hitMonitors.forEach(mon => {
    const body = mon.children.find(c => c.isMesh) || mon;
    if (!body.geometry.boundingBox) body.geometry.computeBoundingBox();
    const obb = new OBB().fromBox3(body.geometry.boundingBox);
    obb.applyMatrix4(body.matrixWorld);
    const h = createOBBHelper(obb);
    scene.add(h); collisionHelpers.push(h);
  });
  document.getElementById('collision-warn').classList.toggle('show', hasCollision);
}
