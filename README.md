# SvgVerlet.js

#### Version 0.1

A Verlet physics library for SVG files written in TypeScript.

This library implements portions of the SVG spec, but there are still a lot of holes. I'd recommend using the included SVG files as a rough idea of what will work and what won't. 
 
==========

### Examples

This library was abstracted out of my current portfolio:

[http://mike-tucker.com/13](http://mike-tucker.com/13/)

### Plugins

There are various plugins included, and here are some examples:

* [MousePull](http://mike-tucker.com/13/hello) - Attractor based on mouse or touch inputs
* [Gravity](http://mike-tucker.com/13/contact) - Constant force applied to all verlet points
* [Wind](http://mike-tucker.com/13/grid) - Applies forces to verlet points using perlin noise
* [NoiseWarp](http://mike-tucker.com/13/media_space) - Offsets verlet points with a perlin noise field
* StatWrapper - Because every JS library needs some [Mr Doob](github.com/mrdoob/) stats.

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

The HTML examples still load the bundle as a classic script with browser globals such as `svg.Scene`, `plugins.Gravity`, and `examples.ColorSvgScene`. Load jQuery before using a scene and include `stats.js` if you use `plugins.StatWrapper`.

#### Loading external SVG files

Serve `www/` over HTTP to run the external-file example. For example, run `python3 -m http.server 8000 --directory www`, then open `http://localhost:8000/examples/external-file.html`.

#### Extending a scene

The examples show how to add plugins and customize scenes. See `src/svg/Scene.ts` for the SVG scene API.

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

