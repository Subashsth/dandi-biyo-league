export interface Ground {
  id: string;
  name: string;
  altitude: number; // metres, approximate
  target: number; // dandi needed over five turns
  fielders: number;
  wind: number; // strongest wind, in px/s²
  note: string;
  sky: [top: string, middle: string, horizon: string];
  sun: [x: number, y: number]; // position on the screen, 0 to 1
  sunColour: string; // r,g,b
  cloud: [light: string, shaded: string]; // r,g,b
  soil: number; // matches the bottom of the painted field
  dust: number;
  air: { kind: 'motes' | 'snow' | 'sand'; colour: number; count: number; drift: number; fall: number };
  birds: number;
  smoke: [x: number, y: number][]; // chimneys on the near layer
  prop: 'swing' | 'flags' | 'garland' | 'poles'; // what stands behind the batter
  shirts: number[]; // fielders' clothes
}

/** The league climbs from the plains to the high Himalaya. */
export const GROUNDS: Ground[] = [
  {
    id: 'chitwan', name: 'Chitwan', altitude: 200, target: 70, fielders: 1, wind: 0,
    note: 'Still air at the forest edge',
    sky: ['#6fb4d8', '#b9dfe2', '#f4ecd0'], sun: [0.62, 0.24], sunColour: '255,240,190', cloud: ['255,255,250', '196,216,222'],
    soil: 0x77732f, dust: 0xe0cc82, air: { kind: 'motes', colour: 0xfff3b0, count: 34, drift: 12, fall: -6 }, birds: 5, smoke: [[290, 300], [1290, 296]],
    prop: 'swing', shirts: [0x2f7f79, 0xd2691e],
  },
  {
    id: 'pokhara', name: 'Pokhara', altitude: 820, target: 90, fielders: 2, wind: 50,
    note: 'Light breeze off the lake',
    sky: ['#3d95d6', '#93cdec', '#e2f3f6'], sun: [0.8, 0.16], sunColour: '255,250,225', cloud: ['255,255,255', '176,204,226'],
    soil: 0x2f6a37, dust: 0xb5da72, air: { kind: 'motes', colour: 0xffffff, count: 16, drift: 18, fall: -4 }, birds: 7, smoke: [],
    prop: 'flags', shirts: [0x8a3b6b, 0xe0902c],
  },
  {
    id: 'kathmandu', name: 'Kathmandu', altitude: 1350, target: 100, fielders: 3, wind: 60,
    note: 'The capital is watching',
    sky: ['#5a9fd4', '#b4d8e8', '#f6e6cc'], sun: [0.74, 0.18], sunColour: '255,244,208', cloud: ['255,255,252', '196,206,220'],
    soil: 0x5f6a36, dust: 0xcdbb84, air: { kind: 'motes', colour: 0xfff0c0, count: 24, drift: 12, fall: -3 }, birds: 14, smoke: [],
    prop: 'flags', shirts: [0x2b5a8c, 0xb0452f, 0x3a6b4a],
  },
  {
    id: 'bhaktapur', name: 'Bhaktapur', altitude: 1400, target: 108, fielders: 3, wind: 70,
    note: 'Evening sun on the old square',
    sky: ['#86a4cf', '#f2b98d', '#ffe0a8'], sun: [0.7, 0.3], sunColour: '255,214,140', cloud: ['255,226,196', '206,150,160'],
    soil: 0x74382d, dust: 0xe3b08c, air: { kind: 'motes', colour: 0xffdf9a, count: 30, drift: 10, fall: 5 }, birds: 16, smoke: [[205, 185], [955, 185], [1437, 185]],
    prop: 'garland', shirts: [0x26262e, 0x3d6db0, 0x2f7f79],
  },
  {
    id: 'namche', name: 'Namche', altitude: 3440, target: 122, fielders: 3, wind: 130,
    note: 'Snow, gusts, quick fielders',
    sky: ['#4b8ed0', '#a3cbea', '#e6f1f8'], sun: [0.72, 0.13], sunColour: '255,255,245', cloud: ['255,255,255', '166,190,220'],
    soil: 0x9fbcd9, dust: 0xffffff, air: { kind: 'snow', colour: 0xffffff, count: 70, drift: 40, fall: 75 }, birds: 0, smoke: [[250, 185], [560, 185], [700, 245], [1590, 185], [1290, 245]],
    prop: 'flags', shirts: [0xd6452f, 0xe0902c, 0x2f8a92],
  },
  {
    id: 'mustang', name: 'Lo Manthang', altitude: 3840, target: 136, fielders: 4, wind: 210,
    note: 'Desert wind decides everything',
    sky: ['#3f8fd6', '#8fc2e4', '#f3dcc0'], sun: [0.78, 0.14], sunColour: '255,248,220', cloud: ['255,252,244', '206,196,206'],
    soil: 0x865036, dust: 0xecc49a, air: { kind: 'sand', colour: 0xffe2bd, count: 52, drift: 300, fall: 14 }, birds: 3, smoke: [[480, 240], [795, 288], [1465, 300]],
    prop: 'poles', shirts: [0x7c2f3e, 0x2f6fb5, 0x8a3b6b, 0x3a6b4a],
  },
];
