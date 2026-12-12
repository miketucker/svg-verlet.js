import { RAD_2_DEG } from "../util/General";
import { Stick } from "../verlet/Stick";

export class StickLink extends Stick {
  rotation = 0;
  link: Element | null = null;

  update() {
    const rotation = Math.atan2(this.pointb.y - this.pointa.y, this.pointb.x - this.pointa.x) * RAD_2_DEG;
    const x = Math.round(this.pointa.x * 10) / 10;
    const y = Math.round(this.pointa.y * 10) / 10;
    this.link?.setAttribute("transform", `translate(${x},${y}) rotate(${rotation})`);
  }

  setLink(link: Element) {
    this.link = link;
    this.offsetChildren(link);
  }

  offsetChildren = (target: Element) => {
    for (const child of target.children) {
      child.setAttribute("transform", `translate(${-this.pointa.x}, ${-this.pointa.y})`);
    }
  };

  offsetPolygon = (target: Element) => {
    let coordinates = "";
    for (const pair of (target.getAttribute("points") ?? "").split(" ")) {
      const [x, y] = pair.split(",");
      if (y !== undefined) coordinates += (Number(x) - this.pointa.x) + "," + (Number(y) - this.pointa.y) + " ";
    }
    target.setAttribute("points", coordinates);
  };
}
