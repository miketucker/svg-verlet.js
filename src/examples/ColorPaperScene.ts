import { Scene } from "../paperjs/Scene";
import { Color } from "../util/Color";
import { General } from "../util/General";

export class ColorPaperScene extends Scene {
  bgColor!: string;
  fgColor!: string;
  highlightColor!: string;
  paletteSettings = { defaultBg: "#FFFFFF", defaultFg: "#CCCCCC" };

  override onLoadedSVG(data: string | Document) {
    const svg = this.findSvg(data);
    if (!svg) return;
    this.assignPalette(svg);
    super.onLoadedSVG(svg.ownerDocument);
  }

  assignPalette(svg: Element) {
    const isLight = Math.random() > 0.5;
    if (isLight) General.randomSeed = Date.now() * 0.5;
    const fgHue = Math.random();
    const bgHue = (fgHue + Math.random() * 0.5 + 0.25) % 1;
    if (isLight) {
      this.bgColor = Color.hsvToHex(bgHue, 0.15, 0.75);
      const fgSat = Math.random() * 0.5 + 0.5;
      const fgVal = 0.4 + Math.random() * 0.2;
      this.fgColor = Color.hsvToHex(fgHue, fgSat, fgVal);
      this.highlightColor = Color.hsvToHex(fgHue, fgSat, Math.min(fgVal + 0.5, 1));
    } else {
      this.bgColor = Color.hsvToHex(bgHue, 0.15 + Math.random() * 0.4, 0.1 + Math.random() * 0.1);
      const fgSat = Math.random() * 0.1 + 0.3;
      const fgVal = 0.2 + Math.random() * 0.2;
      this.highlightColor = Color.hsvToHex(fgHue, fgSat, fgVal);
      this.fgColor = Color.hsvToHex(fgHue, fgSat + 0.5, Math.min(fgVal + 0.8, 1));
    }

    $("html, body").css("background-color", this.bgColor);
    for (const element of svg.querySelectorAll("line, rect, circle, polygon, polyline, path")) {
      if (element.hasAttribute("stroke")) element.setAttribute("stroke", this.fgColor);
      const fill = element.getAttribute("fill");
      if (fill === this.paletteSettings.defaultBg) element.setAttribute("fill", this.bgColor);
      else if (fill === this.paletteSettings.defaultFg) element.setAttribute("fill", this.highlightColor);
    }
  }
}
