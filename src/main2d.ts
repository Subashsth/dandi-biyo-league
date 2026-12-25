import Phaser from 'phaser';
import { GameScene } from './game/GameScene';
import type { Hud } from './ui/hud';

/** The light 2D version. Open the game with ?2d to use it. */
export async function start(stage: HTMLElement, hud: Hud): Promise<GameScene> {
  const scene = new GameScene(hud);
  // Draw at the screen's real pixel density (up to 2x) so edges stay sharp on phones.
  const density = Math.min(window.devicePixelRatio || 1, 2);
  const game = new Phaser.Game({
    type: Phaser.WEBGL,
    parent: stage,
    width: innerWidth * density,
    height: innerHeight * density,
    backgroundColor: '#8cc6e2',
    scale: { mode: Phaser.Scale.NONE, zoom: 1 / density },
    render: { antialias: true, powerPreference: 'high-performance' },
    audio: { noAudio: true },
    banner: false,
    scene,
  });
  addEventListener('resize', () => game.scale.resize(innerWidth * density, innerHeight * density));
  await new Promise<void>((done) => { scene.whenReady = done; });
  return scene;
}
