import {
  ChevronLeft, ChevronRight, createElement, Gauge, House, Lock, LogOut, Maximize, Minimize, MousePointerClick, MoveRight, Play, RotateCcw, Sparkles, Volume2, VolumeX, Wind, type IconNode,
} from 'lucide';

const ICONS = {
  expand: Maximize, shrink: Minimize, left: ChevronLeft, right: ChevronRight, fast: Gauge, high: Sparkles, home: House, lock: Lock, quit: LogOut, tap: MousePointerClick, arrow: MoveRight,
  play: Play, again: RotateCcw, sound: Volume2, muted: VolumeX, wind: Wind,
} satisfies Record<string, IconNode>;

/** One icon from the Lucide set, sized by the text around it. */
export function icon(name: keyof typeof ICONS): SVGElement {
  const svg = createElement(ICONS[name], { 'stroke-width': 1.75, 'aria-hidden': 'true' });
  svg.removeAttribute('width');
  svg.removeAttribute('height');
  svg.classList.add('icon');
  return svg;
}

/** Icon followed by a label. */
export function label(el: HTMLElement, name: keyof typeof ICONS, text: string): void {
  el.replaceChildren(icon(name), document.createTextNode(text));
}

/** Icon-only button. The words appear as a tooltip and are read by screen readers. */
export function iconButton(el: HTMLElement, name: keyof typeof ICONS, words: string): void {
  el.replaceChildren(icon(name));
  el.setAttribute('aria-label', words);
  el.dataset.tip = words;
}
