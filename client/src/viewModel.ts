import type { Camera } from "@babylonjs/core/Cameras/camera";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { RIFLE, type GunState } from "@game/shared";

const HIP = new Vector3(0.15, -0.17, 0.34);
/** The sight's centre sits 0.085 above the gun origin, so this puts the dot on screen centre. */
const SIGHT_HEIGHT = 0.085;
const ADS = new Vector3(0, -SIGHT_HEIGHT, 0.27);

/** Placeholder rifle and hands, built from primitives. */
export function createViewModel(scene: Scene, camera: Camera) {
  const material = (name: string, color: Color3, glow = 0.12) => {
    const m = new StandardMaterial(name, scene);
    m.diffuseColor = color;
    m.emissiveColor = color.scale(glow);
    m.specularColor = new Color3(0.08, 0.08, 0.08);
    return m;
  };
  const dark = material("gun", new Color3(0.09, 0.09, 0.1), 0.25);
  const grip = material("grip", new Color3(0.16, 0.14, 0.11), 0.2);
  const glove = material("glove", new Color3(0.14, 0.12, 0.1), 0.2);
  const dot = material("dot", new Color3(1, 0.1, 0.05), 1);
  const flashMaterial = material("flash", new Color3(1, 0.75, 0.35), 1);
  flashMaterial.disableLighting = true;

  const root = new TransformNode("weapon", scene);
  root.parent = camera;
  const part = (w: number, h: number, d: number, x: number, y: number, z: number, m = dark, parent: TransformNode = root) => {
    const mesh = CreateBox("part", { width: w, height: h, depth: d }, scene);
    mesh.position.set(x, y, z);
    mesh.material = m;
    mesh.parent = parent;
    mesh.renderingGroupId = 1; // drawn over the world, so it never clips into walls
    mesh.isPickable = false;
    return mesh;
  };
  part(0.05, 0.075, 0.24, 0, 0, 0); // receiver
  part(0.045, 0.05, 0.18, 0, 0.005, 0.2, grip); // handguard
  part(0.018, 0.018, 0.16, 0, 0.012, 0.36); // barrel
  part(0.04, 0.065, 0.14, 0, -0.012, -0.18, grip); // stock
  part(0.032, 0.085, 0.045, 0, -0.07, -0.05, grip).rotation.x = 0.3;
  const magazine = part(0.032, 0.11, 0.06, 0, -0.085, 0.06);
  // open sight: thin frame around an unobstructed centre, plus the aiming dot
  part(0.05, 0.008, 0.02, 0, 0.042, 0);
  for (const x of [-0.023, 0.023]) part(0.004, 0.05, 0.014, x, SIGHT_HEIGHT - 0.012, 0);
  part(0.05, 0.004, 0.014, 0, SIGHT_HEIGHT + 0.015, 0);
  const sight: Mesh = CreateSphere("sightDot", { diameter: 0.0022, segments: 6 }, scene);
  sight.material = dot;
  sight.parent = root;
  sight.position.set(0, SIGHT_HEIGHT, 0);
  sight.renderingGroupId = 1;
  part(0.055, 0.05, 0.075, -0.01, -0.04, 0.2, glove); // support hand
  part(0.065, 0.065, 0.28, -0.085, -0.105, 0.07, glove).rotation.set(-0.35, 0.5, 0);
  part(0.05, 0.055, 0.06, 0.01, -0.075, -0.05, glove); // trigger hand
  part(0.07, 0.07, 0.26, 0.07, -0.13, -0.16, glove).rotation.set(-0.4, -0.35, 0);
  const flash = part(0.07, 0.07, 0.01, 0, 0.012, 0.455, flashMaterial);
  flash.visibility = 0.85;
  flash.setEnabled(false);

  let punch = 0, flashLeft = 0, swayX = 0, swayY = 0, lastYaw = 0, lastPitch = 0, phase = 0;

  return {
    fire() {
      punch = 1;
      flashLeft = 0.04;
      flash.rotation.z = Math.random() * Math.PI;
    },
    update(gun: GunState, look: { yaw: number; pitch: number }, speed: number, motion: number, dt: number) {
      const hip = 1 - gun.ads;
      const ease = 1 - Math.exp(-14 * dt);
      const turn = Math.atan2(Math.sin(look.yaw - lastYaw), Math.cos(look.yaw - lastYaw));
      swayX += (Math.max(-0.02, Math.min(0.02, -turn * 0.25)) * motion - swayX) * ease;
      swayY += (Math.max(-0.02, Math.min(0.02, (look.pitch - lastPitch) * 0.25)) * motion - swayY) * ease;
      lastYaw = look.yaw;
      lastPitch = look.pitch;
      phase += speed * dt * 2.3;
      const bob = Math.min(1, speed / 3.8) * motion * hip * 0.008;
      punch *= Math.exp(-18 * dt);
      // 0 → 1 → 0 across the reload: the gun tips and the magazine leaves and returns.
      const t = gun.reload > 0 ? 1 - gun.reload / RIFLE.reloadSeconds : 0;
      const dip = Math.min(1, Math.sin(Math.PI * t) * 1.6);

      Vector3.LerpToRef(HIP, ADS, gun.ads, root.position);
      root.position.x += swayX * (0.2 + hip * 0.8) + Math.sin(phase) * bob;
      root.position.y += swayY * hip + Math.sin(phase * 2) * bob - dip * 0.06;
      root.position.z -= punch * (0.012 + hip * 0.022);
      root.rotation.set(-punch * 0.05 * hip + dip * 0.35, swayX * 1.5 * hip, dip * -0.55);
      magazine.position.y = -0.085 - (t > 0.2 && t < 0.75 ? Math.sin(((t - 0.2) / 0.55) * Math.PI) * 0.22 : 0);

      flashLeft -= dt;
      flash.setEnabled(flashLeft > 0);
    },
    visible: (value: boolean) => root.setEnabled(value),
  };
}
