import Phaser from 'phaser';
import { blob, random, TAU, vertical, type Ctx } from './art/brush';
import { FRONT_HEIGHT, FRONTS } from './art/fronts';
import { PLACES } from './art/places';
import { RES, WORLD } from './art/terrain';
import type { Ground } from './grounds';

interface Layer {
  key: string;
  sprite: Phaser.GameObjects.TileSprite;
  height: number;
  speed: number; // 0 stays with the camera, 1 moves with the ground
  base: number; // top edge above the ground line
  rise: number; // the same idea for vertical movement
}

interface Speck { x: number; y: number; size: number; phase: number; }

/** The background: sky, sun, clouds and four painted layers for the current ground. */
export class Scenery {
  private ground?: Ground;
  private sky: Phaser.GameObjects.Image;
  private sun: Phaser.GameObjects.Image;
  private soil: Phaser.GameObjects.Rectangle;
  private layers: Layer[];
  private front: Phaser.GameObjects.TileSprite;
  private air: Phaser.GameObjects.Graphics;
  private specks: Speck[];
  private time = 0;

  constructor(private scene: Phaser.Scene) {
    this.canvas('sky', 8, 512);
    this.canvas('sun', 512, 512);
    this.sky = scene.add.image(0, 0, 'sky').setOrigin(0).setDepth(-20);
    this.sun = scene.add.image(0, 0, 'sun').setDepth(-20);
    const layer = (key: string, height: number, speed: number, base: number, rise: number): Layer => {
      this.canvas(key, WORLD * RES, height * RES);
      return {
        key, height, speed, base, rise,
        sprite: scene.add.tileSprite(0, 0, 100, height, key).setOrigin(0).setDepth(-19).setTileScale(1 / RES),
      };
    };
    // Plain soil below the field texture, for tall phone screens.
    this.soil = scene.add.rectangle(0, 500, 100, 1200, 0x000000).setOrigin(0).setDepth(-19);
    this.layers = [
      layer('clouds', 256, 0.03, 640, 0.25),
      layer('far', 512, 0.05, 500, 0.35),
      layer('mid', 512, 0.16, 330, 0.55),
      layer('near', 420, 0.42, 400, 0.85),
      layer('field', 512, 1, 0, 1),
    ];
    // Depths are spaced out so moving things can sit between the layers.
    this.layers.forEach((l, i) => l.sprite.setDepth(-19 + i * 0.1));
    this.soil.setDepth(-18.7);
    this.canvas('front', WORLD, FRONT_HEIGHT);
    this.front = scene.add.tileSprite(0, 0, 100, FRONT_HEIGHT, 'front').setOrigin(0).setDepth(8);
    this.air = scene.add.graphics().setDepth(7);
    const r = random(99);
    this.specks = Array.from({ length: 70 }, () => ({ x: r(), y: r(), size: r(0.5, 1), phase: r(0, TAU) }));
  }

  private canvas(key: string, width: number, height: number): void {
    this.scene.textures.createCanvas(key, width, height);
  }

  private paint(key: string, scale: number, draw: (c: Ctx) => void): void {
    const texture = this.scene.textures.get(key) as Phaser.Textures.CanvasTexture;
    const c = texture.getContext();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, texture.width, texture.height);
    c.scale(scale, scale);
    draw(c);
    texture.refresh();
  }

  theme(ground: Ground): void {
    if (ground === this.ground) return;
    this.ground = ground;
    this.paint('sky', 1, (c) => {
      c.fillStyle = vertical(c, 0, 512, ...ground.sky);
      c.fillRect(0, 0, 8, 512);
    });
    this.paint('sun', 1, (c) => {
      const g = c.createRadialGradient(256, 256, 0, 256, 256, 256);
      const rgb = ground.sunColour;
      g.addColorStop(0, `rgba(${rgb},1)`);
      g.addColorStop(0.1, `rgba(${rgb},.95)`);
      g.addColorStop(0.13, `rgba(${rgb},.42)`);
      g.addColorStop(0.4, `rgba(${rgb},.13)`);
      g.addColorStop(1, `rgba(${rgb},0)`);
      c.fillStyle = g;
      c.fillRect(0, 0, 512, 512);
    });
    this.paint('clouds', RES, (c) => this.drawClouds(c, ground));
    const place = PLACES[ground.id];
    this.paint('far', RES, place.far);
    this.paint('mid', RES, place.mid);
    this.paint('near', RES, place.near);
    this.paint('field', RES, place.field);
    this.paint('front', 1, FRONTS[ground.id]);
    this.soil.setFillStyle(ground.soil);
  }

  private drawClouds(c: Ctx, ground: Ground): void {
    const r = random(ground.altitude);
    for (const [x, y, s] of [[260, 130, 1], [800, 80, 0.62], [1320, 150, 1.1], [1790, 90, 0.72]]) {
      const puffs = Array.from({ length: 15 }, (_, i) => {
        const t = i / 14 - 0.5;
        return { x: x + t * 300 * s, y: y - Math.cos(t * Math.PI) * r(4, 46) * s, r: (22 + Math.cos(t * Math.PI) * r(14, 34)) * s };
      });
      // Shaded base first, then the sunlit tops.
      for (const [dy, scale, colour] of [[12, 1, ground.cloud[1]], [0, 0.94, ground.cloud[0]], [-7, 0.68, ground.cloud[0]]] as [number, number, string][]) {
        for (const p of puffs) {
          const g = c.createRadialGradient(p.x, p.y + dy * s, p.r * 0.2, p.x, p.y + dy * s, p.r * scale);
          g.addColorStop(0, `rgba(${colour},.75)`);
          g.addColorStop(0.7, `rgba(${colour},.4)`);
          g.addColorStop(1, `rgba(${colour},0)`);
          blob(c, g, p.x, p.y + dy * s, p.r * scale);
        }
      }
    }
  }

  update(left: number, top: number, width: number, height: number, restTop: number, dt: number): void {
    this.time += dt;
    const ground = this.ground;
    if (!ground) return;
    this.sky.setPosition(left - 40, top - 40).setDisplaySize(width + 80, height + 80);
    this.sun.setPosition(left + width * ground.sun[0], top + height * ground.sun[1] - (top - restTop) * 0.2).setDisplaySize(560, 560);
    this.soil.setPosition(left - 40, 500).setSize(width + 80, 1200);
    this.layers.forEach((l, i) => {
      l.sprite.setPosition(left - 40, -l.base + (top - restTop) * (1 - l.rise));
      // Skip the edge rows, which would blend with the opposite edge and show as a thin line.
      l.sprite.setSize(width + 80, l.height - 4);
      l.sprite.tilePositionY = 2 * RES;
      l.sprite.tilePositionX = ((left - 40) * l.speed + (i === 0 ? this.time * 9 : 0) + WORLD * 4) * RES;
    });
    // Closest layer: fixed to the bottom of the screen and faster than the ground.
    this.front.setPosition(left - 40, top + height - FRONT_HEIGHT * 0.93).setSize(width + 80, FRONT_HEIGHT - 2);
    this.front.tilePositionY = 1;
    this.front.tilePositionX = (left - 40) * 1.4 + WORLD * 8;
    this.drawAir(ground, left, top, width, height);
  }

  /** Weather and birds. Each ground has its own. */
  private drawAir(ground: Ground, left: number, top: number, width: number, height: number): void {
    const g = this.air.clear();
    const t = this.time;
    const wrap = (v: number) => ((v % 1) + 1) % 1;
    const { kind, colour, count, drift, fall } = ground.air;
    for (const p of this.specks.slice(0, count)) {
      const x = left + wrap(p.x + (t * drift * p.size - left * 0.8) / 1200) * (width + 60) - 30;
      const y = top + wrap(p.y + (t * fall * p.size - top * 0.8) / 900) * height + Math.sin(t * 1.4 + p.phase) * 7;
      if (kind === 'sand') g.lineStyle(1.6 * p.size, colour, 0.4).lineBetween(x, y, x - 24 * p.size, y + 1);
      else g.fillStyle(colour, kind === 'snow' ? 0.9 : 0.35 + Math.sin(t * 2 + p.phase) * 0.25).fillCircle(x, y, (kind === 'snow' ? 3.2 : 2.2) * p.size);
    }
    for (let i = 0; i < ground.birds; i++) {
      const p = this.specks[i];
      const x = left + wrap(p.x * 0.4 + i * 0.022 + (t * 34 - left * 0.1) / 1500) * (width + 200) - 100;
      const y = top + height * (0.2 + p.y * 0.13) + Math.sin(t + p.phase) * 8;
      const flap = Math.sin(t * 8 + p.phase) * 5;
      g.lineStyle(2, 0x26344a, 0.65).lineBetween(x - 8 * p.size, y - flap, x, y).lineBetween(x, y, x + 8 * p.size, y - flap);
    }
  }
}
