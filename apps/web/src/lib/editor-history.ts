import { writable, type Readable } from "svelte/store";

/**
 * Undo/redo for an editor's autosaved state. The editor records the state *before* each change
 * (`record(previous)`); changes that follow one another quickly (typing) share one undo point.
 * `undo(currentFor)` / `redo(currentFor)` return the state to show next; `currentFor(target)` gives
 * the state that target replaces (the carousel editor keeps one history across its pages, so the
 * counterpart is the page the target belongs to). `state` tells the UI whether either is possible.
 */
export class EditHistory<T> {
  private past: T[] = [];
  private future: T[] = [];
  private lastRecordedAt = 0;
  private readonly store = writable({ canUndo: false, canRedo: false });
  readonly state: Readable<{ canUndo: boolean; canRedo: boolean }> = { subscribe: this.store.subscribe };

  constructor(private readonly limit = 100, private readonly coalesceMs = 800) {}

  /**
   * The state before a change. Within `coalesceMs` of the last record the earlier point stands
   * (typing). `separate` makes a point of its own whatever the timing, and the change after it
   * starts a new one too: for steps of another kind (the pages' order, a page added or removed).
   */
  record(previous: T, separate = false): void {
    const now = Date.now();
    const coalesce = !separate && this.past.length > 0 && now - this.lastRecordedAt < this.coalesceMs;
    if (!coalesce) {
      this.past.push(previous);
      if (this.past.length > this.limit) this.past.shift();
    }
    this.future = [];
    this.lastRecordedAt = separate ? 0 : now;
    this.publish();
  }
  /** The last undo point, without undoing. */
  peek(): T | undefined { return this.past[this.past.length - 1]; }
  undo(currentFor: (target: T) => T): T | undefined {
    const target = this.past.pop();
    if (target === undefined) return undefined;
    this.future.push(currentFor(target));
    this.lastRecordedAt = 0;
    this.publish();
    return target;
  }
  redo(currentFor: (target: T) => T): T | undefined {
    const target = this.future.pop();
    if (target === undefined) return undefined;
    this.past.push(currentFor(target));
    this.lastRecordedAt = 0;
    this.publish();
    return target;
  }
  /**
   * The step `undo` or `redo` just gave could not be done, or not all of it: `left`, what is still
   * to do, waits where it was, so the same key tries again. `counterpart` is what `currentFor` gave
   * for it; pass it when nothing at all was done, and it goes.
   */
  putBack(direction: "undo" | "redo", left: T, counterpart?: T): void {
    const [from, to] = direction === "undo" ? [this.past, this.future] : [this.future, this.past];
    from.push(left);
    if (counterpart !== undefined) this.take(to, counterpart);
    this.publish();
  }
  /** A step that turned out to be empty leaves the history. */
  drop(step: T): void { this.take(this.past, step); this.take(this.future, step); this.publish(); }
  private take(steps: T[], step: T) { const at = steps.lastIndexOf(step); if (at >= 0) steps.splice(at, 1); }
  clear(): void { this.past = []; this.future = []; this.lastRecordedAt = 0; this.publish(); }
  private publish() { this.store.set({ canUndo: this.past.length > 0, canRedo: this.future.length > 0 }); }
}

/**
 * An earlier design on its way back to the server: a builder design brings this content's own copy
 * of it along (`restoreLayerDoc`, never stored), where the server would take the template's.
 */
export const takenBack = <T extends Record<string, any>>(config: T): T => (config.layerDoc ? { ...config, restoreLayerDoc: true } : { ...config });

/** A keydown that should act on the editor, not on a field the person is typing in or a dialog. */
export function outsideTextInput(event: KeyboardEvent): boolean {
  const target = event.target as HTMLElement | null;
  if (!target || typeof target.closest !== "function") return true;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable || target.closest("[contenteditable=true]")) return false;
  return !document.querySelector("[role='dialog'], [role='alertdialog']");
}

/** Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z or Ctrl/Cmd+Y as "undo" / "redo", else null. */
export function historyKey(event: KeyboardEvent): "undo" | "redo" | null {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return null;
  const key = event.key.toLowerCase();
  if (key === "z") return event.shiftKey ? "redo" : "undo";
  if (key === "y" && !event.shiftKey) return "redo";
  return null;
}
