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
  build: {
    outDir: path.resolve(process.cwd(), "dist"),
    emptyOutDir: true,
  },
  server: {
    host: "0.0.0.0",
    port: 3000,
    hmr: false,
  },
});
