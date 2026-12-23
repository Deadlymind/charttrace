import { defineConfig } from "@playwright/test";
import site from "../playwright.config";

// The measurement of the reader: npx playwright test -c measure. It needs the built site in out/.
export default defineConfig({
  ...site,
  testDir: ".",
  testIgnore: [],
  outputDir: ".results",
  timeout: 240_000,
  reporter: [["line"]],
  webServer: { command: "node e2e/serve.mjs out 4173", cwd: "..", url: "http://127.0.0.1:4173", reuseExistingServer: true },
});
