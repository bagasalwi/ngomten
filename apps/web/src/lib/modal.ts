/**
 * Svelte action: drive a native <dialog> from a boolean.
 * `use:modal={open}` calls showModal()/close(); Escape (the "cancel" event) and
 * a backdrop click dispatch "close" so the caller can flip its state.
 */
export function modal(node: HTMLDialogElement, open: boolean) {
  const sync = (value: boolean) => {
    if (value && !node.open) node.showModal();
    else if (!value && node.open) node.close();
  };
  const onCancel = (event: Event) => { event.preventDefault(); node.dispatchEvent(new CustomEvent("close")); };
  const onClick = (event: MouseEvent) => { if (event.target === node) node.dispatchEvent(new CustomEvent("close")); };
  node.addEventListener("cancel", onCancel);
  node.addEventListener("click", onClick);
  sync(open);
  return {
    update: sync,
    destroy() {
      node.removeEventListener("cancel", onCancel);
      node.removeEventListener("click", onClick);
    },
  };
}
