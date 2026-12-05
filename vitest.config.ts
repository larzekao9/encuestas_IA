import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    globalSetup: "./tests/global-setup.ts",
    // Las pruebas comparten una base de datos
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
