import adapter from "@sveltejs/adapter-node";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";

/** @type {import('@sveltejs/kit').Config} */
const config = {
  preprocess: vitePreprocess(),
  kit: {
    // Stage release builds separately from the directory used by the live service.
    adapter: adapter({ out: process.env.MOKUSOCIAL_BUILD_DIR || "build" }),
    alias: {
      $lib: "src/lib",
    },
    // src/service-worker.ts (push only, no caching) is registered by the root layout ($lib/pwa).
    serviceWorker: { register: false },
  },
};

export default config;
