/*
 * Editor fonts: a few web fonts for the Text tool, fonts dropped onto the page, and the two ways of
 * turning text into shapes the physics can move:
 *   outlines  each glyph's outline as a path (opentype.js reads the same font file the page shows)
 *   strokes   single-stroke lettering in the engine's PlotterFont, ideal for Verlets layers
 * Characters are placed where the browser lays them out, so kerning, anchors and line breaks carry over.
 */
(() => {
	"use strict";
	const Editor = window.Editor;
	const G = Editor.geom;
	const D = Editor.doc;

	const OPENTYPE_URL = "https://cdn.jsdelivr.net/npm/opentype.js@1.3.4/dist/opentype.min.js";
	const fontsource = (name, weight) => `https://cdn.jsdelivr.net/npm/@fontsource/${name}@5/files/${name}-latin-${weight}-normal.woff`;

	/** The Text tool's fonts. Fonts dropped onto the page are added here for the session. */
	const FONTS = [
		{ family: "Roboto", url: fontsource("roboto", 400) },
		{ family: "Roboto Slab", url: fontsource("roboto-slab", 700) },
		{ family: "Playfair Display", url: fontsource("playfair-display", 400) },
		{ family: "Bebas Neue", url: fontsource("bebas-neue", 400) },
		{ family: "Pacifico", url: fontsource("pacifico", 400) },
		{ family: "Roboto Mono", url: fontsource("roboto-mono", 400) },
	];
	const DEFAULT_FAMILY = FONTS[0].family;

	// Each family is registered with the page, so text shows in the very font its outlines come from.
	for (const font of FONTS) {
		try {
			font.face = new FontFace(font.family, `url(${font.url}) format("woff")`);
			document.fonts.add(font.face);
		} catch (error) { /* FontFace unsupported: text falls back to a system font */ }
	}

	let opentypeReady = null;
	function loadOpentype() {
		if (window.opentype) return Promise.resolve(window.opentype);
		if (!opentypeReady) {
			opentypeReady = new Promise((resolve, reject) => {
				const script = document.createElement("script");
				script.src = OPENTYPE_URL;
				script.onload = () => resolve(window.opentype);
				script.onerror = () => {
					opentypeReady = null;
					reject(new Error("Couldn't load opentype.js; converting text needs a network connection."));
				};
				document.head.appendChild(script);
			});
		}
		return opentypeReady;
	}

	const parsed = new Map();
	async function opentypeFont(font) {
		if (!parsed.has(font.family)) {
			parsed.set(font.family, (async () => {
				const opentype = await loadOpentype();
				let buffer = font.buffer;
				if (!buffer) {
					const response = await fetch(font.url);
					if (!response.ok) throw new Error(`Couldn't download the font ${font.family}.`);
					buffer = await response.arrayBuffer();
				}
				return opentype.parse(buffer);
			})());
			parsed.get(font.family).catch(() => parsed.delete(font.family));
		}
		return parsed.get(font.family);
	}

	/** Adds a .ttf, .otf or .woff file to the font list; resolves to its family name. */
	async function addFontFile(file) {
		const buffer = await file.arrayBuffer();
		const opentype = await loadOpentype();
		let font;
		try {
			font = opentype.parse(buffer);
		} catch (error) {
			throw new Error(`${file.name} isn't a font opentype.js can read (TTF, OTF or WOFF; not WOFF2).`);
		}
		const names = font.names || {};
		const name = (names.fontFamily && (names.fontFamily.en || Object.values(names.fontFamily)[0])) || file.name.replace(/\.\w+$/, "");
		let family = name;
		for (let i = 2; FONTS.some(f => f.family === family); i++) family = `${name} ${i}`;
		const face = new FontFace(family, buffer);
		await face.load();
		document.fonts.add(face);
		FONTS.push({ family, buffer, face, custom: true });
		parsed.set(family, Promise.resolve(font));
		return family;
	}

	const firstFamily = value => (value || "").split(",")[0].trim().replace(/^["']|["']$/g, "");
	const findFont = family => FONTS.find(f => f.family.toLowerCase() === (family || "").toLowerCase());

	/**
	 * Prepares a text element for measuring in a font we hold the outlines of: an unknown family is
	 * swapped for the default, and the face is loaded so the layout uses its real metrics.
	 */
	async function prepare(text) {
		const style = getComputedStyle(text);
		let font = findFont(firstFamily(text.getAttribute("font-family"))) || findFont(firstFamily(style.fontFamily));
		const substituted = !font;
		if (!font) {
			font = findFont(DEFAULT_FAMILY);
			text.setAttribute("font-family", font.family);
			text.style.removeProperty("font-family");
		}
		const size = parseFloat(getComputedStyle(text).fontSize) || 16;
		await document.fonts.load(`${size}px "${font.family}"`, text.textContent || "A");
		return { font, size, substituted };
	}

	/**
	 * The characters the browser draws, with where each one starts (in the text's own coordinates).
	 * Whitespace is collapsed the way the browser does it so the indices line up with its layout.
	 */
	function characters(text) {
		const count = text.getNumberOfChars();
		const raw = text.textContent || "";
		const preserve = text.getAttribute("xml:space") === "preserve" || /pre/.test(getComputedStyle(text).whiteSpace);
		const candidates = preserve
			? [raw.replace(/[\n\r\t]/g, " "), raw.replace(/[\n\r]/g, "")]
			: [raw.replace(/[\n\r\t]+/g, " ").replace(/ {2,}/g, " ").trim(), raw.replace(/[\n\r]/g, "").replace(/\t/g, " ").trim().replace(/ {2,}/g, " ")];
		const string = candidates.find(c => c.length === count);
		if (string == null) throw new Error("This text's layout is too complex to convert. Try simpler text.");
		const out = [];
		for (let i = 0; i < string.length; i++) {
			let ch = string[i];
			const code = string.charCodeAt(i);
			const index = i;
			if (code >= 0xd800 && code <= 0xdbff && i + 1 < string.length) ch += string[++i];
			if (!ch.trim()) {
				out.push({ ch: " ", index });
				continue;
			}
			let start, end, rotate = 0;
			try {
				start = text.getStartPositionOfChar(index);
				end = text.getEndPositionOfChar(index);
				rotate = text.getRotationOfChar(index) || 0;
			} catch (error) {
				continue;
			}
			out.push({ ch, index, x: start.x, y: start.y, endX: end.x, rotate });
		}
		return out;
	}

	function resolvedColor(value) {
		const match = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(value || "");
		if (!match) return value && value !== "none" ? value : "#000000";
		return "#" + match.slice(1, 4).map(c => ("0" + Math.round(Number(c)).toString(16)).slice(-2)).join("");
	}

	/** Runs fn with the text shown, even if its layer is hidden, since hidden text can't be measured. */
	async function measuring(text, fn) {
		const hidden = [];
		for (let node = text; node && node.localName !== "svg"; node = node.parentElement) {
			if (node.hasAttribute("data-ed-hidden")) {
				hidden.push(node);
				node.removeAttribute("data-ed-hidden");
			}
		}
		try {
			return await fn();
		} finally {
			for (const node of hidden) node.setAttribute("data-ed-hidden", "");
		}
	}

	/**
	 * Replaces a <text> with one <path> per glyph, in the text's place and colours. Returns
	 * { elements, substituted } where substituted names a font used in place of a missing one.
	 */
	async function textToOutlines(text) {
		return measuring(text, async () => {
			const originalFamily = text.getAttribute("font-family");
			const { font, size, substituted } = await prepare(text);
			let otf;
			try {
				otf = await opentypeFont(font);
			} catch (error) {
				if (substituted) restoreFamily(text, originalFamily);
				throw error;
			}
			const own = G.ownMatrix(text);
			const elements = [];
			for (const c of characters(text)) {
				if (c.ch === " ") continue;
				const glyph = otf.charToGlyph(c.ch);
				const data = glyph.getPath(c.x, c.y, size).toPathData(3);
				if (!data) continue;
				let m = own;
				if (c.rotate) m = G.multiply(own, G.rotateAbout(c.rotate, c.x, c.y));
				const d = G.isIdentity(m) ? data : G.serializePath(G.transformSegments(G.normalizePath(data), m));
				const path = D.make("path", { d });
				D.copyPresentation(text, path);
				if (!text.hasAttribute("fill")) path.setAttribute("fill", resolvedColor(getComputedStyle(text).fill));
				path.setAttribute("aria-label", c.ch);
				text.parentNode.insertBefore(path, text);
				elements.push(path);
			}
			text.remove();
			return { elements, substituted: substituted ? font.family : null };
		});
	}

	function restoreFamily(text, family) {
		if (family == null) text.removeAttribute("font-family");
		else text.setAttribute("font-family", family);
	}

	/**
	 * Replaces a <text> with single-stroke PlotterFont lettering at the same size and place, one group
	 * per glyph. With sticks: true each stroke is cut into separate lines (every one a stick, joined at
	 * shared points, as in the Plotter demo); otherwise each stroke is a polyline.
	 */
	async function textToStrokes(text, { sticks = false, segmentLength = 1.5 } = {}) {
		const PlotterFont = window.util && window.util.PlotterFont;
		if (!PlotterFont) throw new Error("PlotterFont is missing from svgVerlet.js.");
		return measuring(text, async () => {
			await prepare(text);
			const size = parseFloat(getComputedStyle(text).fontSize) || 16;
			const unit = size * 0.72 / PlotterFont.height;
			const tracking = 1.6;
			const anchor = getComputedStyle(text).textAnchor || text.getAttribute("text-anchor") || "start";
			const color = resolvedColor(getComputedStyle(text).fill);
			const own = G.ownMatrix(text);

			// Lines of text, by baseline.
			const lines = [];
			for (const c of characters(text)) {
				let line = lines[lines.length - 1];
				if (c.ch !== " " && (!line || (line.y != null && Math.abs(c.y - line.y) > size * 0.5))) {
					line = { y: c.y, chars: [], left: c.x, right: c.endX };
					lines.push(line);
				}
				if (!line) continue;
				line.chars.push(c);
				if (c.ch !== " ") {
					line.left = Math.min(line.left, c.x);
					line.right = Math.max(line.right, c.endX);
				}
			}

			const elements = [];
			const round = v => G.fmt(v);
			for (const line of lines) {
				while (line.chars.length && line.chars[line.chars.length - 1].ch === " ") line.chars.pop();
				const glyphs = line.chars.map(c => c.ch === " " ? null : PlotterFont.glyph(c.ch));
				const advance = (g, c) => c.ch === " " ? PlotterFont.spaceWidth * unit : ((g ? g.width : 2) + tracking) * unit;
				const width = line.chars.reduce((sum, c, i) => sum + advance(glyphs[i], c), 0) - tracking * unit;
				let x = anchor === "middle" ? (line.left + line.right - width) / 2 : anchor === "end" ? line.right - width : line.left;
				const top = line.y - PlotterFont.height * unit;
				line.chars.forEach((c, i) => {
					const glyph = glyphs[i] && PlotterFont.styled(glyphs[i]);
					if (glyph) {
						const place = (gx, gy) => G.apply(own, x + gx * unit, top + gy * unit);
						const group = D.make("g", {
							fill: "none", stroke: color, "stroke-width": round(Math.max(1, unit * 0.5)),
							"stroke-linecap": "round", "stroke-linejoin": "round", "aria-label": c.ch,
						});
						if (sticks) {
							for (const [x1, y1, x2, y2] of PlotterFont.segments(glyph, segmentLength)) {
								const [ax, ay] = place(x1, y1);
								const [bx, by] = place(x2, y2);
								D.make("line", { x1: round(ax), y1: round(ay), x2: round(bx), y2: round(by) }, group);
							}
						} else {
							for (const stroke of glyph.strokes) {
								D.make("polyline", { points: G.pointsAttr(stroke.map(([gx, gy]) => place(gx, gy))) }, group);
							}
						}
						text.parentNode.insertBefore(group, text);
						elements.push(group);
					}
					x += advance(glyphs[i], c);
				});
			}
			text.remove();
			return { elements, substituted: null };
		});
	}

	Editor.fonts = { FONTS, DEFAULT_FAMILY, addFontFile, textToOutlines, textToStrokes, findFont, firstFamily };
})();
