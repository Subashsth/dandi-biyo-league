# Dandi Biyo League

A 3D web game based on डण्डी बियो (dandi biyo), Nepal's traditional stick game.
Flick the biyo up, strike it as it falls, and measure the hit in dandi lengths.

Play it: https://subashsth.github.io/dandi-biyo-league/

![A match in Kathmandu](public/share.jpg)

## Run it

```bash
npm install
npm run dev      # local development
npm test         # physics tests
npm run build    # type check and production build in dist/
```

Add `?2d` to the address for the light 2D version. It also starts by itself when 3D is not available.

## Put it online

`.github/workflows/deploy.yml` publishes the game to GitHub Pages after every push to `main`.
Turn it on once in the repository: Settings, Pages, Source: GitHub Actions.

To show the game inside another page:

```html
<iframe src="https://subashsth.github.io/dandi-biyo-league/" title="Dandi Biyo League" allow="fullscreen; autoplay" style="width:100%;aspect-ratio:16/9;min-height:420px;border:0"></iframe>
```

If the address changes, update the links near the top of `index.html`.

## How to play

1. Tap, click or press Space to flick the biyo up.
2. Do it again when the ring closes on the biyo.
3. Beat the target in five turns to unlock the next ground.

Scroll the mouse wheel (or press + and -) to zoom, and press 0 to reset. Quit or Esc returns to the menu.
Press F or the corner icon for fullscreen.
The button beside the sound icon switches between high and fast graphics.

Early hits go high and can be caught. Late hits stay low. Perfect hits cannot be caught in the air,
and each one in a row adds 5 dandi. The bar at the bottom shows where the fielders stand.

## Built with

Three.js, TypeScript, Vite and Lucide icons. The typeface is Anek Devanagari. The 2D version uses Phaser 4. There are no model files:
the people, buildings, trees, mountains and textures are all generated in code.

## Nepali shouts

The shouts are MP3 files in `public/voice`. The game picks a different one each time. To use your own
voice, record a clip of about one second and save it with the same name. To add a new word, put the file
in the same folder and add its name to `SHOUTS` in `src/lib/audio.ts`.

| When | Files |
| --- | --- |
| The biyo is flicked up | `la-hai` ल है! `ya` या! `la-aayo` ल आयो आयो! |
| Great hit | `ramro` राम्रो! `syabas` स्याबास! |
| Perfect hit | `bhetis` भेटिस्! `kya-dami` क्या दामी! `gajab` गजब! `babal` बबाल! |
| A fielder catches it | `samatyo` समात्यो! `samatyo-ni` समात्यो नि! |
| The batter misses | `thukka` थुक्क! `lau-na` लौ न नि! `hatterika` हत्तेरिका! `chhutyo` छुट्यो! |
| Match won | `jitiyo` जितियो जितियो! `jityo` जित्यो! |
| Match lost | `pheri` फेरि खेलौं! |

The clips were made with Piper, using the Nepali voice "chitwan" (CC0).

The pictures of the grounds on the menu are in `public/grounds`.

## Where things are

| File | What it does |
| --- | --- |
| `src/game/physics.ts` | Timing, strike and flight rules. Change the numbers here to tune the feel |
| `src/game/grounds.ts` | Target, wind and fielders for each ground |
| `src/game/match.ts` | Turns, scoring and fielders for the 3D version |
| `src/three/Game3D.ts` | Camera, batter animation and the frame loop |
| `src/three/places.ts` | The six 3D grounds: light, sky, land and buildings |
| `src/three/landscape.ts` | Mountains, sky and lake |
| `src/three/builder.ts` | Houses, temples, trees and grass |
| `src/three/people.ts` | Sculpted people and their movement |
| `src/three/materials.ts` | Brick, stone, wood, snow and other surfaces |
| `src/three/post.ts` | Corner shading, glow, sharpening and colour grading |
| `src/ui/hud.ts` | Menu, scoreboard and results |
| `src/ui/icons.ts` | The icons used in the interface |
| `src/main2d.ts` | The 2D version, with `src/game/GameScene.ts`, `scenery.ts`, `life.ts` and `art/` |
