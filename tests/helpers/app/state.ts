/** SvelteKit's $app/state for components mounted outside the app. */
export const page = { data: { user: { role: "editor" } }, url: new URL("http://localhost/"), params: {}, route: { id: null }, status: 200, error: null, form: null, state: {} };
export const navigating = { from: null, to: null, type: null, willUnload: null, delta: null, complete: null };
export const updated = { current: false, check: async () => false };
