import { defineConfig } from "@playwright/test";

// The production tests check behaviour that `next dev` doesn't have, such as the
// cache headers. They build the app with OpenNext and serve it on a local worker,
// so worker-wrapper.js runs in front of Next as it does on Cloudflare. The build
// writes to .next, so stop any dev server running in this checkout first.
// ASSETS_HOST points the server's asset fetches at the local worker, because this
// build's assets aren't on assets.jiki.io yet.
const ORIGIN = "http://127.0.0.1:3082";

export default defineConfig({
  testDir: "./tests/production",
  reporter: [["list"]],
  use: { baseURL: ORIGIN },
  webServer: {
    command: `pnpm exec opennextjs-cloudflare build && pnpm exec wrangler dev --ip 127.0.0.1 --port 3082 --var ASSETS_HOST:${ORIGIN}`,
    url: `${ORIGIN}/blog`,
    reuseExistingServer: false,
    timeout: 600000
  }
});
