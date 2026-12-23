<script lang="ts">
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { onMount } from "svelte";
  import type { ImageSlotController } from "$lib/image-slots";
  import Icon from "./Icon.svelte";
  /**
   * Under a preview with image slots: what is selected, how to fill it (paste, drop, or the
   * editor's picker), and the upload progress, result or error. Keeps the selection when pressed.
   */
  export let controller: ImageSlotController;
  $: state = $controller;
  $: selected = state.selected;
  $: label = (state.slots, controller.label(selected));
  $: kind = state.slots.find((slot) => slot.id === selected)?.kind || "image";
  // Logos and custom footers are branding uploads; content images come from the editor's picker.
  $: pickLabel = kind === "logo" ? "Unggah logo" : kind === "footer" ? "Unggah footer" : "Pilih gambar";
  let mod = "Ctrl";
  onMount(() => { if (/Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent)) mod = "Cmd"; });
</script>

<div class="slot-bar" data-image-slot-keep data-testid="image-slot-bar">
  <div class="slot-bar__row">
    {#if selected}
      <span class="slot-bar__name">{label}</span>
      <span class="slot-bar__hint slot-bar__hint--keys">{mod}+V untuk menempel, atau seret file ke sini</span>
      <span class="slot-bar__actions">
        <button type="button" class="{buttonVariants({ variant: "outline", size: "sm" })}" disabled={state.busy} on:click={() => controller.pick()}><Icon name={kind === "image" ? "image" : "upload"} size={14} />{pickLabel}</button>
        <button type="button" class="{buttonVariants({ variant: "ghost", size: "sm" })}" on:click={() => controller.clear()}>Selesai</button>
      </span>
    {:else}
      <span class="slot-bar__hint"><Icon name="image" size={14} /><span class="slot-bar__hint--keys">Klik gambar di pratinjau untuk menggantinya, atau tempel dengan {mod}+V.</span><span class="slot-bar__hint--touch">Ketuk gambar di pratinjau untuk menggantinya.</span></span>
    {/if}
  </div>
  {#if state.status?.tone === "error"}
    <p class="slot-bar__status" data-tone="error" role="alert">{state.status.text}</p>
  {:else}
    <p class="slot-bar__status" data-tone={state.status?.tone || "idle"} role="status" aria-live="polite">{state.status?.text || ""}</p>
  {/if}
</div>

<style>
  .slot-bar { display: grid; gap: .25rem; min-width: 0; }
  .slot-bar__row { display: flex; flex-wrap: wrap; align-items: center; gap: .25rem .5rem; min-height: 2.25rem; }
  .slot-bar__name { font-size: .8125rem; font-weight: 700; }
  .slot-bar__hint { display: inline-flex; align-items: center; gap: .35rem; min-width: 0; color: var(--muted-foreground); font-size: .75rem; }
  .slot-bar__hint--touch { display: none; }
  @media (hover: none) and (pointer: coarse) {
    .slot-bar__hint--keys { display: none; }
    .slot-bar__hint--touch { display: inline; }
  }
  .slot-bar__actions { display: inline-flex; gap: .25rem; margin-left: auto; }
  .slot-bar__status { margin: 0; font-size: .75rem; font-weight: 600; }
  .slot-bar__status:empty { display: none; }
  .slot-bar__status[data-tone="busy"], .slot-bar__status[data-tone="hint"] { color: var(--muted-foreground); }
  .slot-bar__status[data-tone="success"] { color: light-dark(#047857, #34d399); }
  .slot-bar__status[data-tone="error"] { color: var(--destructive); }
  /* Phones: the bar's buttons are the slot's controls, so they get full 44px tap targets. */
  @media (max-width: 767px) { .slot-bar button { min-height: 2.75rem; min-width: 2.75rem; justify-content: center; } }
</style>
