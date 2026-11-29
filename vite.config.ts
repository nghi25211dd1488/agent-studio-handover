import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  root: path.resolve(process.cwd(), "client"),
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@hatch/space-sdk/client": path.resolve(
        process.cwd(),
        "shared/space-sdk/client.ts"
      ),
      "@hatch/space-sdk/fields": path.resolve(
        process.cwd(),
        "shared/space-sdk/fields.ts"
      ),
      "@hatch/space-sdk": path.resolve(
        process.cwd(),
        "shared/space-sdk/index.ts"
      ),
    },
  },
  optimizeDeps: {
    include: [
      "react",
      "react-dom",
      "@tanstack/react-query",
      "lucide-react",
      "recharts",
      "three",
    ],
  },
  build: {
    outDir: path.resolve(process.cwd(), "dist"),
    emptyOutDir: true,
    target: "es2022",
    cssCodeSplit: true,
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (id.includes("/firebase/") || id.includes("/@firebase/")) {
            return "vendor-firebase";
          }
          if (id.includes("/three/")) return "vendor-three";
          if (
            id.includes("/recharts/") ||
            id.includes("/d3-") ||
            id.includes("/victory-vendor/")
          ) {
            return "vendor-charts";
          }
          if (id.includes("/lucide-react/")) return "vendor-icons";
          if (id.includes("/@tanstack/")) return "vendor-query";
          if (id.includes("/react-dom/") || id.includes("/react/")) {
            return "vendor-react";
          }
          return undefined;
        },
      },
    },
  },
  server: {
    host: "0.0.0.0",
    port: 3000,
    hmr: false,
  },
});
