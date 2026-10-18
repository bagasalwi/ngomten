/**
 * Calls `onChange(true)` when the element comes near its scroll container's view and `false` when
 * it leaves, so heavy content (a live preview document) is mounted only where it can be seen.
 */
export function inView(node: HTMLElement, options: { onChange: (visible: boolean) => void; margin?: string }) {
  let current = options;
  if (typeof IntersectionObserver === "undefined") { current.onChange(true); return {}; }
  const root = node.closest<HTMLElement>("[data-in-view-root]") ?? null;
  const observer = new IntersectionObserver(([entry]) => current.onChange(entry.isIntersecting), { root, rootMargin: current.margin ?? "0px 160px" });
  observer.observe(node);
  return {
    update(next: typeof options) { current = next; },
    destroy() { observer.disconnect(); },
  };
}
