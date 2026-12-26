import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateGround } from "@babylonjs/core/Meshes/Builders/groundBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { ReflectionProbe } from "@babylonjs/core/Probes/reflectionProbe";
import { Scene } from "@babylonjs/core/scene";
import { surfaceTextures } from "./textures";

export function createScene(engine: AbstractEngine) {
  const scene = new Scene(engine);
  const sky = new Color3(0.32, 0.37, 0.43);
  scene.clearColor = new Color4(sky.r, sky.g, sky.b, 1);
  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogColor = sky;
  scene.fogDensity = 0.022;

  const camera = new FreeCamera("bodycam", new Vector3(0, 1.45, -8), scene);
  camera.fov = 1.45;
  camera.minZ = 0.05;
  camera.maxZ = 80;

  const ambient = new HemisphericLight("ambient", new Vector3(0, 1, 0), scene);
  ambient.intensity = 0.45;
  ambient.groundColor = new Color3(0.16, 0.14, 0.12);

  const sun = new DirectionalLight("sun", new Vector3(-0.5, -0.75, 0.45).normalize(), scene);
  sun.position = new Vector3(10, 15, -9);
  sun.intensity = 2.6;
  sun.diffuse = new Color3(1, 0.9, 0.76);

  const material = (name: string, rgb: [number, number, number], rough: number, metal: number, bump: number, tiles: number) => {
    const m = new PBRMaterial(name, scene);
    const t = surfaceTextures(scene, rgb, bump, tiles);
    m.albedoTexture = t.albedo;
    m.bumpTexture = t.normal;
    m.roughness = rough;
    m.metallic = metal;
    m.maxSimultaneousLights = 4;
    return m;
  };
  const concrete = material("concrete", [142, 138, 130], 0.9, 0, 5, 3);
  const asphalt = material("asphalt", [82, 82, 84], 0.72, 0, 7, 8);
  const metal = material("metal", [112, 120, 122], 0.38, 0.85, 1.5, 1);
  const wood = material("wood", [138, 102, 66], 0.75, 0, 4, 1);

  const casters: Mesh[] = [];
  const add = (mesh: Mesh, mat: PBRMaterial, x: number, y: number, z: number, casts = true) => {
    mesh.position.set(x, y, z);
    mesh.material = mat;
    mesh.receiveShadows = true;
    if (casts) casters.push(mesh);
    return mesh;
  };
  const box = (mat: PBRMaterial, w: number, h: number, d: number, x: number, y: number, z: number) =>
    add(CreateBox("box", { width: w, height: h, depth: d }, scene), mat, x, y, z);

  add(CreateGround("ground", { width: 22, height: 24 }, scene), asphalt, 0, 0, 0, false);
  box(concrete, 22, 3.6, 0.4, 0, 1.8, 11);
  box(concrete, 0.4, 3.6, 24, -10, 1.8, 0);
  box(concrete, 0.4, 2.4, 24, 10, 1.2, 0);
  for (const x of [-5, 0, 5]) box(concrete, 0.5, 3.6, 0.5, x, 1.8, 6);
  box(metal, 10.5, 0.25, 0.4, 0, 3.7, 6);
  for (const [x, z, s] of [[-3, -1, 1.1], [-3.2, 0.2, 0.8], [3.4, 2, 1.3], [2.3, 2.4, 0.7], [-6, 4, 1.4]] as const) {
    box(wood, s, s, s, x, s / 2, z).rotation.y = x * 0.4;
  }
  for (const [x, z] of [[4.8, -1.5], [5.6, -0.8], [-5, -3]] as const) {
    add(CreateCylinder("barrel", { diameter: 0.75, height: 1.1, tessellation: 24 }, scene), metal, x, 0.55, z);
  }

  const bulb = new PBRMaterial("bulb", scene);
  bulb.emissiveColor = new Color3(1, 0.72, 0.4);
  bulb.disableLighting = true;
  for (const [x, z] of [[-4, 8.5], [4, 4]] as const) {
    const lamp = new PointLight("lamp", new Vector3(x, 2.7, z), scene);
    lamp.diffuse = new Color3(1, 0.66, 0.36);
    lamp.intensity = 14;
    lamp.range = 9;
    add(CreateBox("bulb", { width: 0.45, height: 0.12, depth: 0.2 }, scene), bulb, x, 2.85, z, false);
  }

  // One-time reflection capture so metal has something to reflect.
  const probe = new ReflectionProbe("probe", 128, scene);
  probe.renderList!.push(...scene.meshes.filter((m) => m.material !== metal));
  probe.position.set(0, 1.8, 0);
  probe.refreshRate = 0;
  metal.reflectionTexture = probe.cubeTexture;

  /** Deterministic camera path, so benchmark runs are comparable. */
  const animate = (seconds: number, sway: boolean) => {
    const k = sway ? 1 : 0;
    camera.position.set(Math.sin(seconds * 0.23) * 2.2, 1.45 + Math.sin(seconds * 3.1) * 0.012 * k, -7 + Math.sin(seconds * 0.17) * 1.5);
    camera.rotation.set(0.06 + Math.sin(seconds * 1.55) * 0.004 * k, Math.sin(seconds * 0.31) * 0.28, Math.sin(seconds * 1.55) * 0.005 * k);
  };

  return { scene, camera, sun, casters, animate };
}
