import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Served from https://oregoncane.github.io/churrasco-labor-tracker-demo/
export default defineConfig({
  base: "/churrasco-labor-tracker-demo/",
  plugins: [react(), tailwindcss()],
  test: { environment: "node", include: ["src/**/*.test.ts"] },
});
