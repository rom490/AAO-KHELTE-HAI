import { PRESETS, type Preset } from "./effects";

interface Handlers {
  preset(value: Preset): void;
  scale(value: number): void;
  motion(value: number): void;
  sensitivity(value: number): void;
  fov(value: number): void;
  volume(value: number): void;
  benchmark(): void;
}

export function createPanel(initial: Preset, motion: number, on: Handlers) {
  const panel = document.createElement("div");
  panel.style.cssText =
    "position:fixed;top:8px;left:8px;width:270px;padding:10px;background:#000b;color:#ddd;font:12px monospace;border-radius:4px";
  panel.innerHTML = `
    <pre id="stats" style="margin:0 0 8px;white-space:pre-wrap">Loading…</pre>
    <label>Quality <select id="preset">${Object.keys(PRESETS)
      .map((k) => `<option${k === initial ? " selected" : ""}>${k}</option>`)
      .join("")}</select></label><br>
    <label>Resolution <input id="scale" type="range" min="0.5" max="1.5" step="0.05" value="1"> <span id="scaleValue">100%</span></label><br>
    <label>Camera motion <input id="motion" type="range" min="0" max="1" step="0.1" value="${motion}"></label><br>
    <label>Sensitivity <input id="sensitivity" type="range" min="0.2" max="3" step="0.1" value="1"></label><br>
    <label>Field of view <input id="fov" type="range" min="55" max="85" step="1" value="70"></label><br>
    <label>Volume <input id="volume" type="range" min="0" max="1" step="0.05" value="0.3"></label><br>
    <button id="bench">Run 12 s benchmark</button>
    <textarea id="result" readonly hidden rows="12" style="width:100%;margin-top:6px"></textarea>
    <div>H hides this panel</div>`;
  document.body.append(panel);
  const el = <T extends HTMLElement>(id: string) => panel.querySelector<T>(`#${id}`)!;

  const preset = el<HTMLSelectElement>("preset");
  preset.onchange = () => on.preset(preset.value as Preset);
  const scale = el<HTMLInputElement>("scale");
  scale.oninput = () => {
    el("scaleValue").textContent = `${Math.round(Number(scale.value) * 100)}%`;
    on.scale(Number(scale.value));
  };
  const sliders = (["motion", "sensitivity", "fov", "volume"] as const).map((id) => {
    const input = el<HTMLInputElement>(id);
    input.oninput = () => on[id](Number(input.value));
    return input;
  });
  const button = el<HTMLButtonElement>("bench");
  button.onclick = () => on.benchmark();
  window.addEventListener("keydown", (e) => {
    if (e.key.toLowerCase() === "h") panel.hidden = !panel.hidden;
  });

  return {
    stats: (text: string) => (el("stats").textContent = text),
    busy: (busy: boolean) => [preset, scale, ...sliders, button].forEach((c) => (c.disabled = busy)),
    result: (text: string) => {
      const box = el<HTMLTextAreaElement>("result");
      box.hidden = false;
      box.value = text;
    },
  };
}
