import * as THREE from 'three';
import { getSurface, noiseTexture } from './materials';
import { fbm, mix, ridged, smooth } from './noise';

/** The middle of the playing field. The land is flat around it. */
export const CENTRE = { x: 16, z: 0 };

export interface Peak { angle: number; distance: number; height: number; radius: number; }

export interface Land {
  ground: string; // painted surface near the player
  scale: number; // metres covered by one repeat of it
  flat: number; // radius of flat land
  hills: { from: number; to: number; height: number; size: number };
  mountains: { from: number; to: number; height: number; size: number };
  peaks: Peak[]; // angle in degrees, 0 is straight down the field, negative is to the left
  cliffs?: boolean;
  lake?: boolean;
  colours: { hill: number; hillDark: number; rock: number; rockDark: number };
  snowLine: number;
  snowEverywhere?: boolean;
  seed: number;
}

export function heightAt(land: Land, x: number, z: number): number {
  const dx = x - CENTRE.x;
  const dz = z - CENTRE.z;
  const d = Math.hypot(dx, dz);
  const s = land.seed;
  let h = (fbm(x * 0.05, z * 0.05, 3, s) - 0.5) * 1.6 * smooth(land.flat * 0.75, land.flat * 1.4, d);
  const hills = smooth(land.hills.from, land.hills.to, d);
  if (hills > 0) {
    const soft = fbm(x / land.hills.size, z / land.hills.size, 5, s + 10);
    if (land.cliffs) {
      // Eroded towers: steep walls with flat tops and deep gullies.
      const wall = fbm(x / 70, z / 70, 5, s + 20) + ridged(x / 28, z / 28, 3, s + 25) * 0.16;
      h += (smooth(0.46, 0.56, wall) * 0.62 + smooth(0.56, 0.7, wall) * 0.38) * land.hills.height * hills + soft * 14 * hills;
    } else h += (soft * 0.75 + ridged(x / (land.hills.size * 1.3), z / (land.hills.size * 1.3), 4, s + 30) * 0.4) * land.hills.height * hills;
  }
  const rise = smooth(land.mountains.from, land.mountains.to, d);
  if (rise > 0) {
    const size = land.mountains.size;
    const crest = ridged(x / size, z / size, 7, s + 50);
    h += crest * land.mountains.height * rise;
    for (const p of land.peaks) {
      const a = (p.angle * Math.PI) / 180;
      const px = CENTRE.x + Math.cos(a) * p.distance;
      const pz = CENTRE.z + Math.sin(a) * p.distance;
      const warp = 1 + (0.45 - ridged(x / 150, z / 150, 5, s + 70)) * 0.95;
      const e = (Math.hypot(x - px, z - pz) / p.radius) * warp;
      if (e < 1) h = Math.max(h, p.height * (1 - e) ** 1.2 * (0.68 + crest * 0.62));
    }
  }
  if (land.lake) {
    // A basin on the left of the field.
    const shore = Math.min(smooth(-13, -24, z + Math.sin(x * 0.07) * 3), smooth(-215, -165, z), smooth(-140, -105, x), smooth(300, 235, x));
    h = mix(h, -5, shore);
  }
  return h;
}

/** One large mesh: tiny triangles near the player and big ones far away. */
export function buildLand(land: Land, detail: number): THREE.Mesh {
  const rings = Math.round(230 * detail);
  const spokes = Math.round(620 * detail);
  const near = 30;
  const far = 1500;
  const count = (rings + 1) * (spokes + 1);
  const position = new Float32Array(count * 3);
  for (let r = 0, i = 0; r <= rings; r++) {
    const t = r / rings;
    const radius = t < 0.12 ? (t / 0.12) * near : near * (far / near) ** ((t - 0.12) / 0.88);
    for (let s = 0; s <= spokes; s++, i++) {
      const a = (s / spokes) * Math.PI * 2;
      const x = CENTRE.x + Math.cos(a) * radius;
      const z = CENTRE.z + Math.sin(a) * radius;
      position.set([x, heightAt(land, x, z), z], i * 3);
    }
  }
  const index: number[] = [];
  for (let r = 0; r < rings; r++) for (let s = 0; s < spokes; s++) {
    const a = r * (spokes + 1) + s;
    const b = a + spokes + 1;
    index.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, landMaterial(land));
  mesh.receiveShadow = true;
  return mesh;
}

/** Chooses grass, rock, forest or snow for every pixel from the slope and height. */
function landMaterial(land: Land): THREE.MeshStandardMaterial {
  const surface = getSurface(land.ground);
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95 });
  const uniforms = {
    tGround: { value: surface.map }, tGroundN: { value: surface.normalMap }, tNoise: { value: noiseTexture() },
    uScale: { value: 1 / land.scale }, uHill: { value: new THREE.Color(land.colours.hill) }, uHillDark: { value: new THREE.Color(land.colours.hillDark) },
    uRock: { value: new THREE.Color(land.colours.rock) }, uRockDark: { value: new THREE.Color(land.colours.rockDark) },
    uSnow: { value: land.snowLine }, uFlat: { value: land.flat }, uCentre: { value: new THREE.Vector2(CENTRE.x, CENTRE.z) },
  };
  m.defines = { ...m.defines, ...(land.cliffs ? { CLIFFS: '' } : {}), ...(land.snowEverywhere ? { SNOWY: '' } : {}) };
  m.customProgramCacheKey = () => `land-${!!land.cliffs}-${!!land.snowEverywhere}`;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLand;\nvarying vec3 vLandN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLand = position;\nvLandN = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vLand; varying vec3 vLandN;
        uniform sampler2D tGround, tGroundN, tNoise;
        uniform float uScale, uSnow, uFlat; uniform vec2 uCentre;
        uniform vec3 uHill, uHillDark, uRock, uRockDark;
        float gRough; float gBump; vec3 gGroundN; float gNear;
        vec3 bumped(vec3 pos, vec3 n, float h, float face) {
          vec3 sx = dFdx(pos), sy = dFdy(pos);
          vec3 r1 = cross(sy, n), r2 = cross(n, sx);
          float det = dot(sx, r1) * face;
          vec3 grad = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
          return normalize(abs(det) * n - grad);
        }`)
      .replace('#include <map_fragment>', `
        float dist = length(vLand.xz - uCentre);
        vec3 ln = normalize(vLandN);
        vec4 big = texture2D(tNoise, vLand.xz * 0.0016);
        vec4 mid = texture2D(tNoise, vLand.xz * 0.011 + 0.3);
        vec4 fine = texture2D(tNoise, vLand.xz * 0.07);
        vec4 side = texture2D(tNoise, vec2(vLand.x * 0.7 + vLand.z * 0.7, vLand.y * 0.8) * 0.02);
        vec4 sideFine = texture2D(tNoise, vec2(vLand.x * 0.7 - vLand.z * 0.7, vLand.y) * 0.09);
        gNear = 1.0 - smoothstep(uFlat * 0.85, uFlat * 2.4, dist);
        // Two sizes of the same texture hide the repeat.
        vec3 ground = mix(texture2D(tGround, vLand.xz * uScale).rgb, texture2D(tGround, vLand.zx * uScale * 0.37 + 0.2).rgb, 0.42);
        gGroundN = texture2D(tGroundN, vLand.xz * uScale).xyz * 2.0 - 1.0;
        ground *= 0.72 + mid.r * 0.62;
        vec3 hill = mix(uHillDark, uHill, smoothstep(0.32, 0.68, mid.g * 0.6 + fine.r * 0.4)) * (0.6 + fine.b * 0.55 + fine.a * 0.2);
        vec3 land = mix(hill, ground, gNear);
        float slope = 1.0 - ln.y;
        #ifdef CLIFFS
          float bed = vLand.y * 0.16 + side.r * 0.7 + big.g * 1.6;
          vec3 strata = mix(uRock, uRockDark, smoothstep(0.35, 0.65, texture2D(tNoise, vec2(0.13, bed * 0.085)).a));
          strata = mix(strata, vec3(0.86, 0.72, 0.56), smoothstep(0.62, 0.8, texture2D(tNoise, vec2(0.71, bed * 0.06)).a) * 0.7);
          vec3 rock = strata * (0.55 + side.b * 0.45 + sideFine.r * 0.4);
        #else
          vec3 rock = mix(uRockDark, uRock, side.r * 0.75 + sideFine.r * 0.35) * (0.62 + side.b * 0.7);
        #endif
        float bare = smoothstep(0.24, 0.42, slope + (mid.r - 0.5) * 0.18 + max(0.0, vLand.y - uSnow * 0.55) * 0.0022) * (1.0 - gNear);
        land = mix(land, rock, bare);
        float line = vLand.y - uSnow + (mid.r - 0.5) * 90.0 + (fine.g - 0.5) * 34.0;
        float cover = smoothstep(-14.0, 26.0, line) * smoothstep(0.66, 0.42, slope + (side.g - 0.5) * 0.42 + (sideFine.g - 0.5) * 0.22);
        #ifdef SNOWY
          cover = max(cover, smoothstep(0.42, 0.28, slope + (fine.g - 0.5) * 0.3) * (1.0 - gNear));
        #endif
        vec3 snow = vec3(0.89, 0.925, 0.97) * (0.93 + fine.r * 0.1);
        land = mix(land, snow, cover);
        gBump = mix(side.b * 5.0 + sideFine.r * 1.5 + mid.r * 2.5, side.g * 2.4 + fine.g * 0.8, cover) * (1.0 - gNear) * smoothstep(60.0, 260.0, dist)
              + (fine.r * 1.2 + mid.g * 2.0) * (1.0 - gNear) * 0.5;
        gRough = mix(0.97, 0.62, cover);
        diffuseColor.rgb = land;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', `
        vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
        normal = bumped(-vViewPosition, normal, gBump, faceDirection);
        vec3 gn = normalize((viewMatrix * vec4(gGroundN.x, gGroundN.z * 1.3, gGroundN.y, 0.0)).xyz);
        normal = normalize(mix(normal, normalize(normal - up + gn), gNear * 0.85));`);
  };
  return m;
}

export interface SkyLook { zenith: number; horizon: number; sun: number; sunDirection: THREE.Vector3; cloud: number; cloudCover: number; glow: number; }

/** Sky dome with a soft sun and drifting clouds. */
export function buildSky(look: SkyLook): THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uZenith: { value: new THREE.Color(look.zenith) }, uHorizon: { value: new THREE.Color(look.horizon) }, uSun: { value: new THREE.Color(look.sun) },
      uCloud: { value: new THREE.Color(look.cloud) }, uDir: { value: look.sunDirection.clone().normalize() }, uCover: { value: look.cloudCover },
      uGlow: { value: look.glow }, uTime: { value: 0 }, tNoise: { value: noiseTexture() },
    },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w * 0.99999; }',
    fragmentShader: `
      varying vec3 vDir; uniform vec3 uZenith, uHorizon, uSun, uCloud, uDir; uniform float uCover, uTime, uGlow; uniform sampler2D tNoise;
      float cloudAt(vec2 p) {
        return texture2D(tNoise, p * 0.055 + uTime * 0.0004).r * 0.62 + texture2D(tNoise, p * 0.17 - uTime * 0.0003).g * 0.27 + texture2D(tNoise, p * 0.55).r * 0.11;
      }
      void main() {
        vec3 d = normalize(vDir);
        float h = max(d.y, 0.0);
        float s = max(dot(d, uDir), 0.0);
        vec3 c = mix(uHorizon, uZenith, pow(smoothstep(-0.02, 0.5, h), 0.6));
        c += uSun * (pow(s, 7.0) * 0.14 + pow(s, 60.0) * 0.32) * uGlow;
        c += uSun * smoothstep(0.9993, 0.99975, s) * 9.0;
        vec2 p = d.xz / (h + 0.13) * 2.3;
        float a = cloudAt(p);
        float lit = clamp((a - cloudAt(p + uDir.xz * 0.38)) * 5.0 + 0.62, 0.0, 1.0);
        float body = smoothstep(1.0 - uCover, 1.0 - uCover + 0.16, a) * smoothstep(0.03, 0.2, h);
        vec3 cloud = mix(uCloud * mix(vec3(0.6), uZenith + 0.3, 0.4), uCloud * 1.12 + uSun * pow(s, 9.0) * 0.4, lit);
        c = mix(c, cloud, body * 0.92);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1800, 48, 32), material);
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  return sky;
}

/** Lake with small moving waves and a soft mirror of the sky and sun. */
export function buildLake(reflection: THREE.Texture): THREE.Mesh {
  const material = new THREE.MeshStandardMaterial({ color: 0x1d5263, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.93, envMap: reflection, envMapIntensity: 0.62 });
  const time = { value: 0 };
  material.userData.time = time;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.uniforms.tNoise = { value: noiseTexture() };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform float uTime; uniform sampler2D tNoise;')
      .replace('#include <normal_fragment_maps>', `
        vec2 a = texture2D(tNoise, vW.xz * 0.035 + uTime * 0.006).rg + texture2D(tNoise, vW.zx * 0.11 - uTime * 0.011).rg - 1.0;
        float calm = clamp(26.0 / length(vViewPosition), 0.12, 1.0);
        normal = normalize((viewMatrix * vec4(a.x * 0.34 * calm, 1.0, a.y * 0.34 * calm, 0.0)).xyz);`);
  };
  const lake = new THREE.Mesh(new THREE.PlaneGeometry(520, 230).rotateX(-Math.PI / 2), material);
  lake.position.set(80, -0.55, -118);
  return lake;
}
