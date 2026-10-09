/** Reserve the visible desktop viewport without tying the height to page scroll. */
export function workspaceHeight(node: HTMLElement) {
  let frame = 0;
  const measure = () => {
    const top = node.getBoundingClientRect().top + window.scrollY;
    node.style.setProperty('--workspace-height', `${Math.max(320, window.innerHeight - top - 32)}px`);
  };
  const schedule = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(measure);
  };
  const observer = new ResizeObserver(schedule);
  observer.observe(document.body);
  if (node.parentElement) observer.observe(node.parentElement);
  window.addEventListener('resize', schedule);
  schedule();
  return { destroy() {
    observer.disconnect();
    cancelAnimationFrame(frame);
    window.removeEventListener('resize', schedule);
  } };
}
