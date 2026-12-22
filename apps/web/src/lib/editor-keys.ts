/**
 * Keys of the Reels editor (12 Nov 2026, audit item 20). Playback: Space or K plays and pauses,
 * the arrows step 0,1 s (Shift: 1 s), J and L jump a second, Home goes to the start, S splits the
 * video at the playhead (Belah klip). A key is
 * left alone while typing and over a control that uses it itself (Space on a button, the arrows
 * on a slider, a timeline clip, a segmented control or a focus pad). Pure, so the rules are tested
 * without a browser; the editor applies the result to the playback bar on screen.
 */
export type PlaybackKey = { action: "toggle" } | { action: "seek"; delta: number } | { action: "start" } | { action: "split" };

export interface KeyTarget {
  /** The focused element's tag (upper case). */
  tag: string;
  /** An input's type. */
  type?: string;
  /** Text is being edited in it. */
  editable?: boolean;
  /** It moves with the arrow keys itself (a slider, a timeline clip, a radio group, a focus pad). */
  ownsArrows?: boolean;
}

const TEXT_INPUT = /^(text|search|url|tel|email|password|number|date|time|datetime-local|month|week|)$/;

/** What a key does to playback, or null when it is not a playback key here. */
export function playbackKey(event: { key: string; shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean }, target: KeyTarget): PlaybackKey | null {
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  const input = target.tag === "INPUT";
  const typing = target.tag === "TEXTAREA" || target.tag === "SELECT" || !!target.editable || (input && TEXT_INPUT.test(target.type ?? ""));
  if (typing) return null;
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  if (key === "k") return { action: "toggle" };
  // Space presses the focused button, link or checkbox.
  if (key === " ") return input || target.tag === "BUTTON" || target.tag === "A" || target.tag === "SUMMARY" ? null : { action: "toggle" };
  if (key === "s") return { action: "split" };
  if (key === "j") return { action: "seek", delta: -1 };
  if (key === "l") return { action: "seek", delta: 1 };
  const arrows = !(target.ownsArrows || (input && target.type === "range"));
  if (key === "ArrowLeft" || key === "ArrowRight") return arrows ? { action: "seek", delta: (key === "ArrowLeft" ? -1 : 1) * (event.shiftKey ? 1 : 0.1) } : null;
  if (key === "Home") return arrows ? { action: "start" } : null;
  return null;
}

/** The focused element as playbackKey reads it. */
export function keyTargetOf(element: EventTarget | null): KeyTarget {
  const el = element as HTMLElement | null;
  if (!el || typeof el.closest !== "function") return { tag: "BODY" };
  return {
    tag: el.tagName,
    type: (el as HTMLInputElement).type,
    editable: el.isContentEditable || !!el.closest("[contenteditable=true]"),
    ownsArrows: !!el.closest("[role='slider'], [role='radiogroup'], [role='tablist'], [role='listbox'], [role='menu'], [data-arrow-keys], .rc-tl, .focus-pad"),
  };
}

/**
 * Applies a playback key to the playback bar inside `root` (every reels preview has one: a play
 * button and a position slider). False when there is none, so the key keeps its usual meaning.
 */
export function applyPlaybackKey(root: ParentNode, key: PlaybackKey): boolean {
  if (key.action === "toggle") {
    const button = [...root.querySelectorAll<HTMLButtonElement>("button")].find((item) => {
      const label = (item.getAttribute("aria-label") || item.textContent || "").replace(/\s+/g, " ").trim();
      return (label === "Putar Video" || label === "Pause") && !item.disabled && item.getClientRects().length > 0;
    });
    if (!button) return false;
    button.click();
    return true;
  }
  if (key.action === "split") {
    const button = root.querySelector<HTMLButtonElement>(".rc-tl [data-split]");
    if (!button || button.disabled) return false;
    button.click();
    return true;
  }
  const range = [...root.querySelectorAll<HTMLInputElement>(".playback-bar__range input[type=range]")].find((item) => !item.disabled);
  if (!range) return false;
  const min = Number(range.min) || 0;
  const max = Number(range.max) || 0;
  const next = key.action === "start" ? min : Math.min(max, Math.max(min, Number(range.value) + key.delta));
  range.value = String(next);
  range.dispatchEvent(new Event("input", { bubbles: true }));
  range.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
}

/** The editor's keys, for the "Pintasan keyboard" help. */
export const EDITOR_SHORTCUTS: { keys: string[]; label: string }[] = [
  { keys: ["Spasi"], label: "Putar atau jeda video" },
  { keys: ["K"], label: "Putar atau jeda video (dari mana saja)" },
  { keys: ["←"], label: "Mundur 0,1 detik (Shift: 1 detik)" },
  { keys: ["→"], label: "Maju 0,1 detik (Shift: 1 detik)" },
  { keys: ["J"], label: "Mundur 1 detik" },
  { keys: ["L"], label: "Maju 1 detik" },
  { keys: ["Home"], label: "Ke awal video" },
  { keys: ["S"], label: "Belah video di posisi putar" },
  { keys: ["Delete"], label: "Buang bagian video atau sisipan yang dipilih di timeline" },
  { keys: ["Ctrl + B"], label: "Tebalkan kata yang dipilih di judul" },
  { keys: ["Ctrl + Z"], label: "Urungkan" },
  { keys: ["Ctrl + Shift + Z"], label: "Ulangi" },
  { keys: ["Ctrl + Enter"], label: "Render" },
];
