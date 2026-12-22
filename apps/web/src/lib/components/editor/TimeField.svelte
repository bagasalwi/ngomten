<script lang="ts">
  import { clockInput, parseClock } from "$lib/playback-time";
  import { ui } from "$lib/ui-classes";

  /**
   * A moment of the video in a panel, written like the playback bar and the timeline: "0:12,3".
   * It takes "12,3", "12.3" and "1:05" as well. Enter or leaving the field stores it, ↑ and ↓ move
   * it a tenth (with Shift a second), Esc puts it back. Leaving it unchanged writes nothing, and
   * text that is not a moment goes back to the stored one.
   */
  let { value, min = 0, max = Infinity, label = "", name = "", small = false, disabled = false, id = undefined, testid = undefined, onchange }: {
    /** Seconds. */
    value: number;
    min?: number;
    max?: number;
    /** Shown above the field; without it `name` says what the field is. */
    label?: string;
    name?: string;
    /** The compact field of a list row. */
    small?: boolean;
    disabled?: boolean;
    id?: string;
    testid?: string;
    onchange: (seconds: number) => void;
  } = $props();

  let draft = $state<string | null>(null);
  const shown = $derived(clockInput(value));
  const put = (seconds: number) => {
    const next = Math.round(Math.min(max, Math.max(min, seconds)) * 100) / 100;
    if (next !== value) onchange(next);
  };
  function settle() {
    const typed = draft === null || draft.trim() === shown ? null : parseClock(draft);
    draft = null;
    if (typed !== null) put(typed);
  }
  function key(event: KeyboardEvent) {
    if (event.key === "Enter") { event.preventDefault(); settle(); }
    else if (event.key === "Escape" && draft !== null) { event.preventDefault(); event.stopPropagation(); draft = null; }
    else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      const from = (draft === null ? null : parseClock(draft)) ?? value;
      draft = null;
      put(from + (event.key === "ArrowUp" ? 1 : -1) * (event.shiftKey ? 1 : 0.1));
    }
  }
</script>

{#snippet field()}
  <input
    {id}
    type="text"
    inputmode="decimal"
    autocomplete="off"
    class="{small ? ui.inputSm : ui.input} tabular-nums"
    aria-label={name || undefined}
    data-testid={testid}
    data-setting
    data-time-field
    {disabled}
    value={draft ?? shown}
    oninput={(event) => (draft = event.currentTarget.value)}
    onfocus={(event) => event.currentTarget.select()}
    onblur={settle}
    onkeydown={key}
  />
{/snippet}

{#if label}<label class="ins-label">{label}{@render field()}</label>{:else}{@render field()}{/if}
