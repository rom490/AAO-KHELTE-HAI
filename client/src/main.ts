import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { Engine } from "@babylonjs/core/Engines/engine";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Scene } from "@babylonjs/core/scene";
import { PROTOCOL_VERSION, TEAM_SIZE } from "@game/shared";

const canvas = document.createElement("canvas");
canvas.style.cssText = "display:block;width:100vw;height:100vh";
document.body.style.margin = "0";
document.querySelector("#app")!.append(canvas);

const engine = new Engine(canvas, true);
const scene = new Scene(engine);
new FreeCamera("camera", Vector3.Zero(), scene);

engine.runRenderLoop(() => scene.render());
window.addEventListener("resize", () => engine.resize());

console.info(`Client ready: protocol ${PROTOCOL_VERSION}, ${TEAM_SIZE}v${TEAM_SIZE}, WebGL ${engine.webGLVersion}`);
