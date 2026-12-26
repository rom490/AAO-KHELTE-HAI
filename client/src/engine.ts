import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import { Engine } from "@babylonjs/core/Engines/engine";
import { WebGPUEngine } from "@babylonjs/core/Engines/webgpuEngine";
import "@babylonjs/core/Engines/AbstractEngine/abstractEngine.timeQuery";
import "@babylonjs/core/Engines/Extensions/engine.query";
import "@babylonjs/core/Engines/WebGPU/Extensions/engine.query";

function newCanvas(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "display:block;width:100vw;height:100vh";
  document.querySelector("#app")!.replaceChildren(canvas);
  return canvas;
}

/** WebGPU where it works, otherwise WebGL2. `?engine=webgl2` forces the fallback. */
export async function createEngine(): Promise<{ engine: AbstractEngine; canvas: HTMLCanvasElement }> {
  const forced = new URLSearchParams(location.search).get("engine");
  if (forced !== "webgl2" && (await WebGPUEngine.IsSupportedAsync)) {
    try {
      const canvas = newCanvas();
      const engine = new WebGPUEngine(canvas, { antialias: false, enableAllFeatures: true, powerPreference: "high-performance" });
      await engine.initAsync();
      return { engine, canvas };
    } catch (error) {
      console.warn("WebGPU failed, using WebGL2", error);
    }
  }
  const canvas = newCanvas();
  return { engine: new Engine(canvas, false, { powerPreference: "high-performance" }), canvas };
}
