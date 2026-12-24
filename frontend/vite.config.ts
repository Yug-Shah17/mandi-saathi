import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

// Optional live-data proxy: point VITE_API_PROXY at the local FastAPI backend
// (e.g. http://127.0.0.1:8790) to try real prices. Without it the prototype
// runs on explicitly labelled sample data only. Never put API keys in source.
const apiProxy = process.env.VITE_API_PROXY;

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: apiProxy
    ? {
        proxy: {
          "/api": { target: apiProxy, changeOrigin: true },
        },
      }
    : undefined,
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
  },
});
