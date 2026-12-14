/*
 * Editor document: an SVG whose top-level groups are layers. A layer's id prefix is the physics
 * engine's group convention (Verlets, Rigid, Locks...), so whatever is drawn in it plays the same way
 * in svg.Scene. Also: importing and sanitising files, saving them out, and turning shapes into
 * the straight-line forms each kind of layer can simulate.
 */
(() => {
	"use strict";
	const Editor = window.Editor;
	const G = Editor.geom;
	const SVG_NS = G.SVG_NS;

	/**
	 * Layer kinds. `form` says what the engine reads there:
	 *   stick  lines and polylines become sticks       rigid  each child moves as one piece
	 *   soft   polygons that keep their shape          ride   vertices that ride on points
	 *   pin    circles that mark a point               art    nothing; drawn as is
	 */
	const KINDS = [
		{ id: "art", prefix: "Art", label: "Art", form: "art", order: 0, color: "#9aa0a6",
			tip: "Plain artwork: drawn, never simulated" },
		{ id: "verlets", prefix: "Verlets", label: "Verlets", form: "stick", order: 1, color: "#5ac8fa",
			tip: "Lines and polylines become sticks. Endpoints that touch are joined, so strings, ropes and webs hang together" },
		{ id: "hidden", prefix: "HiddenVerlets", label: "Hidden", form: "stick", order: 1, color: "#64d2ff",
			tip: "Sticks that brace the structure but are removed while playing" },
		{ id: "rigid", prefix: "Rigid", label: "Rigid", form: "rigid", order: 2, color: "#ffd60a",
			tip: "Each shape (or group) moves and turns as one piece. Stiffness below 1 makes it springy" },
		{ id: "soft", prefix: "SoftBodies", label: "Soft", form: "soft", order: 2, color: "#ff9f0a",
			tip: "Closed outlines that hold themselves together and squash. Stiffness sets how firmly" },
		{ id: "rubber", prefix: "RubberPoints", label: "Rubber", form: "ride", order: 2, color: "#bf5af2",
			tip: "Shapes whose vertices ride on the sticks' points and spring back to where they were drawn" },
		{ id: "points", prefix: "Points", label: "Points", form: "ride", order: 2, color: "#af52de",
			tip: "Shapes whose vertices ride on existing points, without sticks of their own" },
		{ id: "wind", prefix: "Wind", label: "Wind", form: "pin", order: 3, color: "#30d158",
			tip: "Circles mark the points that catch the wind (Wind › Target: Markers)" },
		{ id: "locks", prefix: "Locks", label: "Locks", form: "pin", order: 4, color: "#ff453a",
			tip: "Circles pin the point at their centre so it never moves" },
	];
	// Checked longest first: "HiddenVerlets" and "RubberPoints" also end in other kinds' names.
	const BY_PREFIX = [...KINDS].filter(k => k.id !== "art").sort((a, b) => b.prefix.length - a.prefix.length);
	const ART = KINDS[0];

	function kindOf(layer) {
		const id = (layer && layer.id) || "";
		return BY_PREFIX.find(kind => id.startsWith(kind.prefix)) || ART;
	}
	const kindById = id => KINDS.find(kind => kind.id === id) || ART;

	const NON_LAYERS = /^(defs|style|title|desc|metadata|script)$/;
	const layersOf = root => [...root.children].filter(child => child.localName === "g");

	function make(tag, attributes = {}, parent = null) {
		const element = document.createElementNS(SVG_NS, tag);
		for (const [name, value] of Object.entries(attributes)) {
			if (value != null) element.setAttribute(name, typeof value === "number" ? G.fmt(value) : value);
		}
		if (parent) parent.appendChild(element);
		return element;
	}

	function uniqueId(root, base) {
		const taken = new Set([...root.querySelectorAll("[id]")].map(element => element.id));
		if (!taken.has(base)) return base;
		for (let i = 2; ; i++) if (!taken.has(base + "-" + i)) return base + "-" + i;
	}

	/** A new layer of this kind, slotted in among the others by kind (art at the back, pins on top). */
	function createLayer(root, kindId, name) {
		const kind = kindById(kindId);
		const layer = make("g", { id: uniqueId(root, name || kind.prefix) });
		const after = layersOf(root).find(other => kindOf(other).order > kind.order);
		root.insertBefore(layer, after || null);
		return layer;
	}

	/** The top-level layer an element sits in. */
	function layerOf(root, element) {
		let node = element;
		while (node && node.parentElement !== root) node = node.parentElement;
		return node && node.localName === "g" ? node : null;
	}

	/** The artboard: the viewBox, else width × height, else 800 × 600. */
	function artboardOf(svg) {
		const box = svg.viewBox && svg.viewBox.baseVal;
		if (box && box.width > 0 && box.height > 0) return { x: box.x, y: box.y, width: box.width, height: box.height };
		const width = parseFloat(svg.getAttribute("width")) || 800;
		const height = parseFloat(svg.getAttribute("height")) || 600;
		return { x: 0, y: 0, width, height };
	}

	// Importing --------------------------------------------------------------------------------------

	/** Removes script and anything that could run code once the drawing is on the page. */
	function sanitize(root) {
		for (const element of root.querySelectorAll("script, foreignObject, iframe, object, embed")) element.remove();
		for (const element of [root, ...root.querySelectorAll("*")]) {
			for (const attribute of [...element.attributes]) {
				const name = attribute.name.toLowerCase();
				const value = attribute.value.replace(/[\s\u0000-\u001f]/g, "").toLowerCase();
				if (name.startsWith("on")) element.removeAttribute(attribute.name);
				else if (/(^|:)href$/.test(name) && (value.startsWith("javascript:") || value.startsWith("data:text/html"))) element.removeAttribute(attribute.name);
				else if (name === "style" && /expression\(|javascript:/i.test(attribute.value)) element.removeAttribute(attribute.name);
			}
		}
	}

	/** Parses SVG markup into an <svg> element ready for this page, or throws with a reason. */
	function parse(text) {
		const parsed = new DOMParser().parseFromString(text, "image/svg+xml");
		const error = parsed.querySelector("parsererror");
		if (error) throw new Error("This file isn't valid SVG.");
		const source = parsed.documentElement;
		if (!source || source.localName !== "svg") throw new Error("No <svg> element found in this file.");
		const svg = document.importNode(source, true);
		sanitize(svg);
		return svg;
	}

	/**
	 * Shapes an imported SVG into the editor's model: every top-level item lives in a layer group with an
	 * id; physics groups wrapped in other groups (as some editors export them) are lifted to the top; and
	 * transforms inside physics layers are written into the shapes, since the engine ignores them.
	 */
	function normalize(svg) {
		const artboard = artboardOf(svg);
		svg.setAttribute("viewBox", [artboard.x, artboard.y, artboard.width, artboard.height].map(G.fmt).join(" "));
		svg.removeAttribute("style");

		// Lift physics groups out of plain wrapper groups, keeping their place and the wrappers' transforms.
		const lift = group => {
			for (const child of [...group.children]) {
				if (child.localName !== "g") continue;
				if (kindOf(child) !== ART) {
					const m = G.toRoot(group, svg);
					if (!G.isIdentity(m)) G.transformElement(child, m);
					let top = group;
					while (top.parentElement !== svg) top = top.parentElement;
					svg.insertBefore(child, top);
				} else {
					lift(child);
				}
			}
		};
		for (const layer of layersOf(svg)) if (kindOf(layer) === ART) lift(layer);

		// Loose shapes at the top level go into Art layers, one for each run of them.
		let loose = null;
		for (const child of [...svg.children]) {
			if (child.localName === "g") { loose = null; continue; }
			if (NON_LAYERS.test(child.localName)) continue;
			if (!loose) {
				loose = make("g", { id: uniqueId(svg, "Art") });
				svg.insertBefore(loose, child);
			}
			loose.appendChild(child);
		}
		for (const [index, layer] of layersOf(svg).entries()) {
			if (!layer.id) layer.id = uniqueId(svg, "Layer " + (index + 1));
		}
		// The engine reads raw coordinates, so physics layers must not carry transforms.
		for (const layer of layersOf(svg)) {
			if (kindOf(layer) === ART) continue;
			const m = G.ownMatrix(layer);
			layer.removeAttribute("transform");
			for (const child of [...layer.children]) {
				if (!G.isIdentity(m) || child.hasAttribute("transform") || child.querySelector("[transform]")) G.transformElement(child, m);
			}
		}
		return svg;
	}

	function blank(width = 800, height = 600) {
		const svg = make("svg", { xmlns: SVG_NS, viewBox: `0 0 ${width} ${height}`, width, height });
		make("g", { id: "Art" }, svg);
		make("g", { id: "Verlets" }, svg);
		make("g", { id: "Locks" }, svg);
		return svg;
	}

	// Saving -----------------------------------------------------------------------------------------

	/**
	 * The document as standalone SVG markup. keepEditorState keeps hidden-layer flags (for undo and
	 * autosave); a file for elsewhere drops every editor attribute.
	 */
	function serialize(root, { keepEditorState = false, settings = null } = {}) {
		const copy = root.cloneNode(true);
		for (const element of [copy, ...copy.querySelectorAll("*")]) {
			for (const attribute of [...element.attributes]) {
				if (attribute.name === "data-ed-id" || (!keepEditorState && attribute.name.startsWith("data-ed-"))) {
					element.removeAttribute(attribute.name);
				}
			}
		}
		const box = artboardOf(root);
		for (const name of ["x", "y", "overflow", "class", "style", "data-sim", "pointer-events"]) copy.removeAttribute(name);
		copy.setAttribute("xmlns", SVG_NS);
		copy.setAttribute("width", G.fmt(box.width));
		copy.setAttribute("height", G.fmt(box.height));
		if (settings) copy.setAttribute("data-sim", JSON.stringify(settings));
		const markup = new XMLSerializer().serializeToString(copy);
		return keepEditorState ? markup : '<?xml version="1.0" encoding="utf-8"?>\n' + markup + "\n";
	}

	// Physics forms ----------------------------------------------------------------------------------

	const PRESENTATION = ["fill", "fill-opacity", "fill-rule", "stroke", "stroke-width", "stroke-opacity", "stroke-linecap",
		"stroke-linejoin", "stroke-miterlimit", "stroke-dasharray", "opacity", "class", "style", "data-stiffness"];

	function copyPresentation(from, to) {
		for (const name of PRESENTATION) if (from.hasAttribute(name)) to.setAttribute(name, from.getAttribute(name));
		return to;
	}

	/** What the engine reads in a layer of this form; a group counts if anything inside it does. */
	function isSimulated(element, form) {
		const tag = element.localName;
		if (tag === "g") return [...element.children].some(child => isSimulated(child, form));
		switch (form) {
			case "stick": return tag === "line" || tag === "polyline";
			case "rigid": return /^(line|polyline|polygon)$/.test(tag) || (tag === "path" && G.engineReadsPath(element.getAttribute("d")));
			case "soft": return tag === "polygon" || tag === "polyline";
			case "ride": return /^(line|polyline|polygon)$/.test(tag) || (tag === "path" && G.engineReadsPath(element.getAttribute("d")));
			case "pin": return tag === "circle" || tag === "ellipse";
			default: return true;
		}
	}

	/**
	 * Rewrites a shape (or every shape in a group) as the straight-line elements a layer of this form
	 * simulates: curves are cut into segments about `detail` units long, closed outlines become polygons
	 * (or, for sticks, polylines that end where they start). Text is left for the font converter.
	 * Returns the elements that now stand in its place.
	 */
	function makeReady(element, form, detail = 10) {
		if (form === "art" || form === "pin") return [element];
		const tag = element.localName;
		if (tag === "g") {
			for (const child of [...element.children]) makeReady(child, form, detail);
			return [element];
		}
		if (isSimulated(element, form)) return [element];
		const segments = G.elementSegments(element);
		if (!segments) return [element];
		const own = G.ownMatrix(element);
		const polys = G.flattenSegments(G.transformSegments(segments, own), detail).filter(poly => poly.points.length > 1);
		if (!polys.length) return [element];
		// A filled shape with no outline would vanish once it becomes bare lines, so its fill becomes the line colour.
		const style = element.isConnected ? getComputedStyle(element) : null;
		const stroke = element.getAttribute("stroke") || (style && style.stroke) || "none";
		const fill = element.getAttribute("fill") || (style && style.fill) || "#000";
		const outlineFrom = stroke === "none" && fill !== "none" ? fill : null;
		const shapes = polys.map(({ points, closed }) => {
			let shape;
			if (form === "stick") {
				const run = closed ? [...points, points[0]] : points;
				shape = run.length === 2
					? make("line", { x1: run[0][0], y1: run[0][1], x2: run[1][0], y2: run[1][1] })
					: make("polyline", { points: G.pointsAttr(run) });
				shape.setAttribute("fill", "none");
			} else {
				shape = make(closed ? "polygon" : "polyline", { points: G.pointsAttr(points) });
			}
			copyPresentation(element, shape);
			if (form === "stick") shape.setAttribute("fill", "none");
			if (!closed && shape.localName === "polyline" && !element.hasAttribute("fill")) shape.setAttribute("fill", "none");
			if (outlineFrom && shape.getAttribute("fill") === "none") {
				shape.setAttribute("stroke", outlineFrom);
				if (!shape.hasAttribute("stroke-width")) shape.setAttribute("stroke-width", "1.5");
				shape.style.removeProperty("stroke");
			}
			return shape;
		});
		if (element.id) shapes[0].id = element.id;
		for (const shape of shapes) element.parentNode.insertBefore(shape, element);
		element.remove();
		// A shape with holes stays one piece in a Rigid layer by sharing a group.
		if (form === "rigid" && shapes.length > 1) {
			const group = make("g");
			shapes[0].parentNode.insertBefore(group, shapes[0]);
			for (const shape of shapes) group.appendChild(shape);
			return [group];
		}
		return shapes;
	}

	/** Points of a regular polygon (or an ellipse approximated by one). */
	function ellipsePoints(cx, cy, rx, ry, sides) {
		const points = [];
		for (let i = 0; i < sides; i++) {
			const a = -Math.PI / 2 + i * Math.PI * 2 / sides;
			points.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
		}
		return points;
	}

	/** Splits each edge into n equal pieces, so a drawn line becomes a chain of sticks. */
	function subdividePoints(points, n, closed = false) {
		if (n <= 1 || points.length < 2) return points;
		const result = [];
		const count = closed ? points.length : points.length - 1;
		for (let i = 0; i < count; i++) {
			const [ax, ay] = points[i];
			const [bx, by] = points[(i + 1) % points.length];
			for (let s = 0; s < n; s++) result.push([ax + (bx - ax) * s / n, ay + (by - ay) * s / n]);
		}
		if (!closed) result.push(points[points.length - 1]);
		return result;
	}

	Editor.doc = {
		KINDS, kindOf, kindById, layersOf, layerOf, createLayer, uniqueId, artboardOf, make, parse, normalize,
		sanitize, blank, serialize, isSimulated, makeReady, ellipsePoints, subdividePoints, copyPresentation,
	};
})();
