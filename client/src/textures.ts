import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import "@babylonjs/core/Engines/Extensions/engine.rawTexture";
import type { Scene } from "@babylonjs/core/scene";

const SIZE = 256;

// Tileable value noise, fixed seed so every run renders the same scene.
function noise(x: number, y: number, cells: number): number {
  const hash = (i: number, j: number) => {
    const n = Math.sin((i % cells) * 127.1 + (j % cells) * 311.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const gx = (x / SIZE) * cells, gy = (y / SIZE) * cells;
  const i = Math.floor(gx), j = Math.floor(gy);
  const fx = gx - i, fy = gy - j;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const top = hash(i, j) + (hash(i + 1, j) - hash(i, j)) * sx;
  const bottom = hash(i, j + 1) + (hash(i + 1, j + 1) - hash(i, j + 1)) * sx;
  return top + (bottom - top) * sy;
}

const height = (x: number, y: number) =>
  noise(x, y, 8) * 0.5 + noise(x, y, 32) * 0.3 + noise(x, y, 128) * 0.2;

/** Placeholder albedo + normal maps until licensed assets exist. */
export function surfaceTextures(scene: Scene, rgb: [number, number, number], bump: number, tiles: number) {
  const albedo = new Uint8Array(SIZE * SIZE * 4);
  const normal = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const o = (y * SIZE + x) * 4;
      const h = height(x, y);
      const shade = 0.65 + h * 0.7;
      albedo.set([rgb[0] * shade, rgb[1] * shade, rgb[2] * shade, 255], o);
      const dx = (height((x + 1) % SIZE, y) - h) * bump;
      const dy = (height(x, (y + 1) % SIZE) - h) * bump;
      const len = Math.hypot(dx, dy, 1);
      normal.set([127.5 - (dx / len) * 127.5, 127.5 - (dy / len) * 127.5, 127.5 + 127.5 / len, 255], o);
    }
  }
  const make = (data: Uint8Array) => {
    const t = RawTexture.CreateRGBATexture(data, SIZE, SIZE, scene, true);
    t.wrapU = t.wrapV = RawTexture.WRAP_ADDRESSMODE;
    t.uScale = t.vScale = tiles;
    t.anisotropicFilteringLevel = 4;
    return t;
  };
  return { albedo: make(albedo), normal: make(normal) };
}
