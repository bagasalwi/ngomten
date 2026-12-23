<script lang="ts">
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { badgeVariants } from "$lib/components/ui/badge/index.js";
  import { toast } from "svelte-sonner";
  import { modal } from "$lib/modal";
  import { loadBrandKits } from "$lib/brand-kits";
  import type { BrandKitRecord } from "@ngomten/template-engine";
  import BrandKitSwatches from "./BrandKitSwatches.svelte";
  import Icon from "./Icon.svelte";

  /**
   * "Terapkan brand kit…": a picker dialog; the result is a toast with Urungkan.
   * `apply` writes the kit through the editor's own save path and returns the undo.
   */
  export let apply: (kit: BrandKitRecord) => Promise<(() => unknown) | void>;

  const uid = Math.random().toString(36).slice(2, 8);
  let open = false;
  let loading = false;
  let applying = false;
  let error = "";
  let kits: BrandKitRecord[] = [];
  let selectedId = "";

  /** Opens the picker; the list is fetched each time so new kits show up without a reload. */
  export async function show() {
    open = true;
    error = "";
    loading = true;
    try {
      kits = await loadBrandKits();
      if (!kits.some((kit) => kit.id === selectedId)) selectedId = (kits.find((kit) => kit.isDefault) || kits[0])?.id || "";
    } catch (cause) {
      error = cause instanceof Error ? cause.message : "Brand kit gagal dimuat.";
    } finally {
      loading = false;
    }
  }

  async function confirm() {
    const kit = kits.find((item) => item.id === selectedId);
    if (!kit || applying) return;
    applying = true;
    error = "";
    try {
      const result = await apply(kit);
      open = false;
      toast.success(`Brand kit “${kit.name}” diterapkan.`, { duration: 10_000, ...(typeof result === "function" ? { action: { label: "Urungkan", onClick: () => void revert(result) } } : {}) });
    } catch (cause) {
      error = cause instanceof Error ? cause.message : "Brand kit gagal diterapkan.";
    } finally {
      applying = false;
    }
  }

  async function revert(undo: () => unknown) {
    try {
      await undo();
      toast.success("Brand kit diurungkan. Gaya sebelumnya dikembalikan.");
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Brand kit belum bisa diurungkan. Coba lagi.");
    }
  }
</script>

{#if open}
  <dialog class="app-dialog app-dialog--sheet" aria-labelledby={`brand-kit-apply-${uid}`} use:modal={open} on:close={() => (open = false)}>
    <form class="app-dialog__content" on:submit|preventDefault={confirm}>
      <div class="app-dialog__header">
        <h2 class="app-dialog__title" id={`brand-kit-apply-${uid}`}>Terapkan brand kit</h2>
        <button type="button" class="{buttonVariants({ variant: "ghost", size: "icon-sm" })}" aria-label="Tutup" on:click={() => (open = false)}><Icon name="close" /></button>
      </div>
      <div class="app-dialog__body brand-kit-apply">
        <p class="text-muted-foreground text-xs mb-0">Warna, font, logo, dan footer diganti. Teks, gambar, dan tata letak tetap.</p>
        {#if loading}
          <p class="text-muted-foreground mb-0" aria-live="polite">Memuat brand kit…</p>
        {:else if !kits.length && !error}
          <div class="py-6 text-center">
            <p class="mb-1 font-medium">Belum ada brand kit</p>
            <p class="text-muted-foreground mb-0 text-sm">Buat brand kit di Brand → Gaya untuk menerapkannya di sini.</p>
          </div>
        {:else}
          <div class="brand-kit-apply__list" role="group" aria-label="Pilih brand kit">
            {#each kits as kit (kit.id)}
              <button type="button" class="choice" aria-pressed={selectedId === kit.id} on:click={() => (selectedId = kit.id)}>
                <span class="brand-kit-apply__body">
                  <strong>{kit.name}{#if kit.isDefault}<span class={badgeVariants({ variant: "secondary", class: "ms-2" })}>Default</span>{/if}</strong>
                  <BrandKitSwatches kit={kit.config} />
                </span>
                {#if selectedId === kit.id}<Icon name="check" size={18} />{/if}
              </button>
            {/each}
          </div>
        {/if}
        {#if error}<p class="text-destructive text-sm mb-0" role="alert">{error}</p>{/if}
      </div>
      <div class="app-dialog__footer">
        <a class={buttonVariants({ variant: "ghost", class: "me-auto" })} href="/brand?tab=gaya#brand-kits-title">Kelola brand kit</a>
        <button type="button" class="{buttonVariants({ variant: "outline" })}" on:click={() => (open = false)}>Batal</button>
        <button type="submit" class="{buttonVariants({ variant: "default" })}" disabled={!selectedId || loading || applying}>{applying ? "Menerapkan…" : "Terapkan"}</button>
      </div>
    </form>
  </dialog>
{/if}

<style>
  .brand-kit-apply { display: grid; gap: .75rem; }
  .brand-kit-apply__list { display: grid; gap: .5rem; }
  .brand-kit-apply__body { display: grid; flex: 1; gap: .4rem; min-width: 0; }
</style>
