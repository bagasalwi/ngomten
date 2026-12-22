<script lang="ts">
  import { onMount } from "svelte";
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { loadTextStyles, savedTextStyles, storeTextStyles } from "$lib/text-styles-store";
  import {
    TEXT_STYLE_MAX, TEXT_STYLE_NAME_MAX, addTextStyle, applyTextStyle, removeTextStyle, textStyleOf, usesTextStyle,
    type TextLook, type TextStyle, type TextStyleRange,
  } from "$lib/text-styles";
  import { ui } from "$lib/ui-classes";

  /**
   * Gaya tersimpan: one click gives a title or a design's text a saved size, colour and spacing.
   * The list belongs to the workspace, so a style saved on a Reels title is there for a photo page
   * and a builder design too; each editor brings it into its own `range`.
   */
  let { look, range, onuse, ownColor = false }: {
    /** The text's look now, in the names a Reels config has. */
    look: TextLook;
    range?: TextStyleRange;
    /** The look to take; its colour is "" for "the template's own colour". */
    onuse: (look: TextLook) => void;
    /** The text always has a colour of its own (no "template colour"): a style without one leaves it. */
    ownColor?: boolean;
  } = $props();
  const uid = $props.id();

  let naming = $state(false), name = $state("");
  onMount(() => { void loadTextStyles(); });

  const keepsColor = (style: TextStyle) => ownColor && !style.headlineColor;
  const inUse = (style: TextStyle) => usesTextStyle(keepsColor(style) ? { ...look, headlineColor: "" } : { ...look }, style, range);
  const full = $derived($savedTextStyles.length >= TEXT_STYLE_MAX && !$savedTextStyles.some(inUse));

  async function store(next: TextStyle[]) {
    const saved = await storeTextStyles(next);
    if (!saved) toast.error("Gaya belum tersimpan. Coba lagi.");
    return saved;
  }
  async function save(event: SubmitEvent) {
    event.preventDefault();
    const style = textStyleOf({ ...look }, name);
    if (!style) return;
    const list = $savedTextStyles;
    const known = list.some((item) => item.name.toLowerCase() === style.name.toLowerCase());
    const next = addTextStyle(list, style);
    if (next === list) { toast.info(`Sudah ada ${TEXT_STYLE_MAX} gaya. Hapus satu dulu.`); return; }
    if (await store(next)) {
      naming = false;
      name = "";
      toast.success(known ? `Gaya "${style.name}" diperbarui` : `Gaya "${style.name}" disimpan untuk workspace ini`);
    }
  }
  async function drop(style: TextStyle) {
    const before = $savedTextStyles;
    if (await store(removeTextStyle(before, style.id))) {
      toast(`Gaya "${style.name}" dihapus`, { action: { label: "Urungkan", onClick: () => { void store(before); } } });
    }
  }
  const focusOnMount = (node: HTMLInputElement) => { node.focus(); };
</script>

<div class="ins-label" data-testid="text-styles">
  <span id="{uid}-label">Gaya tersimpan</span>
  <div class="flex flex-wrap items-center gap-1.5" role="group" aria-labelledby="{uid}-label">
    {#each $savedTextStyles as style (style.id)}
      {@const on = inUse(style)}
      <span class="inline-flex items-center">
        <button type="button" class={buttonVariants({ variant: on ? "secondary" : "outline", size: "sm" })} aria-pressed={on} title={`${style.headlineSize} px · ${style.headlineColor || "warna template"} · jarak baris ${style.headlineLineHeight}`} onclick={() => onuse(applyTextStyle(style, range))}>{style.name}</button>
        <button type="button" class={buttonVariants({ variant: "ghost", size: "icon-sm" })} aria-label={`Hapus gaya ${style.name}`} title="Hapus gaya ini (untuk semua anggota workspace)" onclick={() => drop(style)}><Icon name="close" size={12} /></button>
      </span>
    {/each}
    {#if !naming}
      <button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} disabled={full} title={full ? `Sudah ada ${TEXT_STYLE_MAX} gaya` : "Simpan ukuran, warna, dan jarak teks ini dengan sebuah nama"} onclick={() => (naming = true)}><Icon name="plus" size={14} />Simpan gaya ini</button>
    {/if}
  </div>
  {#if naming}
    <form class="mt-1 flex gap-1.5" onsubmit={save}>
      <input type="text" class="{ui.input} min-w-0 flex-1" aria-label="Nama gaya" data-setting maxlength={TEXT_STYLE_NAME_MAX} placeholder="Contoh: Judul besar kuning" bind:value={name} use:focusOnMount />
      <button type="submit" class={buttonVariants({ size: "sm" })} disabled={!name.trim()}>Simpan</button>
      <button type="button" class={buttonVariants({ variant: "ghost", size: "sm" })} onclick={() => { naming = false; name = ""; }}>Batal</button>
    </form>
    <p class={ui.hint}>Nama yang sudah ada akan diperbarui. Gaya tersimpan dipakai bersama satu workspace: judul Reels, judul foto, dan teks desain.</p>
  {:else if !$savedTextStyles.length}
    <p class={ui.hint}>Belum ada. Atur ukuran dan warnanya, lalu simpan supaya bisa dipakai lagi di konten lain.</p>
  {/if}
</div>
