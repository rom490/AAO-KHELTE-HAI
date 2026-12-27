import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateLines } from "@babylonjs/core/Meshes/Builders/linesBuilder";
import type { Scene } from "@babylonjs/core/scene";
import type { Impact, Vec } from "@game/shared";

/** Tracers and hit marks from fixed pools, so firing allocates nothing new. */
export function createImpacts(scene: Scene) {
  const flat = (name: string, color: Color3) => {
    const m = new StandardMaterial(name, scene);
    m.emissiveColor = color;
    m.disableLighting = true;
    return m;
  };
  const hole = flat("hole", new Color3(0.03, 0.025, 0.02));
  const puff = flat("puff", new Color3(0.6, 0.05, 0.03));
  const marks = Array.from({ length: 40 }, () => {
    const mesh = CreateBox("mark", { size: 0.045 }, scene);
    mesh.setEnabled(false);
    return { mesh, left: 0 };
  });
  const tracers = Array.from({ length: 8 }, () => {
    const mesh = CreateLines("tracer", { points: [Vector3.Zero(), Vector3.Forward()], updatable: true }, scene);
    mesh.color = new Color3(1, 0.85, 0.5);
    mesh.setEnabled(false);
    return { mesh, left: 0 };
  });
  let nextMark = 0, nextTracer = 0;

  return {
    add(origin: Vec, impact: Impact, tracer: boolean) {
      const end = Vector3.FromArray(impact.point);
      if (tracer) {
        const item = tracers[nextTracer++ % tracers.length];
        // Start a little below and ahead of the eye, roughly at the muzzle.
        const start = Vector3.Lerp(Vector3.FromArray(origin), end, 0.08);
        start.y -= 0.08;
        CreateLines("tracer", { points: [start, end], instance: item.mesh });
        item.mesh.setEnabled(true);
        item.left = 0.05;
      }
      if (impact.surface) {
        const item = marks[nextMark++ % marks.length];
        item.mesh.position.copyFrom(end);
        item.mesh.material = impact.surface === "world" ? hole : puff;
        item.mesh.setEnabled(true);
        item.left = impact.surface === "world" ? 8 : 0.15;
      }
    },
    update(dt: number) {
      for (const item of [...marks, ...tracers]) {
        if (item.left > 0 && (item.left -= dt) <= 0) item.mesh.setEnabled(false);
      }
    },
  };
}
