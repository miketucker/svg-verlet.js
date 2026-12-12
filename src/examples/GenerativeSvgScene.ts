import { ColorSvgScene } from "./ColorSvgScene";

export class GenerativeSvgScene extends ColorSvgScene {
  override onLoaded() {
    const svg = this.container.find("svg")[0] as SVGSVGElement | undefined;
    if (!svg) return;
    this.svg = svg;
    this.addNewElements();
    super.onLoaded();
  }

  addNewElements = () => {
    const verletGroup = this.svg.querySelector("#Verlets");
    const lockGroup = this.svg.querySelector("#Locks");
    const windGroup = this.svg.querySelector("#Wind");
    const lines = verletGroup?.querySelectorAll("line");
    const lock = lockGroup?.querySelector("circle");
    const wind = windGroup?.querySelector("circle");
    if (!verletGroup || !lockGroup || !windGroup || !lines?.length || !lock || !wind) return;

    const ringCount = 4;
    const ringSpacing = 60;
    const sizePadding = 100;
    const radius = ringCount * ringSpacing + sizePadding;
    this.setSize(radius * 2, radius * 2);

    const windOffsetX = this.coordinate(wind, "cx") - this.coordinate(lock, "cx");
    const windOffsetY = this.coordinate(wind, "cy") - this.coordinate(lock, "cy");
    const baseLineX = this.coordinate(lines[0], "x1");
    const baseLineY = this.coordinate(lines[0], "y1");

    for (let ring = 0; ring <= ringCount; ring++) {
      const count = ring * 4 + 1;
      const distance = ring * ringSpacing;
      for (let i = 0; i < count; i++) {
        const angle = 2 * Math.PI * i / count;
        const x = radius + Math.cos(angle) * distance;
        const y = radius + Math.sin(angle) * distance;
        const newLock = lock.cloneNode(true) as Element;
        const newWind = wind.cloneNode(true) as Element;
        this.assignCirclePosition(newLock, x, y);
        this.assignCirclePosition(newWind, x + windOffsetX, y + windOffsetY);
        lockGroup.append(newLock);
        windGroup.append(newWind);

        for (const line of lines) {
          const clone = line.cloneNode(true) as Element;
          this.offsetLinePosition(clone, x - baseLineX, y - baseLineY);
          verletGroup.append(clone);
        }
      }
    }
    for (const line of lines) line.remove();
    wind.remove();
    lock.remove();
  };

  assignCirclePosition(circle: Element, x: number, y: number) {
    circle.setAttribute("cx", String(x));
    circle.setAttribute("cy", String(y));
  }

  offsetLinePosition(line: Element, offsetX: number, offsetY: number) {
    for (const attribute of ["x1", "x2"]) {
      line.setAttribute(attribute, String(this.coordinate(line, attribute) + offsetX));
    }
    for (const attribute of ["y1", "y2"]) {
      line.setAttribute(attribute, String(this.coordinate(line, attribute) + offsetY));
    }
  }

  private coordinate(element: Element, attribute: string) {
    return parseFloat(element.getAttribute(attribute) ?? "");
  }
}
