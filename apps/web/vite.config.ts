import tailwindcss from "@tailwindcss/vite";
import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig, type Plugin } from "vite";
import { linkDataFonts } from "../../packages/template-engine/src/fonts/embedded-font-files";

/**
 * The browser bundle must not carry the embedded fonts (about 680 KB of base64 in five modules,
 * downloaded again after every deploy): for the client build, each font module's data URIs become
 * links to /fonts-cors/embedded/<name> (served from the same data by the server, cached a year).
 * Server code keeps the data URIs, so renders are unchanged.
 */
function clientFontLinks(): Plugin {
  return {
    name: "mokusocial-client-font-links",
    transform(code, id, options) {
      if (options?.ssr || !id.includes("/packages/template-engine/src/fonts/")) return null;
      const linked = linkDataFonts(code);
      return linked === code ? null : { code: linked, map: null };
    },
  };
}

export default defineConfig({
  plugins: [tailwindcss(), sveltekit(), clientFontLinks()],
  server: {
    port: 3000,
    host: "0.0.0.0",
  },
  ssr: {
    external: [
      "playwright",
      "playwright-core",
      "@mokusocial/image-renderer",
      "@mokusocial/video-renderer",
      "postgres",
    ],
  },
});
