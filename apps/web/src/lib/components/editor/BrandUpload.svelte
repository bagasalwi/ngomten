<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { ui } from "$lib/ui-classes";
  import { uploadBrandingImage } from "$lib/upload";

  /** The file of an own logo or footer: what is in use, "Pilih" or "Ganti", and "Hapus". */
  let { kind, url = "", onchange }: {
    kind: "logo" | "footer";
    /** "/api/storage/branding/…", or "" while there is none. */
    url?: string;
    onchange: (url: string) => void;
  } = $props();

  const word = $derived(kind === "logo" ? "logo" : "gambar footer");
  let busy = $state(false), problem = $state("");
  async function pick(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    busy = true;
    problem = "";
    try {
      const body = await uploadBrandingImage(file, kind, { failure: `Gagal mengunggah ${word}.` });
      onchange(`/api/storage/${body.storageKey}`);
    } catch (error) {
      problem = error instanceof Error ? error.message : `Gagal mengunggah ${word}.`;
    } finally {
      busy = false;
    }
  }
</script>

<div class="brand-upload" data-brand-upload={kind}>
  {#if url}<img src={url} alt={kind === "logo" ? "Logo terpasang" : "Footer terpasang"} />{/if}
  <label class={buttonVariants({ variant: "outline", size: "sm", class: "cursor-pointer" })}>
    <Icon name="image" size={14} />{busy ? "Mengunggah…" : `${url ? "Ganti" : "Pilih"} ${word}`}
    <input type="file" accept="image/png,image/webp,image/jpeg,image/svg+xml" class="sr-only" aria-label="Unggah {word}" disabled={busy} onchange={pick} />
  </label>
  {#if url}<button type="button" class={buttonVariants({ variant: "ghost", size: "sm" })} onclick={() => onchange("")}>Hapus</button>{/if}
  <span class={ui.hint}>{url ? "PNG transparan atau WebP." : `Belum ada file, jadi ${kind === "logo" ? "logo" : "footer"} belum tampil. PNG transparan atau WebP.`}</span>
  {#if problem}<p class="w-full text-destructive text-xs" role="alert">{problem}</p>{/if}
</div>

<style>
  .brand-upload { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem .75rem; padding: .75rem; border: 1px dashed color-mix(in oklab, var(--muted-foreground) 45%, var(--border)); border-radius: calc(var(--radius) * 1.4); }
  .brand-upload img { height: 2rem; max-width: 7.5rem; object-fit: contain; }
</style>
