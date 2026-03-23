import * as THREE from 'three';
import { Water } from 'three/addons/objects/Water.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { renderer } from './scene-setup.js';
import { state } from './state.js';

export const OCEAN_W = 2048, OCEAN_H = 512;
export const oceanRTT = new THREE.WebGLRenderTarget(OCEAN_W, OCEAN_H, {
  type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter
});

export const oceanScene = new THREE.Scene();
export const oceanCamera = new THREE.PerspectiveCamera(55, OCEAN_W / OCEAN_H, 1, 20000);
oceanCamera.position.set(30, 30, 100);
const oceanSunVec = new THREE.Vector3();

export const oceanWater = new Water(new THREE.PlaneGeometry(10000, 10000), {
  textureWidth: 512, textureHeight: 512,
  waterNormals: new THREE.TextureLoader().load('waternormals.jpg',
    tex => { tex.wrapS = tex.wrapT = THREE.RepeatWrapping; }),
  sunDirection: new THREE.Vector3(),
  sunColor: 0xffffff, waterColor: 0x001e0f, distortionScale: 3.7, fog: false
});
oceanWater.rotation.x = -Math.PI / 2;
oceanScene.add(oceanWater);

// Restore oceanRTT after Water's internal mirror render resets it to null
{
  const _orig = oceanWater.onBeforeRender.bind(oceanWater);
  oceanWater.onBeforeRender = function (r, s, c, geometry, material, group) {
    _orig(r, s, c, geometry, material, group);
    if (r.getRenderTarget() === null && s === oceanScene)
      r.setRenderTarget(oceanRTT);
  };
}

export const oceanSky = new Sky();
oceanSky.scale.setScalar(10000);
oceanScene.add(oceanSky);

export const oceanSkyUniforms = oceanSky.material.uniforms;
oceanSkyUniforms['turbidity'].value = 10;
oceanSkyUniforms['rayleigh'].value = 2;
oceanSkyUniforms['mieCoefficient'].value = 0.005;
oceanSkyUniforms['mieDirectionalG'].value = 0.8;
if (oceanSkyUniforms['cloudCoverage'])  oceanSkyUniforms['cloudCoverage'].value = 0.40;
if (oceanSkyUniforms['cloudDensity'])   oceanSkyUniforms['cloudDensity'].value = 0.90;
if (oceanSkyUniforms['cloudElevation']) oceanSkyUniforms['cloudElevation'].value = 0.70;

export const oceanExposureUniform = { value: state.get('exposure') };
export const oceanBloomStrengthUniform = { value: 0.0 };
export const oceanBloomRadiusUniform = { value: 1.0 };
export const oceanHalfArcUniform = { value: Math.PI / 3 };
export const oceanSimpleUniform = { value: 0.0 };

const oceanPMREM = new THREE.PMREMGenerator(renderer);
const oceanPMREMScene = new THREE.Scene();
let oceanEnvMap;

export function updateOceanSun() {
  const phi = THREE.MathUtils.degToRad(90 - state.get('sunElevation'));
  const theta = THREE.MathUtils.degToRad(state.get('sunAzimuth'));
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

// React to environment state changes
state.addEventListener('change:sunElevation', updateOceanSun);
state.addEventListener('change:sunAzimuth', updateOceanSun);
state.addEventListener('change:exposure', () => {
  oceanExposureUniform.value = state.get('exposure');
});
state.addEventListener('change:distortion', () => {
  oceanWater.material.uniforms['distortionScale'].value = state.get('distortion');
});
state.addEventListener('change:waveSize', () => {
  oceanWater.material.uniforms['size'].value = state.get('waveSize');
});
state.addEventListener('change:bloomStrength', () => {
  oceanBloomStrengthUniform.value = state.get('bloomStrength');
});
state.addEventListener('change:bloomRadius', () => {
  oceanBloomRadiusUniform.value = 1.0 + state.get('bloomRadius') * 4.0;
});
state.addEventListener('change:simpleDisplay', () => {
  oceanSimpleUniform.value = state.get('simpleDisplay') ? 1.0 : 0.0;
});
state.addEventListener('change:cloudCoverage', () => {
  if (oceanSkyUniforms['cloudCoverage']) oceanSkyUniforms['cloudCoverage'].value = state.get('cloudCoverage');
});
state.addEventListener('change:cloudDensity', () => {
  if (oceanSkyUniforms['cloudDensity']) oceanSkyUniforms['cloudDensity'].value = state.get('cloudDensity');
});
state.addEventListener('change:cloudElevation', () => {
  if (oceanSkyUniforms['cloudElevation']) oceanSkyUniforms['cloudElevation'].value = state.get('cloudElevation');
});
