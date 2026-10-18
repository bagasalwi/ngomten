<script lang="ts">
  import type { EditorialInput } from "@mokusocial/template-engine";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import EditorialPreview from "../EditorialPreview.svelte";
  import ScaledPreview from "../ScaledPreview.svelte";

  type Choice = { type: string; label: string; description: string; input: EditorialInput | null };

  /** "Tambah halaman": every layout this template offers, each shown with the current page's photo. */
  let {
    open = $bindable(false),
    choices,
    ratio = "4 / 5",
    busy = false,
    onPick,
  }: {
    open?: boolean;
    choices: Choice[];
    ratio?: string;
    busy?: boolean;
    onPick: (type: string) => void;
  } = $props();
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="max-h-[90dvh] gap-4 overflow-y-auto sm:max-w-3xl">
    <Dialog.Header>
      <Dialog.Title>Tambah halaman</Dialog.Title>
      <Dialog.Description>Pilih layout. Halaman baru masuk setelah halaman yang sedang dibuka, dengan fotonya.</Dialog.Description>
    </Dialog.Header>
    <ul class="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {#each choices as choice (choice.type)}
        <li>
          <button type="button" class="slide-choice" disabled={busy} onclick={() => onPick(choice.type)}>
            <span class="slide-choice__thumb" style:aspect-ratio={ratio} aria-hidden="true">
              {#if choice.input}
                <span class="slide-choice__frame" inert><ScaledPreview {ratio}><EditorialPreview input={choice.input} /></ScaledPreview></span>
              {/if}
            </span>
            <span class="grid gap-0.5 text-start">
              <strong class="text-sm font-semibold">{choice.label}</strong>
              <span class="text-muted-foreground text-xs leading-snug">{choice.description}</span>
            </span>
          </button>
        </li>
      {/each}
    </ul>
  </Dialog.Content>
</Dialog.Root>

<style>
  .slide-choice { display: grid; width: 100%; gap: .5rem; padding: .5rem; border: 1px solid var(--border); border-radius: .75rem; background: var(--card); color: var(--foreground); cursor: pointer; }
  .slide-choice:hover { border-color: var(--foreground); }
  .slide-choice:focus-visible { outline: 2px solid var(--ring); outline-offset: 2px; }
  .slide-choice:disabled { cursor: progress; opacity: .6; }
  .slide-choice__thumb { position: relative; display: block; overflow: hidden; border-radius: .5rem; background: var(--muted); }
  /* Absolutely placed so the scaled preview measures the box, not its own 360px canvas. */
  .slide-choice__frame { position: absolute; inset: 0; display: grid; place-items: center; pointer-events: none; }
</style>
