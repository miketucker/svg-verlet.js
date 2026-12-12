import type { BaseScene } from "../BaseScene";
import { BasePlugin } from "./BasePlugin";

export class StatWrapper extends BasePlugin {
  stats!: Stats;

  init(scene: BaseScene) {
    super.init(scene);
    this.stats = new Stats();
    this.stats.domElement.setAttribute("style", "position:fixed; top: 0; left: 0;");
    document.body.appendChild(this.stats.domElement);
  }

  update = () => {
    this.stats.begin();
    this.stats.end();
  };
}
