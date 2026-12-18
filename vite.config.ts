import { defineConfig } from "vitest/config";

export default defineConfig({
  base: process.env.VITE_BASE ?? "/watchmod-builder-3D/",
  test: { include: ["tests/**/*.test.ts"] },
});
