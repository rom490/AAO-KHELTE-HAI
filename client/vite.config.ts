import { defineConfig } from "vite";

// Babylon loads shaders on demand; pre-bundling them causes "Outdated Optimize Dep" reloads.
export default defineConfig({ optimizeDeps: { exclude: ["@babylonjs/core"] } });
