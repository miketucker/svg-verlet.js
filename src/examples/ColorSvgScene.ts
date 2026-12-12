import { Scene, type SceneOptions } from "../svg/Scene";
import { Color } from "../util/Color";
import { General } from "../util/General";

export class ColorSvgScene extends Scene {
  settings = {
    defaultBgColor: "#FFFFFF",
    defaultFgColor: "#666666",
    defaultHighlightColor: "#CCCCCC",
    defaultSecondaryColor: "#999999",
  };

  isLight!: boolean;
  bgColor!: string;
  fgColor!: string;
  highlightColor!: string;
  secondaryColor!: string;

  constructor(options?: SceneOptions) {
    super(options);
    this.generatePalette();
  }

  override onLoaded() {
    super.onLoaded();
    if (this.svg) this.assignPalette();
  }

  generatePalette() {
    this.isLight = Math.random() > 0.5;
    General.randomSeed = Date.now() * (this.isLight ? 0.001 : 0.5);
    const fgHue = General.randomFromSeed();
    const bgHue = (fgHue + Math.random() * 0.5 + 0.25) % 1;

    if (this.isLight) {
      const fgSat = Math.random() * 0.5 + 0.5;
      const fgVal = 0.5 + Math.random() * 0.2;
      this.bgColor = Color.hsvToHex(bgHue, Math.random() * 0.1, 0.8);
      this.fgColor = Color.hsvToHex(fgHue, fgSat, fgVal);
      const highlightVal = Math.min(fgVal + 0.5, 1);
      this.highlightColor = Color.hsvToHex(fgHue, fgSat, highlightVal);
      const secSat = Math.min(fgVal + Math.random() * 0.4, 1);
      this.secondaryColor = Color.hsvToHex((fgHue + 0.1) % 1, secSat, highlightVal);
    } else {
      this.bgColor = Color.hsvToHex(bgHue, 0.15 + Math.random() * 0.2, 0.1 + Math.random() * 0.1);
      const fgSat = Math.random() * 0.5 + 0.3;
      const fgVal = 0.7 + Math.random() * 0.3;
      this.fgColor = Color.hsvToHex(fgHue, fgSat, fgVal);
      this.highlightColor = Color.hsvToHex(fgHue, fgSat, Math.min(fgVal - 0.4, 1));
      const secSat = Math.min(fgSat + Math.random() * 0.4, 1);
      this.secondaryColor = Color.hsvToHex((fgHue + 0.2) % 1, secSat, fgVal);
    }
    return this.secondaryColor;
  }

  assignPalette() {
    const palette = new Map([
      [this.settings.defaultFgColor, this.fgColor],
      [this.settings.defaultBgColor, this.bgColor],
      [this.settings.defaultHighlightColor, this.highlightColor],
      [this.settings.defaultSecondaryColor, this.secondaryColor],
    ]);
    for (const element of this.svg.querySelectorAll("line, rect, circle, polygon, polyline, path")) {
      for (const attribute of ["stroke", "fill"]) {
        const color = palette.get(element.getAttribute(attribute) ?? "");
        if (color !== undefined) element.setAttribute(attribute, color);
      }
    }
  }
}
