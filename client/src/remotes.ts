import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCapsule } from "@babylonjs/core/Meshes/Builders/capsuleBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import { PLAYER } from "@game/shared";
import type { createSession } from "./session";

/** Placeholder bodies: a capsule with a visor that shows where the player is facing. */
export function createRemotes(scene: Scene) {
  const material = (name: string, color: Color3) => {
    const m = new StandardMaterial(name, scene);
    m.diffuseColor = color;
    m.emissiveColor = color.scale(0.25);
    return m;
  };
  const teams = [material("teamA", new Color3(0.2, 0.45, 0.9)), material("teamB", new Color3(0.9, 0.45, 0.15))];
  const targetMaterial = material("target", new Color3(0.5, 0.5, 0.5));
  const visorMaterial = material("visor", new Color3(0.05, 0.05, 0.05));
  const bodies = new Map<string, Mesh>();

  return (players: ReturnType<ReturnType<typeof createSession>["remotes"]>) => {
    const seen = new Set<string>();
    for (const { id, friendly, connected, pose } of players) {
      if (!pose) continue;
      seen.add(id);
      let body = bodies.get(id);
      if (!body) {
        body = CreateCapsule("player", { height: PLAYER.height, radius: PLAYER.radius }, scene);

        const visor = CreateBox("visor", { width: 0.45, height: 0.14, depth: 0.2 }, scene);
        visor.material = visorMaterial;
        visor.parent = body;
        visor.position.set(0, 0.55, PLAYER.radius);
        bodies.set(id, body);
      }
      // Blue for your team, orange for the enemy; teams can change in the lobby.
      body.material = friendly === null ? targetMaterial : teams[friendly ? 0 : 1];
      const scale = pose.crouched ? PLAYER.crouchHeight / PLAYER.height : 1;
      body.scaling.y = scale;
      body.position.set(pose.x, pose.y + (PLAYER.height * scale) / 2, pose.z);
      body.rotation.y = pose.yaw;
      body.visibility = connected ? 1 : 0.35;
    }
    for (const [id, body] of bodies) {
      if (seen.has(id)) continue;
      body.dispose();
      bodies.delete(id);
    }
  };
}
