import * as THREE from 'three';

function softDot(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const c = canvas.getContext('2d')!;
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.5, 'rgba(255,255,255,.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

interface Puff { position: THREE.Vector3; speed: THREE.Vector3; age: number; life: number; size: number; colour: THREE.Color; petal: boolean; spin: number; }
const MAX = 260;

/** Dust, petals, the timing ring, the trail, and weather. */
export class Effects {
  readonly group = new THREE.Group();
  private puffs: Puff[] = [];
  private dust: THREE.InstancedMesh;
  private petals: THREE.InstancedMesh;
  private target: THREE.Mesh;
  private closing: THREE.Mesh;
  private flash: THREE.Mesh;
  private flashAge = 9;
  private flashSize = 1;
  private trail: THREE.Mesh;
  private path: THREE.Vector3[] = [];
  private weather: THREE.Points;
  private kind: string | undefined;

  constructor() {
    const map = softDot();
    const quad = new THREE.PlaneGeometry(1, 1);
    this.dust = new THREE.InstancedMesh(quad, new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, opacity: 0.42 }), MAX);
    this.petals = new THREE.InstancedMesh(new THREE.CircleGeometry(0.5, 7).scale(1, 0.6, 1), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.7 }), MAX);
    for (const m of [this.dust, this.petals]) {
      m.frustumCulled = false;
      m.count = 0;
      m.setColorAt(0, new THREE.Color());
      this.group.add(m);
    }
    const ring = (inner: number, colour: number) => {
      const m = new THREE.Mesh(new THREE.RingGeometry(inner, 1, 72), new THREE.MeshBasicMaterial({ color: colour, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
      m.renderOrder = 10;
      m.visible = false;
      this.group.add(m);
      return m;
    };
    this.target = ring(0.86, 0xffffff);
    this.closing = ring(0.93, 0xffffff);
    this.flash = ring(0.82, 0xf2a516);

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(48 * 6), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(48 * 8), 4).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(Array.from({ length: 47 }, (_, i) => [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3]).flat());
    this.trail = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    this.trail.frustumCulled = false;
    this.group.add(this.trail);

    const w = new THREE.BufferGeometry();
    w.setAttribute('position', new THREE.BufferAttribute(new Float32Array(1500 * 3).map(() => Math.random()), 3));
    this.weather = new THREE.Points(w, new THREE.PointsMaterial({ map, transparent: true, depthWrite: false, sizeAttenuation: true }));
    this.weather.onBeforeRender = () => {};
    this.weather.frustumCulled = false;
    this.group.add(this.weather);
  }

  setWeather(kind: string | undefined, quality: number): void {
    this.kind = kind;
    const m = this.weather.material as THREE.PointsMaterial;
    this.weather.visible = !!kind;
    this.weather.geometry.setDrawRange(0, Math.round((kind === 'snow' ? 1500 : kind === 'sand' ? 420 : 130) * quality));
    m.size = kind === 'snow' ? 0.085 : kind === 'sand' ? 0.05 : 0.03;
    m.opacity = kind === 'snow' ? 0.95 : kind === 'sand' ? 0.5 : 0.75;
    m.color.set(kind === 'snow' ? 0xffffff : kind === 'sand' ? 0xf0cda2 : 0xffedb0);
  }

  burst(at: THREE.Vector3, count: number, colour: number, power: number, petal = false): void {
    const petals = [0xf2a516, 0xe06a1c, 0xffc94f, 0xb52a2a];
    for (let i = 0; i < count && this.puffs.length < MAX * 2; i++) {
      const a = Math.random() * 6.28;
      const out = Math.random() * power;
      this.puffs.push({
        position: at.clone(), speed: new THREE.Vector3(Math.cos(a) * out, (0.3 + Math.random()) * power * (petal ? 1.3 : 0.6), Math.sin(a) * out),
        age: 0, life: petal ? 1.3 + Math.random() * 1.3 : 0.5 + Math.random() * 0.7, size: petal ? 0.05 + Math.random() * 0.035 : 0.16 + Math.random() * 0.3,
        colour: new THREE.Color(petal ? petals[i % 4] : colour), petal, spin: Math.random() * 9,
      });
    }
  }

  shock(at: THREE.Vector3, size: number, colour: number): void {
    this.flash.position.copy(at);
    (this.flash.material as THREE.MeshBasicMaterial).color.set(colour);
    this.flashAge = 0;
    this.flashSize = size;
  }

  /** untilIdeal is null when no ring should show. */
  ring(at: THREE.Vector3, untilIdeal: number | null, camera: THREE.Camera): void {
    this.target.visible = untilIdeal !== null;
    this.closing.visible = untilIdeal !== null && untilIdeal > 0;
    if (untilIdeal === null) return;
    const now = Math.abs(untilIdeal) < 0.05;
    for (const m of [this.target, this.closing]) {
      m.position.copy(at);
      m.quaternion.copy(camera.quaternion);
      (m.material as THREE.MeshBasicMaterial).color.set(now ? 0xffb31a : 0xffffff);
    }
    this.target.scale.setScalar(now ? 0.34 : 0.28);
    this.closing.scale.setScalar(0.28 + Math.max(0, untilIdeal) * 1.45);
    (this.closing.material as THREE.MeshBasicMaterial).opacity = Math.min(1, Math.max(0.2, 1.25 - untilIdeal));
  }

  addTrail(p: THREE.Vector3 | null): void {
    if (!p) this.path.length = 0;
    else {
      this.path.push(p.clone());
      if (this.path.length > 48) this.path.shift();
    }
  }

  fadeTrail(): void {
    this.path.splice(0, 3);
  }

  update(dt: number, camera: THREE.Camera, gold: boolean): void {
    const m = new THREE.Matrix4();
    let [d, p] = [0, 0];
    for (const f of this.puffs) {
      f.age += dt;
      f.speed.y -= (f.petal ? 2.6 : 1.1) * dt;
      f.speed.multiplyScalar(Math.exp(-dt * (f.petal ? 1.1 : 2.6)));
      f.position.addScaledVector(f.speed, dt);
      if (f.position.y < 0.03) f.position.y = 0.03;
      const k = f.age / f.life;
      if (k >= 1) continue;
      if (f.petal && p < MAX) {
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(f.spin + f.age * 6, f.spin * 2 + f.age * 4, f.age * 3));
        this.petals.setMatrixAt(p, m.compose(f.position, q, new THREE.Vector3().setScalar(f.size * Math.min(1, (1 - k) * 4))));
        this.petals.setColorAt(p++, f.colour);
      } else if (!f.petal && d < MAX) {
        this.dust.setMatrixAt(d, m.compose(f.position, camera.quaternion, new THREE.Vector3().setScalar(f.size * (0.5 + k * 1.6) * Math.min(1, (1 - k) * 2.5))));
        this.dust.setColorAt(d++, f.colour);
      }
    }
    this.puffs = this.puffs.filter((f) => f.age < f.life);
    this.dust.count = d;
    this.petals.count = p;
    for (const mesh of [this.dust, this.petals]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }

    this.flashAge += dt;
    const k = this.flashAge / 0.45;
    this.flash.visible = k < 1;
    if (k < 1) {
      this.flash.quaternion.copy(camera.quaternion);
      this.flash.scale.setScalar(this.flashSize * (1 - (1 - k) ** 3) + 0.05);
      (this.flash.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.85;
    }

    this.trail.visible = this.path.length > 2;
    if (this.trail.visible) {
      const position = this.trail.geometry.getAttribute('position');
      const colour = this.trail.geometry.getAttribute('color');
      const c = new THREE.Color(gold ? 0xffb031 : 0xffffff);
      this.path.forEach((a, i) => {
        const b = this.path[Math.min(i + 1, this.path.length - 1)];
        const before = this.path[Math.max(0, i - 1)];
        const t = i / this.path.length;
        const side = b.clone().sub(before).cross(camera.position.clone().sub(a)).normalize().multiplyScalar(0.075 * t);
        position.setXYZ(i * 2, a.x + side.x, a.y + side.y, a.z + side.z);
        position.setXYZ(i * 2 + 1, a.x - side.x, a.y - side.y, a.z - side.z);
        for (const j of [0, 1]) colour.setXYZW(i * 2 + j, c.r, c.g, c.b, t * t * 0.7);
      });
      position.needsUpdate = colour.needsUpdate = true;
      this.trail.geometry.setDrawRange(0, (this.path.length - 1) * 6);
    }

    if (this.kind) {
      // Drops live in a box that moves with the camera and wraps around.
      const a = this.weather.geometry.getAttribute('position') as THREE.BufferAttribute;
      const box = this.weather.userData.box ?? (this.weather.userData.box = Float32Array.from(a.array));
      const [fx, fy, fz] = this.kind === 'snow' ? [0.05, -0.09, 0.012] : this.kind === 'sand' ? [0.42, -0.012, 0.05] : [0.008, 0.004, 0.006];
      const n = this.weather.geometry.drawRange.count;
      const wrap = (v: number) => v - Math.floor(v);
      const c = camera.position;
      for (let i = 0; i < n; i++) {
        const j = i * 3;
        const s = 0.7 + (i % 7) * 0.09;
        box[j] = wrap(box[j] + fx * s * dt);
        box[j + 1] = wrap(box[j + 1] + fy * s * dt);
        box[j + 2] = wrap(box[j + 2] + fz * s * dt);
        a.setXYZ(i, c.x + (wrap(box[j] - c.x / 26) - 0.5) * 26, wrap(box[j + 1]) * 11, c.z + (wrap(box[j + 2] - c.z / 26) - 0.5) * 26);
      }
      a.needsUpdate = true;
    }
  }

  reset(): void {
    this.puffs = [];
    this.path = [];
    this.flashAge = 9;
  }
}
