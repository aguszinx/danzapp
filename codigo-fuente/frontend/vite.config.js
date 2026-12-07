import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// El resultado va a ../web, que el servidor Go incluye dentro del ejecutable (go:embed).
export default defineConfig({
  plugins: [react()],
  base: "/",
  build: { outDir: "../web", emptyOutDir: true, assetsDir: "assets" },
  server: { proxy: { "/api": "http://127.0.0.1:3000" } },
});
