import type { Camera } from "@babylonjs/core/Cameras/camera";
import type { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import "@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent";
import { Effect } from "@babylonjs/core/Materials/effect";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { PostProcess } from "@babylonjs/core/PostProcesses/postProcess";
import { DefaultRenderingPipeline } from "@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline";
import type { Scene } from "@babylonjs/core/scene";

export const PRESETS = {
  low: { shadowSize: 0, bloom: false, grain: 0, samples: 1, lens: 0 },
  medium: { shadowSize: 1024, bloom: false, grain: 0, samples: 1, lens: 0.16 },
  high: { shadowSize: 2048, bloom: true, grain: 5, samples: 4, lens: 0.16 },
};
export type Preset = keyof typeof PRESETS;

// Mild barrel distortion, scaled so the corners never sample outside the frame.
Effect.ShadersStore["lensFragmentShader"] = `
precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform float k;
void main(void) {
  vec2 p = vUV - 0.5;
  gl_FragColor = texture2D(textureSampler, 0.5 + p * (1.0 + k * dot(p, p)) / (1.0 + k * 0.5));
}`;
ShaderStore.ShadersStoreWGSL["lensFragmentShader"] = `
varying vUV: vec2f;
var textureSamplerSampler: sampler;
var textureSampler: texture_2d<f32>;
uniform k: f32;
@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
  let p = fragmentInputs.vUV - vec2f(0.5);
  let uv = vec2f(0.5) + p * (1.0 + uniforms.k * dot(p, p)) / (1.0 + uniforms.k * 0.5);
  fragmentOutputs.color = textureSample(textureSampler, textureSamplerSampler, uv);
}`;

export function applyPreset(preset: Preset, scene: Scene, camera: Camera, sun: DirectionalLight, casters: Mesh[]) {
  const p = PRESETS[preset];
  const disposers: (() => void)[] = [];

  if (p.shadowSize) {
    const shadows = new ShadowGenerator(p.shadowSize, sun);
    shadows.usePercentageCloserFiltering = true;
    shadows.filteringQuality = preset === "high" ? ShadowGenerator.QUALITY_HIGH : ShadowGenerator.QUALITY_LOW;
    shadows.bias = 0.002;
    shadows.normalBias = 0.02;
    for (const mesh of casters) shadows.addShadowCaster(mesh);
    disposers.push(() => shadows.dispose());
  }

  const pipeline = new DefaultRenderingPipeline("post", false, scene, [camera]);
  pipeline.samples = p.samples;
  pipeline.fxaaEnabled = p.samples === 1;
  pipeline.bloomEnabled = p.bloom;
  pipeline.bloomThreshold = 0.85;
  pipeline.bloomWeight = 0.2;
  pipeline.grainEnabled = p.grain > 0;
  pipeline.grain.intensity = p.grain;
  pipeline.grain.animated = true;
  const image = pipeline.imageProcessing;
  image.toneMappingEnabled = true;
  image.contrast = 1.12;
  image.exposure = 1.1;
  image.vignetteEnabled = true;
  image.vignetteWeight = 2.2;
  disposers.push(() => pipeline.dispose());

  if (p.lens) {
    const webgpu = scene.getEngine().isWebGPU;
    const lens = new PostProcess("lens", "lens", {
      uniforms: ["k"],
      size: 1,
      camera,
      shaderLanguage: webgpu ? ShaderLanguage.WGSL : ShaderLanguage.GLSL,
    });
    lens.onApply = (effect) => effect.setFloat("k", p.lens);
    disposers.push(() => lens.dispose(camera));
  }

  return () => disposers.reverse().forEach((dispose) => dispose());
}
