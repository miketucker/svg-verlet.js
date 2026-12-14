/*
 * SvgVerlet Editor: a small vector editor whose layers are the physics engine's groups, so a drawing
 * can be played, paused and reset in place. Uses geometry.js, document.js, fonts.js and sim.js.
 *
 * The document is an <svg> nested in the editor's canvas; overlays (selection, handles, previews) are
 * drawn in a separate group above it and never saved. Every finished edit is a snapshot for undo and is
 * autosaved to localStorage.
 */
(() => {
	"use strict";
	const Editor = window.Editor;
	const G = Editor.geom;
	const D = Editor.doc;
	const F = Editor.fonts;

	const STORAGE_KEY = "svgverlet-editor/v1";
	const TESTBED_URL = "svg/grass.svg";
	// The External SVG demo's settings, so the testbed plays as it does there.
	const TESTBED_SETTINGS = {
		gravity: -0.1, gravityX: 0, damping: 0, passes: 1, tear: 1, subdivide: 1, bounds: false,
		windMode: "noise", windTarget: "markers", windStrength: 0.05, windScale: 0.002, windSpeed: 0.01, windGust: 1,
		pointer: "pull", pullHover: 0.004, pullPress: 0.01, grabRadius: 24, showPins: true,
	};
	const HISTORY_LIMIT = 100;
	const LOCK_STYLE = { fill: "#ff3b30", "fill-opacity": 0.55 };
	const WIND_STYLE = { fill: "#30d158", "fill-opacity": 0.55 };
	const PIN_RADIUS = 6;
	const SHAPES = "line, polyline, polygon, path, rect, circle, ellipse, text";

	// DOM ---------------------------------------------------------------------------------------------

	const $ = id => document.getElementById(id);
	const canvas = $("canvas");
	const editorSvg = $("editor");
	const under = $("ed-under");
	const over = $("ed-over");
	const artboardRect = $("ed-artboard");
	const gridRect = $("ed-grid");
	const gridPattern = $("ed-grid-pattern");
	const stage = $("stage");

	// State -------------------------------------------------------------------------------------------

	const state = {
		root: null,
		fileName: "drawing",
		tool: "select",
		selection: [],
		activeLayerId: null,
		view: { x: 0, y: 0, zoom: 1 },
		hover: null,
		drag: null,
		pen: null,
		activeNode: null,
		snapMark: null,
		version: 0,
		style: { fillOn: true, fill: "#5b8def", strokeOn: true, stroke: "#26282c", strokeWidth: 2, opacity: 1 },
		text: { family: F.DEFAULT_FAMILY, size: 48, anchor: "start" },
		options: { segments: 1, sides: 24, detail: 5, snap: true, grid: 0 },
		pasteCount: 0,
		lastCopied: null,
		editingText: null,
	};

	const sim = new Editor.Simulator(stage);
	sim.onLoaded = () => drawOverlay();

	// View --------------------------------------------------------------------------------------------

	let canvasBox = canvas.getBoundingClientRect();
	const px = n => n / state.view.zoom;

	function toDoc(clientX, clientY) {
		return { x: state.view.x + (clientX - canvasBox.left) / state.view.zoom, y: state.view.y + (clientY - canvasBox.top) / state.view.zoom };
	}
	const toScreen = (x, y) => ({ x: (x - state.view.x) * state.view.zoom, y: (y - state.view.y) * state.view.zoom });

	function viewBox() {
		const { x, y, zoom } = state.view;
		return { x, y, w: canvasBox.width / zoom, h: canvasBox.height / zoom, width: canvasBox.width, height: canvasBox.height };
	}

	function applyView() {
		canvasBox = canvas.getBoundingClientRect();
		const v = viewBox();
		editorSvg.setAttribute("viewBox", [v.x, v.y, v.w, v.h].join(" "));
		sim.setView(v);
		drawGrid();
		drawOverlay();
		$("zoom").textContent = Math.round(state.view.zoom * 100) + "%";
		if (state.editingText) positionTextInput();
	}

	/** The free middle of the canvas, clear of the floating panels. */
	function freeArea() {
		const side = $("side").getBoundingClientRect();
		const left = 72;
		const right = side.width ? canvasBox.width - (side.left - canvasBox.left) + 12 : 24;
		return { left, right: Math.max(24, right), top: 16, bottom: 40 };
	}

	function fitView() {
		canvasBox = canvas.getBoundingClientRect();
		const box = D.artboardOf(state.root);
		const inset = freeArea();
		const width = Math.max(100, canvasBox.width - inset.left - inset.right);
		const height = Math.max(100, canvasBox.height - inset.top - inset.bottom);
		const zoom = Math.min(8, Math.max(0.05, Math.min(width / box.width, height / box.height) * 0.92));
		state.view.zoom = zoom;
		state.view.x = box.x - (inset.left + (width - box.width * zoom) / 2) / zoom;
		state.view.y = box.y - (inset.top + (height - box.height * zoom) / 2) / zoom;
		applyView();
	}

	function zoomBy(factor, clientX = canvasBox.left + canvasBox.width / 2, clientY = canvasBox.top + canvasBox.height / 2) {
		const p = toDoc(clientX, clientY);
		const zoom = Math.min(32, Math.max(0.05, state.view.zoom * factor));
		state.view.zoom = zoom;
		state.view.x = p.x - (clientX - canvasBox.left) / zoom;
		state.view.y = p.y - (clientY - canvasBox.top) / zoom;
		applyView();
	}

	function drawGrid() {
		const size = state.options.grid;
		const box = state.root ? D.artboardOf(state.root) : { x: 0, y: 0, width: 0, height: 0 };
		for (const rect of [artboardRect, gridRect]) {
			rect.setAttribute("x", box.x);
			rect.setAttribute("y", box.y);
			rect.setAttribute("width", box.width);
			rect.setAttribute("height", box.height);
		}
		gridRect.style.display = size > 0 ? "" : "none";
		if (size > 0) {
			gridPattern.setAttribute("width", size);
			gridPattern.setAttribute("height", size);
			gridPattern.setAttribute("x", box.x);
			gridPattern.setAttribute("y", box.y);
			gridPattern.firstElementChild.setAttribute("d", `M${size} 0H0V${size}`);
			gridPattern.firstElementChild.setAttribute("stroke-width", px(1));
		}
	}

	// Document, history and autosave -----------------------------------------------------------------

	const history = { stack: [], index: -1 };
	const layers = () => D.layersOf(state.root);
	const isVisible = layer => !layer.hasAttribute("data-ed-hidden");
	const snapshot = () => D.serialize(state.root, { keepEditorState: true });

	function activeLayer() {
		const all = layers();
		return all.find(layer => layer.id === state.activeLayerId) || null;
	}

	function setActiveLayer(layer) {
		if (!layer || state.activeLayerId === layer.id) return;
		state.activeLayerId = layer.id;
		renderLayers();
	}

	/** Puts an <svg> in the editor as the document. */
	function mount(svg, { fit = false } = {}) {
		stopSim();
		finishText();
		if (state.root) state.root.remove();
		const box = D.artboardOf(svg);
		svg.setAttribute("data-ed-root", "");
		svg.setAttribute("x", box.x);
		svg.setAttribute("y", box.y);
		svg.setAttribute("width", box.width);
		svg.setAttribute("height", box.height);
		svg.setAttribute("overflow", "visible");
		editorSvg.insertBefore(svg, over);
		state.root = svg;
		state.selection = [];
		state.hover = null;
		state.activeNode = null;
		state.pen = null;
		if (!activeLayer()) {
			// Prefer the top physics layer, then the top layer that isn't only pins.
			const all = [...layers()].reverse();
			const pick = all.find(layer => !/^(pin|art)$/.test(D.kindOf(layer).form)) || all.find(layer => D.kindOf(layer).form !== "pin") || all[0];
			state.activeLayerId = pick ? pick.id : null;
		}
		if (fit) fitView();
		else applyView();
	}

	/** Records the document as it is now, as one step of undo, then refreshes and autosaves. */
	function commit() {
		clearTimeout(commitTimer);
		commitTimer = null;
		const markup = snapshot();
		if (history.stack[history.index] !== markup) {
			history.stack.splice(history.index + 1);
			history.stack.push(markup);
			if (history.stack.length > HISTORY_LIMIT) history.stack.shift();
			history.index = history.stack.length - 1;
		}
		changed();
	}

	let commitTimer = null;
	/** For changes that come in streams (sliders, nudges): one undo step once they stop. */
	function commitSoon() {
		clearTimeout(commitTimer);
		commitTimer = setTimeout(commit, 350);
		state.version++;
		drawOverlay();
	}

	function changed() {
		state.version++;
		state.selection = state.selection.filter(element => element.isConnected);
		scheduleSave();
		renderLayers();
		updateInspector();
		drawOverlay();
		updateTopbar();
	}

	function restore(markup) {
		const activeId = state.activeLayerId;
		const view = { ...state.view };
		mount(D.parse(markup));
		state.view = view;
		if (layers().some(layer => layer.id === activeId)) state.activeLayerId = activeId;
		applyView();
		changed();
	}

	function resetHistory() {
		history.stack = [snapshot()];
		history.index = 0;
		changed();
	}

	function undo() {
		if (commitTimer) commit();
		if (history.index <= 0) return status("Nothing to undo");
		stopSim();
		history.index--;
		restore(history.stack[history.index]);
	}

	function redo() {
		if (history.index >= history.stack.length - 1) return status("Nothing to redo");
		stopSim();
		history.index++;
		restore(history.stack[history.index]);
	}

	let saveTimer = null;
	function scheduleSave() {
		clearTimeout(saveTimer);
		saveTimer = setTimeout(saveNow, 400);
		setSaveState("pending");
	}

	function saveNow() {
		clearTimeout(saveTimer);
		saveTimer = null;
		if (!state.root) return;
		try {
			localStorage.setItem(STORAGE_KEY, JSON.stringify({
				version: 1,
				svg: snapshot(),
				name: state.fileName,
				settings: simGui.save(),
				view: state.view,
				activeLayer: state.activeLayerId,
				style: state.style,
				text: state.text,
				options: state.options,
				savedAt: Date.now(),
			}));
			setSaveState("saved");
		} catch (error) {
			setSaveState("failed");
			status("Autosave failed: the drawing is too large for local storage. Export it to keep it.", "error");
		}
	}

	function setSaveState(value) {
		const label = $("autosave");
		label.dataset.state = value;
		label.textContent = value === "saved" ? "Saved locally" : value === "failed" ? "Not saved" : "Saving…";
		label.title = value === "saved" ? "Autosaved to this browser's local storage at " + new Date().toLocaleTimeString() : "";
	}

	function loadSaved() {
		let saved = null;
		try {
			saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
		} catch (error) { /* corrupt or blocked: start fresh */ }
		if (!saved || !saved.svg) return false;
		try {
			const svg = D.parse(saved.svg);
			Object.assign(state.style, saved.style || {});
			Object.assign(state.text, saved.text || {});
			Object.assign(state.options, saved.options || {});
			if (!F.findFont(state.text.family)) state.text.family = F.DEFAULT_FAMILY;
			state.fileName = saved.name || "drawing";
			if (saved.settings) loadSettings(saved.settings);
			state.activeLayerId = saved.activeLayer || null;
			mount(svg);
			if (saved.view && saved.view.zoom) {
				state.view = { x: saved.view.x, y: saved.view.y, zoom: saved.view.zoom };
				applyView();
			} else {
				fitView();
			}
			status("Restored your drawing from local storage");
			return true;
		} catch (error) {
			return false;
		}
	}

	/** Opens SVG markup as the document, or adds it to the current one. */
	function openMarkup(markup, name, { merge = false, settings = null, offset = 0 } = {}) {
		let svg;
		try {
			svg = D.normalize(D.parse(markup));
		} catch (error) {
			status(error.message, "error");
			return false;
		}
		let simSettings = settings;
		if (!simSettings && svg.hasAttribute("data-sim")) {
			try { simSettings = JSON.parse(svg.getAttribute("data-sim")); } catch (error) { /* ignore */ }
		}
		svg.removeAttribute("data-sim");
		if (merge) {
			const added = mergeInto(svg, offset);
			select(added);
			commit();
			status(`Added ${added.length} item${added.length === 1 ? "" : "s"}${name ? " from " + name : ""}`);
			return true;
		}
		if (simSettings) loadSettings({ values: simSettings.values || simSettings });
		state.fileName = (name || "drawing").replace(/\.svg$/i, "");
		state.activeLayerId = null;
		mount(svg, { fit: true });
		commit();
		const count = svg.querySelectorAll(SHAPES).length;
		status(`Opened ${name || "drawing"}: ${layers().length} layers, ${count} shapes. ⌘Z undoes`);
		return true;
	}

	/** Moves an imported drawing's layers into the document, joining layers of the same name. */
	function mergeInto(svg, offset = 0) {
		const added = [];
		for (const child of [...svg.children]) {
			if (child.localName === "defs" || child.localName === "style") {
				state.root.insertBefore(child, state.root.firstChild);
				continue;
			}
			if (child.localName !== "g") continue;
			let target = layers().find(layer => layer.id === child.id);
			if (!target) {
				target = D.createLayer(state.root, D.kindOf(child).id, child.id);
				for (const attribute of child.attributes) if (attribute.name !== "id") target.setAttribute(attribute.name, attribute.value);
			}
			for (const element of [...child.children]) {
				const moved = offset ? G.transformElement(element, G.translate(offset, offset)) : element;
				target.appendChild(moved);
				added.push(moved);
			}
		}
		return added;
	}

	async function loadTestbed() {
		try {
			const response = await fetch(TESTBED_URL, { cache: "no-cache" });
			if (!response.ok) throw new Error(response.statusText);
			const markup = await response.text();
			openMarkup(markup, "grass.svg", { settings: TESTBED_SETTINGS });
			status("Loaded the External SVG demo's grass.svg as a testbed. Press Space to play");
		} catch (error) {
			if (!state.root) {
				newDocument(false);
				resetHistory();
			}
			status("Couldn't load the testbed (svg/grass.svg). Serve the www folder over HTTP to fetch it.", "error");
		}
	}

	function newDocument(record = true) {
		const box = state.root ? D.artboardOf(state.root) : { width: 800, height: 600 };
		state.fileName = "untitled";
		state.activeLayerId = "Verlets";
		// Physics settings belong to a drawing (Export SVG stores them in it), so a new one starts from the defaults.
		loadSettings({ values: Editor.SIM_DEFAULTS });
		mount(D.blank(box.width, box.height), { fit: true });
		if (record) {
			commit();
			status("New drawing. ⌘Z brings the last one back");
		}
	}

	function download(text, name, type = "image/svg+xml") {
		const url = URL.createObjectURL(new Blob([text], { type }));
		const link = document.createElement("a");
		link.href = url;
		link.download = name;
		document.body.appendChild(link);
		link.click();
		link.remove();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	}

	function exportSvg() {
		finishText();
		download(D.serialize(state.root, { settings: simGui.save().values }), (state.fileName || "drawing") + ".svg");
		status("Exported " + (state.fileName || "drawing") + ".svg (physics settings are stored in it)");
	}

	function exportPose() {
		if (!sim.running) return status("Play the simulation first, then export the pose you like");
		download(sim.pose(state.root), (state.fileName || "drawing") + "-pose.svg");
		status("Exported the current pose");
	}

	// Geometry of document elements -------------------------------------------------------------------

	const polyCache = new WeakMap();
	const CONTAINERS = /^(g|a|switch)$/;
	const NOT_DRAWN = /^(defs|style|title|desc|metadata|clipPath|mask|linearGradient|radialGradient|pattern|symbol|marker|filter|script)$/;

	/** An element's outline in document coordinates, as polylines. */
	function docPolys(element) {
		const tag = element.localName;
		if (CONTAINERS.test(tag)) return [...element.children].flatMap(docPolys);
		if (NOT_DRAWN.test(tag)) return [];
		const m = G.toRoot(element, state.root);
		const names = G.GEOMETRY[tag];
		if (names) {
			const key = names.map(name => element.getAttribute(name)).join("|") + "|" + m.join(",");
			const cached = polyCache.get(element);
			if (cached && cached.key === key) return cached.polys;
			const polys = G.flattenSegments(G.transformSegments(G.elementSegments(element), m), 2);
			polyCache.set(element, { key, polys });
			return polys;
		}
		let box;
		try { box = element.getBBox(); } catch (error) { return []; }
		if (!box.width && !box.height) return [];
		const corners = [[box.x, box.y], [box.x + box.width, box.y], [box.x + box.width, box.y + box.height], [box.x, box.y + box.height]];
		return [{ points: corners.map(([x, y]) => G.apply(m, x, y)), closed: true, box: true }];
	}

	function boundsOf(elements) {
		const box = G.emptyBox();
		for (const element of elements) for (const poly of docPolys(element)) for (const [x, y] of poly.points) G.grow(box, x, y);
		return box;
	}

	/** The topmost element under p: top is the layer's child (a group selects whole), leaf the shape itself. */
	function hitTest(p) {
		const tolerance = px(5);
		for (const layer of [...layers()].reverse()) {
			if (!isVisible(layer)) continue;
			for (const child of [...layer.children].reverse()) {
				const leaf = hitElement(child, p, tolerance);
				if (leaf) return { top: child, leaf, layer };
			}
		}
		return null;
	}

	function hitElement(element, p, tolerance) {
		const tag = element.localName;
		if (CONTAINERS.test(tag)) {
			for (const child of [...element.children].reverse()) {
				const hit = hitElement(child, p, tolerance);
				if (hit) return hit;
			}
			return null;
		}
		if (NOT_DRAWN.test(tag)) return null;
		const polys = docPolys(element);
		if (!polys.length) return null;
		const style = getComputedStyle(element);
		if (style.display === "none" || style.visibility === "hidden") return null;
		const stroke = style.stroke && style.stroke !== "none" ? (parseFloat(style.strokeWidth) || 1) / 2 : 0;
		if (G.polysDistance(polys, p.x, p.y) <= tolerance + stroke) return element;
		const filled = polys[0].box || (style.fill && style.fill !== "none" && tag !== "line");
		if (filled && G.insidePolys(polys, p.x, p.y)) return element;
		return null;
	}

	// Points: every vertex, for snapping, node editing and joints ------------------------------------

	/** Editable points of a shape, in its own coordinates. */
	function nodesOf(element) {
		const n = name => G.num(element, name);
		switch (element.localName) {
			case "line": return [{ x: n("x1"), y: n("y1"), kind: "anchor" }, { x: n("x2"), y: n("y2"), kind: "anchor" }];
			case "polyline":
			case "polygon": return G.parsePoints(element.getAttribute("points")).map(([x, y]) => ({ x, y, kind: "anchor" }));
			case "path": {
				const nodes = [];
				G.normalizePath(element.getAttribute("d")).forEach((segment, s) => segment.p.forEach(([x, y], k) => {
					nodes.push({ x, y, kind: k === segment.p.length - 1 ? "anchor" : "control", s, k });
				}));
				return nodes;
			}
			case "circle":
			case "ellipse": return [{ x: n("cx"), y: n("cy"), kind: "anchor" }];
			default: return [];
		}
	}

	/** A shape opened for moving its points: set() as often as needed, then write(). */
	function nodeEditor(element) {
		const tag = element.localName;
		if (tag === "line") {
			return {
				set(i, x, y) {
					element.setAttribute(i ? "x2" : "x1", G.fmt(x));
					element.setAttribute(i ? "y2" : "y1", G.fmt(y));
				},
				write() {},
			};
		}
		if (tag === "polyline" || tag === "polygon") {
			const points = G.parsePoints(element.getAttribute("points"));
			return {
				set(i, x, y) { points[i] = [x, y]; },
				write() { element.setAttribute("points", G.pointsAttr(points)); },
			};
		}
		if (tag === "path") {
			const segments = G.normalizePath(element.getAttribute("d"));
			const refs = [];
			segments.forEach((segment, s) => segment.p.forEach((_, k) => refs.push({ s, k })));
			return {
				set(i, x, y) {
					const { s, k } = refs[i];
					const segment = segments[s];
					const [ox, oy] = segment.p[k];
					segment.p[k] = [x, y];
					// An anchor brings its handles along.
					if (k === segment.p.length - 1) {
						const dx = x - ox, dy = y - oy;
						if (segment.c === "C") segment.p[1] = [segment.p[1][0] + dx, segment.p[1][1] + dy];
						const next = segments[s + 1];
						if (next && next.c === "C") next.p[0] = [next.p[0][0] + dx, next.p[0][1] + dy];
					}
				},
				write() { element.setAttribute("d", G.serializePath(segments)); },
			};
		}
		if (tag === "circle" || tag === "ellipse") {
			return {
				set(_, x, y) {
					element.setAttribute("cx", G.fmt(x));
					element.setAttribute("cy", G.fmt(y));
				},
				write() {},
			};
		}
		return null;
	}

	let vertexCache = { version: -1, list: [] };
	/** Every point in the visible drawing, in document coordinates: [{ x, y, element, i }]. */
	function vertices() {
		if (vertexCache.version === state.version) return vertexCache.list;
		const list = [];
		for (const layer of layers()) {
			if (!isVisible(layer)) continue;
			for (const element of layer.querySelectorAll("line, polyline, polygon, path, circle, ellipse, rect")) {
				const m = G.toRoot(element, state.root);
				if (element.localName === "rect") {
					const x = G.num(element, "x"), y = G.num(element, "y"), w = G.num(element, "width"), h = G.num(element, "height");
					for (const [cx, cy] of [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]) {
						const [dx, dy] = G.apply(m, cx, cy);
						list.push({ x: dx, y: dy, element, i: -1 });
					}
					continue;
				}
				nodesOf(element).forEach((node, i) => {
					if (node.kind !== "anchor") return;
					const [x, y] = G.apply(m, node.x, node.y);
					list.push({ x, y, element, i });
				});
			}
		}
		vertexCache = { version: state.version, list };
		return list;
	}

	/**
	 * Where a pointer at p should land: on a nearby point (so lines join into one structure), else on
	 * the grid. Alt skips snapping. skip(v) leaves out points that are being moved.
	 */
	function snap(p, event, { skip = null, radius = 10 } = {}) {
		state.snapMark = null;
		if (event && event.altKey) return { x: p.x, y: p.y };
		if (state.options.snap) {
			let best = null;
			let bestDistance = px(radius);
			for (const v of vertices()) {
				if (skip && skip(v)) continue;
				const distance = Math.hypot(v.x - p.x, v.y - p.y);
				if (distance < bestDistance) {
					best = v;
					bestDistance = distance;
				}
			}
			if (best) {
				state.snapMark = { x: best.x, y: best.y };
				return { x: best.x, y: best.y, vertex: best };
			}
		}
		const grid = state.options.grid;
		if (grid > 0) return { x: Math.round(p.x / grid) * grid, y: Math.round(p.y / grid) * grid };
		return { x: p.x, y: p.y };
	}

	/** Snaps the angle from a to p to 45° steps, keeping the distance. */
	function constrain(a, p) {
		const angle = Math.round(Math.atan2(p.y - a.y, p.x - a.x) / (Math.PI / 4)) * (Math.PI / 4);
		const length = Math.hypot(p.x - a.x, p.y - a.y);
		return { x: a.x + Math.cos(angle) * length, y: a.y + Math.sin(angle) * length };
	}

	/** Matrix m in document space, as seen from inside the element's parent. */
	function localMatrix(element, m) {
		const parent = G.toRoot(element.parentElement, state.root);
		return G.multiply(G.invert(parent), G.multiply(m, parent));
	}

	// Selection ---------------------------------------------------------------------------------------

	function select(list) {
		state.selection = [...new Set(list)].filter(element => element && element.isConnected);
		state.activeNode = null;
		const first = state.selection[0];
		if (first) setActiveLayer(D.layerOf(state.root, first));
		renderLayers();
		updateInspector();
		drawOverlay();
	}

	/** Selected elements without any whose ancestor is also selected. */
	function selectionRoots() {
		return state.selection.filter(element => !state.selection.some(other => other !== element && other.contains(element)));
	}

	function deleteSelection() {
		const items = selectionRoots();
		if (!items.length) return;
		for (const element of items) element.remove();
		select([]);
		commit();
		status(`Deleted ${items.length} item${items.length === 1 ? "" : "s"}`);
	}

	function duplicateSelection(offset = 10) {
		const copies = selectionRoots().map(element => {
			const copy = element.cloneNode(true);
			for (const tagged of [copy, ...copy.querySelectorAll("[data-ed-id]")]) tagged.removeAttribute("data-ed-id");
			element.after(copy);
			return offset ? G.transformElement(copy, localMatrix(copy, G.translate(offset, offset))) : copy;
		});
		select(copies);
		return copies;
	}

	function arrange(toFront) {
		for (const element of selectionRoots()) {
			if (toFront) element.parentNode.appendChild(element);
			else element.parentNode.insertBefore(element, element.parentNode.firstElementChild);
		}
		commit();
	}

	function moveSelection(dx, dy) {
		const items = selectionRoots();
		if (!items.length) return;
		state.selection = items.map(element => G.transformElement(element, localMatrix(element, G.translate(dx, dy))));
		commitSoon();
	}

	/** Copies the selection as standalone SVG, each item in a copy of its layer. */
	function selectionMarkup() {
		const items = selectionRoots();
		if (!items.length) return null;
		const svg = state.root.cloneNode(false);
		const shells = new Map();
		for (const element of items) {
			const layer = D.layerOf(state.root, element);
			if (!layer) continue;
			if (!shells.has(layer)) {
				const shell = layer.cloneNode(false);
				shell.removeAttribute("data-ed-hidden");
				shells.set(layer, shell);
				svg.appendChild(shell);
			}
			const copy = element.cloneNode(true);
			// An item picked from inside a group takes the group's transforms with it.
			const m = G.toRoot(element.parentElement, layer);
			shells.get(layer).appendChild(G.isIdentity(m) ? copy : G.transformElement(copy, m));
		}
		for (const name of ["data-ed-root", "x", "y", "overflow"]) svg.removeAttribute(name);
		return D.serialize(svg);
	}

	// Drawing helpers ---------------------------------------------------------------------------------

	/** The layer new shapes go in: the active one, unless it only holds pins. */
	function drawingLayer(tool) {
		let layer = activeLayer();
		const pinsAllowed = tool === "ellipse";
		if (!layer || (D.kindOf(layer).form === "pin" && !pinsAllowed)) {
			layer = [...layers()].reverse().find(l => D.kindOf(l).form !== "pin" && isVisible(l)) || D.createLayer(state.root, "art");
			state.activeLayerId = layer.id;
		}
		if (!isVisible(layer)) layer.removeAttribute("data-ed-hidden");
		return layer;
	}

	function pinLayer(kindId) {
		const layer = layers().find(l => D.kindOf(l).id === kindId) || D.createLayer(state.root, kindId);
		if (!isVisible(layer)) layer.removeAttribute("data-ed-hidden");
		return layer;
	}

	function paint({ closed = false, line = false } = {}) {
		const s = state.style;
		const fill = closed && !line && s.fillOn ? s.fill : "none";
		// A shape always shows something: with no fill, it keeps its outline.
		const stroke = s.strokeOn || fill === "none" ? s.stroke : "none";
		const attributes = { fill, stroke };
		if (stroke !== "none") {
			attributes["stroke-width"] = Math.max(0.25, s.strokeWidth);
			attributes["stroke-linecap"] = "round";
			attributes["stroke-linejoin"] = "round";
		}
		if (s.opacity < 1) attributes.opacity = s.opacity;
		return attributes;
	}

	/** A shape through these points, in the form its layer simulates. */
	function shapeFromPoints(points, closed, layer, subdivide = true) {
		const form = D.kindOf(layer).form;
		const n = subdivide && form !== "art" ? state.options.segments : 1;
		const pts = D.subdividePoints(points, n, closed);
		let element;
		if (form === "stick" || !closed || pts.length < 3) {
			const run = closed && pts.length > 2 ? [...pts, pts[0]] : pts;
			element = run.length === 2
				? D.make("line", { x1: run[0][0], y1: run[0][1], x2: run[1][0], y2: run[1][1] })
				: D.make("polyline", { points: G.pointsAttr(run) });
			const attributes = paint({ closed: closed && form !== "stick", line: run.length === 2 || form === "stick" });
			for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
		} else {
			element = D.make("polygon", { points: G.pointsAttr(pts), ...paint({ closed: true }) });
		}
		layer.appendChild(element);
		return element;
	}

	function addPin(kindId, p) {
		const layer = pinLayer(kindId);
		// Clicking an existing pin removes it.
		for (const pin of [...layer.querySelectorAll("circle, ellipse")].reverse()) {
			const m = G.toRoot(pin, state.root);
			const [cx, cy] = G.apply(m, G.num(pin, "cx"), G.num(pin, "cy"));
			const r = Math.max(G.num(pin, "r"), G.num(pin, "rx"), G.num(pin, "ry"), PIN_RADIUS);
			if (Math.hypot(cx - p.x, cy - p.y) <= r * Math.abs(m[0] || 1) + px(3)) {
				pin.remove();
				commit();
				status(kindId === "locks" ? "Unpinned" : "Wind marker removed");
				return;
			}
		}
		const point = snap(p, null, { radius: 14 });
		const circle = D.make("circle", { cx: point.x, cy: point.y, r: PIN_RADIUS, ...(kindId === "locks" ? LOCK_STYLE : WIND_STYLE) }, layer);
		commit();
		const hint = point.vertex ? "" : " (not on a point: it pins a new, loose point)";
		status((kindId === "locks" ? "Pinned" : "Marked for wind") + hint);
		return circle;
	}

	// Text ---------------------------------------------------------------------------------------------

	function textLines(text) {
		const children = [...text.children];
		if (children.length > 1 && children.every(child => child.localName === "tspan")) return children.map(child => child.textContent.replace(/ /g, ""));
		return [(text.textContent || "").replace(/\s+/g, " ").trim()];
	}

	function setTextLines(text, lines) {
		text.replaceChildren();
		if (lines.length === 1) {
			text.textContent = lines[0];
			return;
		}
		const x = text.getAttribute("x") || "0";
		lines.forEach((line, i) => {
			D.make("tspan", { x, dy: i ? "1.2em" : "0" }, text).textContent = line || " ";
		});
	}

	const quoteFamily = family => /\s/.test(family) ? `'${family}'` : family;

	function createText(p) {
		const layer = drawingLayer("text");
		const s = state.style;
		const text = D.make("text", {
			x: p.x, y: p.y, "font-family": quoteFamily(state.text.family), "font-size": state.text.size,
			fill: s.fillOn ? s.fill : s.stroke, "text-anchor": state.text.anchor === "start" ? null : state.text.anchor,
		}, layer);
		text.setAttributeNS("http://www.w3.org/XML/1998/namespace", "xml:space", "preserve");
		if (s.opacity < 1) text.setAttribute("opacity", s.opacity);
		return text;
	}

	/** Types into a text element through a textarea laid over it. */
	function editText(text, isNew = false) {
		finishText();
		const input = document.createElement("textarea");
		input.className = "ed-text-input";
		input.spellcheck = false;
		input.value = isNew ? "" : textLines(text).join("\n");
		text.setAttribute("data-ed-editing", "");
		state.editingText = { text, input, isNew };
		canvas.appendChild(input);
		positionTextInput();
		input.addEventListener("input", positionTextInput);
		input.addEventListener("keydown", event => {
			event.stopPropagation();
			if (event.key === "Escape" || (event.key === "Enter" && (event.metaKey || event.ctrlKey))) {
				event.preventDefault();
				finishText();
			}
		});
		input.addEventListener("blur", () => finishText());
		requestAnimationFrame(() => {
			input.focus();
			input.select();
		});
		select([text]);
	}

	function positionTextInput() {
		const editing = state.editingText;
		if (!editing) return;
		const { text, input } = editing;
		const style = getComputedStyle(text);
		const m = G.toRoot(text, state.root);
		const scale = Math.hypot(m[0], m[1]) * state.view.zoom;
		const size = (parseFloat(style.fontSize) || 16) * scale;
		const [x, y] = G.apply(m, G.num(text, "x"), G.num(text, "y"));
		const at = toScreen(x, y);
		const anchor = style.textAnchor;
		input.style.font = `${style.fontWeight} ${size}px ${style.fontFamily}`;
		input.style.lineHeight = "1.2";
		input.style.color = style.fill && style.fill !== "none" ? style.fill : "#000";
		input.style.textAlign = anchor === "middle" ? "center" : anchor === "end" ? "right" : "left";
		const lines = input.value.split("\n");
		input.rows = Math.max(1, lines.length);
		input.style.width = "0px";
		input.style.width = Math.max(size * 0.6, input.scrollWidth + size * 0.5) + "px";
		const width = parseFloat(input.style.width);
		const shift = anchor === "middle" ? width / 2 : anchor === "end" ? width : 0;
		input.style.left = at.x - shift + "px";
		input.style.top = at.y - size * 0.95 + "px";
	}

	function finishText() {
		const editing = state.editingText;
		if (!editing) return;
		state.editingText = null;
		const { text, input, isNew } = editing;
		input.remove();
		text.removeAttribute("data-ed-editing");
		const value = input.value.replace(/\s+$/, "");
		if (!value.trim()) {
			text.remove();
			select([]);
			if (!isNew) commit();
			return;
		}
		setTextLines(text, value.split("\n"));
		select([text]);
		commit();
	}

	/** The texts in the selection, including any inside selected groups. */
	function selectedTexts() {
		return [...new Set(state.selection.flatMap(element => element.localName === "text" ? [element] : [...element.querySelectorAll("text")]))];
	}

	async function convertText(mode) {
		finishText();
		const texts = selectedTexts();
		if (!texts.length) return status("Select some text first");
		const results = [];
		let substituted = null;
		status(mode === "outlines" ? "Converting text to outlines…" : "Converting text to plotter strokes…");
		for (const text of texts) {
			const layer = D.layerOf(state.root, text);
			const form = layer ? D.kindOf(layer).form : "art";
			try {
				const result = mode === "outlines"
					? await F.textToOutlines(text)
					: await F.textToStrokes(text, { sticks: form === "stick" });
				substituted = substituted || result.substituted;
				for (const element of result.elements) results.push(...D.makeReady(element, form, state.options.detail));
			} catch (error) {
				status(error.message, "error");
				return;
			}
		}
		select(results);
		commit();
		const note = substituted ? ` (font not available here, so ${substituted} was used)` : "";
		status(`Converted ${texts.length} text${texts.length === 1 ? "" : "s"} into ${results.length} shapes${note}`);
	}

	/** Rewrites the selection (or the active layer's unsimulated items) into shapes its layer can simulate. */
	async function makePhysicsReady(targets = null) {
		finishText();
		let items = targets || selectionRoots();
		if (!items.length) {
			const layer = activeLayer();
			if (!layer) return;
			const form = D.kindOf(layer).form;
			items = [...layer.children].filter(child => !D.isSimulated(child, form));
		}
		if (!items.length) return status("Everything here can already be simulated");
		const results = [];
		let skipped = 0;
		for (const item of items) {
			const layer = D.layerOf(state.root, item);
			const kind = D.kindOf(layer);
			if (kind.form === "art" || kind.form === "pin") { skipped++; results.push(item); continue; }
			let elements = [item];
			if (item.localName === "text" || item.querySelector("text")) {
				const texts = item.localName === "text" ? [item] : [...item.querySelectorAll("text")];
				elements = item.localName === "text" ? [] : [item];
				for (const text of texts) {
					try {
						const result = kind.form === "stick" ? await F.textToStrokes(text, { sticks: true }) : await F.textToOutlines(text);
						if (item.localName === "text") elements.push(...result.elements);
					} catch (error) {
						status(error.message, "error");
						return;
					}
				}
			}
			for (const element of elements) results.push(...D.makeReady(element, kind.form, state.options.detail));
		}
		select(results);
		commit();
		status(skipped ? "Art and pin layers aren't converted: move shapes to a physics layer first" : `Ready to simulate: ${results.length} shape${results.length === 1 ? "" : "s"}`);
	}

	function moveSelectionToLayer(layer) {
		const form = D.kindOf(layer).form;
		const moved = [];
		for (const element of selectionRoots()) {
			const m = G.toRoot(element.parentElement, state.root);
			const item = G.isIdentity(m) ? element : G.transformElement(element, m);
			layer.appendChild(item);
			moved.push(...(form === "art" || form === "pin" || item.localName === "text" ? [item] : D.makeReady(item, form, state.options.detail)));
		}
		setActiveLayer(layer);
		select(moved);
		commit();
		status(`Moved to ${layer.id}`);
	}

	// Tools ---------------------------------------------------------------------------------------------

	const HINTS = {
		select: "Click to select · Shift adds · ⌘/Ctrl-click picks inside groups · Alt-drag duplicates · Double-click edits points or text",
		node: "Drag points: joined points move together (Alt pulls one free) · Double-click a segment to add a point · Delete removes it",
		line: "Drag to draw · Ends snap to points so sticks join · Shift for 45° · Alt skips snapping · Segments makes a rope",
		pen: "Click to add points · Click the first point to close · Enter or double-click to finish · Backspace undoes a point",
		rect: "Drag to draw · Shift for a square · Alt from the centre",
		ellipse: "Drag to draw · Shift for a circle · Alt from the centre · Physics layers get a polygon of Sides",
		text: "Click to type, click text to edit · ⌘/Ctrl-Enter or Esc to finish · Convert it to outlines or strokes to simulate",
		lock: "Click a point to pin it in place · Click a pin to remove it",
		wind: "Click a point to mark it for wind (Wind › Target: Markers) · Click a marker to remove it",
		hand: "Drag to pan · Scroll pans · ⌘/Ctrl-scroll or pinch zooms",
	};

	const tools = {};

	tools.select = {
		cursor: "default",
		down(event, p) {
			const handle = handleAt(p);
			if (handle) return startResize(handle, p, event);
			const hit = hitTest(p);
			if (!hit) {
				if (!event.shiftKey) select([]);
				state.drag = { type: "marquee", start: p, current: p, base: event.shiftKey ? [...state.selection] : [] };
				return;
			}
			const target = event.metaKey || event.ctrlKey ? hit.leaf : hit.top;
			setActiveLayer(hit.layer);
			if (event.shiftKey) {
				const has = state.selection.includes(target);
				select(has ? state.selection.filter(e => e !== target) : [...state.selection, target]);
				state.drag = { type: "none" };
				return;
			}
			if (!state.selection.includes(target)) select([target]);
			if (event.altKey) duplicateSelection(0);
			startMove(p);
		},
		move(event, p) {
			const drag = state.drag;
			if (drag.type === "move") moveDrag(event, p);
			else if (drag.type === "resize") resizeDrag(event, p);
			else if (drag.type === "marquee") {
				drag.current = p;
				drawOverlay();
			}
		},
		up(event, p) {
			const drag = state.drag;
			if (drag.type === "move" || drag.type === "resize") endTransform(drag);
			else if (drag.type === "marquee") {
				const box = G.grow(G.grow(G.emptyBox(), drag.start.x, drag.start.y), p.x, p.y);
				if (box.x2 - box.x1 > px(2) || box.y2 - box.y1 > px(2)) {
					const hits = [];
					for (const layer of layers()) {
						if (!isVisible(layer)) continue;
						for (const child of layer.children) if (G.intersects(box, boundsOf([child])) && !NOT_DRAWN.test(child.localName)) hits.push(child);
					}
					select([...drag.base, ...hits]);
				}
			}
		},
		hover(event, p) {
			const hit = handleAt(p) ? null : hitTest(p);
			const hover = hit ? (event.metaKey || event.ctrlKey ? hit.leaf : hit.top) : null;
			editorSvg.style.cursor = handleAt(p) ? handleCursor(handleAt(p)) : "default";
			if (hover !== state.hover) {
				state.hover = hover;
				drawOverlay();
			}
		},
		dblclick(event, p) {
			const hit = hitTest(p);
			if (!hit) return;
			if (hit.leaf.localName === "text") return editText(hit.leaf);
			setTool("node");
			select([hit.leaf]);
		},
	};

	function startMove(p) {
		const items = selectionRoots();
		// The selection's point nearest the pointer is what snaps onto other points.
		let anchor = null;
		let best = px(12);
		const own = new Set(items);
		for (const v of vertices()) {
			if (![...own].some(item => item === v.element || item.contains(v.element))) continue;
			const distance = Math.hypot(v.x - p.x, v.y - p.y);
			if (distance < best) {
				best = distance;
				anchor = v;
			}
		}
		state.drag = {
			type: "move", start: p, anchor, moved: false, m: G.identity(),
			items: items.map(element => ({ element, transform: element.getAttribute("transform") })),
			own: element => [...own].some(item => item === element || item.contains(element)),
		};
	}

	function moveDrag(event, p) {
		const drag = state.drag;
		let dx = p.x - drag.start.x;
		let dy = p.y - drag.start.y;
		if (event.shiftKey) {
			if (Math.abs(dx) > Math.abs(dy)) dy = 0;
			else dx = 0;
		}
		if (drag.anchor) {
			const target = snap({ x: drag.anchor.x + dx, y: drag.anchor.y + dy }, event, { skip: v => drag.own(v.element) });
			if (target.vertex || state.options.grid > 0) {
				dx = target.x - drag.anchor.x;
				dy = target.y - drag.anchor.y;
			}
		} else if (state.options.grid > 0 && !event.altKey) {
			const grid = state.options.grid;
			dx = Math.round(dx / grid) * grid;
			dy = Math.round(dy / grid) * grid;
		}
		if (Math.hypot(dx, dy) > 0) drag.moved = true;
		previewTransform(G.translate(dx, dy));
	}

	function previewTransform(m) {
		const drag = state.drag;
		drag.m = m;
		for (const { element, transform } of drag.items) {
			element.setAttribute("transform", G.matrixString(localMatrix(element, m)) + (transform ? " " + transform : ""));
		}
		drawOverlay();
	}

	function endTransform(drag) {
		const moved = drag.type === "move" ? drag.moved : !G.isIdentity(drag.m);
		const results = drag.items.map(({ element, transform }) => {
			if (transform == null) element.removeAttribute("transform");
			else element.setAttribute("transform", transform);
			return moved ? G.transformElement(element, localMatrix(element, drag.m)) : element;
		});
		state.snapMark = null;
		if (moved) {
			state.selection = results;
			commit();
		} else {
			drawOverlay();
		}
	}

	const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
	function handlePositions() {
		if (state.tool !== "select" || !state.selection.length || state.editingText || state.drag && state.drag.type === "move") return [];
		const box = boundsOf(state.selection);
		if (G.isEmpty(box)) return [];
		const cx = (box.x1 + box.x2) / 2, cy = (box.y1 + box.y2) / 2;
		const at = { nw: [box.x1, box.y1], n: [cx, box.y1], ne: [box.x2, box.y1], e: [box.x2, cy], se: [box.x2, box.y2], s: [cx, box.y2], sw: [box.x1, box.y2], w: [box.x1, cy] };
		return HANDLES.map(name => ({ name, x: at[name][0], y: at[name][1], box }));
	}

	function handleAt(p) {
		return handlePositions().find(h => Math.abs(h.x - p.x) <= px(6) && Math.abs(h.y - p.y) <= px(6)) || null;
	}

	const handleCursor = handle => ({ n: "ns-resize", s: "ns-resize", e: "ew-resize", w: "ew-resize", nw: "nwse-resize", se: "nwse-resize", ne: "nesw-resize", sw: "nesw-resize" })[handle.name];

	function startResize(handle, p) {
		const items = selectionRoots();
		state.drag = {
			type: "resize", handle, box: handle.box, start: p, m: G.identity(),
			items: items.map(element => ({ element, transform: element.getAttribute("transform") })),
		};
	}

	function resizeDrag(event, p) {
		const { handle, box } = state.drag;
		const name = handle.name;
		const center = event.altKey;
		const ax = center ? (box.x1 + box.x2) / 2 : name.includes("w") ? box.x2 : box.x1;
		const ay = center ? (box.y1 + box.y2) / 2 : name.includes("n") ? box.y2 : box.y1;
		const fromX = name.includes("w") ? box.x1 : box.x2;
		const fromY = name.includes("n") ? box.y1 : box.y2;
		const target = state.options.grid > 0 && !event.altKey ? snap(p, null, { skip: () => true }) : p;
		const safe = v => Math.abs(v) < 1e-3 ? (v < 0 ? -1e-3 : 1e-3) : v;
		let sx = /[ew]/.test(name) ? safe((target.x - ax) / (fromX - ax || 1)) : 1;
		let sy = /[ns]/.test(name) ? safe((target.y - ay) / (fromY - ay || 1)) : 1;
		if (event.shiftKey) {
			if (name.length === 2) {
				const s = Math.max(Math.abs(sx), Math.abs(sy));
				sx = Math.sign(sx) * s;
				sy = Math.sign(sy) * s;
			} else if (/[ew]/.test(name)) {
				sy = Math.abs(sx);
			} else {
				sx = Math.abs(sy);
			}
		}
		previewTransform(G.scaleAbout(sx, sy, ax, ay));
	}

	tools.node = {
		cursor: "default",
		down(event, p) {
			const node = nodeAt(p);
			if (node) return startNodeDrag(node, event);
			const hit = hitTest(p);
			if (!hit) {
				select([]);
				state.drag = { type: "none" };
				return;
			}
			setActiveLayer(hit.layer);
			if (event.shiftKey) select([...state.selection, hit.leaf]);
			else select([hit.leaf]);
			state.drag = { type: "none" };
		},
		move(event, p) {
			const drag = state.drag;
			if (drag.type !== "node") return;
			const target = snap(p, event, { skip: v => drag.followers.some(f => f.element === v.element && f.i === v.i) });
			for (const f of drag.followers) {
				const [x, y] = G.apply(f.inverse, target.x, target.y);
				f.editor.set(f.i, x, y);
			}
			for (const editor of new Set(drag.followers.map(f => f.editor))) editor.write();
			drag.moved = true;
			drawOverlay();
		},
		up() {
			state.snapMark = null;
			if (state.drag.moved) commit();
			else drawOverlay();
		},
		hover(event, p) {
			const node = nodeAt(p);
			editorSvg.style.cursor = node ? "move" : "default";
			const hit = node ? null : hitTest(p);
			const hover = hit ? hit.leaf : null;
			if (hover !== state.hover) {
				state.hover = hover;
				drawOverlay();
			}
		},
		dblclick(event, p) {
			const hit = hitTest(p);
			if (!hit) return;
			const element = hit.leaf;
			if (element.localName === "text") return editText(element);
			if (!/^(line|polyline|polygon)$/.test(element.localName)) return status("Points can be added to lines, polylines and polygons");
			// Add a point where the segment was clicked.
			const m = G.toRoot(element, state.root);
			const local = G.apply(G.invert(m), p.x, p.y);
			const points = element.localName === "line"
				? [[G.num(element, "x1"), G.num(element, "y1")], [G.num(element, "x2"), G.num(element, "y2")]]
				: G.parsePoints(element.getAttribute("points"));
			const closed = element.localName === "polygon";
			let best = -1, bestDistance = Infinity;
			const count = closed ? points.length : points.length - 1;
			for (let i = 0; i < count; i++) {
				const a = points[i], b = points[(i + 1) % points.length];
				const d = G.segmentDistance(local[0], local[1], a[0], a[1], b[0], b[1]);
				if (d < bestDistance) { bestDistance = d; best = i; }
			}
			if (best < 0) return;
			points.splice(best + 1, 0, local);
			const result = element.localName === "line"
				? G.replaceElement(element, "polyline", { points: G.pointsAttr(points) })
				: (element.setAttribute("points", G.pointsAttr(points)), element);
			select([result]);
			state.activeNode = { element: result, i: best + 1 };
			commit();
		},
	};

	function shownNodes() {
		if (state.tool !== "node") return [];
		const out = [];
		for (const item of state.selection) {
			const elements = item.matches(SHAPES) ? [item] : [...item.querySelectorAll(SHAPES)];
			for (const element of elements) {
				const m = G.toRoot(element, state.root);
				nodesOf(element).forEach((node, i) => {
					const [x, y] = G.apply(m, node.x, node.y);
					out.push({ element, i, x, y, kind: node.kind });
				});
				if (out.length > 3000) return out;
			}
		}
		return out;
	}

	function nodeAt(p) {
		let best = null;
		let bestDistance = px(7);
		for (const node of shownNodes()) {
			const distance = Math.hypot(node.x - p.x, node.y - p.y);
			if (distance <= bestDistance) {
				best = node;
				bestDistance = distance;
			}
		}
		return best;
	}

	function startNodeDrag(node, event) {
		state.activeNode = { element: node.element, i: node.i };
		const editors = new Map();
		const follower = (element, i) => {
			if (!editors.has(element)) editors.set(element, nodeEditor(element));
			return { element, i, editor: editors.get(element), inverse: G.invert(G.toRoot(element, state.root)) };
		};
		const followers = [follower(node.element, node.i)];
		// Points joined to this one (the engine merges points within half a unit) move with it.
		if (!event.altKey && node.kind === "anchor") {
			for (const v of vertices()) {
				if (v.i < 0 || (v.element === node.element && v.i === node.i)) continue;
				if (Math.hypot(v.x - node.x, v.y - node.y) < 0.5) followers.push(follower(v.element, v.i));
			}
		}
		state.drag = { type: "node", followers: followers.filter(f => f.editor), moved: false };
		drawOverlay();
	}

	function deleteActiveNode() {
		const active = state.activeNode;
		if (!active || !active.element.isConnected) return false;
		const element = active.element;
		if (element.localName !== "polyline" && element.localName !== "polygon") {
			status("Only polyline and polygon points can be removed");
			return true;
		}
		const points = G.parsePoints(element.getAttribute("points"));
		if (points.length <= (element.localName === "polygon" ? 3 : 2)) {
			status("That's the fewest points this shape can have");
			return true;
		}
		points.splice(active.i, 1);
		element.setAttribute("points", G.pointsAttr(points));
		state.activeNode = null;
		commit();
		return true;
	}

	tools.line = {
		cursor: "crosshair",
		down(event, p) {
			const a = snap(p, event);
			state.drag = { type: "line", a, b: a };
		},
		move(event, p) {
			const drag = state.drag;
			drag.b = event.shiftKey ? constrain(drag.a, p) : snap(p, event);
			drawOverlay();
		},
		up() {
			const { a, b } = state.drag;
			state.snapMark = null;
			if (Math.hypot(b.x - a.x, b.y - a.y) < px(3)) return drawOverlay();
			const layer = drawingLayer("line");
			const element = shapeFromPoints([[a.x, a.y], [b.x, b.y]], false, layer);
			select([element]);
			commit();
		},
		hover(event, p) {
			snap(p, event);
			drawOverlay();
		},
	};

	tools.pen = {
		cursor: "crosshair",
		down(event, p) {
			const pen = state.pen || (state.pen = { points: [] });
			const last = pen.points[pen.points.length - 1];
			let q = last && event.shiftKey ? constrain({ x: last[0], y: last[1] }, p) : snap(p, event);
			const first = pen.points[0];
			if (pen.points.length >= 3 && Math.hypot(q.x - first[0], q.y - first[1]) <= px(8)) return finishPen(true);
			pen.points.push([q.x, q.y]);
			state.drag = { type: "none" };
			drawOverlay();
		},
		hover(event, p) {
			const pen = state.pen;
			const last = pen && pen.points[pen.points.length - 1];
			state.penCursor = last && event.shiftKey ? constrain({ x: last[0], y: last[1] }, p) : snap(p, event);
			drawOverlay();
		},
		dblclick() { finishPen(false); },
	};

	function finishPen(closed) {
		const pen = state.pen;
		state.pen = null;
		state.penCursor = null;
		state.snapMark = null;
		if (!pen) return;
		// A double-click leaves its two clicks as duplicate points.
		const points = pen.points.filter((pt, i, all) => i === 0 || Math.hypot(pt[0] - all[i - 1][0], pt[1] - all[i - 1][1]) > px(2));
		if (points.length < 2) return drawOverlay();
		const layer = drawingLayer("pen");
		const element = shapeFromPoints(points, closed && points.length >= 3, layer);
		select([element]);
		commit();
	}

	function boxDrag(event, p) {
		const drag = state.drag;
		let b = snap(p, event);
		let dx = b.x - drag.a.x, dy = b.y - drag.a.y;
		if (event.shiftKey) {
			const s = Math.max(Math.abs(dx), Math.abs(dy));
			dx = Math.sign(dx || 1) * s;
			dy = Math.sign(dy || 1) * s;
		}
		const x1 = event.altKey ? drag.a.x - dx : drag.a.x;
		const y1 = event.altKey ? drag.a.y - dy : drag.a.y;
		drag.box = { x: Math.min(x1, drag.a.x + dx), y: Math.min(y1, drag.a.y + dy), w: Math.abs(drag.a.x + dx - x1), h: Math.abs(drag.a.y + dy - y1) };
		drawOverlay();
	}

	tools.rect = {
		cursor: "crosshair",
		down(event, p) { state.drag = { type: "rect", a: snap(p, event), box: null }; },
		move: boxDrag,
		up() {
			const box = state.drag.box;
			state.snapMark = null;
			if (!box || box.w < px(3) || box.h < px(3)) return drawOverlay();
			const layer = drawingLayer("rect");
			let element;
			if (D.kindOf(layer).form === "art") {
				element = D.make("rect", { x: box.x, y: box.y, width: box.w, height: box.h, ...paint({ closed: true }) }, layer);
			} else {
				const corners = [[box.x, box.y], [box.x + box.w, box.y], [box.x + box.w, box.y + box.h], [box.x, box.y + box.h]];
				element = shapeFromPoints(corners, true, layer);
			}
			select([element]);
			commit();
			if (D.kindOf(layer).form === "stick") status("Tip: a box of sticks folds up. Draw it in a Rigid layer to keep its shape");
		},
		hover(event, p) { snap(p, event); drawOverlay(); },
	};

	tools.ellipse = {
		cursor: "crosshair",
		down(event, p) { state.drag = { type: "ellipse", a: snap(p, event), box: null }; },
		move: boxDrag,
		up() {
			const box = state.drag.box;
			state.snapMark = null;
			if (!box || box.w < px(3) || box.h < px(3)) return drawOverlay();
			const layer = drawingLayer("ellipse");
			const form = D.kindOf(layer).form;
			const cx = box.x + box.w / 2, cy = box.y + box.h / 2, rx = box.w / 2, ry = box.h / 2;
			let element;
			if (form === "art" || form === "pin") {
				const style = form === "pin" ? (D.kindOf(layer).id === "locks" ? LOCK_STYLE : WIND_STYLE) : paint({ closed: true });
				element = Math.abs(rx - ry) < 1e-6
					? D.make("circle", { cx, cy, r: rx, ...style }, layer)
					: D.make("ellipse", { cx, cy, rx, ry, ...style }, layer);
			} else {
				element = shapeFromPoints(D.ellipsePoints(cx, cy, rx, ry, state.options.sides), true, layer, false);
			}
			select([element]);
			commit();
		},
		hover(event, p) { snap(p, event); drawOverlay(); },
	};

	tools.text = {
		cursor: "text",
		down(event, p) { state.drag = { type: "text", p }; },
		// Text starts on release: the press itself would take focus away from the new text field.
		up(event, p) {
			const hit = hitTest(p);
			if (hit && hit.leaf.localName === "text") return editText(hit.leaf);
			const grid = state.options.grid;
			const at = grid > 0 ? { x: Math.round(p.x / grid) * grid, y: Math.round(p.y / grid) * grid } : p;
			editText(createText(at), true);
		},
	};

	tools.lock = {
		cursor: "crosshair",
		down(event, p) { state.drag = { type: "none" }; addPin("locks", p); },
		hover(event, p) { snap(p, null, { radius: 14 }); drawOverlay(); },
	};

	tools.wind = {
		cursor: "crosshair",
		down(event, p) { state.drag = { type: "none" }; addPin("wind", p); },
		hover(event, p) { snap(p, null, { radius: 14 }); drawOverlay(); },
	};

	tools.hand = { cursor: "grab", down() {}, move() {}, up() {} };

	function setTool(name) {
		if (!tools[name]) return;
		if (sim.running) stopSim();
		finishText();
		if (state.pen && name !== "pen") finishPen(false);
		state.tool = name;
		state.drag = null;
		state.hover = null;
		state.snapMark = null;
		state.activeNode = null;
		editorSvg.style.cursor = tools[name].cursor;
		for (const button of document.querySelectorAll("#toolbar [data-tool]")) button.setAttribute("aria-pressed", String(button.dataset.tool === name));
		updateInspector();
		drawOverlay();
		showHint();
	}

	// Pointer input -------------------------------------------------------------------------------------

	let pan = null;

	editorSvg.addEventListener("pointerdown", event => {
		if (sim.running) return;
		if (document.activeElement && document.activeElement !== document.body && !state.editingText) document.activeElement.blur();
		if (state.editingText) finishText();
		if (event.button === 1 || (event.button === 0 && state.tool === "hand")) {
			event.preventDefault();
			pan = { x: event.clientX, y: event.clientY, view: { ...state.view } };
			editorSvg.setPointerCapture(event.pointerId);
			editorSvg.style.cursor = "grabbing";
			return;
		}
		if (event.button !== 0) return;
		editorSvg.setPointerCapture(event.pointerId);
		const p = toDoc(event.clientX, event.clientY);
		state.drag = null;
		tools[state.tool].down(event, p);
		if (!state.drag) state.drag = { type: "none" };
	});

	editorSvg.addEventListener("pointermove", event => {
		const p = toDoc(event.clientX, event.clientY);
		$("coords").textContent = `${Math.round(p.x)}, ${Math.round(p.y)}`;
		if (pan) {
			state.view.x = pan.view.x - (event.clientX - pan.x) / state.view.zoom;
			state.view.y = pan.view.y - (event.clientY - pan.y) / state.view.zoom;
			applyView();
			return;
		}
		if (sim.running) return;
		const tool = tools[state.tool];
		if (state.drag && state.drag.type !== "none") {
			if (tool.move) tool.move(event, p);
		} else if (tool.hover && !state.drag) {
			hoverQueue = { event, p };
			if (!hoverFrame) hoverFrame = requestAnimationFrame(runHover);
		}
	});

	let hoverQueue = null, hoverFrame = 0;
	function runHover() {
		hoverFrame = 0;
		if (!hoverQueue || state.drag || sim.running) return;
		const { event, p } = hoverQueue;
		const tool = tools[state.tool];
		if (tool.hover) tool.hover(event, p);
	}

	function endPointer(event) {
		if (pan) {
			pan = null;
			editorSvg.style.cursor = tools[state.tool].cursor;
			return;
		}
		if (!state.drag) return;
		const drag = state.drag;
		const tool = tools[state.tool];
		if (drag.type !== "none" && tool.up && event.type === "pointerup") tool.up(event, toDoc(event.clientX, event.clientY));
		else if (event.type === "pointercancel" && (drag.type === "move" || drag.type === "resize")) {
			drag.m = G.identity();
			drag.moved = false;
			endTransform(drag);
		}
		if (state.drag === drag) state.drag = null;
		drawOverlay();
	}
	editorSvg.addEventListener("pointerup", endPointer);
	editorSvg.addEventListener("pointercancel", endPointer);
	editorSvg.addEventListener("pointerleave", () => {
		if (state.hover && !state.drag) {
			state.hover = null;
			drawOverlay();
		}
	});
	editorSvg.addEventListener("dblclick", event => {
		if (sim.running) return;
		const tool = tools[state.tool];
		if (tool.dblclick) tool.dblclick(event, toDoc(event.clientX, event.clientY));
	});

	// Panning with the middle button works over the simulation too.
	stage.addEventListener("pointerdown", event => {
		if (event.button !== 1) return;
		event.preventDefault();
		pan = { x: event.clientX, y: event.clientY, view: { ...state.view } };
		stage.setPointerCapture(event.pointerId);
	});
	stage.addEventListener("pointermove", event => {
		if (!pan) return;
		state.view.x = pan.view.x - (event.clientX - pan.x) / state.view.zoom;
		state.view.y = pan.view.y - (event.clientY - pan.y) / state.view.zoom;
		applyView();
	});
	stage.addEventListener("pointerup", () => { pan = null; });

	canvas.addEventListener("wheel", event => {
		event.preventDefault();
		const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvasBox.height : 1;
		if (event.ctrlKey || event.metaKey) {
			const delta = Math.max(-60, Math.min(60, event.deltaY * scale));
			zoomBy(Math.exp(-delta * 0.01), event.clientX, event.clientY);
		} else {
			state.view.x += event.deltaX * scale / state.view.zoom;
			state.view.y += event.deltaY * scale / state.view.zoom;
			applyView();
		}
	}, { passive: false });

	window.addEventListener("resize", () => applyView());

	// Overlay -------------------------------------------------------------------------------------------

	function overlay(tag, attributes, parent = over) {
		return D.make(tag, attributes, parent);
	}

	function outline(element, className) {
		for (const { points, closed } of docPolys(element)) {
			if (points.length < 2) continue;
			overlay(closed ? "polygon" : "polyline", { points: G.pointsAttr(points), class: className });
		}
	}

	function drawOverlay() {
		over.replaceChildren();
		if (!state.root || sim.running) return;
		const drag = state.drag;
		if (state.hover && !state.selection.includes(state.hover) && state.hover.isConnected) outline(state.hover, "ov-hover");
		const editing = state.editingText && state.editingText.text;
		for (const element of state.selection) if (element.isConnected && element !== editing) outline(element, "ov-outline");

		// The selection box and its resize handles.
		const handles = handlePositions();
		if (handles.length) {
			const box = handles[0].box;
			overlay("rect", { x: box.x1, y: box.y1, width: Math.max(0, box.x2 - box.x1), height: Math.max(0, box.y2 - box.y1), class: "ov-box" });
			const size = px(7);
			for (const h of handles) overlay("rect", { x: h.x - size / 2, y: h.y - size / 2, width: size, height: size, class: "ov-handle" });
		}

		// Points, with joints (points shared by more than one shape) marked.
		if (state.tool === "node") {
			const nodes = shownNodes();
			// Points within half a unit are one point to the engine; count how many shapes share each spot.
			const spot = (x, y) => Math.round(x * 2) + "," + Math.round(y * 2);
			const shared = new Map();
			for (const v of vertices()) if (v.i >= 0) shared.set(spot(v.x, v.y), (shared.get(spot(v.x, v.y)) || 0) + 1);
			const size = px(7);
			for (const node of nodes) {
				const joint = node.kind === "anchor" && (shared.get(spot(node.x, node.y)) || 0) > 1;
				const active = state.activeNode && state.activeNode.element === node.element && state.activeNode.i === node.i;
				const className = "ov-node" + (node.kind === "control" ? " is-control" : "") + (joint ? " is-joint" : "") + (active ? " is-active" : "");
				if (node.kind === "control") overlay("circle", { cx: node.x, cy: node.y, r: size / 2.6, class: className });
				else overlay("rect", { x: node.x - size / 2, y: node.y - size / 2, width: size, height: size, class: className });
			}
		}

		if (drag && drag.type === "marquee") {
			const { start: a, current: b } = drag;
			overlay("rect", { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y), class: "ov-marquee" });
		}
		if (drag && drag.type === "line") {
			overlay("line", { x1: drag.a.x, y1: drag.a.y, x2: drag.b.x, y2: drag.b.y, class: "ov-preview" });
			segmentTicks([[drag.a.x, drag.a.y], [drag.b.x, drag.b.y]], false);
		}
		if (drag && (drag.type === "rect" || drag.type === "ellipse") && drag.box) {
			const b = drag.box;
			if (drag.type === "rect") overlay("rect", { x: b.x, y: b.y, width: b.w, height: b.h, class: "ov-preview" });
			else overlay("ellipse", { cx: b.x + b.w / 2, cy: b.y + b.h / 2, rx: b.w / 2, ry: b.h / 2, class: "ov-preview" });
		}
		if (state.pen && state.pen.points.length) {
			const points = [...state.pen.points];
			if (state.penCursor) points.push([state.penCursor.x, state.penCursor.y]);
			overlay("polyline", { points: G.pointsAttr(points), class: "ov-preview" });
			const first = state.pen.points[0];
			overlay("circle", { cx: first[0], cy: first[1], r: px(4), class: "ov-start" });
			segmentTicks(state.pen.points, false);
		}
		if ((state.tool === "lock" || state.tool === "wind") && state.snapMark) {
			overlay("circle", { cx: state.snapMark.x, cy: state.snapMark.y, r: PIN_RADIUS, class: state.tool === "lock" ? "ov-pin-lock" : "ov-pin-wind" });
		}
		if (state.snapMark) overlay("circle", { cx: state.snapMark.x, cy: state.snapMark.y, r: px(6), class: "ov-snap" });
	}

	/** Small marks where a drawn line will be split into sticks. */
	function segmentTicks(points, closed) {
		const n = state.options.segments;
		const layer = activeLayer();
		if (n <= 1 || !layer || D.kindOf(layer).form === "art") return;
		for (const [x, y] of D.subdividePoints(points, n, closed)) overlay("circle", { cx: x, cy: y, r: px(2), class: "ov-tick" });
	}

	// Simulation ------------------------------------------------------------------------------------------

	function startSim(paused = false) {
		finishText();
		if (state.pen) finishPen(false);
		if (commitTimer) commit();
		state.hover = null;
		sim.start(state.root, viewBox(), paused);
		document.body.classList.add("is-sim");
		updatePlayState();
		drawOverlay();
	}

	function stopSim() {
		if (!sim.running) return;
		sim.stop();
		document.body.classList.remove("is-sim");
		updatePlayState();
		drawOverlay();
	}

	function togglePlay() {
		if (!sim.running) startSim(false);
		else if (sim.paused) sim.play();
		else sim.pause();
		updatePlayState();
	}

	function resetSim() {
		if (!sim.running) return status("Press Play first; Reset starts the simulation over from the drawing");
		sim.start(state.root, viewBox(), sim.paused);
		updatePlayState();
		status("Reset to the drawn pose");
	}

	function bakePose() {
		if (!sim.running) return status("Play the simulation, then bake the pose you like into the drawing");
		sim.bake(state.root);
		stopSim();
		select([]);
		commit();
		status("Baked the pose into the drawing. ⌘Z undoes");
	}

	function updatePlayState() {
		const running = sim.running;
		const playing = running && !sim.paused;
		playTool.setIcon(playing ? "pause" : "play", playing ? "Pause (Space)" : "Play (Space)").setPressed(playing);
		simGui.lfoPaused = !playing;
		const badge = $("mode");
		badge.dataset.mode = !running ? "edit" : playing ? "play" : "pause";
		badge.textContent = !running ? "Editing" : playing ? "Playing" : "Paused";
		updateTopbar();
		showHint();
	}

	// Simulation panel (MiniGui) ------------------------------------------------------------------------

	const SIM_CONTROLS = [
		{ group: "Physics" },
		{ key: "gravity", label: "Gravity", min: -0.3, max: 0.3, step: 0.001, tip: "Downward pull; negative pulls up" },
		{ key: "gravityX", label: "Sideways", min: -0.3, max: 0.3, step: 0.001, tip: "Sideways pull; negative pulls left" },
		{ key: "damping", label: "Damping", min: 0, max: 0.2, step: 0.001, tip: "How quickly motion settles" },
		{ key: "passes", label: "Passes", min: 1, max: 20, step: 1, tip: "Solver passes per frame: more makes sticks stretch less" },
		{ key: "tear", label: "Tear", min: 1, max: 5, step: 0.05, off: true, tip: "Sticks snap past this multiple of their length; off never tears" },
		{ key: "subdivide", label: "Subdivide", min: 1, max: 8, step: 1, lfo: false, tip: "Split every segment into this many sticks when play starts, for smoother bends" },
		{ key: "bounds", type: "toggle", label: "Walls", tip: "Keep points inside the artboard" },
		{ group: "Wind" },
		{ key: "windMode", type: "choice", label: "Wind", tip: "Noise wanders in every direction; Breeze leans one way in rolling gusts",
			options: [{ label: "Off", value: "off" }, { label: "Noise", value: "noise" }, { label: "Breeze", value: "breeze" }] },
		{ key: "windTarget", type: "choice", label: "Target", tip: "Markers: only points marked with the Wind tool catch the wind",
			options: [{ label: "All points", value: "all" }, { label: "Markers", value: "markers" }] },
		{ key: "windStrength", label: "Strength", min: 0, max: 0.2, step: 0.0005, tip: "Force of the wind" },
		{ key: "windScale", label: "Scale", min: 0.0005, max: 0.03, step: 0.0005, tip: "Higher values give smaller, choppier gusts" },
		{ key: "windSpeed", label: "Speed", min: 0, max: 0.05, step: 0.001, tip: "How fast the gusts change" },
		{ key: "windGust", label: "Gusts", min: 0, max: 2, step: 0.05, tip: "Breeze only: how strong the wave crests are" },
		{ group: "Pointer" },
		{ key: "pointer", type: "choice", label: "Drag", tip: "What dragging does while playing",
			options: [{ label: "Grab", value: "grab" }, { label: "Pull", value: "pull" }, { label: "Cut", value: "cut" }, { label: "None", value: "none" }] },
		{ key: "grabRadius", label: "Reach", min: 4, max: 80, step: 1, lfo: false, tip: "Grab: how close, in pixels, the pointer must be to a point" },
		{ key: "pullHover", label: "Hover", min: 0, max: 0.05, step: 0.0005, tip: "Pull: toward the cursor as it moves" },
		{ key: "pullPress", label: "Press", min: 0, max: 0.1, step: 0.0005, tip: "Pull: toward the cursor while pressed" },
		{ group: "Display" },
		{ key: "showPins", type: "toggle", label: "Show pins", tip: "Keep lock pins in view while playing" },
	];

	const side = $("side");
	const simGui = new MiniGui({
		title: "Simulation", parent: side, position: "none", idPrefix: "sim-", hideKey: false,
		onChange(key, value, info) {
			sim.settings[key] = value;
			if (sim.running && sim.apply(key)) {
				sim.start(state.root, viewBox(), sim.paused);
				updatePlayState();
			}
			if (!info.live) scheduleSave();
		},
	});
	for (const control of SIM_CONTROLS) {
		if (control.group) {
			simGui.group(control.group);
			continue;
		}
		const spec = { key: control.key, label: control.label, tip: control.tip, value: Editor.SIM_DEFAULTS[control.key] };
		if (control.type === "toggle") simGui.toggle(spec);
		else if (control.type === "choice") simGui.choice({ ...spec, options: control.options });
		else simGui.range({ ...spec, min: control.min, max: control.max, step: control.step, off: control.off, lfo: control.lfo !== false });
	}
	const blurAfter = fn => () => {
		fn();
		if (document.activeElement) document.activeElement.blur();
	};
	const playTool = simGui.tool({ icon: "play", label: "Play (Space)", onClick: blurAfter(togglePlay) });
	simGui.tool({ icon: "reset", label: "Reset (R while playing)", onClick: blurAfter(resetSim) });
	simGui.tool({
		icon: '<svg viewBox="0 0 12 12" aria-hidden="true"><rect x="3" y="3" width="6" height="6" rx="1"/></svg>',
		label: "Stop and edit (Esc)", onClick: blurAfter(stopSim),
	});
	simGui.action({ label: "Bake pose", tip: "Write the simulated positions into the drawing", onClick: blurAfter(bakePose) });
	simGui.action({ label: "Export pose", tip: "Download the current frame as SVG", onClick: blurAfter(exportPose) });
	simGui.hint("Space", "Play / pause · R resets · Esc goes back to editing");

	/** Loads saved panel state and mirrors it into the simulator. */
	function loadSettings(saved) {
		if (!saved) return;
		simGui.load({ values: saved.values || {}, lfo: saved.lfo || {} }, { silent: true });
		for (const key of Object.keys(Editor.SIM_DEFAULTS)) {
			if (simGui.values[key] !== undefined) sim.settings[key] = simGui.values[key];
		}
		if (sim.running) sim.apply();
	}

	// Inspector panel (MiniGui) -------------------------------------------------------------------------

	const inspector = new MiniGui({ title: "Inspector", parent: side, position: "none", idPrefix: "ins-", hideKey: false });
	const styleFolder = inspector.addFolder("Style");
	styleFolder.toggle({ key: "fillOn", label: "Fill", value: state.style.fillOn, onChange: v => setStyle("fillOn", v) });
	styleFolder.color({ key: "fill", label: "Colour", value: state.style.fill, onChange: v => setStyle("fill", v) });
	styleFolder.toggle({ key: "strokeOn", label: "Stroke", value: state.style.strokeOn, onChange: v => setStyle("strokeOn", v) });
	styleFolder.color({ key: "stroke", label: "Colour", value: state.style.stroke, onChange: v => setStyle("stroke", v) });
	styleFolder.range({ key: "strokeWidth", label: "Width", min: 0, max: 20, step: 0.25, lfo: false, value: state.style.strokeWidth, onChange: v => setStyle("strokeWidth", v) });
	styleFolder.range({ key: "opacity", label: "Opacity", min: 0, max: 1, step: 0.05, lfo: false, value: state.style.opacity, onChange: v => setStyle("opacity", v) });

	const textFolder = inspector.addFolder("Text");
	let textControls = [];
	function buildTextControls() {
		for (const control of textControls) control.remove();
		textControls = [
			textFolder.choice({
				key: "family", label: "Font", list: true, value: state.text.family,
				options: F.FONTS.map(font => ({ label: font.family, value: font.family })), onChange: v => setText("family", v),
			}),
			textFolder.range({ key: "size", label: "Size", min: 6, max: 240, step: 1, lfo: false, value: state.text.size, onChange: v => setText("size", v) }),
			textFolder.choice({
				key: "anchor", label: "Align", value: state.text.anchor, onChange: v => setText("anchor", v),
				options: [{ label: "Left", value: "start" }, { label: "Centre", value: "middle" }, { label: "Right", value: "end" }],
			}),
			textFolder.button({ key: "toOutlines", label: "Text → outlines", tip: "Each letter becomes a path shaped like the font (curves become segments in physics layers)", onClick: () => convertText("outlines") }),
			textFolder.button({ key: "toStrokes", label: "Text → plotter strokes", tip: "Single-stroke lettering from the engine's PlotterFont; in a Verlets layer every stroke is a chain of sticks", onClick: () => convertText("strokes") }),
		];
	}
	buildTextControls();

	const physicsFolder = inspector.addFolder("Physics");
	physicsFolder.range({
		key: "stiffness", label: "Stiffness", min: 0, max: 1, step: 0.01, lfo: false, value: 1,
		tip: "Rigid: 1 is rigid, lower springs back. Soft bodies: how firmly they hold their shape",
		onChange: v => {
			for (const element of selectionRoots()) {
				const kind = D.kindOf(D.layerOf(state.root, element));
				if (kind.form === "rigid" || kind.form === "soft") element.setAttribute("data-stiffness", G.fmt(v));
			}
			commitSoon();
		},
	});

	const toolFolder = inspector.addFolder("Tool");
	toolFolder.range({ key: "segments", label: "Segments", min: 1, max: 40, step: 1, lfo: false, value: state.options.segments,
		tip: "Lines, pen paths and boxes drawn in physics layers are split into this many sticks per edge: more makes a rope",
		onChange: v => { state.options.segments = v; scheduleSave(); } });
	toolFolder.range({ key: "sides", label: "Sides", min: 3, max: 64, step: 1, lfo: false, value: state.options.sides,
		tip: "Ellipses drawn in physics layers become polygons with this many sides",
		onChange: v => { state.options.sides = v; scheduleSave(); } });
	toolFolder.range({ key: "detail", label: "Curve step", min: 2, max: 40, step: 1, lfo: false, value: state.options.detail,
		tip: "Curves made ready for physics are cut into segments about this long",
		onChange: v => { state.options.detail = v; scheduleSave(); } });
	toolFolder.toggle({ key: "snap", label: "Snap to points", value: state.options.snap,
		tip: "Ends land exactly on nearby points so sticks join (hold Alt to skip)",
		onChange: v => { state.options.snap = v; scheduleSave(); } });
	toolFolder.range({ key: "grid", label: "Grid", min: 0, max: 100, step: 5, lfo: false, off: true, value: state.options.grid,
		tip: "Snap to a grid of this size", onChange: v => { state.options.grid = v; drawGrid(); scheduleSave(); } });

	const actionsFolder = inspector.addFolder("Arrange");
	actionsFolder.button({ key: "ready", label: "Make physics-ready", tip: "Rewrite curves, boxes and circles as the straight segments this layer simulates", onClick: () => makePhysicsReady() });
	actionsFolder.button({ key: "duplicate", label: "Duplicate (⌘D)", onClick: () => { duplicateSelection(); commit(); } });
	actionsFolder.button({ key: "front", label: "Bring to front", onClick: () => arrange(true) });
	actionsFolder.button({ key: "back", label: "Send to back", onClick: () => arrange(false) });
	actionsFolder.button({ key: "delete", label: "Delete", onClick: () => deleteSelection() });

	/** Leaf shapes of the selection that take a style. */
	function styleTargets() {
		return [...new Set(state.selection.flatMap(element => element.matches(SHAPES) ? [element] : [...element.querySelectorAll(SHAPES)]))];
	}

	function setPaint(element, name, value) {
		element.style.removeProperty(name);
		if (value == null) element.removeAttribute(name);
		else element.setAttribute(name, value);
		// A class rule (as some editors export) outranks the attribute; inline style outranks both.
		if (value != null && element.getAttribute("class")) {
			const computed = getComputedStyle(element).getPropertyValue(name).trim();
			if (computed && !sameColor(computed, value)) element.style.setProperty(name, value);
		}
	}

	function sameColor(computed, value) {
		if (computed === value) return true;
		const probe = document.createElement("span");
		probe.style.color = value;
		document.body.appendChild(probe);
		const normalized = getComputedStyle(probe).color;
		probe.remove();
		return normalized === computed || parseFloat(computed) === parseFloat(value);
	}

	function setStyle(key, value) {
		state.style[key] = value;
		const targets = styleTargets();
		if (!targets.length) return scheduleSave();
		const s = state.style;
		for (const element of targets) {
			const tag = element.localName;
			if (key === "fillOn" || key === "fill") {
				if (tag === "line") continue;
				setPaint(element, "fill", s.fillOn ? s.fill : "none");
			}
			if (key === "strokeOn" || key === "stroke") setPaint(element, "stroke", s.strokeOn ? s.stroke : "none");
			if (key === "strokeWidth") setPaint(element, "stroke-width", G.fmt(value));
			if (key === "opacity") setPaint(element, "opacity", value >= 1 ? null : G.fmt(value));
		}
		commitSoon();
	}

	function setText(key, value) {
		state.text[key] = value;
		const texts = selectedTexts();
		for (const text of texts) {
			if (key === "family") setPaint(text, "font-family", quoteFamily(value));
			if (key === "size") setPaint(text, "font-size", G.fmt(value));
			if (key === "anchor") setPaint(text, "text-anchor", value === "start" ? null : value);
		}
		if (texts.length) commitSoon();
		else scheduleSave();
		if (state.editingText) positionTextInput();
	}

	function hexOf(color) {
		const match = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(color || "");
		if (!match) return /^#[0-9a-f]{6}$/i.test(color || "") ? color : null;
		return "#" + match.slice(1, 4).map(c => ("0" + Math.round(Number(c)).toString(16)).slice(-2)).join("");
	}

	/** Shows the selection's style (or the style for new shapes) and the folders that apply. */
	function updateInspector() {
		const targets = styleTargets();
		const first = targets[0];
		const count = selectionRoots().length;
		inspector.title(count ? `Selection · ${count}` : "New shapes");
		if (first) {
			const style = getComputedStyle(first);
			const fill = hexOf(style.fill);
			const stroke = hexOf(style.stroke);
			inspector.set("fillOn", style.fill !== "none" && first.localName !== "line", { silent: true });
			if (fill) inspector.set("fill", fill, { silent: true });
			inspector.set("strokeOn", style.stroke !== "none", { silent: true });
			if (stroke) inspector.set("stroke", stroke, { silent: true });
			inspector.set("strokeWidth", Math.min(20, parseFloat(style.strokeWidth) || 0), { silent: true });
			inspector.set("opacity", parseFloat(style.opacity), { silent: true });
		} else {
			for (const key of ["fillOn", "fill", "strokeOn", "stroke", "strokeWidth", "opacity"]) inspector.set(key, state.style[key], { silent: true });
		}
		const texts = selectedTexts();
		if (texts[0]) {
			const style = getComputedStyle(texts[0]);
			const family = F.findFont(F.firstFamily(style.fontFamily));
			if (family) inspector.set("family", family.family, { silent: true });
			inspector.set("size", Math.round(parseFloat(style.fontSize) || state.text.size), { silent: true });
			inspector.set("anchor", style.textAnchor || "start", { silent: true });
		} else {
			inspector.set("family", state.text.family, { silent: true });
			inspector.set("size", state.text.size, { silent: true });
			inspector.set("anchor", state.text.anchor, { silent: true });
		}
		const kinds = selectionRoots().map(element => D.kindOf(D.layerOf(state.root, element)));
		const springy = kinds.find(kind => kind.form === "rigid" || kind.form === "soft");
		if (springy) {
			const element = selectionRoots().find(e => D.kindOf(D.layerOf(state.root, e)) === springy);
			const value = parseFloat(element.getAttribute("data-stiffness"));
			inspector.set("stiffness", Number.isFinite(value) ? value : springy.form === "soft" ? 0.1 : 1, { silent: true });
		}
		textFolder.element.hidden = !(texts.length || state.tool === "text");
		physicsFolder.element.hidden = !springy;
		toolFolder.element.hidden = !/^(line|pen|rect|ellipse|node|select)$/.test(state.tool) || (state.tool === "select" && count > 0);
		actionsFolder.element.hidden = !count;
	}

	// Layers panel ------------------------------------------------------------------------------------------

	const layerList = $("layer-list");
	const ICON_EYE = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8 12.1 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/></svg>';
	const ICON_EYE_OFF = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 2l12 12M6.6 3.7A6 6 0 0 1 8 3.5c4.1 0 6.5 4.5 6.5 4.5a11 11 0 0 1-1.9 2.4M10 12.2a6 6 0 0 1-2 .3C3.9 12.5 1.5 8 1.5 8a11 11 0 0 1 2.4-2.8"/></svg>';

	function renderLayers() {
		if (!state.root) return;
		const active = activeLayer();
		const selectionLayers = new Set(selectionRoots().map(element => D.layerOf(state.root, element)));
		layerList.replaceChildren();
		for (const layer of [...layers()].reverse()) {
			const kind = D.kindOf(layer);
			const items = [...layer.children].filter(child => !NOT_DRAWN.test(child.localName));
			const ignored = kind.form === "art" ? 0 : items.filter(child => !D.isSimulated(child, kind.form)).length;
			const row = document.createElement("li");
			row.className = "ed-layer" + (layer === active ? " is-active" : "") + (isVisible(layer) ? "" : " is-hidden");
			row.title = kind.tip;
			row.innerHTML = `
				<button class="ed-icon-button ed-eye" title="${isVisible(layer) ? "Hide" : "Show"} layer" aria-label="Toggle visibility">${isVisible(layer) ? ICON_EYE : ICON_EYE_OFF}</button>
				<span class="ed-swatch" style="background:${kind.color}"></span>
				<span class="ed-layer-name"></span>
				<span class="ed-layer-kind">${kind.label}</span>
				<span class="ed-layer-count" title="Items in this layer">${items.length}</span>`;
			row.querySelector(".ed-layer-name").textContent = layer.id;
			if (ignored) {
				const warn = document.createElement("button");
				warn.className = "ed-warn";
				warn.textContent = "⚠ " + ignored;
				warn.title = `${ignored} item${ignored === 1 ? "" : "s"} this ${kind.label} layer can't simulate (curves, boxes, text…). Click to convert them`;
				warn.addEventListener("click", event => {
					event.stopPropagation();
					makePhysicsReady(items.filter(child => !D.isSimulated(child, kind.form)));
				});
				row.appendChild(warn);
			}
			if (state.selection.length && !(selectionLayers.size === 1 && selectionLayers.has(layer))) {
				const move = document.createElement("button");
				move.className = "ed-icon-button ed-move";
				move.title = "Move the selection to this layer";
				move.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 8h10M8.5 4.5 12 8l-3.5 3.5M14 3v10"/></svg>';
				move.addEventListener("click", event => {
					event.stopPropagation();
					moveSelectionToLayer(layer);
				});
				row.appendChild(move);
			}
			row.addEventListener("click", () => {
				state.activeLayerId = layer.id;
				renderLayers();
				scheduleSave();
			});
			row.querySelector(".ed-eye").addEventListener("click", event => {
				event.stopPropagation();
				layer.toggleAttribute("data-ed-hidden");
				state.selection = state.selection.filter(element => !layer.contains(element));
				commit();
			});
			row.querySelector(".ed-layer-name").addEventListener("dblclick", event => {
				event.stopPropagation();
				renameLayer(layer, row.querySelector(".ed-layer-name"));
			});
			layerList.appendChild(row);
		}
		const kindSelect = $("layer-kind");
		kindSelect.disabled = !active;
		if (active) kindSelect.value = D.kindOf(active).id;
	}

	function renameLayer(layer, label) {
		const input = document.createElement("input");
		input.className = "ed-rename";
		input.value = layer.id;
		label.replaceWith(input);
		input.focus();
		input.select();
		let done = false;
		const finish = save => {
			if (done) return;
			done = true;
			const value = input.value.trim().replace(/\s+/g, "-");
			if (save && value && value !== layer.id) {
				layer.removeAttribute("id");
				layer.id = D.uniqueId(state.root, value);
				state.activeLayerId = layer.id;
				commit();
				status(`Renamed to ${layer.id}: a ${D.kindOf(layer).label} layer`);
			} else {
				renderLayers();
			}
		};
		input.addEventListener("keydown", event => {
			event.stopPropagation();
			if (event.key === "Enter") finish(true);
			if (event.key === "Escape") finish(false);
		});
		input.addEventListener("blur", () => finish(true));
	}

	function buildLayerControls() {
		const add = $("layer-add");
		const kindSelect = $("layer-kind");
		for (const kind of D.KINDS) {
			const option = new Option(`${kind.label} — ${kind.tip.split(/[.:]/)[0]}`, kind.id);
			add.appendChild(option);
			kindSelect.appendChild(new Option(kind.label, kind.id));
		}
		add.addEventListener("change", () => {
			if (!add.value) return;
			const layer = D.createLayer(state.root, add.value);
			state.activeLayerId = layer.id;
			add.value = "";
			commit();
			status(`Added ${layer.id}: ${D.kindOf(layer).tip}`);
		});
		kindSelect.addEventListener("change", () => {
			const layer = activeLayer();
			if (!layer) return;
			const from = D.kindOf(layer);
			const to = D.kindById(kindSelect.value);
			const rest = from.id !== "art" && layer.id.startsWith(from.prefix) ? layer.id.slice(from.prefix.length) : "";
			layer.removeAttribute("id");
			layer.id = D.uniqueId(state.root, to.prefix + rest);
			state.activeLayerId = layer.id;
			commit();
			status(`${layer.id} is now a ${to.label} layer: ${to.tip}`);
		});
		$("layer-up").addEventListener("click", () => shiftLayer(1));
		$("layer-down").addEventListener("click", () => shiftLayer(-1));
		$("layer-delete").addEventListener("click", () => {
			const layer = activeLayer();
			if (!layer) return;
			const name = layer.id;
			layer.remove();
			state.activeLayerId = null;
			const remaining = layers();
			if (remaining.length) state.activeLayerId = remaining[remaining.length - 1].id;
			select([]);
			commit();
			status(`Deleted layer ${name}. ⌘Z undoes`);
		});
	}

	function shiftLayer(direction) {
		const layer = activeLayer();
		if (!layer) return;
		const all = layers();
		const index = all.indexOf(layer);
		const other = all[index + direction];
		if (!other) return;
		if (direction > 0) other.after(layer);
		else other.before(layer);
		commit();
	}

	// Toolbar, top bar and status ---------------------------------------------------------------------------

	const TOOLBAR = [
		{ tool: "select", key: "V", label: "Select", icon: '<path d="M4 2.5v10.5l3-3 2 4.5 1.8-.8-2-4.4H13z" fill="currentColor" stroke="none"/>' },
		{ tool: "node", key: "A", label: "Edit points", icon: '<path d="M4 2.5v10.5l3-3 2 4.5 1.8-.8-2-4.4H13z"/>' },
		{ tool: "line", key: "L", label: "Line", icon: '<path d="M3 13 13 3"/><circle cx="3" cy="13" r="1.4" fill="currentColor"/><circle cx="13" cy="3" r="1.4" fill="currentColor"/>' },
		{ tool: "pen", key: "P", label: "Pen (polyline / polygon)", icon: '<path d="M2 12.5 5.5 4l4 7 4.5-8.5"/>' },
		{ tool: "rect", key: "R", label: "Rectangle", icon: '<rect x="2.5" y="4" width="11" height="8" rx=".5"/>' },
		{ tool: "ellipse", key: "E", label: "Ellipse", icon: '<ellipse cx="8" cy="8" rx="5.5" ry="4.5"/>' },
		{ tool: "text", key: "T", label: "Text", icon: '<path d="M3 3.5h10M8 3.5v10M6 13.5h4"/>' },
		{ tool: "lock", key: "K", label: "Lock pin", icon: '<circle cx="8" cy="6" r="3.2"/><path d="M8 9.2V14"/><circle cx="8" cy="6" r=".9" fill="currentColor"/>' },
		{ tool: "wind", key: "W", label: "Wind marker", icon: '<path d="M1.5 6h8.5a2 2 0 1 0-2-2M1.5 10h11a2 2 0 1 1-2 2M1.5 8h6"/>' },
		{ tool: "hand", key: "H", label: "Pan", icon: '<path d="M8 1.5v13M1.5 8h13M8 1.5 6 3.5M8 1.5l2 2M8 14.5l-2-2M8 14.5l2-2M1.5 8l2-2M1.5 8l2 2M14.5 8l-2-2M14.5 8l-2 2"/>' },
	];

	function buildToolbar() {
		const bar = $("toolbar");
		for (const item of TOOLBAR) {
			const button = document.createElement("button");
			button.className = "ed-tool";
			button.dataset.tool = item.tool;
			button.title = `${item.label} (${item.key})`;
			button.setAttribute("aria-label", item.label);
			button.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true">${item.icon}</svg><kbd>${item.key}</kbd>`;
			button.addEventListener("mousedown", event => event.preventDefault());
			button.addEventListener("click", () => setTool(item.tool));
			bar.appendChild(button);
		}
	}

	function buildTopbar() {
		const on = (id, fn) => {
			const button = $(id);
			button.addEventListener("mousedown", event => event.preventDefault());
			button.addEventListener("click", fn);
		};
		on("btn-new", () => newDocument());
		on("btn-open", () => $("file-input").click());
		on("btn-testbed", () => loadTestbed());
		on("btn-export", exportSvg);
		on("btn-undo", undo);
		on("btn-redo", redo);
		on("zoom", fitView);
		$("file-input").addEventListener("change", event => {
			handleFiles([...event.target.files], { merge: false });
			event.target.value = "";
		});
	}

	function updateTopbar() {
		$("btn-undo").disabled = history.index <= 0;
		$("btn-redo").disabled = history.index >= history.stack.length - 1;
		$("doc-name").textContent = (state.fileName || "drawing") + ".svg";
	}

	let statusTimer = null;
	function status(message, kind = "info") {
		const bar = $("status");
		bar.textContent = message;
		bar.dataset.kind = kind;
		clearTimeout(statusTimer);
		statusTimer = setTimeout(showHint, kind === "error" ? 9000 : 5000);
	}

	function showHint() {
		const bar = $("status");
		bar.dataset.kind = "hint";
		if (sim.running) {
			const verb = { grab: "drag to grab points", pull: "move to pull points", cut: "drag to cut sticks", none: "watch" }[sim.settings.pointer];
			bar.textContent = `${sim.paused ? "Paused" : "Playing"}: ${verb} · Space ${sim.paused ? "plays" : "pauses"} · R resets · Esc goes back to editing`;
		} else {
			bar.textContent = HINTS[state.tool];
		}
	}

	// Files: drag and drop, open, paste -------------------------------------------------------------------

	const isSvgFile = file => /\.svg$/i.test(file.name) || file.type === "image/svg+xml";
	const isFontFile = file => /\.(ttf|otf|woff)$/i.test(file.name) || /font/.test(file.type);

	async function handleFiles(files, { merge }) {
		for (const file of files.filter(isFontFile)) {
			try {
				const family = await F.addFontFile(file);
				buildTextControls();
				state.text.family = family;
				updateInspector();
				status(`Added the font ${family}. Pick it under Inspector › Text`);
			} catch (error) {
				status(error.message, "error");
			}
		}
		const svgs = files.filter(isSvgFile);
		for (const [index, file] of svgs.entries()) {
			const markup = await file.text();
			openMarkup(markup, file.name, { merge: merge || index > 0 });
		}
		const other = files.filter(file => !isSvgFile(file) && !isFontFile(file));
		if (other.length && !svgs.length) status(`Can't open ${other[0].name}: drop an .svg file (or a .ttf, .otf or .woff font)`, "error");
	}

	const dropZone = $("drop");
	let dragDepth = 0;
	const hasFiles = event => event.dataTransfer && [...event.dataTransfer.types].includes("Files");
	window.addEventListener("dragenter", event => {
		if (!hasFiles(event)) return;
		event.preventDefault();
		dragDepth++;
		dropZone.hidden = false;
	});
	window.addEventListener("dragover", event => {
		if (!hasFiles(event)) return;
		event.preventDefault();
		event.dataTransfer.dropEffect = "copy";
		dropZone.dataset.merge = String(event.shiftKey);
	});
	window.addEventListener("dragleave", event => {
		if (!hasFiles(event)) return;
		dragDepth = Math.max(0, dragDepth - 1);
		if (!dragDepth) dropZone.hidden = true;
	});
	window.addEventListener("drop", event => {
		if (!hasFiles(event)) return;
		event.preventDefault();
		dragDepth = 0;
		dropZone.hidden = true;
		handleFiles([...event.dataTransfer.files], { merge: event.shiftKey });
	});

	const typing = target => target && target.closest && target.closest("input:not([type=range]):not([type=checkbox]), textarea, select, [contenteditable]");

	document.addEventListener("copy", event => {
		if (typing(event.target) || sim.running) return;
		const markup = selectionMarkup();
		if (!markup) return;
		event.clipboardData.setData("text/plain", markup);
		event.preventDefault();
		state.lastCopied = markup;
		state.pasteCount = 0;
		status(`Copied ${selectionRoots().length} item${selectionRoots().length === 1 ? "" : "s"} as SVG`);
	});
	document.addEventListener("cut", event => {
		if (typing(event.target) || sim.running) return;
		const markup = selectionMarkup();
		if (!markup) return;
		event.clipboardData.setData("text/plain", markup);
		event.preventDefault();
		state.lastCopied = markup;
		state.pasteCount = -1;
		deleteSelection();
	});
	document.addEventListener("paste", event => {
		if (typing(event.target)) return;
		const text = event.clipboardData.getData("text/plain") || "";
		if (!/<svg[\s>]/i.test(text)) return;
		event.preventDefault();
		stopSim();
		const own = text === state.lastCopied;
		const offset = own ? 10 * ++state.pasteCount : 0;
		openMarkup(text, null, { merge: true, offset });
	});

	// Keyboard ----------------------------------------------------------------------------------------------

	const TOOL_KEYS = Object.fromEntries(TOOLBAR.map(item => [item.key.toLowerCase(), item.tool]));

	document.addEventListener("keydown", event => {
		if (state.editingText) return;
		const target = event.target;
		const mod = event.metaKey || event.ctrlKey;
		const key = event.key.toLowerCase();
		if (typing(target)) return;
		if (mod) {
			if (key === "z") { event.preventDefault(); return event.shiftKey ? redo() : undo(); }
			if (key === "y") { event.preventDefault(); return redo(); }
			if (key === "s") { event.preventDefault(); return exportSvg(); }
			if (key === "o") { event.preventDefault(); return $("file-input").click(); }
			if (sim.running) return;
			if (key === "a") {
				event.preventDefault();
				return select(layers().filter(isVisible).flatMap(layer => [...layer.children].filter(child => !NOT_DRAWN.test(child.localName))));
			}
			if (key === "d") { event.preventDefault(); duplicateSelection(); return commit(); }
			if (key === "0") { event.preventDefault(); return fitView(); }
			if (key === "1") { event.preventDefault(); return zoomBy(1 / state.view.zoom); }
			if (key === "=" || key === "+") { event.preventDefault(); return zoomBy(1.25); }
			if (key === "-") { event.preventDefault(); return zoomBy(0.8); }
			return;
		}
		// A focused button takes Space and Enter as clicks.
		if (target && target.closest && target.closest("button") && (key === " " || key === "enter")) return;

		if (sim.running) {
			if (key === " ") { event.preventDefault(); return togglePlay(); }
			if (key === "r") return resetSim();
			if (key === "escape") return stopSim();
			if (TOOL_KEYS[key]) return setTool(TOOL_KEYS[key]);
			return;
		}
		if (key === " ") { event.preventDefault(); return togglePlay(); }
		if (key === "escape") {
			if (state.pen) { state.pen = null; state.penCursor = null; return drawOverlay(); }
			if (state.drag && state.drag.type === "line") { state.drag = null; return drawOverlay(); }
			return select([]);
		}
		if (key === "enter" && state.pen) return finishPen(false);
		if (key === "backspace" || key === "delete") {
			event.preventDefault();
			if (state.pen) {
				state.pen.points.pop();
				if (!state.pen.points.length) state.pen = null;
				return drawOverlay();
			}
			if (state.tool === "node" && deleteActiveNode()) return;
			return deleteSelection();
		}
		const arrows = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] };
		if (arrows[key]) {
			event.preventDefault();
			const step = event.shiftKey ? 10 : 1;
			return moveSelection(arrows[key][0] * step, arrows[key][1] * step);
		}
		if (TOOL_KEYS[key]) return setTool(TOOL_KEYS[key]);
	});

	window.addEventListener("pagehide", () => { if (saveTimer) saveNow(); });
	window.addEventListener("beforeunload", () => { if (saveTimer) saveNow(); });

	// Start ---------------------------------------------------------------------------------------------------

	buildToolbar();
	buildTopbar();
	buildLayerControls();
	setTool("select");
	updatePlayState();
	if (loadSaved()) resetHistory();
	else loadTestbed();

	// Exposed for debugging from the console.
	Editor.app = { state, sim, simGui, inspector, commit, undo, redo, select, setTool, startSim, stopSim, openMarkup, fitView };
})();
