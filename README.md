# SvgVerlet.js

#### Version 0.1

A Verlet physics library for SVG files written in TypeScript.

This library implements portions of the SVG spec, but there are still a lot of holes. I'd recommend using the included SVG files as a rough idea of what will work and what won't. 
 
==========

### Examples

Select any preview to open the interactive demo, or visit the [demo gallery](https://miketucker.github.io/svg-verlet.js/).

| Demo | Demo |
| --- | --- |
| **[Hello](https://miketucker.github.io/svg-verlet.js/examples/hello.html)**<br>[![Letters and signs swinging from a network of strings](docs/examples/hello.gif)](https://miketucker.github.io/svg-verlet.js/examples/hello.html) | **[Grid](https://miketucker.github.io/svg-verlet.js/examples/grid.html)**<br>[![A circular grid of shapes turning in the wind](docs/examples/grid.gif)](https://miketucker.github.io/svg-verlet.js/examples/grid.html) |
| **[Grass](https://miketucker.github.io/svg-verlet.js/examples/grass.html)**<br>[![Angular grass blades bending in the wind](docs/examples/grass.gif)](https://miketucker.github.io/svg-verlet.js/examples/grass.html) | **[Nike](https://miketucker.github.io/svg-verlet.js/examples/nike.html)**<br>[![A figure drawn with colorful animated lines](docs/examples/nike.gif)](https://miketucker.github.io/svg-verlet.js/examples/nike.html) |
| **[Media Space](https://miketucker.github.io/svg-verlet.js/examples/media-space.html)**<br>[![Colorful outlines rippling with procedural noise](docs/examples/media-space.gif)](https://miketucker.github.io/svg-verlet.js/examples/media-space.html) | **[External SVG](https://miketucker.github.io/svg-verlet.js/examples/external-file.html)**<br>[![Animated grass loaded from a separate SVG file](docs/examples/external-file.gif)](https://miketucker.github.io/svg-verlet.js/examples/external-file.html) |

### Plugins

- [MousePull](src/plugins/MousePull.ts) attracts points to mouse or touch input.
- [Gravity](src/plugins/Gravity.ts) applies a constant directional force to unlocked points.
- [Wind](src/plugins/Wind.ts) applies a force field based on Perlin noise.
- [NoiseWarp](src/plugins/NoiseWarp.ts) offsets points with a Perlin noise field.
- [StatWrapper](src/plugins/StatWrapper.ts) displays frame timing using the included `stats.js`.

==========

## Getting Started: For Designers

This isn't the easiest thing to get working, but later versions might fix that. For the time being, I'd recommend using an existing example page as a template. 

A common workflow without code would be:

1. Open one of the example `.svg` files in Illustrator or whatever vector program.
2. Open the corresponding HTML page in a browser.
2. Make changes to the SVG file, hit save.
3. Refresh the browser to see the changes.

==========

## Getting Started: For Developers

Run these commands from the repository root.

```sh
npm ci
npm run build
```

The build checks the TypeScript in `src/` and generates `www/js/svgVerlet.js` and `www/js/svgVerlet-min.js`. Run `npm run typecheck` to check types without rebuilding, or `npm run watch` to rebuild the readable bundle on save.

#### TypeScript usage

Import the classes directly from `src/` when bundling a TypeScript entry point in this repo. Load jQuery on the page and put an inline SVG inside `#container`.

```ts
import { Scene } from "./src/svg/Scene";
import { Gravity } from "./src/plugins/Gravity";
import { MousePull } from "./src/plugins/MousePull";

const scene = new Scene({ container: "#container" });
scene.addPlugin(new Gravity());
scene.addPlugin(new MousePull());
```

The HTML demos load `www/js/svgVerlet.js` as a classic script after jQuery. This exposes browser globals such as `svg.Scene`, `plugins.Gravity`, and `examples.ColorSvgScene`. Include `stats.js` when using `plugins.StatWrapper`.

#### Running the demos locally

Serve `www/` over HTTP so the external SVG example can load its asset.

```sh
python3 -m http.server 8000 --directory www
```

Open a sample under `http://localhost:8000/examples/`, such as [External SVG](http://localhost:8000/examples/external-file.html).

==========

## Rendering


If you're browsing through the source, you may notice fragments of a [Paper.js](http://paperjs.org/) renderer. I explored this briefly with the hope that Canvas rendering on Mobile would be faster than SVG. The experiment failed, maybe Paper.js was too heavy? Or the code sucked, not sure.

Perhaps another canvas library would be a better match. If you have recommendations, please let me know!

==========


## Thank the tech gods

Here are some various techs that this library takes advantage of (if you're not already familiar.)


### [SVG](http://en.wikipedia.org/wiki/Scalable_Vector_Graphics)

An open-source vector format supported by most browsers. Easy for designers to lay out thing. Looks great on high-density screens.

At the moment, all renderering is done by manipulating SVG elements on the stage.

### [Verlet Integration](http://en.wikipedia.org/wiki/Verlet_integration)

A simple, and optimized way of implementing soft-body physics. It simply maintains a distance between two points.

### [Perlin Noise](http://en.wikipedia.org/wiki/Perlin_noise)

This is the secret sauce for procedural animation. If you're not familiar with it, you should be. It's use for the wind animation, among other things.

#### [Quadtree](http://en.wikipedia.org/wiki/Quadtree)

This is used to determine which points are overlapping, and then creates the appropriate verlet connections.

