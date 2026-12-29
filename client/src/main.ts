import { EngineInstrumentation } from "@babylonjs/core/Instrumentation/engineInstrumentation";
import { SceneInstrumentation } from "@babylonjs/core/Instrumentation/sceneInstrumentation";
import { PROTOCOL_VERSION, SIM_DT } from "@game/shared";
import { createAudio } from "./audio";
import { createCameraRig } from "./cameraRig";
import { applyPreset, type Preset } from "./effects";
import { createEngine } from "./engine";
import { createHud } from "./hud";
import { createImpacts } from "./impacts";
import { createMatchHud } from "./matchHud";
import { createInput } from "./input";
import { createPanel } from "./panel";
import { createRemotes } from "./remotes";
import { createScene } from "./scene";
import { createSession, sessionOptions } from "./session";
import { createViewModel } from "./viewModel";

const WARMUP_MS = 2000;
const MEASURE_MS = 10000;

document.body.style.margin = "0";
document.body.style.overflow = "hidden";

const { engine, canvas } = await createEngine();
const { scene, camera, sun, casters, animate, showBomb } = createScene(engine);

let preset: Preset = "medium";
let scale = 1;
// Comfort: no camera motion by default if the system asks for reduced motion.
let motion = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 0.6;
let remove = applyPreset(preset, scene, camera, sun, casters);
const overlay = document.createElement("div");
overlay.style.cssText =
  "position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);padding:16px 22px;background:#000c;color:#eee;font:14px monospace;text-align:center;pointer-events:none;border-radius:4px";
document.body.append(overlay);
const crosshair = document.createElement("div");
crosshair.style.cssText =
  "position:fixed;left:50%;top:50%;width:4px;height:4px;margin:-2px;background:#fffc;border-radius:2px;pointer-events:none";
document.body.append(crosshair);
function showPause(active: boolean, note = "") {
  overlay.hidden = active;
  crosshair.hidden = !active;
  overlay.innerText = `${note || "Click to play"}\nWASD move · Space jump · C crouch · Left fire · Right aim · R reload · E plant/defuse\nEsc pause · H hide panel`;
}
showPause(false);

const audio = createAudio();
const hud = createHud();
const impacts = createImpacts(scene);
const weapon = createViewModel(scene, camera);
const session = createSession(sessionOptions(), {
  fired(origin, impact) {
    weapon.fire();
    impacts.add(origin, impact, true);
    audio.play("shot");
  },
  dry: () => audio.play("dry"),
  shot(event, mine) {
    // Own tracer and mark were predicted; only the hit is confirmed here.
    if (mine) {
      if (event.target) {
        hud.hit(event.surface === "head", event.killed);
        audio.play("hit");
      }
      return;
    }
    impacts.add(event.origin, event, true);
    const p = session.state();
    audio.play("shot", Math.hypot(event.origin[0] - p.x, event.origin[2] - p.z));
  },
  round(yaw) {
    input.look.yaw = yaw;
    input.look.pitch = 0;
  },
});
const matchHud = createMatchHud({ ready: (v) => session.ready(v), team: (v) => session.team(v) });
const drawRemotes = createRemotes(scene);
if (import.meta.env.DEV) Object.assign(window, { session });
let accumulator = 0;
let shownKick = { up: 0, right: 0 };
let fov = camera.fov;
let reloading = false;
const input = createInput(canvas, (active, note) => {
  accumulator = 0;
  session.hold();
  showPause(active, note || (active ? "" : "Paused. Click to resume"));
});
const rig = createCameraRig(camera);
let sensitivity = 1;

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

const panel = createPanel(preset, motion, {
  preset(value) {
    preset = value;
    remove();
    remove = applyPreset(preset, scene, camera, sun, casters);
  },
  scale(value) {
    scale = value;
    engine.setHardwareScalingLevel(1 / value);
  },
  motion: (value) => (motion = value),
  sensitivity: (value) => (sensitivity = value),
  fov: (value) => (fov = (value * Math.PI) / 180),
  volume: (value) => audio.volume(value),
  benchmark() {
    bench = { start: performance.now(), frames: [], cpu: [], gpu: [] };
    panel.busy(true);
    overlay.hidden = true;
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
  if (!input.active()) showPause(false);
  const sorted = [...run.frames].sort((a, b) => b - a);
  const worst = sorted.slice(0, Math.max(1, Math.floor(sorted.length / 100)));
  const result = {
    api: engine.isWebGPU ? "WebGPU" : "WebGL2",
    gpu: gpuName(),
    preset,
    resolutionScale: scale,
    renderSize: `${engine.getRenderWidth()}x${engine.getRenderHeight()}`,
    cameraMotion: motion,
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
  const dt = Math.min(delta / 1000, 0.1); // never fast-forward after a stall
  session.update(dt);
  // Online, the world keeps running while paused; released keys send idle input.
  const simulate = input.active() || session.online();
  if (simulate) {
    accumulator += dt;
    while (accumulator >= SIM_DT) {
      session.step(input.sample());
      accumulator -= SIM_DT;
    }
  }
  const gun = session.gun();
  if (gun.reload > 0 !== reloading) {
    reloading = gun.reload > 0;
    audio.play(reloading ? "reload" : "reloaded");
  }
  const smooth = 1 - Math.exp(-30 * dt);
  shownKick.up += (gun.kickUp - shownKick.up) * smooth;
  shownKick.right += (gun.kickRight - shownKick.right) * smooth;
  camera.fov = fov * (1 - 0.25 * gun.ads);
  input.sensitivity(sensitivity * (1 - 0.25 * gun.ads));
  crosshair.hidden = !input.active() || input.aiming();
  if (bench) {
    // Fixed camera path, so benchmark runs are comparable.
    animate((now - bench.start) / 1000, motion > 0);
  } else {
    const [previous, current] = session.view();
    const aim = { yaw: input.look.yaw + shownKick.right, pitch: input.look.pitch - shownKick.up };
    // Head motion nearly stops on the sights, to keep the picture steady.
    rig(previous, current, simulate ? accumulator / SIM_DT : 1, aim, motion * (1 - 0.8 * gun.ads), simulate ? dt : 0);
  }
  const me = session.state();
  weapon.visible(!bench && session.health() > 0);
  weapon.update(gun, input.look, me.grounded ? Math.hypot(me.vx, me.vz) : 0, motion, dt);
  impacts.update(dt);
  if (hud.update(gun, session.health(), dt)) audio.play("hurt");
  drawRemotes(session.remotes());
  const match = session.match();
  showBomb(match?.bomb ?? null);
  matchHud.update(match, session.players(), session.id());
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
    const state = session.state();
    panel.stats(
      `${engine.isWebGPU ? "WebGPU" : "WebGL2"} | ${engine.getFps().toFixed(0)} FPS${bench ? " | BENCHMARKING" : ""}\n` +
        `CPU ${sceneStats.frameTimeCounter.lastSecAverage.toFixed(1)} ms | GPU ${gpuMs() > 0 ? gpuMs().toFixed(1) + " ms" : "n/a"}\n` +
        `${engine.getRenderWidth()}x${engine.getRenderHeight()} | ${sceneStats.drawCallsCounter.current} draws\n` +
        `${session.describe()}\n` +
        `pos ${state.x.toFixed(2)} ${state.y.toFixed(2)} ${state.z.toFixed(2)} | ${Math.hypot(state.vx, state.vz).toFixed(1)} m/s${state.crouched ? " crouched" : ""}\n` +
        `start ${startupMs} ms\n${gpuName()}`,
    );
  }
});

window.addEventListener("resize", () => engine.resize());
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
