import * as THREE from 'three';
import type { Ground } from '../game/grounds';
import { Match } from '../game/match';
import { DANDI } from '../game/physics';
import type { Hud } from '../ui/hud';
import { Builder } from './builder';
import { Effects } from './effects';
import { buildLake, buildLand, buildSky } from './landscape';
import { material, plain, setAnisotropy } from './materials';
import { clamp, mix, random } from './noise';
import { fielding, mixPose, Person, pose, standing, villager, type Pose } from './people';
import { PLACES3D } from './places';
import { Finish } from './post';

/** Metres for one physics pixel: one dandi is 67 cm. */
const S = 1 / 90;
const V = THREE.Vector3;

/** The batter stands beside the hole and faces the camera side. World position to his own space. */
const STAND = -0.85;
const own = (x: number, y: number, z: number): [number, number, number] => [z - STAND, y, -x];

interface Stance { body: Pose; grip: THREE.Vector3; bat: THREE.Vector3; }
function stance(hipY: number, back: number, lean: number, twist: number, grip: [number, number, number], bat: [number, number, number], look: [number, number, number], step = 0): Stance {
  return {
    body: pose([back, hipY, step * -0.1], [lean, 1, 0], twist, [0, 0, 0], [0, 0, 0], [0.02, 0, -0.27 - step * 0.12], [-0.02, 0, 0.27], own(...look)),
    grip: new V(...own(...grip)), bat: new V(...own(bat[0], bat[1], bat[2] + STAND)).normalize(),
  };
}
const STANCES = {
  address: stance(0.74, -0.14, 0.62, 0, [-0.05, 0.55, -0.45], [0.05, -0.5, 0.45], [0, 0, 0.1]),
  flick: stance(0.82, -0.1, 0.42, 0, [-0.05, 0.78, -0.42], [0.05, 0.5, 0.85], [0, 1.4, 0]),
  ready: stance(0.86, -0.06, 0.16, -0.8, [-0.3, 1.27, -0.6], [-0.5, 0.85, -0.2], [0, 1.9, 0.1]),
  contact: stance(0.85, -0.04, 0.24, 0.15, [0.03, 1, -0.5], [0.05, 0.02, 1], [0.3, 1.1, 0.2], 0.6),
  follow: stance(0.88, -0.02, 0.06, 0.95, [0.42, 1.36, -0.56], [0.45, 0.6, -0.65], [9, 3, 0], 1),
  cheer: stance(0.9, 0, 0, 0.3, [0.2, 1.88, -0.8], [0.12, 1, 0.05], [6, 2.4, 1]),
  // On the menu he stands relaxed, with the stick over his shoulder.
  hero: stance(0.9, 0, 0.02, -0.12, [-0.2, 1.17, -0.63], [-0.1, 0.62, -0.72], [1.4, 1.5, 5]),
  slump: stance(0.86, -0.05, 0.34, 0, [0.08, 0.78, -0.5], [0.12, -0.9, 0.3], [0.2, 0, 0.5]),
};
const copyStance = (s: Stance): Stance => ({ body: pose([0, 0, 0], [0, 1, 0], 0, [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]), grip: s.grip.clone(), bat: s.bat.clone() });
function mixStance(out: Stance, a: Stance, b: Stance, t: number): void {
  mixPose(out.body, a.body, b.body, t);
  out.grip.lerpVectors(a.grip, b.grip, t);
  out.bat.lerpVectors(a.bat, b.bat, t).normalize();
}

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

interface Watcher { person: Person; phase: number; pose: Pose; seen: boolean; }

export class Game3D {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(45, 1, 0.08, 4000);
  private sun = new THREE.DirectionalLight(0xffffff, 3);
  private match: Match;
  private effects = new Effects();
  private place = new THREE.Group();
  private sky?: ReturnType<typeof buildSky>;
  private lake?: THREE.Mesh;
  private environment?: THREE.WebGLRenderTarget;
  private built?: Ground;
  private wind = { value: 0 };
  private batter: Person;
  private bat: THREE.Object3D;
  private biyo: THREE.Object3D;
  private now: Stance = copyStance(STANCES.hero);
  private moves: { from: Stance; to: Stance; time: number; length: number }[] = [];
  private fielders: { person: Person; turn: number; pose: Pose }[] = [];
  private lines = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.95 });
  private crowd: Watcher[] = [];
  private flags: THREE.Object3D[] = [];
  private flyers: THREE.Object3D[] = [];
  private flyer?: string;
  private joy = 0;
  private shake = 0;
  private zoom = 1;
  private eye = new V(3, 1.7, 5);
  private look = new V(0, 1, 0);
  private time = 0;
  private last = 0;
  private request = 0;
  private loads = 0;
  private busy = false; // the match waits while a ground is being built
  /** Resolves when the first ground is ready, or fails if 3D does not work here. */
  readonly ready: Promise<void>;
  private slowFrames = 0;
  private frames = 0;
  private density: number;
  private limit = 2; // highest sharpness allowed right now
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private readonly phone = matchMedia('(pointer: coarse)').matches;
  private quality = 1;
  private finish: Finish;

  constructor(parent: HTMLElement, private hud: Hud) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.density = 1;
    this.finish = new Finish(this.renderer, this.phone ? 2 : 4);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    setAnisotropy(Math.min(16, this.renderer.capabilities.getMaxAnisotropy()));
    parent.append(this.renderer.domElement);

    this.match = new Match(hud, {
      onTurn: () => {
        this.effects.reset();
        this.play(STANCES.address, 0.5);
      },
      onFlick: () => {
        this.moves = [];
        this.play(STANCES.flick, 0.09);
        this.play(STANCES.ready, 0.4);
        this.effects.burst(new V(0, 0.04, 0), 10, this.dustColour, 1.1);
      },
      onSwing: (height) => {
        const contact = copyStance(STANCES.contact);
        mixStance(contact, STANCES.contact, STANCES.contact, 0);
        contact.grip.y = clamp(height * S, 0.45, 1.7);
        this.moves = [];
        this.play(contact, 0.06);
        this.play(STANCES.follow, 0.24);
      },
      onHit: (hit) => {
        const perfect = hit.grade === 'perfect';
        const at = this.biyo.position.clone();
        this.effects.shock(at, perfect ? 1.5 : 0.7, perfect ? 0xffb031 : 0xffffff);
        this.effects.burst(at, perfect ? 10 : 5, 0xe8d6b0, 1.4);
        if (perfect) this.effects.burst(at, 46, 0, 3.4, true);
        if (hit.grade !== 'poor') this.joy = perfect ? 1.6 : 0.8;
        if (!this.calm) this.shake = perfect ? 0.05 : 0.02;
      },
      onBounce: (first) => this.effects.burst(new V(this.match.biyo.x * S, 0.05, 0), first ? 26 : 9, this.dustColour, first ? 1.7 : 0.9),
      onResult: (kind, points) => {
        const good = kind === 'landed' && points >= 28;
        if (good) {
          this.joy = 1.8;
          this.effects.burst(new V(this.match.biyo.x * S, 0.4, 0), 60, 0, 3.4, true);
        }
        this.play(kind === 'landed' ? (good ? STANCES.cheer : STANCES.ready) : STANCES.slump, 0.5);
      },
      onOver: (won) => {
        this.moves = [];
        this.play(won ? STANCES.cheer : STANCES.slump, 0.6);
        if (won) {
          this.joy = 3;
          this.effects.burst(new V(0, 1.6, -0.5), 90, 0, 4, true);
        }
      },
    }, this.calm);

    this.sun.castShadow = true;
    this.sun.shadow.radius = 2.2;
    this.sun.shadow.normalBias = 0.035;
    this.sun.shadow.bias = -0.0002;
    this.scene.add(this.sun, this.sun.target, this.effects.group);

    this.batter = new Person({ skin: 0xa86f4a, shirt: 0xe6e1d6, vest: 0x1c2f50, trousers: 0xdcd7ca, topi: 0x9c2626 }, 1);
    mixStance(this.now, STANCES.hero, STANCES.hero, 0);
    this.batter.mesh.position.set(0, 0, STAND);
    this.batter.mesh.rotation.y = -Math.PI / 2;
    this.scene.add(this.batter.mesh);

    const wood = material('wood', 0xd9b48c);
    this.bat = new Builder().round(wood, 0.017, 0.027, 0.8, 0, -0.08, 0, 0.7, 14).ball(wood, 0.027, 0, 0.72, 0).ball(wood, 0.017, 0, -0.08, 0).build();
    this.batter.mesh.add(this.bat);
    // The biyo: a short stick with pointed ends.
    this.biyo = new Builder().round(material('wood', 0xffd9a0), 0.026, 0.026, 0.17, 0, -0.085, 0, 0.5, 14)
      .round(plain(0xe8c890, 0.7), 0.026, 0.005, 0.055, 0, 0.085, 0, 0, 14).add(plain(0xe8c890, 0.7), new THREE.CylinderGeometry(0.026, 0.005, 0.055, 14), 0, -0.1125, 0).build();
    this.biyo.scale.setScalar(1.25);
    this.scene.add(this.biyo, this.fieldFurniture());

    addEventListener('resize', () => this.resize());
    this.applyQuality(hud.fast);
    this.renderer.domElement.addEventListener('webglcontextrestored', () => {
      if (this.built) void this.load(this.built, true); // graphics memory was emptied, so build it again
    });
    this.ready = this.load(hud.featured).then(() => {
      this.match.menu();
      this.renderer.setAnimationLoop((t) => this.frame(t));
    });
  }

  /** Stops everything, so another version can take over. */
  destroy(): void {
    this.renderer.setAnimationLoop(null);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  // ---- Called by the menu ------------------------------------------------

  async startInnings(ground: Ground): Promise<void> {
    const mine = ++this.request;
    this.match.menu();
    await this.load(ground);
    if (mine === this.request && this.hud.playing) this.match.start(ground);
  }

  showMenu(): void {
    this.request++;
    this.effects.reset();
    this.moves = [];
    this.play(STANCES.hero, 0.7);
    this.match.menu();
  }

  action(): void {
    this.match.action();
  }

  /** Shows a ground behind the menu. */
  async preview(ground: Ground): Promise<void> {
    const mine = ++this.request;
    this.hud.loading(ground.name);
    await pause(130);
    if (mine === this.request) await this.load(ground); // only build the last one picked
  }

  /** Fast is lighter for older computers and phones. High uses every effect. */
  setFast(fast: boolean): void {
    this.applyQuality(fast);
    const ground = this.built;
    if (ground) void this.load(ground, true);
  }

  private applyQuality(fast: boolean): void {
    this.quality = fast ? 0.35 : this.phone ? 0.6 : 1.25;
    this.limit = fast ? 1 : 2;
    this.finish.shading = !fast;
    this.sun.shadow.mapSize.setScalar(fast ? 1024 : 4096);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.resize();
  }

  zoomBy(factor: number): void {
    this.zoom = factor === 0 ? 1 : clamp(this.zoom * factor, 0.6, 2);
  }

  // ---- World -------------------------------------------------------------

  private get dustColour(): number {
    return PLACES3D[(this.built ?? this.match.ground).id].dust;
  }

  /** Hole, white distance lines and number boards. The same on every ground. */
  private fieldFurniture(): THREE.Group {
    const b = new Builder();
    const wood = material('wood', 0xa88a70);
    b.add(plain(0x2c1c10, 1), new THREE.CircleGeometry(0.17, 24).rotateX(-Math.PI / 2).scale(1, 1, 0.55), 0, 0.012, 0);
    for (const s of [-1, 1]) b.ball(material('stone', 0xb9a996), 0.05, s * 0.115, 0.008, 0, 0.6);
    for (let n = 5; n <= 50; n += 5) {
      const x = n * DANDI * S;
      b.block(this.lines, n % 10 ? 0.035 : 0.07, 0.012, n % 10 ? 2 : 6.2, x, 0.004, -0.6);
      if (n % 10) continue;
      b.block(wood, 0.07, 1.05, 0.07, x, 0, -3.9, 0.6).block(wood, 0.62, 0.42, 0.05, x, 0.86, -3.86, 0.6);
    }
    // Bamboo barrier in front of the crowd.
    const bamboo = plain(0xb59a58, 0.55);
    for (let x = 2.5; x < 41; x += 2.4) {
      b.round(bamboo, 0.035, 0.03, 0.95, x, 0, -5, 0, 9);
      if (x < 38.5) for (const y of [0.5, 0.85]) b.add(bamboo, new THREE.CylinderGeometry(0.024, 0.028, 2.55, 8).rotateZ(Math.PI / 2 + 0.01), x + 1.2, y, -4.97);
    }
    const group = b.build();
    for (let n = 10; n <= 50; n += 10) {
      const canvas = document.createElement('canvas');
      canvas.width = 128;
      canvas.height = 84;
      const c = canvas.getContext('2d')!;
      c.fillStyle = '#f4f1ea';
      c.fillRect(0, 0, 128, 84);
      c.fillStyle = '#143029';
      c.font = '700 72px "Anek Devanagari Variable", sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(String(n), 64, 47);
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.36), new THREE.MeshStandardMaterial({ map, roughness: 0.8 }));
      sign.position.set(n * DANDI * S, 1.07, -3.83);
      group.add(sign);
    }
    return group;
  }

  private async load(ground: Ground, again = false): Promise<void> {
    if (this.built === ground && !again) {
      this.hud.loading(null);
      return;
    }
    const mine = ++this.loads;
    this.busy = true;
    this.hud.loading(ground.name);
    await pause(130); // let the message appear first
    if (mine !== this.loads) return; // something newer is loading
    const place = PLACES3D[ground.id];
    this.unload();
    this.built = ground;

    this.sky = buildSky(place.sky);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const skyScene = new THREE.Scene();
    skyScene.add(this.sky);
    this.environment = pmrem.fromScene(skyScene, 0, 1, 4000);
    pmrem.dispose();
    this.scene.environment = this.environment.texture;
    this.scene.environmentIntensity = place.ambient;
    this.scene.fog = new THREE.FogExp2(place.fog.colour, place.fog.density);
    this.renderer.toneMappingExposure = place.exposure;
    this.sun.color.set(place.sunLight.colour);
    this.sun.intensity = place.sunLight.power;

    this.place.add(this.sky, buildLand(place.land, this.quality < 0.7 ? 0.6 : 1));
    if (place.land.lake) this.place.add((this.lake = buildLake(this.environment.texture)));
    place.build({ group: this.place, land: place.land, quality: this.quality, wind: this.wind });
    this.addCrowd(ground);
    this.addFlyers(place.flyers);
    this.scene.add(this.place);
    this.lines.color.set(ground.id === 'namche' ? 0xa32626 : 0xf4f1ea); // white would vanish on snow
    this.effects.setWeather(place.weather, this.quality);
    this.renderer.compile(this.scene, this.camera);
    this.hud.loading(null);
    this.busy = false;
    this.last = 0;
    this.frames = this.slowFrames = 0;
  }

  /** Frees graphics memory. Shared materials and textures are kept for the next ground. */
  private unload(): void {
    this.scene.remove(this.place);
    this.crowd.forEach((w) => w.person.dispose());
    this.crowd = [];
    this.flyers = [];
    this.place.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      if (o instanceof THREE.InstancedMesh) o.dispose();
    });
    this.environment?.dispose();
    this.lake = undefined;
    this.place = new THREE.Group();
  }

  private addCrowd(ground: Ground): void {
    const r = random(ground.altitude + 3);
    const count = this.quality < 0.5 ? 10 : 26;
    for (let i = 0; i < count; i++) {
      const person = villager(i + ground.altitude);
      const group = Math.floor(i / 4);
      person.mesh.position.set(4.5 + group * 5.2 + (i % 4) * r(0.72, 0.95), 0, -5.7 - r(0, 0.9) - (i % 2) * 0.35);
      person.mesh.rotation.y = -Math.PI / 2 - r(0.05, 0.6);
      this.place.add(person.mesh);
      this.crowd.push({ person, phase: r(0, 9), pose: copyStance(STANCES.address).body, seen: false });
    }
  }

  private addFlyers(kind?: string): void {
    this.flyer = kind;
    if (!kind) return;
    const colours = [0xc3272b, 0xf2a516, 0x2f6fb5, 0x3a8f5c];
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group();
      const add = (geometry: THREE.BufferGeometry, colour: number) => g.add(new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: colour, side: THREE.DoubleSide, roughness: 0.7, emissive: colour, emissiveIntensity: 0.12 })));
      if (kind === 'kites') {
        const half = (s: number) => new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0.8, 0, s * 0.65, 0, 0.08, 0, -0.8, 0], 3));
        for (const s of [-1, 1]) {
          const h = half(s);
          h.computeVertexNormals();
          add(h, s < 0 ? colours[i] : 0xf3f0e8);
        }
        for (let k = 0; k < 7; k++) add(new THREE.PlaneGeometry(0.16, 0.2).translate(Math.sin(k) * 0.09, -1 - k * 0.24, 0), k % 2 ? 0xf3f0e8 : colours[i]);
      } else {
        for (let k = 0; k < 9; k++) {
          const a = -1.15 + (k / 9) * 2.3;
          add(new THREE.CylinderGeometry(5, 5, 2.4, 3, 1, true, a, 2.3 / 9).rotateX(Math.PI / 2).rotateZ(Math.PI).rotateY(Math.PI / 2), k % 2 ? 0xf3f0e8 : colours[i]);
        }
        add(new THREE.CapsuleGeometry(0.3, 0.7, 4, 8).translate(0, -1.4, 0), 0x26303c);
      }
      this.flyers.push(g);
      this.place.add(g);
    }
  }

  // ---- Animation ---------------------------------------------------------

  private play(to: Stance, length: number): void {
    this.moves.push({ from: copyStance(to), to, time: 0, length });
  }

  private animateBatter(dt: number): void {
    const move = this.moves[0];
    if (move) {
      if (move.time === 0) mixStance(move.from, this.now, this.now, 0);
      move.time += dt;
      const t = Math.min(1, move.time / move.length);
      mixStance(this.now, move.from, move.to, move.length < 0.1 ? t : 1 - (1 - t) ** 3);
      if (t === 1) this.moves.shift();
    }
    const { body, grip, bat } = this.now;
    const breathe = Math.sin(this.time * 1.8) * 0.006;
    body.hand[0].copy(grip);
    if (this.match.phase === 'menu') body.hand[0].set(0.08, 0.82, -0.27); // free arm hangs down
    body.hand[1].copy(grip).addScaledVector(bat, 0.1);
    body.hip.y += breathe;
    this.batter.apply(body);
    body.hip.y -= breathe;
    this.bat.position.copy(grip);
    this.bat.quaternion.setFromUnitVectors(new V(0, 1, 0), bat);
  }

  private animateFielders(dt: number): void {
    const list = this.match.fielders;
    while (this.fielders.length < list.length) {
      const shirt = [0x8c2f2c, 0x2b5a8c, 0x2f6f56, 0xb26a1f][this.fielders.length % 4];
      const person = new Person({ skin: [0x8f5a3a, 0xa86f4a, 0xb98058][this.fielders.length % 3], shirt: 0xdad4c6, vest: shirt, trousers: 0x4a4540, topi: 0x26262c });
      this.scene.add(person.mesh);
      this.fielders.push({ person, turn: Math.PI, pose: copyStance(STANCES.address).body });
    }
    this.fielders.forEach((f, i) => {
      const data = list[i];
      f.person.mesh.visible = !!data;
      if (!data) return;
      f.turn = mix(f.turn, data.facing < 0 ? Math.PI : 0, 1 - Math.exp(-dt * 12));
      f.person.mesh.position.set(data.x * S, 0, -0.1);
      f.person.mesh.rotation.y = f.turn;
      fielding(f.pose, data.phase, data.run, data.reach);
      f.person.apply(f.pose);
      if (data.holding) this.biyo.position.set(data.x * S + Math.cos(f.turn) * 0.3, 1.9, -0.1);
    });
  }

  private animateCrowd(dt: number): void {
    this.joy = Math.max(0, this.joy - dt * 0.6);
    const arms = Math.min(1, this.joy * 1.6);
    const view = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse));
    const ball = new THREE.Sphere(new V(), 1.5);
    this.crowd.forEach((w, i) => {
      ball.center.copy(w.person.mesh.position).setY(1);
      const seen = view.intersectsSphere(ball);
      w.person.mesh.visible = seen;
      // People far from the action update every third frame.
      if (!seen || (w.seen && arms === 0 && (this.frames + i) % 3)) return;
      w.seen = true;
      standing(w.pose, this.time + w.phase, arms, this.calm ? 0 : Math.max(0, Math.sin(this.time * 10 + w.phase * 3)) * 0.2 * arms);
      w.person.apply(w.pose);
    });
  }

  private animateFlyers(): void {
    this.flyers.forEach((f, i) => {
      const t = this.time * 0.25 + i * 1.7;
      if (this.flyer === 'kites') {
        f.position.set(10 + i * 13 + Math.sin(t * 1.3) * 3, (this.built?.id === 'kathmandu' || this.built?.id === 'bhaktapur' ? 31 : 17) + (i % 2) * 6 + Math.cos(t * 1.9) * 1.6, -40 - (i % 3) * 9);
        f.rotation.set(0.25, -0.3, Math.sin(t * 4) * 0.35);
        f.scale.setScalar(1.7);
      } else {
        f.position.set(70 + i * 42 + Math.sin(t * 0.4) * 24, 66 + (i % 2) * 24 + Math.sin(t) * 4, -165 - (i % 3) * 26);
        f.rotation.set(0, 0.5 + Math.sin(t * 0.4) * 0.5, Math.sin(t) * 0.12);
      }
    });
  }

  private placeFlags(): void {
    this.match.marks.forEach((x, i) => {
      if (!this.flags[i]) {
        const b = new Builder();
        const flag = b.round(material('wood'), 0.012, 0.01, 0.62, 0, 0, 0, 0.5, 8).add(plain(0xb52a2a, 0.8), new THREE.PlaneGeometry(0.3, 0.18), 0.15, 0.52, 0).build();
        flag.traverse((o) => { if (o instanceof THREE.Mesh) (o.material as THREE.Material).side = THREE.DoubleSide; });
        this.flags.push(flag);
        this.scene.add(flag);
      }
      this.flags[i].position.set(x * S, 0, -0.32);
    });
    this.flags.forEach((f, i) => { f.visible = i < this.match.marks.length; });
  }

  // ---- Camera ------------------------------------------------------------

  private moveCamera(dt: number, jump: boolean): void {
    const { phase, biyo, hit } = this.match;
    const portrait = innerHeight > innerWidth;
    const eye = new V();
    const look = new V();
    const bx = biyo.x * S;
    const by = biyo.y * S;
    let speed = 3.2;
    if (phase === 'menu' || phase === 'over') {
      const a = 0.62 + Math.sin(this.time * 0.12) * 0.16;
      const far = portrait ? 6.4 : 5;
      eye.set(Math.sin(a) * -far, phase === 'over' ? 1.5 : 1.05, Math.cos(a) * far - 0.8);
      const right = new V(Math.cos(a), 0, Math.sin(a));
      look.set(0, portrait ? (phase === 'over' ? -0.55 : 0.2) : phase === 'over' ? 0.95 : 0.82, STAND);
      if (!portrait) look.addScaledVector(right, phase === 'over' ? -1.55 : -0.75);
      speed = 2;
    } else if ((phase === 'flying' || phase === 'result') && hit && hit.grade !== 'miss') {
      if (phase === 'flying') {
        eye.set(bx - 5.4, 1.75 + by * 0.62, 4.6);
        look.set(bx + 1.6, by * 0.86 + 0.35, -0.6);
        speed = 7;
      } else {
        eye.set(bx - 3.1, 1.7, 4);
        look.set(bx + 0.3, 0.8, -0.8);
      }
    } else {
      eye.set(portrait ? -3.7 : -3.3, 1.7, portrait ? 4.9 : 3.7);
      look.set(portrait ? 0.5 : 2, 1.5, -1.1);
    }
    if (phase !== 'menu' && phase !== 'over') eye.sub(look).divideScalar(this.zoom).add(look);
    eye.y = Math.max(0.35, eye.y);
    const k = jump ? 1 : 1 - Math.exp(-dt * speed);
    this.eye.lerp(eye, k);
    this.look.lerp(look, k);
    this.shake *= Math.exp(-dt * 9);
    this.camera.position.copy(this.eye).add(new V(Math.sin(this.time * 71), Math.sin(this.time * 83), 0).multiplyScalar(this.shake));
    this.camera.lookAt(this.look);
    this.camera.updateMatrixWorld();

    // Shadows follow the action, in whole steps so their edges do not shimmer.
    const place = PLACES3D[(this.built ?? this.match.ground).id];
    const cx = Math.round(this.look.x + 4);
    this.sun.target.position.set(cx, 0, -9);
    this.sun.position.copy(place.sky.sunDirection).normalize().multiplyScalar(70).add(this.sun.target.position);
    const s = this.sun.shadow.camera;
    if (s.right !== 25) {
      Object.assign(s, { left: -25, right: 25, top: 25, bottom: -25, near: 5, far: 140 });
      s.updateProjectionMatrix();
    }
  }

  private resize(): void {
    this.density = Math.min(devicePixelRatio || 1, this.limit); // changes with browser zoom and between screens
    this.renderer.setPixelRatio(this.density);
    this.renderer.setSize(innerWidth, innerHeight);
    this.camera.aspect = innerWidth / innerHeight;
    // Keep enough width in view on tall phone screens.
    const wide = 2 * Math.atan(Math.tan((21 * Math.PI) / 180) / this.camera.aspect) * (180 / Math.PI);
    this.camera.fov = clamp(wide, 44, 66);
    this.camera.updateProjectionMatrix();
    this.finish.resize();
  }

  // ---- Frame -------------------------------------------------------------

  frame(ms: number): void {
    if (!this.sky || this.busy) return;
    const real = this.last ? Math.min((ms - this.last) / 1000, 0.05) : 0.016;
    const first = !this.last;
    this.watchSpeed(ms - this.last);
    this.last = ms;
    const dt = this.match.update(real);
    this.time += dt;
    this.wind.value = this.time;
    this.sky.material.uniforms.uTime.value = this.time;
    if (this.lake) (this.lake.material as THREE.Material).userData.time.value = this.time;

    const { biyo, phase, hit } = this.match;
    this.biyo.position.set(biyo.x * S, biyo.y * S, 0);
    if (phase === 'ready' || phase === 'menu' || phase === 'over') this.biyo.rotation.set(0, 0, Math.PI / 2);
    else if (biyo.resting) this.biyo.rotation.set(Math.PI / 2, 0, 0.7);
    else this.biyo.rotation.set(0, 0, -biyo.rot + Math.PI / 2);
    if (phase === 'flying') this.effects.addTrail(this.biyo.position);
    else if (phase === 'result') this.effects.fadeTrail();
    else this.effects.addTrail(null);

    this.animateBatter(dt);
    this.animateFielders(dt);
    this.moveCamera(real, first);
    this.sky.position.copy(this.camera.position);
    this.animateCrowd(dt);
    this.animateFlyers();
    this.placeFlags();
    this.effects.ring(this.biyo.position, phase === 'flicked' && !hit ? this.match.untilIdeal : null, this.camera);
    this.effects.update(dt, this.camera, hit?.grade === 'perfect');
    this.finish.render(this.scene, this.camera);
    this.hud.radar(this.match.fielders.map((f) => f.x), phase === 'flying' || phase === 'result' ? biyo.x : 0, this.match.marks);
  }

  /** If the computer cannot keep up, drop the costly extras but keep the picture sharp. */
  private watchSpeed(ms: number): void {
    this.frames++;
    if (ms > 27 && ms < 500) this.slowFrames++;
    if (this.frames % 120) return;
    if (this.slowFrames > 80) {
      if (this.density > 1.3) {
        this.limit = 1.25;
        this.resize();
      } else if (this.finish.shading) this.finish.shading = false;
      else if (this.density > 1) {
        this.limit = 1;
        this.resize();
      }
    }
    this.slowFrames = 0;
  }
}
