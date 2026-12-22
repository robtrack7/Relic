import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import path from 'node:path';
import { storybookTest } from '@storybook/addon-vitest/vitest-plugin';
import { playwright } from '@vitest/browser-playwright';
const dirname = path.dirname(fileURLToPath(import.meta.url));

// More info at: https://storybook.js.org/docs/next/writing-tests/integrations/vitest-addon
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL(".", import.meta.url))
    }
  },
  test: {
    projects: [{
      extends: true,
      test: {
        name: 'app',
        // Many suites share one database, and undo waits its turn there.
        testTimeout: 15_000,
        globals: true,
        environment: "jsdom",
        setupFiles: ["./tests/setup.ts"],
        // A database of its own (created and migrated by global setup), never the dev worlds.
        env: { DATABASE_URL: process.env.RELIC_TEST_DATABASE_URL?.trim() || "postgresql://postgres:postgres@127.0.0.1:54422/relic_test" },
        include: ["tests/**/*.test.{ts,tsx}"],
        // Checks the world's database is reachable and migrated once, so an
        // unstarted Supabase stack reads as one clear instruction rather than
        // eighteen connection failures.
        globalSetup: ["./tests/global-setup.ts"]
      }
    }, {
      extends: true,
      plugins: [
      // The plugin will run tests for the stories defined in your Storybook config
      // See options at: https://storybook.js.org/docs/next/writing-tests/integrations/vitest-addon#storybooktest
      storybookTest({
        configDir: path.join(dirname, '.storybook')
      })],
      test: {
        name: 'storybook',
        browser: {
          enabled: true,
          headless: true,
          provider: playwright({
            // Synthetic Web Audio stories have no user gesture in headless Chrome.
            launchOptions: { channel: process.env.PLAYWRIGHT_CHANNEL || undefined, args: ["--autoplay-policy=no-user-gesture-required"] }
          }),
          // Relic is desktop-first: stories are exercised at the size they are designed for,
          // not the 414px default, which silently switched the Desk to its phone Stack layout.
          viewport: { width: 1440, height: 900 },
          // Vitest's default (63315) sits in a Windows-reserved port range on Hyper-V hosts.
          api: { port: 51515 },
          instances: [{
            browser: 'chromium'
          }]
        }
      }
    }]
  }
});
