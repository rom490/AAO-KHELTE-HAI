import { EngineInstrumentation } from "@babylonjs/core/Instrumentation/engineInstrumentation";
import { SceneInstrumentation } from "@babylonjs/core/Instrumentation/sceneInstrumentation";
import { PROTOCOL_VERSION } from "@game/shared";
import { applyPreset, type Preset } from "./effects";
import { createEngine } from "./engine";
import { createPanel } from "./panel";
import { createScene } from "./scene";

const WARMUP_MS = 2000;
const MEASURE_MS = 10000;

document.body.style.margin = "0";
document.body.style.overflow = "hidden";

const { engine, canvas } = await createEngine();
const { scene, camera, sun, casters, animate } = createScene(engine);

let preset: Preset = "medium";
let scale = 1;
let sway = true;
let remove = applyPreset(preset, scene, camera, sun, casters);
let bench: { start: number; frames: number[]; cpu: number[]; gpu: number[] } | null = null;

const sceneStats = new SceneInstrumentation(scene);
sceneStats.captureFrameTime = true;
const engineStats = new EngineInstrumentation(engine);
engineStats.captureGPUFrameTime = true;

const gpuName = (): string => {
  const e = engine as unknown as { getGlInfo?: () => { renderer: string }; getInfo?: () => { vendor: string; renderer: string } };
  const info = e.getGlInfo?.() ?? e.getInfo?.();
  return info?.renderer || (info as { vendor?: string })?.vendor || "not reported";
};
const gpuMs = () => engineStats.gpuFrameTimeCounter.current / 1e6;
const average = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0);
const round = (v: number) => Math.round(v * 100) / 100;

const panel = createPanel(preset, {
  preset(value) {
    preset = value;
    remove();
    remove = applyPreset(preset, scene, camera, sun, casters);
  },
  scale(value) {
    scale = value;
    engine.setHardwareScalingLevel(1 / value);
  },
  sway: (value) => (sway = value),
  benchmark() {
    bench = { start: performance.now(), frames: [], cpu: [], gpu: [] };
    panel.busy(true);
  },
});

await scene.whenReadyAsync();
let startupMs = 0;
let lastUpdate = 0;
let previous = performance.now();

function finish() {
  const run = bench!;
  bench = null;
  panel.busy(false);
  const sorted = [...run.frames].sort((a, b) => b - a);
  const worst = sorted.slice(0, Math.max(1, Math.floor(sorted.length / 100)));
  const result = {
    api: engine.isWebGPU ? "WebGPU" : "WebGL2",
    gpu: gpuName(),
    preset,
    resolutionScale: scale,
    renderSize: `${engine.getRenderWidth()}x${engine.getRenderHeight()}`,
    sway,
    startupMs,
    frames: run.frames.length,
    avgFps: round(1000 / average(run.frames)),
    low1PercentFps: round(1000 / average(worst)),
    cpuFrameMs: round(average(run.cpu)),
    gpuFrameMs: run.gpu.length ? round(average(run.gpu)) : "not available",
    drawCalls: sceneStats.drawCallsCounter.current,
    triangles: Math.round(scene.getActiveIndices() / 3),
    note: "FPS is capped by the display refresh rate",
  };
  const text = JSON.stringify(result, null, 2);
  panel.result(text);
  console.info("BENCHMARK " + JSON.stringify(result));
}

engine.runRenderLoop(() => {
  const now = performance.now();
  const delta = now - previous;
  previous = now;
  animate(bench ? (now - bench.start) / 1000 : now / 1000, sway);
  scene.render();

  if (!startupMs) {
    startupMs = Math.round(performance.now());
    console.info(`Client ready: protocol ${PROTOCOL_VERSION}, ${engine.isWebGPU ? "WebGPU" : "WebGL2"}, first frame ${startupMs} ms`);
  }
  if (bench) {
    const elapsed = now - bench.start;
    if (elapsed > WARMUP_MS && !document.hidden) {
      bench.frames.push(delta);
      bench.cpu.push(sceneStats.frameTimeCounter.current);
      if (gpuMs() > 0) bench.gpu.push(gpuMs());
    }
    if (elapsed > WARMUP_MS + MEASURE_MS && bench.frames.length) finish();
  }
  if (now - lastUpdate > 500) {
    lastUpdate = now;
    panel.stats(
      `${engine.isWebGPU ? "WebGPU" : "WebGL2"} | ${engine.getFps().toFixed(0)} FPS${bench ? " | BENCHMARKING" : ""}\n` +
        `CPU ${sceneStats.frameTimeCounter.lastSecAverage.toFixed(1)} ms | GPU ${gpuMs() > 0 ? gpuMs().toFixed(1) + " ms" : "n/a"}\n` +
        `${engine.getRenderWidth()}x${engine.getRenderHeight()} | ${sceneStats.drawCallsCounter.current} draws\n` +
        `start ${startupMs} ms\n${gpuName()}`,
    );
  }
});

window.addEventListener("resize", () => engine.resize());
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
