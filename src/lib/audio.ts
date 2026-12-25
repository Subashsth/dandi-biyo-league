/**
 * Sound effects are synthesised here. The Nepali shouts are files in public/voice,
 * so you can replace any of them with your own recording of the same name.
 * The game picks a different one each time.
 */
const SHOUTS = {
  flick: ['la-hai', 'ya', 'la-aayo'], // ल है! या! ल आयो आयो!
  good: ['ramro', 'syabas'], // राम्रो! स्याबास!
  perfect: ['bhetis', 'kya-dami', 'gajab', 'babal'], // भेटिस्! क्या दामी! गजब! बबाल!
  caught: ['samatyo', 'samatyo-ni'], // समात्यो! समात्यो नि!
  miss: ['thukka', 'lau-na', 'hatterika', 'chhutyo'], // थुक्क! लौ न नि! हत्तेरिका! छुट्यो!
  win: ['jitiyo', 'jityo'], // जितियो जितियो! जित्यो!
  lose: ['pheri'], // फेरि खेलौं!
} as const;
export type Shout = keyof typeof SHOUTS;

let ctx: AudioContext | null = null;
let muted = false;
let speaking: AudioBufferSourceNode | null = null;
const clips = new Map<string, AudioBuffer>();
const lastUsed = new Map<Shout, string>();

/** Start downloading at once, so the first shout is ready when the player taps. */
const downloads = Object.values(SHOUTS).flat().map(async (name) => {
  const response = await fetch(`${import.meta.env.BASE_URL}voice/${name}.mp3`);
  if (!response.ok) throw new Error(`Missing voice file: ${name}`);
  return { name, data: await response.arrayBuffer() };
});
downloads.forEach((d) => d.catch((error: unknown) => console.warn(error)));

function decodeShouts(context: AudioContext): void {
  for (const download of downloads) {
    download
      .then(async ({ name, data }) => clips.set(name, await context.decodeAudioData(data)))
      .catch(() => { /* The game carries on without this shout. */ });
  }
}

export function shout(kind: Shout, delay = 0): void {
  if (!ctx || muted) return;
  // Any shout for this moment, but not the same one twice in a row.
  const ready = SHOUTS[kind].filter((name) => clips.has(name));
  const fresh = ready.filter((name) => name !== lastUsed.get(kind));
  const pool = fresh.length ? fresh : ready;
  const name = pool[Math.floor(Math.random() * pool.length)];
  if (!name) return;
  lastUsed.set(kind, name);
  speaking?.stop(); // only one shout at a time
  const source = ctx.createBufferSource();
  source.buffer = clips.get(name)!;
  source.connect(ctx.destination);
  source.start(ctx.currentTime + delay);
  speaking = source;
}

export const setMuted = (value: boolean): void => {
  muted = value;
  if (muted) speaking?.stop();
};

/** Browsers only allow sound after a tap or key press. */
export function unlock(): void {
  try {
    if (!ctx) {
      ctx = new AudioContext();
      decodeShouts(ctx);
    }
    if (ctx.state !== 'running') void ctx.resume();
  } catch {
    ctx = null;
  }
}

function envelope(volume: number, length: number, delay = 0): GainNode | null {
  if (!ctx || muted) return null;
  const gain = ctx.createGain();
  const t = ctx.currentTime + delay;
  gain.gain.setValueAtTime(volume, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
  gain.connect(ctx.destination);
  return gain;
}

function tone(from: number, to: number, length: number, volume: number, type: OscillatorType, delay = 0): void {
  const out = envelope(volume, length, delay);
  if (!out || !ctx) return;
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + length);
  osc.connect(out);
  osc.start(t);
  osc.stop(t + length);
}

function noise(frequency: number, length: number, volume: number, q = 1): void {
  const out = envelope(volume, length);
  if (!out || !ctx) return;
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * length), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = frequency;
  filter.Q.value = q;
  source.connect(filter).connect(out);
  source.start();
}

export const sounds = {
  flick: () => tone(420, 900, 0.09, 0.16, 'triangle'),
  swing: () => noise(900, 0.16, 0.18),
  hit: (power: number) => {
    tone(1150, 260, 0.1, 0.3 * power, 'triangle');
    noise(2100, 0.06, 0.6 * power, 2);
  },
  land: () => tone(150, 55, 0.13, 0.35, 'sine'),
  out: () => tone(330, 130, 0.35, 0.16, 'triangle'),
  cheer: () => [523, 659, 784].forEach((f, i) => tone(f, f, 0.22, 0.1, 'triangle', i * 0.08)),
};
