/*
 * Editor geometry: affine matrices, SVG path parsing, flattening and baking transforms into shapes.
 *
 * Matrices are arrays [a, b, c, d, e, f], as in SVG's matrix(): x' = a x + c y + e, y' = b x + d y + f.
 * The physics engine reads raw coordinates (x1, points, d...) and ignores transform attributes,
 * so the editor writes every move and resize into the shapes themselves.
 */
(() => {
	"use strict";
	const Editor = window.Editor = window.Editor || {};
	const SVG_NS = "http://www.w3.org/2000/svg";
	const EPS = 1e-9;

	// Matrices -------------------------------------------------------------------------------------

	const identity = () => [1, 0, 0, 1, 0, 0];

	/** m × n: n is applied first, then m. */
	function multiply(m, n) {
		return [
			m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
			m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
			m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
		];
	}

	function invert(m) {
		const det = m[0] * m[3] - m[1] * m[2];
		if (Math.abs(det) < EPS) return identity();
		return [m[3] / det, -m[1] / det, -m[2] / det, m[0] / det,
			(m[2] * m[5] - m[3] * m[4]) / det, (m[1] * m[4] - m[0] * m[5]) / det];
	}

	const translate = (x, y) => [1, 0, 0, 1, x, y];
	const scaleAbout = (sx, sy, ox, oy) => [sx, 0, 0, sy, ox - sx * ox, oy - sy * oy];
	const rotateAbout = (degrees, ox, oy) => {
		const r = degrees * Math.PI / 180;
		const cos = Math.cos(r);
		const sin = Math.sin(r);
		return [cos, sin, -sin, cos, ox - cos * ox + sin * oy, oy - sin * ox - cos * oy];
	};
	const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
	const isIdentity = m => Math.abs(m[0] - 1) < EPS && Math.abs(m[1]) < EPS && Math.abs(m[2]) < EPS &&
		Math.abs(m[3] - 1) < EPS && Math.abs(m[4]) < EPS && Math.abs(m[5]) < EPS;
	const isTranslation = m => Math.abs(m[0] - 1) < EPS && Math.abs(m[1]) < EPS && Math.abs(m[2]) < EPS && Math.abs(m[3] - 1) < EPS;
	const isAxisAligned = m => Math.abs(m[1]) < EPS && Math.abs(m[2]) < EPS;
	const matrixString = m => "matrix(" + m.map(fmt).join(" ") + ")";

	/** The element's own transform attribute as one matrix (the list is read, never rewritten). */
	function ownMatrix(element) {
		let m = identity();
		const list = element.transform && element.transform.baseVal;
		if (!list) return m;
		for (let i = 0; i < list.numberOfItems; i++) {
			const t = list.getItem(i).matrix;
			m = multiply(m, [t.a, t.b, t.c, t.d, t.e, t.f]);
		}
		return m;
	}

	/** From the element's own coordinates to root's, through every transform in between. */
	function toRoot(element, root) {
		let m = identity();
		for (let node = element; node && node !== root; node = node.parentElement) m = multiply(ownMatrix(node), m);
		return m;
	}

	/** Coordinates rounded to a thousandth, without trailing zeros or negative zero. */
	function fmt(n) {
		const r = Math.round(n * 1000) / 1000;
		return Object.is(r, -0) ? "0" : String(r);
	}

	const num = (element, name, fallback = 0) => {
		const value = parseFloat(element.getAttribute(name));
		return Number.isFinite(value) ? value : fallback;
	};

	function parsePoints(text) {
		const values = (text || "").trim().split(/[\s,]+/).map(Number);
		const points = [];
		for (let i = 0; i + 1 < values.length; i += 2) {
			if (Number.isFinite(values[i]) && Number.isFinite(values[i + 1])) points.push([values[i], values[i + 1]]);
		}
		return points;
	}

	const pointsAttr = points => points.map(([x, y]) => fmt(x) + "," + fmt(y)).join(" ");

	// Paths ------------------------------------------------------------------------------------------

	const ARGS = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };
	const NUMBER = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;

	/** Raw commands and their numbers. Arc flags may be packed without separators ("a5 5 0 0110 10"). */
	function parsePath(d) {
		const commands = [];
		let command = null;
		let args = [];
		let i = 0;
		const text = d || "";
		while (i < text.length) {
			const c = text[i];
			if (c === " " || c === "," || c === "\n" || c === "\t" || c === "\r" || c === "\f") { i++; continue; }
			if (/[MmZzLlHhVvCcSsQqTtAa]/.test(c)) {
				if (command) commands.push({ command, args });
				command = c;
				args = [];
				i++;
				continue;
			}
			if (!command) break;
			const slot = args.length % 7;
			if ((command === "A" || command === "a") && (slot === 3 || slot === 4)) {
				if (c !== "0" && c !== "1") break;
				args.push(c === "1" ? 1 : 0);
				i++;
				continue;
			}
			NUMBER.lastIndex = i;
			const match = NUMBER.exec(text);
			if (!match) break;
			args.push(parseFloat(match[0]));
			i = NUMBER.lastIndex;
		}
		if (command) commands.push({ command, args });
		return commands;
	}

	/**
	 * A path as absolute segments of only M, L, C, Q and Z: { c: "C", p: [[x, y], ...] }.
	 * H and V become L, S and T get their reflected control points, and arcs become cubics.
	 */
	function normalizePath(d) {
		const out = [];
		let x = 0, y = 0, startX = 0, startY = 0;
		let lastCubic = null, lastQuad = null;
		for (const { command, args } of parsePath(d)) {
			const upper = command.toUpperCase();
			const relative = command !== upper;
			if (upper === "Z") {
				out.push({ c: "Z", p: [] });
				x = startX;
				y = startY;
				lastCubic = lastQuad = null;
				continue;
			}
			const count = ARGS[upper];
			for (let k = 0; k + count <= args.length; k += count) {
				const a = args.slice(k, k + count);
				const type = upper === "M" && k > 0 ? "L" : upper;
				const abs = (px, py) => relative ? [x + px, y + py] : [px, py];
				let cubic = null, quad = null;
				if (type === "M") {
					[x, y] = abs(a[0], a[1]);
					startX = x;
					startY = y;
					out.push({ c: "M", p: [[x, y]] });
				} else if (type === "L") {
					[x, y] = abs(a[0], a[1]);
					out.push({ c: "L", p: [[x, y]] });
				} else if (type === "H") {
					x = relative ? x + a[0] : a[0];
					out.push({ c: "L", p: [[x, y]] });
				} else if (type === "V") {
					y = relative ? y + a[0] : a[0];
					out.push({ c: "L", p: [[x, y]] });
				} else if (type === "C" || type === "S") {
					const c1 = type === "C" ? abs(a[0], a[1]) : lastCubic ? [2 * x - lastCubic[0], 2 * y - lastCubic[1]] : [x, y];
					const rest = type === "C" ? a.slice(2) : a;
					const c2 = abs(rest[0], rest[1]);
					const end = abs(rest[2], rest[3]);
					out.push({ c: "C", p: [c1, c2, end] });
					cubic = c2;
					[x, y] = end;
				} else if (type === "Q" || type === "T") {
					const q = type === "Q" ? abs(a[0], a[1]) : lastQuad ? [2 * x - lastQuad[0], 2 * y - lastQuad[1]] : [x, y];
					const end = type === "Q" ? abs(a[2], a[3]) : abs(a[0], a[1]);
					out.push({ c: "Q", p: [q, end] });
					quad = q;
					[x, y] = end;
				} else if (type === "A") {
					const end = abs(a[5], a[6]);
					const curves = arcToCubics(x, y, a[0], a[1], a[2], a[3], a[4], end[0], end[1]);
					if (curves) for (const curve of curves) out.push({ c: "C", p: curve });
					else out.push({ c: "L", p: [end] });
					[x, y] = end;
				}
				lastCubic = cubic;
				lastQuad = quad;
			}
		}
		return out;
	}

	/** An elliptical arc (SVG endpoint form) as cubic Béziers of at most 90° each; null draws a straight line. */
	function arcToCubics(x1, y1, rx, ry, angle, large, sweep, x2, y2) {
		if (Math.abs(x1 - x2) < EPS && Math.abs(y1 - y2) < EPS) return [];
		rx = Math.abs(rx);
		ry = Math.abs(ry);
		if (rx < EPS || ry < EPS) return null;
		const phi = angle * Math.PI / 180;
		const cos = Math.cos(phi);
		const sin = Math.sin(phi);
		const dx = (x1 - x2) / 2;
		const dy = (y1 - y2) / 2;
		const x1p = cos * dx + sin * dy;
		const y1p = -sin * dx + cos * dy;
		const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
		if (lambda > 1) {
			rx *= Math.sqrt(lambda);
			ry *= Math.sqrt(lambda);
		}
		const rx2 = rx * rx;
		const ry2 = ry * ry;
		const numerator = Math.max(0, rx2 * ry2 - rx2 * y1p * y1p - ry2 * x1p * x1p);
		let coef = Math.sqrt(numerator / (rx2 * y1p * y1p + ry2 * x1p * x1p));
		if (!!large === !!sweep) coef = -coef;
		const cxp = coef * rx * y1p / ry;
		const cyp = -coef * ry * x1p / rx;
		const cx = cos * cxp - sin * cyp + (x1 + x2) / 2;
		const cy = sin * cxp + cos * cyp + (y1 + y2) / 2;
		const angleBetween = (ux, uy, vx, vy) => {
			const dot = ux * vx + uy * vy;
			const length = Math.hypot(ux, uy) * Math.hypot(vx, vy);
			let a = Math.acos(Math.max(-1, Math.min(1, dot / length)));
			if (ux * vy - uy * vx < 0) a = -a;
			return a;
		};
		const start = angleBetween(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
		let sweepAngle = angleBetween((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
		if (!sweep && sweepAngle > 0) sweepAngle -= Math.PI * 2;
		else if (sweep && sweepAngle < 0) sweepAngle += Math.PI * 2;
		const pieces = Math.max(1, Math.ceil(Math.abs(sweepAngle) / (Math.PI / 2) - 1e-6));
		const step = sweepAngle / pieces;
		const k = 4 / 3 * Math.tan(step / 4);
		const at = t => [cx + rx * Math.cos(t) * cos - ry * Math.sin(t) * sin, cy + rx * Math.cos(t) * sin + ry * Math.sin(t) * cos];
		const slope = t => [-rx * Math.sin(t) * cos - ry * Math.cos(t) * sin, -rx * Math.sin(t) * sin + ry * Math.cos(t) * cos];
		const curves = [];
		for (let i = 0; i < pieces; i++) {
			const t1 = start + step * i;
			const t2 = t1 + step;
			const p1 = at(t1), p2 = at(t2), d1 = slope(t1), d2 = slope(t2);
			curves.push([[p1[0] + k * d1[0], p1[1] + k * d1[1]], [p2[0] - k * d2[0], p2[1] - k * d2[1]], p2]);
		}
		curves[curves.length - 1][2] = [x2, y2];
		return curves;
	}

	function serializePath(segments) {
		return segments.map(s => s.c + (s.p.length ? " " + s.p.map(([x, y]) => fmt(x) + " " + fmt(y)).join(" ") : "")).join(" ");
	}

	const transformSegments = (segments, m) => segments.map(s => ({ c: s.c, p: s.p.map(([x, y]) => apply(m, x, y)) }));

	/** True when the physics engine can read this path: one run of straight lines, closed only at the end. */
	function engineReadsPath(d) {
		const commands = (d || "").match(/[a-zA-Z]/g) || [];
		if (!commands.length || !/^[mM]$/.test(commands[0])) return false;
		for (let i = 1; i < commands.length; i++) {
			if (/^[lL]$/.test(commands[i])) continue;
			if (/^[zZ]$/.test(commands[i]) && i === commands.length - 1) continue;
			return false;
		}
		return true;
	}

	const KAPPA = 0.5522847498;

	function ellipseSegments(cx, cy, rx, ry) {
		const kx = rx * KAPPA, ky = ry * KAPPA;
		return [
			{ c: "M", p: [[cx + rx, cy]] },
			{ c: "C", p: [[cx + rx, cy + ky], [cx + kx, cy + ry], [cx, cy + ry]] },
			{ c: "C", p: [[cx - kx, cy + ry], [cx - rx, cy + ky], [cx - rx, cy]] },
			{ c: "C", p: [[cx - rx, cy - ky], [cx - kx, cy - ry], [cx, cy - ry]] },
			{ c: "C", p: [[cx + kx, cy - ry], [cx + rx, cy - ky], [cx + rx, cy]] },
			{ c: "Z", p: [] },
		];
	}

	function rectSegments(x, y, w, h, rx, ry) {
		if (rx <= 0 || ry <= 0) {
			return [{ c: "M", p: [[x, y]] }, { c: "L", p: [[x + w, y]] }, { c: "L", p: [[x + w, y + h]] }, { c: "L", p: [[x, y + h]] }, { c: "Z", p: [] }];
		}
		const kx = rx * KAPPA, ky = ry * KAPPA;
		return [
			{ c: "M", p: [[x + rx, y]] },
			{ c: "L", p: [[x + w - rx, y]] },
			{ c: "C", p: [[x + w - rx + kx, y], [x + w, y + ry - ky], [x + w, y + ry]] },
			{ c: "L", p: [[x + w, y + h - ry]] },
			{ c: "C", p: [[x + w, y + h - ry + ky], [x + w - rx + kx, y + h], [x + w - rx, y + h]] },
			{ c: "L", p: [[x + rx, y + h]] },
			{ c: "C", p: [[x + rx - kx, y + h], [x, y + h - ry + ky], [x, y + h - ry]] },
			{ c: "L", p: [[x, y + ry]] },
			{ c: "C", p: [[x, y + ry - ky], [x + rx - kx, y], [x + rx, y]] },
			{ c: "Z", p: [] },
		];
	}

	function rectRadii(element) {
		const w = num(element, "width"), h = num(element, "height");
		let rx = parseFloat(element.getAttribute("rx"));
		let ry = parseFloat(element.getAttribute("ry"));
		if (!Number.isFinite(rx) && Number.isFinite(ry)) rx = ry;
		if (!Number.isFinite(ry) && Number.isFinite(rx)) ry = rx;
		return [Math.min(Math.max(0, rx || 0), w / 2), Math.min(Math.max(0, ry || 0), h / 2)];
	}

	/** The outline of a basic shape as path segments in its own coordinates; null for text, groups and the like. */
	function elementSegments(element) {
		switch (element.localName) {
			case "path": return normalizePath(element.getAttribute("d"));
			case "line": return [
				{ c: "M", p: [[num(element, "x1"), num(element, "y1")]] },
				{ c: "L", p: [[num(element, "x2"), num(element, "y2")]] },
			];
			case "polyline":
			case "polygon": {
				const points = parsePoints(element.getAttribute("points"));
				if (!points.length) return [];
				const segments = points.map((p, i) => ({ c: i ? "L" : "M", p: [p] }));
				if (element.localName === "polygon") segments.push({ c: "Z", p: [] });
				return segments;
			}
			case "rect": {
				const [rx, ry] = rectRadii(element);
				return rectSegments(num(element, "x"), num(element, "y"), num(element, "width"), num(element, "height"), rx, ry);
			}
			case "circle": {
				const r = num(element, "r");
				return ellipseSegments(num(element, "cx"), num(element, "cy"), r, r);
			}
			case "ellipse": return ellipseSegments(num(element, "cx"), num(element, "cy"), num(element, "rx"), num(element, "ry"));
			default: return null;
		}
	}

	/**
	 * Segments as polylines: [{ points, closed }], one per subpath. Curves are cut into pieces about
	 * `tolerance` units long (at least one, at most 64 a curve).
	 */
	function flattenSegments(segments, tolerance = 4) {
		const polys = [];
		let current = null;
		let last = [0, 0];
		const pieces = length => Math.max(1, Math.min(64, Math.ceil(length / Math.max(0.1, tolerance))));
		for (const s of segments) {
			if (s.c === "M") {
				current = { points: [s.p[0]], closed: false };
				polys.push(current);
				last = s.p[0];
				continue;
			}
			if (!current) {
				current = { points: [last], closed: false };
				polys.push(current);
			}
			if (s.c === "Z") {
				current.closed = true;
				const first = current.points[0];
				const end = current.points[current.points.length - 1];
				if (current.points.length > 1 && Math.hypot(end[0] - first[0], end[1] - first[1]) < 1e-6) current.points.pop();
				last = first;
				current = null;
				continue;
			}
			if (s.c === "L") {
				current.points.push(s.p[0]);
			} else if (s.c === "C") {
				const [p0, p1, p2, p3] = [last, ...s.p];
				const length = (dist(p0, p1) + dist(p1, p2) + dist(p2, p3) + dist(p0, p3)) / 2;
				const n = pieces(length);
				for (let i = 1; i <= n; i++) {
					const t = i / n, u = 1 - t;
					current.points.push([
						u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
						u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
					]);
				}
			} else if (s.c === "Q") {
				const [p0, p1, p2] = [last, ...s.p];
				const n = pieces((dist(p0, p1) + dist(p1, p2) + dist(p0, p2)) / 2);
				for (let i = 1; i <= n; i++) {
					const t = i / n, u = 1 - t;
					current.points.push([u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]]);
				}
			}
			last = s.p[s.p.length - 1];
		}
		return polys.filter(poly => poly.points.length > 0);
	}

	const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

	// Baking transforms ------------------------------------------------------------------------------

	const GEOMETRY = {
		line: ["x1", "y1", "x2", "y2"], polyline: ["points"], polygon: ["points"], path: ["d"],
		rect: ["x", "y", "width", "height", "rx", "ry"], circle: ["cx", "cy", "r"], ellipse: ["cx", "cy", "rx", "ry"],
	};

	/** A new element of another kind in place of this one, keeping its id, style and data. */
	function replaceElement(element, tag, attributes) {
		const next = document.createElementNS(SVG_NS, tag);
		const skip = new Set([...(GEOMETRY[element.localName] || []), "transform"]);
		for (const attribute of element.attributes) {
			if (!skip.has(attribute.name)) next.setAttribute(attribute.name, attribute.value);
		}
		for (const [name, value] of Object.entries(attributes)) next.setAttribute(name, value);
		if (tag === "polyline" || tag === "line") {
			// An outline with no fill of its own would fill black once it becomes a polyline.
			if (!next.hasAttribute("fill") && element.localName !== "polyline") next.setAttribute("fill", "none");
		}
		while (element.firstChild) next.appendChild(element.firstChild);
		element.replaceWith(next);
		return next;
	}

	const pathFrom = (element, segments, m) => replaceElement(element, "path", { d: serializePath(transformSegments(segments, m)) });

	function shiftList(element, name, delta) {
		const value = element.getAttribute(name);
		if (value == null) return;
		element.setAttribute(name, value.trim().split(/[\s,]+/).map(v => fmt(parseFloat(v) + delta)).join(" "));
	}

	/**
	 * Applies matrix m (in the parent's coordinates) to the element, writing it into the geometry
	 * where the shape allows: a rotated rect becomes a polygon, a squashed circle an ellipse, and so on.
	 * Returns the element, or the one that replaced it.
	 */
	function transformElement(element, m) {
		const t = multiply(m, ownMatrix(element));
		const tag = element.localName;
		if (tag === "g" || tag === "a") {
			element.removeAttribute("transform");
			for (const child of [...element.children]) transformElement(child, t);
			return element;
		}
		if (!GEOMETRY[tag] && tag !== "text") {
			if (isIdentity(t)) element.removeAttribute("transform");
			else element.setAttribute("transform", matrixString(t));
			return element;
		}
		element.removeAttribute("transform");
		if (tag === "text") {
			if (isTranslation(t)) {
				for (const node of [element, ...element.querySelectorAll("tspan")]) {
					if (node === element || node.hasAttribute("x")) shiftList(node, "x", t[4]);
					if (node === element || node.hasAttribute("y")) shiftList(node, "y", t[5]);
				}
				if (!element.hasAttribute("x")) element.setAttribute("x", fmt(t[4]));
				if (!element.hasAttribute("y")) element.setAttribute("y", fmt(t[5]));
			} else {
				element.setAttribute("transform", matrixString(t));
			}
			return element;
		}
		if (tag === "line") {
			const [x1, y1] = apply(t, num(element, "x1"), num(element, "y1"));
			const [x2, y2] = apply(t, num(element, "x2"), num(element, "y2"));
			element.setAttribute("x1", fmt(x1));
			element.setAttribute("y1", fmt(y1));
			element.setAttribute("x2", fmt(x2));
			element.setAttribute("y2", fmt(y2));
			return element;
		}
		if (tag === "polyline" || tag === "polygon") {
			element.setAttribute("points", pointsAttr(parsePoints(element.getAttribute("points")).map(([x, y]) => apply(t, x, y))));
			return element;
		}
		if (tag === "path") {
			element.setAttribute("d", serializePath(transformSegments(normalizePath(element.getAttribute("d")), t)));
			return element;
		}
		const aligned = isAxisAligned(t);
		const sx = Math.abs(t[0]), sy = Math.abs(t[3]);
		if (tag === "rect") {
			const [rx, ry] = rectRadii(element);
			if (aligned) {
				const [ax, ay] = apply(t, num(element, "x"), num(element, "y"));
				const [bx, by] = apply(t, num(element, "x") + num(element, "width"), num(element, "y") + num(element, "height"));
				element.setAttribute("x", fmt(Math.min(ax, bx)));
				element.setAttribute("y", fmt(Math.min(ay, by)));
				element.setAttribute("width", fmt(Math.abs(bx - ax)));
				element.setAttribute("height", fmt(Math.abs(by - ay)));
				if (rx || ry) {
					element.setAttribute("rx", fmt(rx * sx));
					element.setAttribute("ry", fmt(ry * sy));
				}
				return element;
			}
			const segments = elementSegments(element);
			if (!rx && !ry) {
				return replaceElement(element, "polygon", { points: pointsAttr(flattenSegments(transformSegments(segments, t))[0].points) });
			}
			return pathFrom(element, segments, t);
		}
		if (tag === "circle" || tag === "ellipse") {
			const rx = tag === "circle" ? num(element, "r") : num(element, "rx");
			const ry = tag === "circle" ? rx : num(element, "ry");
			if (aligned) {
				const [cx, cy] = apply(t, num(element, "cx"), num(element, "cy"));
				if (Math.abs(rx * sx - ry * sy) < 1e-6) {
					if (tag === "circle") {
						element.setAttribute("cx", fmt(cx));
						element.setAttribute("cy", fmt(cy));
						element.setAttribute("r", fmt(rx * sx));
						return element;
					}
					return replaceElement(element, "circle", { cx: fmt(cx), cy: fmt(cy), r: fmt(rx * sx) });
				}
				const attributes = { cx: fmt(cx), cy: fmt(cy), rx: fmt(rx * sx), ry: fmt(ry * sy) };
				if (tag === "ellipse") {
					for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
					return element;
				}
				return replaceElement(element, "ellipse", attributes);
			}
			return pathFrom(element, elementSegments(element), t);
		}
		return element;
	}

	// Measuring and hit testing ---------------------------------------------------------------------

	const emptyBox = () => ({ x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity });
	const grow = (box, x, y) => {
		if (x < box.x1) box.x1 = x;
		if (y < box.y1) box.y1 = y;
		if (x > box.x2) box.x2 = x;
		if (y > box.y2) box.y2 = y;
		return box;
	};
	const isEmpty = box => !(box.x2 >= box.x1 && box.y2 >= box.y1);
	const union = (a, b) => isEmpty(b) ? a : grow(grow(a, b.x1, b.y1), b.x2, b.y2);
	const intersects = (a, b) => a.x1 <= b.x2 && b.x1 <= a.x2 && a.y1 <= b.y2 && b.y1 <= a.y2;

	function segmentDistance(px, py, ax, ay, bx, by) {
		const dx = bx - ax, dy = by - ay;
		const lengthSquared = dx * dx + dy * dy;
		let t = lengthSquared ? ((px - ax) * dx + (py - ay) * dy) / lengthSquared : 0;
		t = Math.max(0, Math.min(1, t));
		return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
	}

	/** Even-odd test over every ring, so letter counters stay holes. */
	function insidePolys(polys, x, y) {
		let inside = false;
		for (const { points } of polys) {
			for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
				const [xi, yi] = points[i], [xj, yj] = points[j];
				if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
			}
		}
		return inside;
	}

	function polysDistance(polys, x, y) {
		let best = Infinity;
		for (const { points, closed } of polys) {
			if (points.length === 1) best = Math.min(best, Math.hypot(x - points[0][0], y - points[0][1]));
			const count = closed ? points.length : points.length - 1;
			for (let i = 0; i < count; i++) {
				const a = points[i], b = points[(i + 1) % points.length];
				best = Math.min(best, segmentDistance(x, y, a[0], a[1], b[0], b[1]));
			}
		}
		return best;
	}

	Editor.geom = {
		SVG_NS, identity, multiply, invert, translate, scaleAbout, rotateAbout, apply, isIdentity, isTranslation,
		isAxisAligned, matrixString, ownMatrix, toRoot, fmt, num, parsePoints, pointsAttr, parsePath, normalizePath,
		serializePath, transformSegments, engineReadsPath, elementSegments, flattenSegments, ellipseSegments,
		rectSegments, transformElement, replaceElement, GEOMETRY, emptyBox, grow, isEmpty, union, intersects,
		segmentDistance, insidePolys, polysDistance, dist,
	};
})();
