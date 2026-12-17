import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Tests de la lógica pura (src/**/*.test.ts). No necesitan Supabase ni claves: npm test.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { include: ["src/**/*.test.ts"], environment: "node" },
});
