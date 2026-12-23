import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  // Some tests read dozens of large pictures, and a shared machine needs three times as long for them as a desk.
  test: { testTimeout: 30_000 },
});
