import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  base: "/",
  build: {
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: false,
  },
  server: {
    proxy: {
      "/health": "http://127.0.0.1:8000",
      "/predict": "http://127.0.0.1:8000",
      "/history": "http://127.0.0.1:8000",
      "/analytics": "http://127.0.0.1:8000",
      "/model": "http://127.0.0.1:8000",
      "/datasets": "http://127.0.0.1:8000",
      "/links": "http://127.0.0.1:8000",
    },
  },
});
