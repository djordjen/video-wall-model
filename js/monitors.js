import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { state } from './state.js';
import { monitorGroup, layoutGroup, matBezel, screenGlowLights } from './scene-setup.js';
import { oceanRTT, oceanHalfArcUniform, oceanBloomStrengthUniform, oceanBloomRadiusUniform, oceanExposureUniform, oceanSimpleUniform, oceanCamera, OCEAN_W, OCEAN_H } from './ocean.js';
import { rebuildDimLines, fmtCm } from './dimensions.js';
import { buildFrameDispatch } from './frames.js';

export let arcObjects = [];

function clearArc() {
  arcObjects.forEach(o => {
    if (o.isCSS2DObject && o.element) o.element.remove();
    layoutGroup.remove(o);
  });
  arcObjects = [];
}

function createMonitor(angle_rad, thetaStep_rad, angle_deg, uStart, uWidth, vStart, vHeight) {
  const mW = state.mW, mH = state.mH, D = state.D, BZ = state.BZ;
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
      uExposure: oceanExposureUniform,
      uSimple: oceanSimpleUniform
    },
    vertexShader: `varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform sampler2D map;
      uniform float uStart, uWidth, vStart, vHeight, halfArc, uBloomStrength, uBloomRadius, uExposure, uSimple;
      varying vec2 vUv;
      vec3 tap(vec2 uv) { return texture2D(map, uv).rgb; }
      vec3 linearToSRGB(vec3 c) {
        return mix(c * 12.92, 1.055 * pow(clamp(c, 0.0, 1.0), vec3(0.41667)) - 0.055,
                   step(vec3(0.0031308), c));
      }
      vec3 acesFilmic(vec3 c) {
        c *= uExposure / 0.6;
        vec3 a = vec3(0.59719*c.r+0.35458*c.g+0.04823*c.b, 0.07600*c.r+0.90834*c.g+0.01566*c.b, 0.02840*c.r+0.13383*c.g+0.83777*c.b);
        vec3 n = a*(a+0.0245786)-0.000090537, d = a*(0.983729*a+0.4329510)+0.238081; a = n/d;
        return clamp(vec3(1.60475*a.r-0.53108*a.g-0.07367*a.b, -0.10208*a.r+1.10813*a.g-0.00605*a.b, -0.00327*a.r-0.07276*a.g+1.07602*a.b), 0.0, 1.0);
      }
      void main() {
        if (uSimple > 0.5) {
          vec3 deepBlue = vec3(0.004, 0.035, 0.15);
          vec3 brightBlue = vec3(0.30, 0.55, 0.82);
          vec3 col = mix(deepBlue, brightBlue, vUv.y);
          gl_FragColor = vec4(col, 1.0);
          return;
        }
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

export function buildLayout() {
  const N = state.get('monitorCount');
  const R_front_m = state.radiusM, elev_m = state.elevationM;
  const mW = state.mW, mH = state.mH, D = state.D, W = state.W;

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
  const halfArc = totalArc / 2;

  const safeHalfArc = Math.min(halfArc, Math.PI / 3);
  oceanHalfArcUniform.value = safeHalfArc;
  const hHalfTan = Math.tan(safeHalfArc);
  const vHalfTan = hHalfTan / (OCEAN_W / OCEAN_H);
  oceanCamera.fov = Math.min(160, Math.max(10, THREE.MathUtils.radToDeg(2 * Math.atan(vHalfTan))));
  oceanCamera.updateProjectionMatrix();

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

  // Arc visualization lines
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

  // Update info panel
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
  const BZ = state.BZ;
  const screenArea = N * (mW - BZ * 2) * (mH - BZ * 2);
  document.getElementById('i-screen-area').textContent = screenArea.toFixed(2) + ' m²';
  document.getElementById('i-arc').classList.toggle('warn', over180);

  rebuildDimLines(N, R_front_m, elev_m, thetaStep, totalArc);
  buildFrameDispatch();
}

export function updateScreenGlowLights() {
  if (monitorGroup.children.length === 0) return;
  const D = state.D;
  const worldPos = new THREE.Vector3();
  const count = monitorGroup.children.length;
  const numLights = screenGlowLights.length;
  for (let i = 0; i < numLights; i++) {
    const idx = Math.min(Math.round(i * (count - 1) / (numLights - 1)), count - 1);
    const mon = monitorGroup.children[idx];
    if (!mon) continue;
    mon.getWorldPosition(worldPos);
    const fwd = new THREE.Vector3(0, 0, D / 2 + 0.25);
    fwd.applyQuaternion(mon.getWorldQuaternion(new THREE.Quaternion()));
    screenGlowLights[i].position.copy(worldPos).add(fwd);
  }
}
