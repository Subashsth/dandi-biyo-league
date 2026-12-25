import '@fontsource-variable/anek-devanagari/wght.css';
import './style.css';
import type { Ground } from './game/grounds';
import { unlock } from './lib/audio';
import { Hud } from './ui/hud';

/** Both versions of the game answer to the same few commands. */
interface Game {
  startInnings(ground: Ground): void;
  showMenu(): void;
  action(): void;
  zoomBy(factor: number): void;
  preview?(ground: Ground): void;
  setFast?(fast: boolean): void;
}

const stage = document.getElementById('stage')!;
const hud = new Hud();
let game: Game | null = null;

async function start(): Promise<Game> {
  const flat = new URLSearchParams(location.search).has('2d');
  if (!flat) {
    let three: import('./three/Game3D').Game3D | null = null;
    try {
      const { Game3D } = await import('./three/Game3D');
      three = new Game3D(stage, hud);
      await three.ready;
      return three;
    } catch (error) {
      console.warn('3D is not available here, so the 2D version starts instead.', error);
      three?.destroy();
      stage.replaceChildren();
    }
  }
  const { start: start2d } = await import('./main2d');
  const scene = await start2d(stage, hud);
  hud.loading(null);
  return scene;
}

hud.loading('');
void start().then((g) => {
  game = g;
  document.getElementById('quality')!.hidden = !g.setFast; // the 2D version has one quality
  if (import.meta.env.DEV) Object.assign(window, { game });
}).catch((error: unknown) => {
  console.error(error);
  hud.failed();
});

hud.onPlay = (ground) => void game?.startInnings(ground);
hud.onMenu = () => game?.showMenu();
hud.onPreview = (ground) => void game?.preview?.(ground);
hud.onQuality = (fast) => game?.setFast?.(fast);

const isButton = (e: Event) => (e.target as Element | null)?.closest?.('button');

addEventListener('pointerdown', (e) => {
  unlock();
  if (e.isPrimary && e.button === 0 && !isButton(e)) game?.action();
});

addEventListener('wheel', (e) => {
  if (!hud.playing || e.ctrlKey) return; // the menu and browser zoom keep working normally
  e.preventDefault();
  // Mice send big steps and trackpads send many small ones, so limit each event.
  const amount = Math.max(-120, Math.min(120, e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY));
  game?.zoomBy(Math.exp(-amount * 0.0011));
}, { passive: false });

addEventListener('keydown', (e) => {
  if (!hud.loaded) return;
  if (e.key.toLowerCase() === 'f' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) return hud.toggleFullscreen();
  if (hud.choosing && e.key === 'ArrowLeft') return hud.move(-1);
  if (hud.choosing && e.key === 'ArrowRight') return hud.move(1);
  if (hud.playing && !e.ctrlKey && !e.metaKey) {
    if (e.key === 'Escape') return hud.menu();
    if (e.key === '+' || e.key === '=') return game?.zoomBy(1.12);
    if (e.key === '-') return game?.zoomBy(1 / 1.12);
    if (e.key === '0') return game?.zoomBy(0);
  }
  if (e.repeat || (e.code !== 'Space' && e.code !== 'Enter') || isButton(e)) return;
  unlock();
  if (e.code === 'Space') e.preventDefault();
  game?.action();
});
