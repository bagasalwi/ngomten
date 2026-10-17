<script lang="ts">
  import { modal } from "$lib/modal";
  import { loadBrandKits } from "$lib/brand-kits";
  import type { BrandKitRecord } from "@mokusocial/template-engine";
  import BrandKitSwatches from "./BrandKitSwatches.svelte";
  import Icon from "./Icon.svelte";

  /**
   * "Terapkan brand kit…": a picker dialog plus the result notice with one undo.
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
  let notice = "";
  let noticeTone: "success" | "error" = "success";
  let undo: (() => unknown) | null = null;
  let undoing = false;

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
      undo = typeof result === "function" ? result : null;
      notice = `Brand kit “${kit.name}” diterapkan.`;
      noticeTone = "success";
      open = false;
    } catch (cause) {
      error = cause instanceof Error ? cause.message : "Brand kit gagal diterapkan.";
    } finally {
      applying = false;
    }
  }

  async function revert() {
    if (!undo || undoing) return;
    const run = undo;
    undo = null;
    undoing = true;
    try {
      await run();
      notice = "Brand kit diurungkan. Gaya sebelumnya dikembalikan.";
      noticeTone = "success";
    } catch (cause) {
      notice = cause instanceof Error ? cause.message : "Gagal mengurungkan brand kit.";
      noticeTone = "error";
    } finally {
      undoing = false;
    }
  }
</script>

{#if notice}
  <div class="studio-notice brand-kit-notice" data-tone={noticeTone} role="status" aria-live="polite">
    <span>{notice}</span>
    <span class="brand-kit-notice__actions">
      {#if undo}<button type="button" class="btn btn-sm btn-outline-secondary" disabled={undoing} on:click={revert}>Urungkan</button>{/if}
      <button type="button" class="btn btn-sm btn-outline-secondary" aria-label="Tutup pemberitahuan brand kit" on:click={() => { notice = ""; undo = null; }}><Icon name="close" size={14} /></button>
    </span>
  </div>
{/if}

{#if open}
  <dialog class="app-dialog app-dialog--sheet" aria-labelledby={`brand-kit-apply-${uid}`} use:modal={open} on:close={() => (open = false)}>
    <form class="modal-content" on:submit|preventDefault={confirm}>
      <div class="modal-header">
        <h2 class="modal-title" id={`brand-kit-apply-${uid}`}>Terapkan brand kit</h2>
        <button type="button" class="btn-close" aria-label="Tutup" on:click={() => (open = false)}></button>
      </div>
      <div class="modal-body brand-kit-apply">
        <p class="form-hint mb-0">Warna, font, logo, dan footer diganti. Teks, gambar, dan tata letak tetap.</p>
        {#if loading}
          <p class="text-muted-foreground mb-0" aria-live="polite">Memuat brand kit…</p>
        {:else if !kits.length && !error}
          <div class="empty py-4">
            <p class="empty-title">Belum ada brand kit</p>
            <p class="empty-subtitle text-muted-foreground">Buat brand kit di halaman Template untuk menerapkannya di sini.</p>
          </div>
        {:else}
          <div class="brand-kit-apply__list" role="group" aria-label="Pilih brand kit">
            {#each kits as kit (kit.id)}
              <button type="button" class="choice" aria-pressed={selectedId === kit.id} on:click={() => (selectedId = kit.id)}>
                <span class="brand-kit-apply__body">
                  <strong>{kit.name}{#if kit.isDefault}<span class="badge bg-secondary-lt ms-2">Default</span>{/if}</strong>
                  <BrandKitSwatches kit={kit.config} />
                </span>
                {#if selectedId === kit.id}<Icon name="check" size={18} />{/if}
              </button>
            {/each}
          </div>
        {/if}
        {#if error}<p class="text-danger small mb-0" role="alert">{error}</p>{/if}
      </div>
      <div class="modal-footer">
        <a class="btn btn-ghost-secondary me-auto" href="/templates/brand-kits">Kelola brand kit</a>
        <button type="button" class="btn btn-outline-secondary" on:click={() => (open = false)}>Batal</button>
        <button type="submit" class="btn btn-primary" disabled={!selectedId || loading || applying}>{applying ? "Menerapkan…" : "Terapkan"}</button>
      </div>
    </form>
  </dialog>
{/if}

<style>
  .brand-kit-notice__actions { display: inline-flex; flex: none; gap: .5rem; }
  .brand-kit-apply { display: grid; gap: .75rem; }
  .brand-kit-apply__list { display: grid; gap: .5rem; }
  .brand-kit-apply__body { display: grid; flex: 1; gap: .4rem; min-width: 0; }
</style>
