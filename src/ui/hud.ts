import { GROUNDS, type Ground } from '../game/grounds';
import { DANDI } from '../game/physics';
import { setMuted } from '../lib/audio';
import { load, save } from '../lib/storage';
import { icon, iconButton, label } from './icons';

const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
const TURNS = 5;
const RADAR = 45; // dandi shown on the distance line

/** Where each ground sits on the route: across by order, up by its real altitude. */
const STOPS = GROUNDS.map((g, i) => ({ x: 8 + i * 16.8, y: 76 - (g.altitude / 3840) * 34 }));

/** All interface text lives in HTML, so it stays sharp, selectable and accessible. */
export class Hud {
  onPlay: (ground: Ground) => void = () => {};
  onMenu: () => void = () => {};
  onPreview: (ground: Ground) => void = () => {};
  onQuality: (fast: boolean) => void = () => {};
  private data = load();
  private current: Ground;
  private shown = 0;
  private counter = 0;
  private dots: HTMLElement[] = [];
  private returnFocus = false;

  constructor() {
    this.current = this.featured;
    this.tools();
    this.drawRoute();
    const radar = $('radar');
    for (let n = 0; n <= RADAR; n += 5) {
      const mark = document.createElement('s');
      mark.style.left = `${(n / RADAR) * 100}%`;
      if (n % 10 === 0) mark.textContent = String(n);
      radar.append(mark);
    }
    $('start').onclick = () => this.play(this.current);
    $('again').onclick = () => this.play(this.current);
    $('home').onclick = () => this.menu();
    iconButton($('previous'), 'left', 'Previous ground');
    iconButton($('next'), 'right', 'Next ground');
    $('previous').onclick = () => this.move(-1);
    $('next').onclick = () => this.move(1);
    label($('again'), 'again', 'Play again');
    label($('home'), 'home', 'Choose a ground');
    this.menu();
  }

  private tools(): void {
    const { data } = this;
    const button = (id: string, paint: () => void, press: () => void) => {
      const el = $<HTMLButtonElement>(id);
      el.onclick = (e) => {
        // After a mouse click, give Space back to the game. Keyboard users keep their focus.
        if (e.detail > 0) el.blur();
        press();
        paint();
      };
      paint();
    };
    button('mute', () => {
      setMuted(data.muted);
      iconButton($('mute'), data.muted ? 'muted' : 'sound', data.muted ? 'Turn sound on' : 'Turn sound off');
    }, () => {
      data.muted = !data.muted;
      save(data);
    });
    button('quality', () => iconButton($('quality'), this.fast ? 'fast' : 'high', this.fast ? 'Fast graphics' : 'High graphics'), () => {
      data.fast = !this.fast;
      save(data);
      this.onQuality(data.fast);
    });
    const full = $('fullscreen');
    // Some browsers (iPhone Safari) and some iframes do not allow fullscreen.
    full.hidden = !document.fullscreenEnabled;
    button('fullscreen', () => {
      const on = !!document.fullscreenElement;
      iconButton(full, on ? 'shrink' : 'expand', on ? 'Exit fullscreen (F)' : 'Fullscreen (F)');
    }, () => this.toggleFullscreen());
    document.addEventListener('fullscreenchange', () => {
      const on = !!document.fullscreenElement;
      iconButton(full, on ? 'shrink' : 'expand', on ? 'Exit fullscreen (F)' : 'Fullscreen (F)');
    });
    button('quit', () => iconButton($('quit'), 'quit', 'Quit match'), () => this.menu());
  }

  private screen(name: 'menu' | 'play' | 'result'): void {
    $('ui').dataset.screen = name;
  }

  toggleFullscreen(): void {
    if (!document.fullscreenEnabled) return;
    // The browser may refuse, and then nothing should happen.
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
  }

  /** Shown when neither version can start. */
  failed(): void {
    this.loading('');
    $('loading').textContent = 'The game could not start. Update your browser, or turn on hardware acceleration, and reload the page.';
    $('loading').classList.add('error');
  }

  /** Covers the change of scenery while a ground is being built. null hides it. */
  loading(name: string | null): void {
    const el = $('loading');
    if (name !== null) $('loading-name').textContent = name ? `Loading ${name}` : 'Loading';
    el.classList.toggle('done', name === null);
    // Nothing behind the loading screen can be pressed, also not with the keyboard.
    $('menu').inert = $('play').inert = $('tools').inert = name !== null;
    if (name === null && this.returnFocus) {
      this.returnFocus = false;
      $('ladder').querySelector<HTMLElement>('[aria-current]')?.focus({ preventScroll: true });
    }
  }

  get loaded(): boolean {
    return $('loading').classList.contains('done');
  }

  /** Lighter graphics. Phones start with it. */
  get fast(): boolean {
    return this.data.fast ?? matchMedia('(pointer: coarse)').matches;
  }

  get playing(): boolean {
    return $('ui').dataset.screen === 'play';
  }

  private unlocked(index: number): boolean {
    const won = (g: Ground) => (this.data.best[g.id] ?? 0) >= g.target;
    // Open after a win on the ground before it. Grounds you already played or passed stay open.
    return index === 0 || won(GROUNDS[index - 1]) || GROUNDS.slice(index).some((g, i) => won(g) || (i === 0 && this.data.best[g.id] !== undefined));
  }

  /** The furthest ground you can play. The menu opens on it. */
  get featured(): Ground {
    return GROUNDS.findLast((_, i) => this.unlocked(i)) ?? GROUNDS[0];
  }

  // ---- Menu --------------------------------------------------------------

  private drawRoute(): void {
    // A ridge that passes through every stop, with small rises in between.
    const points: [number, number][] = [[0, 79]];
    STOPS.forEach((s, i) => {
      const before = points[points.length - 1];
      const gap = s.x - before[0];
      [0.22, 0.4, 0.58, 0.8].forEach((t, k) => points.push([before[0] + gap * t, before[1] + (s.y - before[1]) * t + [-2.4, 1.6, -3, 1][(k + i) % 4]]));
      points.push([s.x, s.y]);
    });
    points.push([96, 45], [100, 48]);
    const path = (list: [number, number][]) => list.map(([x, y], i) => `${i ? 'L' : 'M'}${x * 10} ${y}`).join('');
    $<SVGPathElement>('line').setAttribute('d', path(points));
    const reached = STOPS[GROUNDS.indexOf(this.featured)].x;
    $<SVGPathElement>('climbed').setAttribute('d', path(points.filter(([x]) => x <= reached)));
  }

  menu(): void {
    this.hint('');
    this.clearCall();
    this.drawRoute();
    (document.activeElement as HTMLElement | null)?.blur();
    this.show(this.current);
    this.screen('menu');
    this.onMenu();
  }

  /** Goes to the ground before or after this one, and round again at the ends. */
  move(by: number): void {
    this.choose(GROUNDS[(GROUNDS.indexOf(this.current) + by + GROUNDS.length) % GROUNDS.length]);
  }

  private choose(ground: Ground): void {
    if (ground === this.current) return;
    const keyboard = $('ladder').contains(document.activeElement);
    this.show(ground);
    this.onPreview(ground);
    if (keyboard) this.returnFocus = true;
  }

  get choosing(): boolean {
    return $('ui').dataset.screen === 'menu' && this.loaded;
  }

  private show(ground: Ground): void {
    this.current = ground;
    const index = GROUNDS.indexOf(ground);
    const open = this.unlocked(index);
    const best = this.data.best[ground.id];
    $('ground-name').textContent = ground.name;
    $('ground-note').textContent = ground.note;
    $('ground-target').textContent = `${ground.target} dandi`;
    $('ground-best').textContent = best === undefined ? 'Not played' : `${best} dandi`;
    const start = $<HTMLButtonElement>('start');
    start.disabled = !open;
    label(start, open ? 'play' : 'lock', open ? `Play ${ground.name}` : `Win ${GROUNDS[index - 1].name} to unlock`);

    $('ladder').replaceChildren(...GROUNDS.map((g, i) => {
      const item = document.createElement('li');
      item.style.left = `${STOPS[i].x}%`;
      item.style.top = `${STOPS[i].y}%`;
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.state = (this.data.best[g.id] ?? 0) >= g.target ? 'won' : this.unlocked(i) ? 'open' : 'locked';
      if (g === ground) button.setAttribute('aria-current', 'true');
      const name = document.createElement('span');
      name.textContent = g.name;
      const height = document.createElement('small');
      height.textContent = `${g.altitude.toLocaleString('en')} m`;
      const picture = document.createElement('img');
      picture.src = `${import.meta.env.BASE_URL}grounds/${g.id}.webp`;
      picture.alt = '';
      picture.draggable = false;
      picture.width = 320;
      picture.height = 200;
      const frame = document.createElement('div');
      frame.append(picture);
      if (!this.unlocked(i)) frame.append(icon('lock'));
      button.append(frame, document.createElement('i'), name, height);
      button.onclick = () => {
        this.choose(g);
      };
      item.append(button);
      return item;
    }));
    // On phones the route is wider than the screen, so bring the chosen ground into view.
    const track = $('track');
    track.scrollTo({ left: (STOPS[index].x / 100) * track.scrollWidth - track.clientWidth / 2, behavior: 'smooth' });
  }

  private play(ground: Ground): void {
    this.current = ground;
    cancelAnimationFrame(this.counter);
    this.shown = 0;
    $('total').textContent = '0';
    this.clearCall();
    (document.activeElement as HTMLElement | null)?.blur();
    window.focus(); // keeps Space working when the game sits inside another page
    this.screen('play');
    this.onPlay(ground);
  }

  // ---- Match -------------------------------------------------------------

  turn(scores: number[], ground: Ground, wind: number): void {
    this.score(scores, ground);
    const strength = Math.round(Math.abs(wind) / 10);
    const el = $('wind');
    if (strength === 0) el.replaceChildren(icon('wind'), 'Calm');
    else {
      const arrow = icon('arrow');
      arrow.classList.toggle('back', wind < 0);
      el.replaceChildren(icon('wind'), arrow, String(strength));
    }
    el.setAttribute('aria-label', strength === 0 ? 'No wind' : `${wind > 0 ? 'Tailwind' : 'Headwind'}, strength ${strength}`);
    el.dataset.tip = strength === 0 ? 'No wind' : wind > 0 ? 'Tailwind helps you' : 'Headwind slows you';
  }

  score(scores: number[], ground: Ground): void {
    this.countTo(sum(scores));
    const left = ground.target - sum(scores);
    $('target').textContent = left > 0 ? `${left} more to win` : 'Target beaten';
    $('turns').replaceChildren(...Array.from({ length: TURNS }, (_, i) => {
      const li = document.createElement('li');
      const value = scores[i];
      li.textContent = value === undefined ? '' : String(value);
      li.dataset.state = value === undefined ? (i === scores.length ? 'now' : 'next') : value ? 'done' : 'out';
      return li;
    }));
  }

  private countTo(value: number): void {
    cancelAnimationFrame(this.counter);
    const from = this.shown;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / 600));
      this.shown = Math.round(from + (value - from) * (1 - (1 - t) ** 3));
      $('total').textContent = String(this.shown);
      if (t < 1) this.counter = requestAnimationFrame(tick);
    };
    this.counter = requestAnimationFrame(tick);
  }

  hint(text: string): void {
    if (text) label($('hint'), 'tap', text);
    else $('hint').replaceChildren();
  }

  call(text: string, tone: 'gold' | 'plain' | 'bad', detail = ''): void {
    const el = $('call');
    el.textContent = text;
    if (detail) {
      const small = document.createElement('small');
      small.textContent = detail;
      el.append(small);
    }
    el.dataset.tone = tone;
    el.classList.remove('pop');
    void el.offsetWidth; // restart the CSS animation
    el.classList.add('pop');
  }

  landed(points: number, extra: string): void {
    this.call(`${points} dandi`, points >= 28 ? 'gold' : 'plain', extra);
  }

  clearCall(): void {
    $('call').textContent = '';
    $('call').classList.remove('pop');
  }

  radar(fielders: number[], biyo: number, flags: number[]): void {
    const points: [string, number][] = [
      ...flags.map((x): [string, number] => ['flag', x]),
      ...fielders.map((x): [string, number] => ['fielder', x]),
      ['biyo', biyo],
    ];
    while (this.dots.length < points.length) {
      const dot = document.createElement('i');
      $('radar').append(dot);
      this.dots.push(dot);
    }
    this.dots.forEach((dot, i) => {
      const point = points[i];
      dot.className = point ? point[0] : 'hidden';
      if (point) dot.style.transform = `translateX(${Math.min(100, Math.max(0, (point[1] / (RADAR * DANDI)) * 100))}cqw)`;
    });
  }

  // ---- Result ------------------------------------------------------------

  finish(ground: Ground, scores: number[]): void {
    const total = sum(scores);
    const won = total >= ground.target;
    const before = this.data.best[ground.id];
    const next = GROUNDS[GROUNDS.indexOf(ground) + 1];
    if (before === undefined || total > before) {
      this.data.best[ground.id] = total;
      save(this.data);
    }

    $('result-ground').textContent = ground.name;
    $('result-title').textContent = !won ? `${ground.target - total} dandi short` : next ? 'You won the match' : 'You won the league';
    $('result-total').textContent = String(total);
    $('result-target').textContent = `of ${ground.target} dandi`;
    $('result-best').textContent = before === undefined ? 'This is your first score here.'
      : total > before ? `New best. Your old one was ${before}.` : `Your best here is ${before}.`;
    // Each turn is a line as long as the hit.
    const longest = Math.max(...scores, 1);
    $('result-turns').replaceChildren(...scores.map((value) => {
      const li = document.createElement('li');
      const bar = document.createElement('i');
      bar.style.width = `${(value / longest) * 100}%`;
      const text = document.createElement('span');
      text.textContent = value ? String(value) : 'Out';
      li.append(bar, text);
      if (!value) li.dataset.state = 'out';
      return li;
    }));

    const primary = $<HTMLButtonElement>('primary');
    const advance = won && next;
    label(primary, advance || !won ? (advance ? 'play' : 'again') : 'home', advance ? `Play ${next.name}` : won ? 'Choose a ground' : 'Try again');
    primary.onclick = () => (advance ? this.play(next) : won ? this.menu() : this.play(ground));
    $('again').hidden = !won;
    $('home').hidden = won && !next;
    this.screen('result');
    $('result-title').focus({ preventScroll: true });
  }
}
