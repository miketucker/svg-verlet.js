/*
 * DemoKit: the control panel, reset and full-window canvas shared by the example pages.
 * The panel is MiniGuiJS (js/minigui.js); this file wires it to a verlet scene.
 *
 * DemoKit.start({
 *   controls: [
 *     { group: "Wind" },
 *     { key: "wind", label: "Strength", min: 0, max: 0.1, step: 0.001, value: 0.01,
 *       tip: "Shown on hover", apply: function(ctx, value){ ctx.wind.strength = value; } },
 *     { key: "mode", type: "choice", label: "Drag", value: "cut",
 *       options: [{ label: "Cut", value: "cut" }, { label: "Pull", value: "pull" }], apply: ... },
 *     { key: "text", type: "text", value: "HELLO", rebuild: true }
 *   ],
 *   actions: [{ label: "Shake", run: function(ctx){ ... } }],
 *   setup: function(params){ ...; return { scene: scene, dispose: optionalCleanup }; },
 *   align: { x: "center", y: "top" },          // where the artwork sits in the window
 *   onFit: function(ctx, viewBox){ ... },      // after each resize of the canvas
 *   rebuildOnResize: false                     // rebuild rather than refit when the window changes
 * });
 *
 * Controls marked rebuild: true restart the scene when changed; the rest are applied live.
 * Every live slider also gets MiniGui's LFO, which swings the value around the slider's setting.
 * Reset restarts the scene from the page's original SVG, keeping the current settings.
 */
(function(){
	var SVG_NS = "http://www.w3.org/2000/svg";

	function start(options) {
		var controls = options.controls || [];
		var container = document.querySelector(options.container || "#container");
		var original = container.innerHTML;
		var ctx = null;

		var gui = new MiniGui({
			title: options.title || "Controls",
			idPrefix: "param-",
			onToggle: function(){ refit(); }
		});
		// The panel keeps the current settings; pages read them as params.
		var params = gui.values;

		controls.forEach(function(control){
			if (control.group) return gui.group(control.group);
			var spec = {
				key: control.key, label: control.label, value: control.value, tip: control.tip,
				onChange: function(value, info){ changed(control, value, info); }
			};
			if (control.type === "text") {
				spec.maxLength = control.maxlength;
				spec.block = true;
				gui.text(spec);
			} else if (control.type === "choice") {
				spec.options = control.options;
				spec.list = control.list || false;
				gui.choice(spec);
			} else {
				spec.min = control.min;
				spec.max = control.max;
				spec.step = control.step;
				spec.off = control.off;
				spec.format = control.format;
				// A setting that rebuilds the scene cannot be swung every frame.
				spec.lfo = !control.rebuild;
				gui.range(spec);
			}
		});

		function changed(control, value, info) {
			if (control.rebuild) {
				if (!info.live) rebuildSoon();
			} else if (ctx && control.apply) {
				control.apply(ctx, value);
			}
		}

		// Header tools: pause/play, save and print sit beside the collapse button.
		var playTool = gui.tool({ icon: "pause", label: "Pause (Space)", onClick: function(){ setPaused(!paused); } });
		gui.tool({ icon: "save", label: "Save as SVG", onClick: function(){
			if (ctx && ctx.scene.svg) download(exportSvg(ctx.scene.svg), fileName());
		} });
		gui.tool({ icon: "print", label: "Print the scene", onClick: function(){ window.print(); } });
		// Footer: page actions, then Reset and Defaults.
		(options.actions || []).forEach(function(action){
			gui.action({ label: action.label, tip: action.tip, onClick: function(){ if (ctx) action.run(ctx, params); } });
		});
		gui.action({ label: "Reset", tip: "Start the scene again (R)", primary: true, onClick: function(){ build(); } });
		gui.action({ label: "Defaults", tip: "Restore every setting", onClick: function(){
			gui.reset({ silent: true });
			build();
		} });
		gui.hint("R", "Press R to reset");

		document.addEventListener("keydown", function(event){
			var typing = /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName) && event.target.type !== "range";
			if (typing || event.metaKey || event.ctrlKey || event.altKey) return;
			if (event.key === "r" || event.key === "R") build();
			// Space toggles play, unless a button has focus (it would click that button too).
			if (event.key === " " && event.target.tagName !== "BUTTON") {
				event.preventDefault();
				setPaused(!paused);
			}
		});

		// Pause and play. A page can supply ctx.pause / ctx.play when the scene does not drive itself.
		var paused = false;
		function setPaused(value) {
			paused = value;
			playTool.setIcon(paused ? "play" : "pause", paused ? "Play (Space)" : "Pause (Space)").setPressed(paused);
			// LFOs stand still while the scene does.
			gui.lfoPaused = paused;
			if (!ctx) return;
			if (paused) (ctx.pause || ctx.scene.pause)();
			else (ctx.play || ctx.scene.play)();
		}

		// Print: lay the artwork out on US Letter paper, in whichever orientation suits its shape,
		// scaled to fill the sheet inside a three-quarter-inch margin, with the background to the edges.
		var pageStyle = document.createElement("style");
		document.head.appendChild(pageStyle);
		var PAGE = { short: 816, long: 1056, margin: 72 }; // 8.5 x 11 in, 0.75 in margin, at 96 px per inch
		var printing = false;
		var savedArtboard = null;
		window.addEventListener("beforeprint", function(){
			if (!ctx || !ctx.scene.svg || printing) return;
			printing = true;
			var scene = ctx.scene;
			var artboard = scene.contentBox;
			var art = drawingBox(scene.svg, artboard) || artboard || { width: window.innerWidth, height: window.innerHeight };
			// Frame the drawing for the page; the artboard comes back afterwards.
			savedArtboard = artboard;
			if (artboard) scene.contentBox = art;
			var landscape = art.width >= art.height;
			var width = landscape ? PAGE.long : PAGE.short;
			var height = landscape ? PAGE.short : PAGE.long;
			pageStyle.textContent =
				"@page { size: letter " + (landscape ? "landscape" : "portrait") + "; margin: 0; }" +
				"@media print { #container svg { width: " + width / 96 + "in !important; height: " + height / 96 + "in !important; } }";
			scene.holdFit = true;
			var m = PAGE.margin;
			scene.fitToArea(width, height, { top: m, right: m, bottom: m, left: m }, true);
		});
		window.addEventListener("afterprint", function(){
			if (!printing) return;
			printing = false;
			pageStyle.textContent = "";
			if (ctx) {
				ctx.scene.holdFit = false;
				if (savedArtboard) ctx.scene.contentBox = savedArtboard;
			}
			refit();
		});
		// Window width set aside for the panel. None: the panel floats over the artwork, which stays
		// centred in the whole window whether the panel is open, collapsed or hidden.
		function reserved() {
			return 0;
		}

		function refit() {
			if (!ctx) return;
			if (options.rebuildOnResize) return rebuildSoon();
			ctx.scene.fillInset.right = reserved();
			ctx.scene.fitToWindow();
		}

		var resizeTimer = null;
		window.addEventListener("resize", function(){
			if (!options.rebuildOnResize || !ctx || printing) return;
			clearTimeout(resizeTimer);
			resizeTimer = setTimeout(build, 200);
		});

		var rebuildTimer = null;
		function rebuildSoon() {
			clearTimeout(rebuildTimer);
			rebuildTimer = setTimeout(build, 150);
		}

		function applyAll() {
			controls.forEach(function(control){
				if (!control.group && control.apply) control.apply(ctx, params[control.key]);
			});
		}

		function build() {
			if (ctx) {
				ctx.scene.unload();
				if (ctx.dispose) ctx.dispose();
			}
			container.innerHTML = original;
			ctx = options.setup(params, { reserved: reserved });
			var scene = ctx.scene;
			scene.options.fillWindow = true;
			scene.fillInset.right = reserved();
			if (options.align) scene.fillAlign = options.align;
			var built = ctx;
			if (options.onFit) scene.onFit = function(viewBox){ options.onFit(built, viewBox); };
			applyAll();
			// Apply again once the SVG is parsed, for settings that act on its points and sticks.
			(function whenLoaded(){
				if (!ctx || ctx.scene !== scene) return;
				if (scene.isLoaded) applyAll();
				else requestAnimationFrame(whenLoaded);
			})();
			if (paused) (ctx.pause || scene.pause)();
			window.main = scene;
			window.ctx = ctx;
		}

		build();
		return { params: params, rebuild: build, get context() { return ctx; } };
	}

	/**
	 * The box around everything drawn, trimmed to the artboard so scenery that runs off it
	 * (cliffs, floors, background dust) does not count. Null if nothing is drawn.
	 */
	function drawingBox(svg, artboard) {
		var matrix = svg.getScreenCTM();
		if (!matrix) return null;
		var inverse = matrix.inverse();
		var box = null;
		svg.querySelectorAll("line, polyline, polygon, path, rect, circle, ellipse, text").forEach(function(shape){
			if (shape.closest("#Specks")) return;
			var style = getComputedStyle(shape);
			if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") return;
			var rect = shape.getBoundingClientRect();
			if (!rect.width && !rect.height) return;
			var a = new DOMPoint(rect.left, rect.top).matrixTransform(inverse);
			var b = new DOMPoint(rect.right, rect.bottom).matrixTransform(inverse);
			var left = Math.min(a.x, b.x), top = Math.min(a.y, b.y), right = Math.max(a.x, b.x), bottom = Math.max(a.y, b.y);
			if (artboard) {
				left = Math.max(left, artboard.x);
				top = Math.max(top, artboard.y);
				right = Math.min(right, artboard.x + artboard.width);
				bottom = Math.min(bottom, artboard.y + artboard.height);
				if (right <= left || bottom <= top) return;
			}
			box = box ? {
				left: Math.min(box.left, left), top: Math.min(box.top, top),
				right: Math.max(box.right, right), bottom: Math.max(box.bottom, bottom)
			} : { left: left, top: top, right: right, bottom: bottom };
		});
		if (!box) return null;
		return { x: box.left, y: box.top, width: Math.max(1, box.right - box.left), height: Math.max(1, box.bottom - box.top) };
	}

	// Presentation properties copied from the page's CSS onto each shape, so the file looks the same elsewhere.
	var STYLE_PROPERTIES = ["fill", "fill-opacity", "stroke", "stroke-width", "stroke-opacity", "stroke-linecap",
		"stroke-linejoin", "stroke-miterlimit", "stroke-dasharray", "opacity", "visibility", "display"];
	var SHAPES = /^(line|polyline|polygon|path|rect|circle|ellipse|text|tspan)$/;

	// Values that SVG assumes anyway, left out of the export.
	var DEFAULTS = { "fill-opacity": "1", "stroke-opacity": "1", "opacity": "1", "visibility": "visible", "display": "inline",
		"stroke-dasharray": "none", "stroke-miterlimit": "4", "stroke-linecap": "butt", "stroke-linejoin": "miter", "stroke-width": "1" };

	// "rgb(23, 20, 28)" or "rgba(…, 0.5)" to "#17141c" and its alpha; null for none, url(...) and the like.
	function hexColor(value) {
		var match = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/.exec(value);
		if (!match) return null;
		var hex = "#" + [match[1], match[2], match[3]].map(function(channel){
			return ("0" + Math.round(Number(channel)).toString(16)).slice(-2);
		}).join("");
		var alpha = match[4] == null ? 1 : /%$/.test(match[4]) ? parseFloat(match[4]) / 100 : Number(match[4]);
		return { hex: hex, alpha: alpha };
	}

	/** A standalone SVG of the scene as it is right now: current positions, page styles and background. */
	function exportSvg(svg) {
		var copy = svg.cloneNode(true);
		var originals = svg.querySelectorAll("*");
		var copies = copy.querySelectorAll("*");
		for (var i = 0; i < originals.length; i++) {
			var original = originals[i];
			var target = copies[i];
			if (!SHAPES.test(original.localName)) continue;
			var computed = getComputedStyle(original);
			STYLE_PROPERTIES.forEach(function(property){
				var value = computed.getPropertyValue(property).trim();
				if (property === "stroke-width") value = value.replace(/px$/, "");
				if (property === "fill" || property === "stroke") {
					var color = hexColor(value);
					if (color) {
						value = color.hex;
						// Transparency in the colour becomes an opacity attribute.
						if (color.alpha < 1) {
							var opacity = property + "-opacity";
							var current = parseFloat(computed.getPropertyValue(opacity)) || 1;
							target.setAttribute(opacity, String(Math.round(current * color.alpha * 1000) / 1000));
						}
					}
				}
				if (!value || DEFAULTS[property] === value) {
					target.removeAttribute(property);
					return;
				}
				if (/-opacity$/.test(property) && target.hasAttribute(property) && value === "1") return;
				target.setAttribute(property, value);
			});
			target.removeAttribute("style");
		}

		var box = svg.viewBox.baseVal;
		copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
		copy.setAttribute("width", String(Math.round(box.width)));
		copy.setAttribute("height", String(Math.round(box.height)));
		copy.removeAttribute("style");
		// The page background becomes a rectangle behind everything.
		var background = getComputedStyle(document.body).backgroundColor;
		if (background && background !== "rgba(0, 0, 0, 0)" && background !== "transparent") {
			var rect = document.createElementNS(SVG_NS, "rect");
			rect.setAttribute("x", box.x);
			rect.setAttribute("y", box.y);
			rect.setAttribute("width", box.width);
			rect.setAttribute("height", box.height);
			var color = hexColor(background);
			rect.setAttribute("fill", color ? color.hex : background);
			copy.insertBefore(rect, copy.firstChild);
		}
		return '<?xml version="1.0" encoding="utf-8"?>\n' + new XMLSerializer().serializeToString(copy);
	}

	function fileName() {
		var page = (location.pathname.split("/").pop() || "scene").replace(/\.html?$/, "");
		var stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
		return page + "-" + stamp + ".svg";
	}

	function download(text, name) {
		var url = URL.createObjectURL(new Blob([text], { type: "image/svg+xml" }));
		var link = document.createElement("a");
		link.href = url;
		link.download = name;
		document.body.appendChild(link);
		link.click();
		link.remove();
		setTimeout(function(){ URL.revokeObjectURL(url); }, 1000);
	}

	// Scatters faint dots over a box of an SVG, behind everything else.
	function specks(svg, box, density, color) {
		var old = svg.querySelector("#Specks");
		if (old) old.remove();
		var group = document.createElementNS(SVG_NS, "g");
		group.id = "Specks";
		var count = Math.round(box.width * box.height / (density || 9000));
		for (var i = 0; i < count; i++) {
			var dot = document.createElementNS(SVG_NS, "circle");
			dot.setAttribute("cx", (box.x + Math.random() * box.width).toFixed(1));
			dot.setAttribute("cy", (box.y + Math.random() * box.height).toFixed(1));
			dot.setAttribute("r", (0.5 + Math.random() * 0.9).toFixed(2));
			dot.setAttribute("opacity", (0.25 + Math.random() * 0.6).toFixed(2));
			if (color) dot.setAttribute("fill", color);
			group.appendChild(dot);
		}
		svg.insertBefore(group, svg.firstChild);
	}

	// Ready-made controls for the common plugins. They expect ctx.wind, ctx.mouse and ctx.gravity.
	var presets = {
		wind: function(strength, scale, speed, maxStrength) {
			return [
				{ group: "Wind" },
				{ key: "windStrength", label: "Strength", min: 0, max: maxStrength || Math.max(0.05, strength * 4), step: 0.0005, value: strength,
					tip: "Force of the noise-driven wind", apply: function(ctx, v){ ctx.wind.strength = v; } },
				{ key: "windScale", label: "Scale", min: 0.0005, max: 0.03, step: 0.0005, value: scale,
					tip: "Higher values give smaller, choppier gusts", apply: function(ctx, v){ ctx.wind.zoom = v; } },
				{ key: "windSpeed", label: "Speed", min: 0, max: 0.05, step: 0.001, value: speed,
					tip: "How fast the gusts change", apply: function(ctx, v){ ctx.wind.speed = v; } }
			];
		},
		mouse: function(hover, press, max) {
			return [
				{ group: "Mouse" },
				{ key: "mouseHover", label: "Hover", min: 0, max: max || Math.max(0.02, hover * 4), step: 0.0005, value: hover,
					tip: "Pull toward the cursor while it moves", apply: function(ctx, v){ ctx.mouse.strength = v; } },
				{ key: "mousePress", label: "Press", min: 0, max: max || Math.max(0.05, press * 4), step: 0.0005, value: press,
					tip: "Pull toward the cursor while the button is held", apply: function(ctx, v){ ctx.mouse.downStrength = v; } }
			];
		},
		gravity: function(value, min, max) {
			return { key: "gravity", label: "Gravity", min: min == null ? 0 : min, max: max || 0.06, step: 0.001, value: value,
				tip: "Downward pull (negative pulls up)", apply: function(ctx, v){ ctx.gravity.y = v; } };
		},
		damping: function(value) {
			return { key: "damping", label: "Damping", min: 0, max: 0.2, step: 0.001, value: value,
				tip: "How quickly motion settles", apply: function(ctx, v){ ctx.scene.setFriction(1 - v); } };
		},
		tear: function(value) {
			return { key: "tear", label: "Tear", min: 1, max: 5, step: 0.05, value: value, off: true,
				tip: "Sticks snap past this multiple of their length; off never tears",
				apply: function(ctx, v){ ctx.scene.setTearFactor(v > 1 ? v : 0); } };
		},
		passes: function(value) {
			return { key: "passes", label: "Passes", min: 1, max: 20, step: 1, value: value,
				tip: "Solver passes per frame: more makes sticks stretch less",
				apply: function(ctx, v){ ctx.scene.options.constraintIterations = v; } };
		}
	};

	window.DemoKit = { start: start, specks: specks, presets: presets, exportSvg: exportSvg };
})();
