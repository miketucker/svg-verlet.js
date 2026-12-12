import { BaseScene } from "./BaseScene";
import { ColorPaperScene } from "./examples/ColorPaperScene";
import { ColorSvgScene } from "./examples/ColorSvgScene";
import { GenerativeSvgScene } from "./examples/GenerativeSvgScene";
import { Point as PaperPoint } from "./paperjs/Point";
import { Scene as PaperScene } from "./paperjs/Scene";
import { StickLink as PaperStickLink } from "./paperjs/StickLink";
import { BasePlugin } from "./plugins/BasePlugin";
import { Gravity } from "./plugins/Gravity";
import { MousePull } from "./plugins/MousePull";
import { NoiseWarp } from "./plugins/NoiseWarp";
import { StatWrapper } from "./plugins/StatWrapper";
import { Wind } from "./plugins/Wind";
import { Path } from "./svg/Path";
import { Point as SvgPoint } from "./svg/Point";
import { PolyLine } from "./svg/PolyLine";
import { Scene as SvgScene } from "./svg/Scene";
import { StickLink as SvgStickLink } from "./svg/StickLink";
import { Color } from "./util/Color";
import { General, RAD_2_DEG } from "./util/General";
import { ImprovedNoise, improvedNoise } from "./util/ImprovedNoise";
import { QuadTree } from "./util/QuadTree";
import { Point } from "./verlet/Point";
import { RubberPoint } from "./verlet/RubberPoint";
import { Stick } from "./verlet/Stick";

window.requestAnimFrame = window.requestAnimationFrame ??
  window.webkitRequestAnimationFrame ?? window.mozRequestAnimationFrame ??
  window.oRequestAnimationFrame ?? window.msRequestAnimationFrame ??
  (callback => window.setTimeout(() => callback(performance.now()), 1000 / 60));

Object.assign(window, {
  BaseScene,
  RAD_2_DEG,
  improvedNoise,
  examples: { ColorPaperScene, ColorSvgScene, GenerativeSvgScene },
  paperjs: { Point: PaperPoint, Scene: PaperScene, StickLink: PaperStickLink },
  plugins: { BasePlugin, Gravity, MousePull, NoiseWarp, StatWrapper, Wind },
  svg: { Path, Point: SvgPoint, PolyLine, Scene: SvgScene, StickLink: SvgStickLink },
  util: { Color, General, ImprovedNoise, QuadTree },
  verlet: { Point, RubberPoint, Stick },
});
