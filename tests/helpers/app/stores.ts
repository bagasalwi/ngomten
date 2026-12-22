/** SvelteKit's $app/stores for components mounted outside the app: fixed values, no svelte import (it does not resolve from here). */
const fixed = <T>(value: T) => ({ subscribe(run: (value: T) => void) { run(value); return () => {}; } });
export const page = fixed({ data: { user: { role: "editor" } }, url: new URL("http://localhost/"), params: {}, route: { id: null }, status: 200, error: null, form: null, state: {} });
export const navigating = fixed(null);
export const updated = { ...fixed(false), check: async () => false };
