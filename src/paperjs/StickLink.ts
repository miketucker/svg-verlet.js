import { RAD_2_DEG } from "../util/General";
import { Stick } from "../verlet/Stick";

export class StickLink extends Stick {
  rotation = 0;
  link: PaperItem | null = null;
  offset: PaperPoint | null = null;
  group?: PaperGroup;
  c?: PaperGroup;

  update() {
    if (!this.group || !this.c) return;
    const rotation = Math.atan2(this.pointb.y - this.pointa.y, this.pointb.x - this.pointa.x) * RAD_2_DEG;
    const delta = rotation - this.rotation;
    this.rotation = rotation;
    this.group.position = this.pointa;
    this.group.position.x -= this.c.position.x - this.pointa.x;
    this.group.position.y -= this.c.position.y - this.pointa.y;
    this.group.rotate(delta, this.pointa);
  }

  setLink(link: PaperItem) {
    this.group = new paper.Group();
    this.c = new paper.Group();
    this.c.position = this.pointa;
    this.link = link;
    this.group.addChild(link);
    this.group.addChild(this.c);
    link.position.x += 1;
    return link.position.y += 1;
  }
}
