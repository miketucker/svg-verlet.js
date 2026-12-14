<div align="center">

# SvgVerlet.js

**Draw it in a vector editor. Watch it move in the browser.**

A Verlet physics engine for SVG, written in TypeScript. Lines become strings and rods, shapes swing, stretch, tear and collide, and the artwork stays a live SVG you can style with CSS.

[![Version](https://img.shields.io/badge/version-1.5.0-2f855a)](package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)](tsconfig.json)
[![Demos](https://img.shields.io/badge/demos-live-e8ece9)](https://miketucker.github.io/svg-verlet.js/)

[**Live demos**](https://miketucker.github.io/svg-verlet.js/) · [**Editor**](https://miketucker.github.io/svg-verlet.js/editor.html) · [Quick start](#quick-start) · [Authoring SVGs](#authoring-svgs) · [API](#api)

</div>

## Features

- **SVG in, physics out.** Name your layers by convention and every line becomes a stick, every lock circle a pin. No code is needed to rig a scene.
- **Cloth, ropes, rigid pieces and soft bodies.** Tearable sticks, rigid shapes that swing without bending, adjustable stiffness, multiple solver passes and self-righting soft bodies.
- **Plugins for motion and input.** Gravity, Perlin-noise wind, grabbing, cutting, mouse pull, bounds, collisions and more, each a small class you can combine or write yourself.
- **Fills any screen.** Scenes can grow to the browser window around their artboard without changing the physics coordinates.
- **Plain DOM output.** Elements are updated in place, so CSS, classes and transitions all keep working, and a scene can be exported back to a standalone SVG.

## Demos

Every demo has a live control panel for tuning the physics, plus pause, reset, Save as SVG, and a print layout sized for Letter paper.

| | | |
| :-: | :-: | :-: |
| [![Plotter Type](docs/examples/plotter.gif)](https://miketucker.github.io/svg-verlet.js/examples/plotter.html)<br>**[Plotter Type](https://miketucker.github.io/svg-verlet.js/examples/plotter.html)**<br><sub>Single-stroke lettering, every segment a stick</sub> | [![Wind Chime](docs/examples/windchime.gif)](https://miketucker.github.io/svg-verlet.js/examples/windchime.html)<br>**[Wind Chime](https://miketucker.github.io/svg-verlet.js/examples/windchime.html)**<br><sub>Tuned tubes that ring when struck, with Web Audio</sub> | [![Tear](docs/examples/tear.gif)](https://miketucker.github.io/svg-verlet.js/examples/tear.html)<br>**[Tear](https://miketucker.github.io/svg-verlet.js/examples/tear.html)**<br><sub>Grid, triangle, patchwork or web cloth to pull and cut</sub> |
| [![Jelly Type](docs/examples/jelly.gif)](https://miketucker.github.io/svg-verlet.js/examples/jelly.html)<br>**[Jelly Type](https://miketucker.github.io/svg-verlet.js/examples/jelly.html)**<br><sub>Balloon letters tumbling in a turning box</sub> | [![Rope Bridge](docs/examples/bridge.gif)](https://miketucker.github.io/svg-verlet.js/examples/bridge.html)<br>**[Rope Bridge](https://miketucker.github.io/svg-verlet.js/examples/bridge.html)**<br><sub>Neon planks and ropes that snap under strain</sub> | [![Hello](docs/examples/hello.gif)](https://miketucker.github.io/svg-verlet.js/examples/hello.html)<br>**[Hello](https://miketucker.github.io/svg-verlet.js/examples/hello.html)**<br><sub>Letters and signs on a web of strings</sub> |
| [![Grid](docs/examples/grid.gif)](https://miketucker.github.io/svg-verlet.js/examples/grid.html)<br>**[Grid](https://miketucker.github.io/svg-verlet.js/examples/grid.html)**<br><sub>Generated strands in rings, spirals or grids</sub> | [![Grass](docs/examples/grass.gif)](https://miketucker.github.io/svg-verlet.js/examples/grass.html)<br>**[Grass](https://miketucker.github.io/svg-verlet.js/examples/grass.html)**<br><sub>Swaying grass and a dandelion, with waves of wind rolling across</sub> | [![Nike](docs/examples/nike.gif)](https://miketucker.github.io/svg-verlet.js/examples/nike.html)<br>**[Nike](https://miketucker.github.io/svg-verlet.js/examples/nike.html)**<br><sub>A figure drawn in springy coloured lines</sub> |
| [![Media Space](docs/examples/media-space.gif)](https://miketucker.github.io/svg-verlet.js/examples/media-space.html)<br>**[Media Space](https://miketucker.github.io/svg-verlet.js/examples/media-space.html)**<br><sub>Outlines rippling through a noise field</sub> | [![External SVG](docs/examples/external-file.gif)](https://miketucker.github.io/svg-verlet.js/examples/external-file.html)<br>**[External SVG](https://miketucker.github.io/svg-verlet.js/examples/external-file.html)**<br><sub>A scene loaded from a separate SVG file</sub> | |

## Editor

<a href="https://miketucker.github.io/svg-verlet.js/editor.html"><img src="docs/editor.png" alt="The SvgVerlet editor with the grass testbed open: tools on the left, layers bottom left, the Simulation and Inspector panels on the right, and a grass blade's points selected with its shared joints marked in orange"></a>

[`editor.html`](https://miketucker.github.io/svg-verlet.js/editor.html) is a small vector editor whose layers are the engine's groups, so a drawing can be played, paused and reset where it was drawn. It opens with the External SVG demo's [`grass.svg`](www/svg/grass.svg) as a testbed.

- **Draw:** select and resize, edit points, line, pen (polylines and polygons), rectangle, ellipse and text. Ends snap onto existing points so sticks join, and the *Segments* option turns a line into a rope.
- **Rig:** pick a layer's kind (Verlets, Rigid, Soft, Rubber, Points, Hidden, Locks, Wind or plain Art). Shapes drawn in a physics layer come out in the form the engine reads, and a ⚠ count flags anything a layer can't simulate, with a click to convert it. The *Lock* tool pins points, the *Wind* tool marks the points that catch the wind, and dragging a joint in the point editor moves every line that meets there.
- **Text:** type with a choice of web fonts (or drop a `.ttf`, `.otf` or `.woff`), then convert it to outlines (one path per glyph, via [opentype.js](https://opentype.js.org/)) or to single-stroke `PlotterFont` lettering.
- **Play:** the [MiniGuiJS](https://github.com/miketucker/MiniGuiJS) panel plays, pauses (<kbd>Space</kbd>), resets (<kbd>R</kbd>) and stops (<kbd>Esc</kbd>) the simulation. It also tunes gravity, damping, solver passes, tearing, walls, noise wind or breeze, and what dragging does (grab, pull or cut). *Bake pose* writes a simulated moment back into the drawing.
- **Files:** drop SVG files anywhere to open them (hold <kbd>Shift</kbd> to add them to the drawing), paste SVG markup, and export a clean SVG that keeps the physics settings in a `data-sim` attribute. The drawing, settings and view autosave to `localStorage`, and undo covers every edit.

The editor is plain scripts in [`www/js/editor`](www/js/editor) on top of the `svgVerlet.js` bundle and needs no build step. It runs from disk, though the testbed (like any external file) loads only over HTTP.

## Quick start

Requires [Node.js](https://nodejs.org/) for building. The demos themselves are static files.

```sh
git clone https://github.com/miketucker/svg-verlet.js.git
cd svg-verlet.js
npm ci
npm run build
python3 -m http.server 8000 --directory www
```

Then open <http://localhost:8000>.

> [!NOTE]
> Serve `www/` over HTTP rather than opening the files directly: scenes that load an external SVG need a server.

### Use it on a page

Load jQuery and the bundle, put an SVG inside `#container`, and start a scene:

```html
<div id="container">
  <svg viewBox="0 0 600 400">
    <g id="Locks"><circle cx="300" cy="40" r="4"/></g>
    <g id="Verlets">
      <line x1="300" y1="40" x2="300" y2="140"/>
      <line x1="300" y1="140" x2="300" y2="240"/>
    </g>
  </svg>
</div>

<script src="js/jquery-1.9.1.min.js"></script>
<script src="js/svgVerlet.js"></script>
<script>
  const scene = new svg.Scene({ container: "#container", fillWindow: true });
  scene.addPlugin(new plugins.Gravity());
  scene.addPlugin(new plugins.Grab());
</script>
```

The bundle exposes the globals `svg`, `plugins`, `examples`, `util` and `verlet`. Use `svgVerlet-min.js` in production.

### Use it from TypeScript

Import from `src/` and bundle your entry point (the repo uses [esbuild](https://esbuild.github.io/)):

```ts
import { Scene } from "./src/svg/Scene";
import { Gravity } from "./src/plugins/Gravity";
import { Wind } from "./src/plugins/Wind";

const scene = new Scene({ container: "#container", constraintIterations: 8 });
scene.addPlugin(new Gravity());
scene.addPlugin(new Wind());
```

## Authoring SVGs

Draw in Illustrator, Figma, Inkscape or by hand. The scene reads **groups by id prefix**, so `Verlets`, `Verlets-rope` and `Verlets_2` all count, which suits editors that rename duplicate layers.

| Group | Contents | Becomes |
| --- | --- | --- |
| `Verlets` | `line`, `polyline` | Visible sticks; points where lines meet are shared |
| `HiddenVerlets` | `line`, `polyline` | Sticks that brace the structure, removed from the drawing |
| `Locks` | `circle`, `ellipse` | Pinned points that never move |
| `Rigid` | `line`, `polyline`, `polygon`, `path`, or a `g` of them | One rigid piece per child: its points move and turn together without bending; `data-stiffness` below 1 makes it springy |
| `Points` | `line`, `polyline`, `path` | Shapes whose vertices ride on existing points, without adding sticks |
| `RubberPoints` | `line`, `polyline`, `polygon`, `path` | Like `Points`, but each vertex springs back toward where it was drawn |
| `SoftBodies` | `polygon`, `polyline` | Shapes that hold themselves together; `data-stiffness` (0–1, default 0.1) sets how firmly |
| `Links` + `Statics` | `line` with `id="LinkName"`, `g` with `id="Name"` | The group rides on the link stick, moving and rotating with it |
| `Hit` | any | Fill made transparent, so the shape still catches the pointer without showing |

A typical design loop:

1. Copy an example page and its SVG as a starting point.
2. Open the SVG in your vector editor and name the layers as above.
3. Save, then refresh the browser.

Or drop the SVG into the [editor](#editor), which shows each layer's kind, flags shapes the engine would skip and plays the result in place.

> [!TIP]
> Lines join only where their endpoints land on the same spot (within about half a unit), so turn on point snapping in your editor to connect strings cleanly.

## API

### Scene options

Pass these to the constructor, as in `new svg.Scene({ constraintIterations: 8 })`.

| Option | Default | Description |
| --- | --- | --- |
| `container` | `"#container"` | Selector of the element that holds the SVG |
| `file` | none | URL of an SVG to load into the container |
| `constraintIterations` | `1` | Solver passes per frame; more passes make cloth and chains stretch less |
| `friction` | `1` | Share of velocity each point keeps per frame; values just below 1 let motion settle |
| `tearFactor` | `0` (never) | A stick tears once stretched past this multiple of its rest length; torn lines are removed |
| `fillWindow` | `false` | Grow the SVG to the window around the artboard, scaling down only if needed, and refit on resize |
| `subdivisions` | `1` | Split every drawn segment into this many pieces, for smoother bends and finer ripples; lines become polylines |

`addShape(points, stiffness)` holds any group of points to its current shape, moving and turning as one piece: rigid at stiffness 1, springy below. It is solved on every pass, so bars, frames and hangers stay true however they swing; a pinned point acts as a pivot. See [`Shape`](src/verlet/Shape.ts).

On a running scene, `setFriction(value)` and `setTearFactor(value)` change those settings, `pause()` and `play()` stop and start it, and `unload()` removes it and its listeners.

### Plugins

Add plugins with `scene.addPlugin(plugin)`. Each one extends [`BasePlugin`](src/plugins/BasePlugin.ts) and can hook `init`, `update`, `afterConstraints` and `unload`.

| Plugin | What it does |
| --- | --- |
| [`Gravity`](src/plugins/Gravity.ts) | Constant directional force on every unlocked point |
| [`Breeze`](src/plugins/Breeze.ts) | A steady sideways wind with gusts that roll across the scene; `gain` map like Wind |
| [`Wind`](src/plugins/Wind.ts) | Perlin-noise force field; its `gain` map gives chosen points more or less wind |
| [`NoiseWarp`](src/plugins/NoiseWarp.ts) | Offsets points through a Perlin noise field |
| [`HomePull`](src/plugins/HomePull.ts) | Springs points back toward a home position that drifts through noise, so shapes wobble in place |
| [`MousePull`](src/plugins/MousePull.ts) | Attracts points toward the mouse or touch |
| [`Grab`](src/plugins/Grab.ts) | Picks up the nearest point and drags it, throwing it on release |
| [`Cutter`](src/plugins/Cutter.ts) | Slices any stick crossed by a pointer drag |
| [`Bounds`](src/plugins/Bounds.ts) | Keeps points inside the viewBox or a given box, with bounce and friction |
| [`RotatingBox`](src/plugins/RotatingBox.ts) | Keeps points inside a box that turns about its centre, like a tumble drum; its walls carry their motion into what they hit |
| [`SoftBodyCollide`](src/plugins/SoftBodyCollide.ts) | Stops soft bodies from passing through each other |
| [`StatWrapper`](src/plugins/StatWrapper.ts) | Shows frame timing with the included `stats.js` |

### Generated scenes

Some scenes are built in code rather than drawn, in [`src/examples`](src/examples):

| Scene | Description | Options |
| --- | --- | --- |
| [`ClothScene`](src/examples/ClothScene.ts) | A cloth pinned along its top; threads shade by stretch and tear | `pattern` (square, triangle, patchwork, web), `clothWidth`, `clothHeight`, `density`, `attach` (rod, spaced, corners, center), `pins` |
| [`GrassScene`](src/examples/GrassScene.ts) | Evenly spaced single-stroke strands of 3 to 5 sticks, tapering in height toward both ends, with dandelion seed heads; each joint springs back to its drawn bend, and the pointer brushes the grass aside | `count`, `dandelions`, `minHeight`, `maxHeight`, `width`, `seed`, `colors`; live `spring`, `brush`, `brushRadius` |
| [`WindChimeScene`](src/examples/WindChimeScene.ts) | Tubes tuned by length, striker beads and a sail; each knock calls `onStrike(tube, strength)` | `ratios`, `length`, `order`, `diameter`, `spacing`, `sensitivity`, `bounce` |
| [`JellyTextScene`](src/examples/JellyTextScene.ts) | PlotterFont letters extruded into soft bodies that hold their shape by shape matching and collide with each other | `text`, `unit`, `thickness`, `bubbliness`, `tracking`, `colors`, `size`; live `firmness`, `upright` and `shell` |
| [`PlotterTextScene`](src/examples/PlotterTextScene.ts) | Text in [`PlotterFont`](src/util/PlotterFont.ts), a single-stroke pen-plotter alphabet | `text`, `unit`, `glyphWidth`, `tracking`, `roundness`, `segmentLength` |
| [`GenerativeSvgScene`](src/examples/GenerativeSvgScene.ts) | Strands laid out in rings, a spiral or a grid | `layout`, `count`, `spacing`, `segments`, `length`, `spiralAngle`, `spiralSpread` |

### Demo kit

The control panel on the demo pages is [MiniGuiJS](https://github.com/miketucker/MiniGuiJS), a separate dependency-free library. The pages load it from jsDelivr, pinned to a MiniGuiJS commit (`https://cdn.jsdelivr.net/gh/miketucker/MiniGuiJS@487821f/minigui.js` and `minigui.css`); to upgrade, change that ref in each page's `<head>`. [`www/js/demo-kit.js`](www/js/demo-kit.js) wires it to a scene: a page lists its controls and a `setup` function that builds the scene, and the kit handles reset (<kbd>R</kbd>), pause (<kbd>Space</kbd>), SVG export and print layout. Every live slider has MiniGui's LFO: its wave button opens a submenu (sine, triangle, saw, square or smooth random; rate; depth) that swings the value over time, drawn on the slider as a band with a moving dot. See any example's source.

## Development

| Command | Description |
| --- | --- |
| `npm run build` | Type-check, then bundle `src/browser.ts` to `www/js/svgVerlet.js` and `svgVerlet-min.js` |
| `npm run typecheck` | Type-check without building |
| `npm run watch` | Rebuild the readable bundle on save |

```text
src/
├── verlet/     Points, sticks and shapes: the integrator and constraints
├── svg/        The SVG scene: parsing groups and updating elements
├── plugins/    Forces and interaction
├── examples/   Scenes generated in code
└── util/       Noise, quadtree, plotter font and helpers
www/            The demo site, deployed to GitHub Pages on push to master
www/js/editor/  The editor: geometry, document model, fonts, simulation and UI
docs/examples/  Preview GIFs for this README
```

The bundles in `www/js` are committed, so rebuild before committing source changes.

## How it works

- **[Verlet integration](https://en.wikipedia.org/wiki/Verlet_integration)** moves each point by its last step, with no stored velocity, so constraints are just a matter of pulling pairs of points back to their rest distance. Repeating that a few times per frame gives stable ropes and cloth.
- **[Perlin noise](https://en.wikipedia.org/wiki/Perlin_noise)** drives the wind and wobble, giving smooth, natural-looking motion.
- **[Quadtrees](https://en.wikipedia.org/wiki/Quadtree)** find coincident endpoints while parsing, so lines drawn to touch are joined into one structure.
- **SVG** stays the renderer: elements are moved in place each frame, which keeps artwork crisp on any display and styleable with CSS.

> [!NOTE]
> `src/paperjs` holds an experimental Canvas renderer built on [Paper.js](http://paperjs.org/). It was an attempt to speed up rendering on mobile and isn't used by the demos.

## Author

Made by [Mike Tucker](http://mike-tucker.com).
