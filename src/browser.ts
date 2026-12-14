import { BaseScene } from "./BaseScene";
import { ClothScene } from "./examples/ClothScene";
import { ColorPaperScene } from "./examples/ColorPaperScene";
import { ColorSvgScene } from "./examples/ColorSvgScene";
import { GenerativeSvgScene } from "./examples/GenerativeSvgScene";
import { GrassScene } from "./examples/GrassScene";
import { JellyTextScene } from "./examples/JellyTextScene";
import { PlotterTextScene } from "./examples/PlotterTextScene";
import { WindChimeScene } from "./examples/WindChimeScene";
import { Point as PaperPoint } from "./paperjs/Point";
import { Scene as PaperScene } from "./paperjs/Scene";
import { StickLink as PaperStickLink } from "./paperjs/StickLink";
import { BasePlugin } from "./plugins/BasePlugin";
import { Bounds } from "./plugins/Bounds";
import { Breeze } from "./plugins/Breeze";
import { Cutter } from "./plugins/Cutter";
import { Grab } from "./plugins/Grab";
import { Gravity } from "./plugins/Gravity";
import { HomePull } from "./plugins/HomePull";
import { MousePull } from "./plugins/MousePull";
import { NoiseWarp } from "./plugins/NoiseWarp";
import { RotatingBox } from "./plugins/RotatingBox";
import { SoftBodyCollide } from "./plugins/SoftBodyCollide";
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
import { PlotterFont } from "./util/PlotterFont";
import { QuadTree } from "./util/QuadTree";
import { Point } from "./verlet/Point";
import { RubberPoint } from "./verlet/RubberPoint";
import { Shape } from "./verlet/Shape";
import { Stick } from "./verlet/Stick";

window.requestAnimFrame = window.requestAnimationFrame ??
  window.webkitRequestAnimationFrame ?? window.mozRequestAnimationFrame ??
  window.oRequestAnimationFrame ?? window.msRequestAnimationFrame ??
  (callback => window.setTimeout(() => callback(performance.now()), 1000 / 60));

Object.assign(window, {
  BaseScene,
  RAD_2_DEG,
  improvedNoise,
  examples: { ClothScene, ColorPaperScene, ColorSvgScene, GenerativeSvgScene, GrassScene, JellyTextScene, PlotterTextScene, WindChimeScene },
  paperjs: { Point: PaperPoint, Scene: PaperScene, StickLink: PaperStickLink },
  plugins: { BasePlugin, Bounds, Breeze, Cutter, Grab, Gravity, HomePull, MousePull, NoiseWarp, RotatingBox, SoftBodyCollide, StatWrapper, Wind },
  svg: { Path, Point: SvgPoint, PolyLine, Scene: SvgScene, StickLink: SvgStickLink },
  util: { Color, General, ImprovedNoise, PlotterFont, QuadTree },
  verlet: { Point, RubberPoint, Stick, Shape },
});
