import type { BaseScene } from "../BaseScene";

export class BasePlugin {
  scene!: BaseScene;

  init(scene: BaseScene) {
    this.scene = scene;
  }

  update(): void {}
  unload(): void {}
}
