/**
 * The active workspace's brand for previews and editors. The root layout provides it (from
 * +layout.server.ts) through Svelte context, which is per component tree and therefore safe in
 * SSR; components read it with useWorkspaceBrand(). Without a provider (component tests mounting
 * an editor directly) it is the empty brand, unless the test passes WORKSPACE_BRAND_CONTEXT.
 */
import { getContext, setContext } from "svelte";
import { readable, writable, type Readable, type Writable } from "svelte/store";
// The file, not the engine's index: every page has this module, and the index is all designs.
import { EMPTY_BRAND, type WorkspaceBrand } from "@ngomten/template-engine/src/brand";

export const WORKSPACE_BRAND_CONTEXT = Symbol.for("ngomten.workspace-brand");

export function provideWorkspaceBrand(initial: WorkspaceBrand | null | undefined): Writable<WorkspaceBrand> {
  const store = writable(initial ?? EMPTY_BRAND);
  setContext(WORKSPACE_BRAND_CONTEXT, store);
  return store;
}

/** Call during component initialisation. */
export function useWorkspaceBrand(): Readable<WorkspaceBrand> {
  return getContext<Readable<WorkspaceBrand> | undefined>(WORKSPACE_BRAND_CONTEXT) ?? readable(EMPTY_BRAND);
}
