import { resolve } from "node:path";

/**
 * The aliases a browser test's own Vite needs to mount the app's components: $lib, and stand-ins for
 * the SvelteKit modules they read ($app/*). Without the stand-ins the page stays empty as soon as any
 * imported component uses one.
 */
export const viteAliases = (webRoot: string): Record<string, string> => ({
  $lib: resolve(webRoot, "src/lib"),
  ...Object.fromEntries(["navigation", "stores", "environment", "state"].map((name) => [`$app/${name}`, resolve(import.meta.dir, `app/${name}.ts`)])),
});
