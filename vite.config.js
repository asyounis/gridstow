import { defineConfig } from "vite";
import { readFileSync } from "node:fs";
import { notices } from "./scripts/notices.js";

export default defineConfig({
  root: "src/static",
  base: "./",
  worker: { format: "es" },
  // Prebundle worker-only CommonJS dependencies before the first design starts.
  optimizeDeps: {
    include: ["@techstark/opencv-js", "libheif-js/wasm-bundle.js", "fflate"],
    exclude: ["manifold-3d", "geos-wasm"],
  },
  build: {
    outDir: "../../dist",
    emptyOutDir: true,
    target: "es2022",
    rollupOptions: {
      input: ["src/static/index.html", "src/static/privacy.html"],
    },
  },
  plugins: [
    {
      name: "third-party-licenses",
      apply: "build",
      generateBundle() {
        this.emitFile({
          type: "asset",
          fileName: "LICENSE.txt",
          source:
            "Grid Stow © 2026 Ali Younis\n\n" + readFileSync("LICENSE", "utf8"),
        });
        this.emitFile({
          type: "asset",
          fileName: "THIRD_PARTY_NOTICES.txt",
          source: notices(),
        });
      },
    },
  ],
});
