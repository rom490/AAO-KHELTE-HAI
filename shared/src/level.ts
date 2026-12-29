/** Test area. One list drives both rendering and collision, so they cannot drift apart. */
export interface Box {
  kind: "concrete" | "metal" | "wood" | "barrel";
  /** centre x/z, bottom y, size */
  x: number; y: number; z: number;
  w: number; h: number; d: number;
}

const box = (kind: Box["kind"], x: number, y: number, z: number, w: number, h: number, d: number): Box =>
  ({ kind, x, y, z, w, h, d });

export const LEVEL: Box[] = [
  // walls
  box("concrete", 0, 0, 11, 22, 3.6, 0.4),
  box("concrete", 0, 0, -11.6, 22, 3.6, 0.4),
  box("concrete", -10, 0, 0, 0.4, 3.6, 24),
  box("concrete", 10, 0, 0, 0.4, 2.4, 24),
  // pillars and overhead beam
  ...[-5, 0, 5].map((x) => box("concrete", x, 0, 6, 0.5, 3.6, 0.5)),
  box("metal", 0, 3.575, 6, 10.5, 0.25, 0.4),
  // mid cover, so the two spawns cannot see each other
  box("concrete", 0, 0, -3.5, 3.2, 2.2, 0.4),
  box("concrete", -4, 0, 2, 2.6, 2.2, 0.4),
  box("concrete", 1.2, 0, 4, 2.2, 2.2, 0.4),
  // crates
  box("wood", -3, 0, -1, 1.1, 1.1, 1.1),
  box("wood", -3.2, 0, 0.2, 0.8, 0.8, 0.8),
  box("wood", 3.4, 0, 2, 1.3, 1.3, 1.3),
  box("wood", 2.3, 0, 2.4, 0.7, 0.7, 0.7),
  box("wood", -6, 0, 4, 1.4, 1.4, 1.4),
  // barrels
  ...([[4.8, -1.5], [5.6, -0.8], [-5, -3]] as const).map(([x, z]) => box("barrel", x, 0, z, 0.75, 1.1, 0.75)),
  // crouch gate: passable only while crouched
  box("concrete", -9, 0, -6, 1.6, 1.8, 0.4),
  box("concrete", -6, 0, -6, 0.4, 1.8, 0.4),
  box("metal", -7.3, 1.35, -6, 3, 0.45, 0.4),
  // walk-up steps and a platform
  box("concrete", 7, 0, 2, 2, 0.2, 1),
  box("concrete", 7, 0, 3, 2, 0.4, 1),
  box("concrete", 7, 0, 4.5, 2, 0.6, 2),
];
