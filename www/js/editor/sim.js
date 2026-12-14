/*
 * Editor simulation: plays the document with svg.Scene. Each run works on a copy of the drawing laid
 * exactly over the editor canvas, so the document itself never moves; "Bake pose" copies a moment of
 * the simulation back into it.
 */
(() => {
	"use strict";
	const Editor = window.Editor;
	const G = Editor.geom;
	const D = Editor.doc;

	/** Physics settings and their starting values; the Simulation panel shows one control for each. */
	const DEFAULTS = {
		gravity: 0.02, gravityX: 0, damping: 0.01, passes: 4, tear: 1, subdivide: 1, bounds: true,
		windMode: "noise", windTarget: "all", windStrength: 0.02, windScale: 0.002, windSpeed: 0.01, windGust: 1,
		pointer: "grab", pullHover: 0.004, pullPress: 0.01, grabRadius: 24, showPins: true,
	};

	let nextId = 1;
	/** Gives every element in the document a stable id, so a simulated copy can be matched to it. */
	function tagElements(root) {
		for (const element of root.querySelectorAll("*")) {
			if (!element.hasAttribute("data-ed-id")) element.setAttribute("data-ed-id", String(nextId++));
		}
	}

	class Simulator {
		constructor(stage) {
			this.stage = stage;
			this.scene = null;
			this.svg = null;
			this.ctx = null;
			this.paused = false;
			this.settings = { ...DEFAULTS };
			this.view = null;
		}

		get running() { return !!this.scene; }

		/** Starts a run from the document as drawn. */
		start(root, view, paused = false) {
			this.stop();
			tagElements(root);
			const artboard = D.artboardOf(root);
			const settings = this.settings;
			const svg = root.cloneNode(true);
			for (const name of ["x", "y", "overflow", "style", "class", "data-ed-root"]) svg.removeAttribute(name);
			for (const hidden of svg.querySelectorAll("[data-ed-hidden]")) hidden.remove();

			// Pins disappear when the engine reads them; a copy keeps them in view.
			if (settings.showPins) {
				const pins = D.make("g", { id: "ed-pins", "pointer-events": "none" });
				for (const lock of svg.querySelectorAll('[id^="Locks"] :is(circle, ellipse)')) {
					const copy = lock.cloneNode(true);
					copy.removeAttribute("data-ed-id");
					pins.appendChild(copy);
				}
				svg.appendChild(pins);
			}
			const windMarkers = settings.windMode !== "off" && settings.windTarget === "markers";
			if (!windMarkers) for (const marker of svg.querySelectorAll('[id^="Wind"] :is(circle, ellipse)')) marker.remove();

			this.stage.replaceChildren(svg);
			this.svg = svg;
			this.view = view;
			this.setView(view);

			const scene = new window.svg.Scene({
				container: "#" + this.stage.id,
				verticalAlign: "top",
				horizontalAlign: "left",
				constraintIterations: settings.passes,
				friction: 1 - settings.damping,
				tearFactor: settings.tear > 1 ? settings.tear : 0,
				subdivisions: settings.subdivide,
				callback: () => {
					// Skip the engine's fade-in: the drawing is already on screen underneath.
					if (window.jQuery) window.jQuery(svg).stop(true, true).css("opacity", "");
					if (this.onLoaded) this.onLoaded();
				},
			});
			const P = window.plugins;
			const ctx = {
				gravity: new P.Gravity(settings.gravity, settings.gravityX, false),
				wind: new P.Wind(windMarkers),
				breeze: new P.Breeze(),
				grab: new P.Grab(settings.grabRadius),
				cutter: new P.Cutter(),
				pull: new P.MousePull(0, 0),
				bounds: new P.Bounds({
					left: artboard.x, top: artboard.y, right: artboard.x + artboard.width, bottom: artboard.y + artboard.height,
				}, 0.3, 0.2),
			};
			// Bounds has no off switch, so it runs through a wrapper that can skip it.
			const bounds = ctx.bounds;
			ctx.boundsSwitch = {
				on: settings.bounds,
				init: s => bounds.init(s),
				update() {},
				unload() {},
				afterConstraints() { if (this.on) bounds.afterConstraints(); },
			};
			// Likewise the winds: only the chosen one is fed to the scene each frame.
			ctx.windSwitch = {
				mode: settings.windMode,
				init: s => {
					ctx.wind.init(s);
					ctx.breeze.init(s);
				},
				update() {
					if (this.mode === "noise") ctx.wind.update();
					else if (this.mode === "breeze") ctx.breeze.update();
				},
				unload() {},
			};
			scene.addPlugin(ctx.gravity);
			scene.addPlugin(ctx.windSwitch);
			scene.addPlugin(ctx.pull);
			scene.addPlugin(ctx.grab);
			scene.addPlugin(ctx.cutter);
			scene.addPlugin(ctx.boundsSwitch);
			this.scene = scene;
			this.ctx = ctx;
			this.apply();
			this.paused = paused;
			if (paused) scene.pause();
		}

		/** Ends the run and clears the stage. */
		stop() {
			if (!this.scene) return;
			this.scene.unload();
			this.scene = null;
			this.ctx = null;
			this.svg = null;
			this.stage.replaceChildren();
		}

		pause() {
			this.paused = true;
			if (this.scene) this.scene.pause();
		}

		play() {
			this.paused = false;
			if (this.scene) this.scene.play();
		}

		/** Matches the stage to the editor's view: same pixels, same viewBox. */
		setView(view) {
			this.view = view;
			if (!this.svg) return;
			this.svg.setAttribute("width", String(view.width));
			this.svg.setAttribute("height", String(view.height));
			this.svg.setAttribute("viewBox", [view.x, view.y, view.w, view.h].map(G.fmt).join(" "));
			if (this.ctx) this.ctx.grab.radius = this.settings.grabRadius * view.w / view.width;
		}

		/** Pushes the current settings into a running scene. Returns true if the run must restart to apply them. */
		apply(changed) {
			const s = this.settings;
			const ctx = this.ctx;
			const scene = this.scene;
			if (!ctx || !scene) return false;
			if (changed === "subdivide" || changed === "showPins" ||
				(changed === "windTarget" && s.windMode !== "off") ||
				(changed === "windMode" && s.windTarget === "markers")) return true;
			ctx.gravity.y = s.gravity;
			ctx.gravity.x = s.gravityX;
			scene.setFriction(1 - s.damping);
			scene.options.constraintIterations = s.passes;
			if (scene.isLoaded) scene.setTearFactor(s.tear > 1 ? s.tear : 0);
			else scene.options.tearFactor = s.tear > 1 ? s.tear : 0;
			ctx.windSwitch.mode = s.windMode;
			ctx.wind.strength = s.windStrength;
			ctx.wind.zoom = s.windScale;
			ctx.wind.speed = s.windSpeed;
			// The breeze pushes harder for the same setting, so it is scaled to feel alike.
			ctx.breeze.strength = s.windStrength * 0.3;
			ctx.breeze.scale = s.windScale * 0.75;
			ctx.breeze.speed = s.windSpeed * 0.5;
			ctx.breeze.gust = s.windGust;
			ctx.grab.enabled = s.pointer === "grab";
			ctx.cutter.enabled = s.pointer === "cut";
			ctx.pull.strength = s.pointer === "pull" ? s.pullHover : 0;
			ctx.pull.downStrength = s.pointer === "pull" ? s.pullPress : 0;
			ctx.boundsSwitch.on = s.bounds;
			if (this.svg) this.svg.style.cursor = s.pointer === "grab" ? "grab" : s.pointer === "cut" ? "crosshair" : "default";
			if (this.view) this.ctx.grab.radius = s.grabRadius * this.view.w / this.view.width;
			return false;
		}

		/**
		 * Writes the simulated positions into the document, which becomes the new resting pose.
		 * Sticks torn apart in the run are removed from the drawing too.
		 */
		bake(root) {
			if (!this.svg) return false;
			const round = text => text.replace(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi, n => G.fmt(parseFloat(n)));
			const seen = new Set();
			for (const simulated of this.svg.querySelectorAll("[data-ed-id]")) {
				const id = simulated.getAttribute("data-ed-id");
				seen.add(id);
				const original = root.querySelector(`[data-ed-id="${id}"]`);
				if (!original) continue;
				if (original.localName !== simulated.localName) {
					// The scene turned a line into a polyline to subdivide it.
					if (original.localName === "line" && simulated.localName === "polyline") {
						G.replaceElement(original, "polyline", { points: round(simulated.getAttribute("points") || "") });
					}
					continue;
				}
				for (const name of G.GEOMETRY[original.localName] || []) {
					const value = simulated.getAttribute(name);
					if (value != null && /^(x1|y1|x2|y2|points|d)$/.test(name)) original.setAttribute(name, round(value));
				}
			}
			for (const layer of D.layersOf(root)) {
				if (D.kindOf(layer).id !== "verlets" || layer.hasAttribute("data-ed-hidden")) continue;
				for (const element of layer.querySelectorAll("line, polyline")) {
					if (!seen.has(element.getAttribute("data-ed-id"))) element.remove();
				}
			}
			return true;
		}

		/** The simulation as it looks right now, as a standalone SVG of the artboard. */
		pose(root) {
			if (!this.svg) return null;
			const copy = this.svg.cloneNode(true);
			const pins = copy.querySelector("#ed-pins");
			if (pins) pins.remove();
			const artboard = D.artboardOf(root);
			copy.setAttribute("viewBox", [artboard.x, artboard.y, artboard.width, artboard.height].map(G.fmt).join(" "));
			for (const element of [copy, ...copy.querySelectorAll("*")]) {
				for (const attribute of [...element.attributes]) if (attribute.name.startsWith("data-ed-")) element.removeAttribute(attribute.name);
			}
			copy.removeAttribute("style");
			return D.serialize(copy);
		}
	}

	Editor.Simulator = Simulator;
	Editor.SIM_DEFAULTS = DEFAULTS;
})();
