import { Scene, type SceneOptions } from "../svg/Scene";
import { PlotterFont } from "../util/PlotterFont";

export interface PlotterTextOptions {
  text?: string;
  /** Size of one font grid unit in SVG units; letters are six units tall. */
  unit?: number;
  /** Longest line segment, in font units, before a stroke is cut into more verlet sticks. */
  segmentLength?: number;
  /** Gap between letters, in font units. */
  tracking?: number;
  /** Lines wrap at word breaks past this width, in SVG units. */
  maxWidth?: number;
  margin?: number;
  /** Stretches every glyph sideways: below 1 is narrower, above 1 wider. */
  glyphWidth?: number;
  /** 0 is square corners, 0.2 the font as drawn, 1 fully curved. */
  roundness?: number;
  /**
   * Canvas size in SVG units. Left at 0, the SVG is cropped to the text. When set, the text
   * is centred vertically on the canvas and horizontally within its first maxWidth units.
   */
  canvasWidth?: number;
  canvasHeight?: number;
}

const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * Writes text into the SVG with the single-stroke PlotterFont. Every segment becomes
 * an SVG line in the Verlets group, so each one is a stick that can bend, stretch and tear.
 */
export class PlotterTextScene extends Scene {
  plotter: Required<PlotterTextOptions>;

  constructor(options: SceneOptions & PlotterTextOptions = {}) {
    super({ constraintIterations: 4, friction: 0.94, tearFactor: 2.2, ...options });
    this.plotter = { text: "PLOTTER", unit: 14, segmentLength: 1.5, tracking: 1.6, maxWidth: 1000, margin: 40, canvasWidth: 0, canvasHeight: 0, glyphWidth: 1, roundness: PlotterFont.baseRoundness, ...options };
  }

  override onLoaded() {
    const svg = this.container.find("svg")[0] as SVGSVGElement | undefined;
    if (!svg || this.isUnloaded) return;
    this.svg = svg;
    this.write(svg);
    super.onLoaded();
  }

  styledGlyphs = new Map<string, ReturnType<typeof PlotterFont.glyph>>();

  /** The glyph for a character with this scene's width and roundness applied. */
  glyph(character: string) {
    if (!this.styledGlyphs.has(character)) {
      const glyph = PlotterFont.glyph(character);
      const { glyphWidth, roundness } = this.plotter;
      this.styledGlyphs.set(character, glyph && PlotterFont.styled(glyph, { width: glyphWidth, roundness }));
    }
    return this.styledGlyphs.get(character) ?? null;
  }

  layout() {
    const { text, unit, tracking, maxWidth, margin, glyphWidth } = this.plotter;
    const wordWidth = (word: string) =>
      [...word].reduce((width, character) => width + ((this.glyph(character)?.width ?? 2) + tracking) * unit, 0) - tracking * unit;
    const space = (PlotterFont.spaceWidth * glyphWidth + tracking) * unit;

    const available = maxWidth - margin * 2;
    // A word too long for a line is broken between letters.
    const pieces = (word: string) => {
      const result: string[] = [];
      let piece = "";
      for (const character of word) {
        if (piece && wordWidth(piece + character) > available) {
          result.push(piece);
          piece = "";
        }
        piece += character;
      }
      return piece ? [...result, piece] : result;
    };

    const lines: string[][] = [];
    for (const paragraph of text.split(/\n/)) {
      let line: string[] = [];
      let width = 0;
      for (const word of paragraph.split(/\s+/).filter(Boolean).flatMap(pieces)) {
        const next = wordWidth(word);
        if (line.length && width + space + next > available) {
          lines.push(line);
          line = [];
          width = 0;
        }
        width += (line.length ? space : 0) + next;
        line.push(word);
      }
      lines.push(line);
    }
    const widths = lines.map(line => line.reduce((sum, word, i) => sum + wordWidth(word) + (i ? space : 0), 0));
    return { lines, widths, space, lineHeight: (PlotterFont.height + 4) * unit };
  }

  write(svg: SVGSVGElement) {
    const { unit, tracking, margin, segmentLength, canvasWidth, canvasHeight, maxWidth } = this.plotter;
    const { lines, widths, space, lineHeight } = this.layout();
    const textWidth = Math.ceil(Math.max(...widths, unit) + margin * 2);
    const textHeight = Math.ceil(lines.length * lineHeight - 4 * unit + margin * 2);
    const width = canvasWidth || textWidth;
    const height = canvasHeight || textHeight;
    const areaWidth = canvasWidth ? Math.min(maxWidth, canvasWidth) : width;
    const top = (height - textHeight) / 2 + margin;
    this.setSize(width, height);

    const group = svg.querySelector('[id^="Verlets"]') ?? svg.appendChild(document.createElementNS(SVG_NS, "g"));
    if (!group.id) group.id = "Verlets";
    const round = (value: number) => String(Math.round(value * 100) / 100);

    lines.forEach((line, row) => {
      let x = (areaWidth - widths[row]) / 2;
      const y = top + row * lineHeight;
      line.forEach((word, i) => {
        if (i) x += space;
        for (const character of word) {
          const glyph = this.glyph(character);
          if (glyph) {
            for (const [x1, y1, x2, y2] of PlotterFont.segments(glyph, segmentLength)) {
              const element = document.createElementNS(SVG_NS, "line");
              element.setAttribute("x1", round(x + x1 * unit));
              element.setAttribute("y1", round(y + y1 * unit));
              element.setAttribute("x2", round(x + x2 * unit));
              element.setAttribute("y2", round(y + y2 * unit));
              group.append(element);
            }
          }
          x += ((glyph?.width ?? 2) + tracking) * unit;
        }
        x -= tracking * unit;
      });
    });
  }
}
