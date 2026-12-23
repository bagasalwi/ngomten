import adapter from "@sveltejs/adapter-node";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";
import { collectOnly, releaseDir } from "./scripts/release-adapter.mjs";

/** @type {import('@sveltejs/kit').Config} */
const config = {
  preprocess: vitePreprocess(),
  kit: {
    // Stage release builds separately from the directory used by the live service.
    // `bun run build` (scripts/build.ts) bundles the server in a second process, to need less memory.
    adapter: process.env.NGOMTEN_BUILD_STEP === "collect" ? collectOnly() : adapter({ out: releaseDir() }),
    alias: {
      $lib: "src/lib",
    },
    // src/service-worker.ts (push only, no caching) is registered by the root layout ($lib/pwa).
    serviceWorker: { register: false },
  },
};

export default config;
