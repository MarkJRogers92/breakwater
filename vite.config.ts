import { defineConfig } from "vite";

// Relative base keeps built asset URLs working under GitHub Pages' /breakwater/ subpath.
export default defineConfig({ base: "./" });
