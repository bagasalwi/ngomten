<script lang="ts">
  import { goto, invalidateAll } from "$app/navigation";
  import { page } from "$app/stores";
  import { toast } from "svelte-sonner";
  import { confirmAction } from "$lib/confirm.svelte";
  import { imageDesignForTemplate, easyImageTemplate, isReelsCoverTemplate } from "@ngomten/template-engine";
  import TemplatePreview from "$lib/components/TemplatePreview.svelte";
  import LayerTemplatePreview from "$lib/components/builder/LayerTemplatePreview.svelte";
  import NearView from "$lib/components/NearView.svelte";
  import { DESIGN_IMAGE_ACCEPT, LAYER_FORMATS, MAX_LAYER_PAGES, layerDocFromImages, resizeLayerDoc, type LayerDoc, type LayerFormat } from "@ngomten/template-engine";
  import { designNameFromFile, uploadDesignImages } from "$lib/design-images";
  import { TEMPLATE_FORMATS, templateFormat, templateFormatLabel, templateSize } from "$lib/template-catalog";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import Segmented from "$lib/components/Segmented.svelte";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import * as DropdownMenu from "$lib/components/ui/dropdown-menu/index.js";
  import * as Empty from "$lib/components/ui/empty/index.js";
  import { Button, buttonVariants } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";

  let { data } = $props();

  type Row = { id: string; name: string; bankName: string; displayName: string | null; type: string; isActive: boolean; bankActive: boolean; isEnabled: boolean; sort: number; defaultConfig: Record<string, any>; hasSavedDefault: boolean };
  const templates = $derived((data.templates || []) as Row[]);
  // This workspace's templates (in its order) and how many more the bank has (Pilih template).
  const mine = $derived(templates.filter((template) => template.isEnabled));
  const addable = $derived(templates.filter((template) => !template.isEnabled && template.bankActive));

  let filter = $state("all");
  const visible = $derived(mine.filter((template) => filter === "all" || templateFormat(template) === filter));
  let busy = $state("");

  async function call(url: string, method: string, body: unknown) {
    const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.message || payload.error || "Permintaan gagal. Coba lagi.");
    return payload;
  }
  async function run(key: string, action: () => Promise<unknown>, success: string, undo?: () => void) {
    busy = key;
    try {
      await action();
      await invalidateAll();
      toast.success(success, undo ? { action: { label: "Urungkan", onClick: undo } } : undefined);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Permintaan gagal.");
    } finally {
      busy = "";
    }
  }

  const add = (template: Row) => run(template.id, () => call(`/api/templates/${template.id}/enabled`, "PATCH", { isEnabled: true }), `“${template.name}” ditambahkan ke workspace.`);
  const remove = (template: Row) => run(template.id, () => call(`/api/templates/${template.id}/enabled`, "PATCH", { isEnabled: false }), `“${template.name}” dihapus dari workspace. Output yang sudah ada tetap bisa diedit dan dirender.`, () => void add(template));
  // The workspace's saved default for a template is emptied (the template's built-in design is
  // what remains). It replaces a saved design, so it asks first.
  async function resetDefault(template: Row) {
    if (!(await confirmAction({ title: `Kembalikan default “${template.name}”?`, description: "Default yang disimpan workspace ini dihapus. Output baru memakai desain bawaan template; output yang sudah ada tidak berubah.", confirmLabel: "Kembalikan" }))) return;
    await run(template.id, () => call(`/api/templates/${template.id}/default-config`, "DELETE", {}), `Default “${template.name}” kembali ke bawaan.`);
  }
  function move(template: Row, step: -1 | 1) {
    const ids = mine.map((item) => item.id);
    const index = ids.indexOf(template.id);
    const target = index + step;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    return run(template.id, () => call("/api/templates/order", "PUT", { templateIds: ids }), "Urutan template disimpan.");
  }

  // Rename (this workspace's display name).
  let renaming = $state<Row | null>(null);
  let renameOpen = $state(false);
  let renameDraft = $state("");
  let renameError = $state("");
  function openRename(template: Row) { renaming = template; renameDraft = template.displayName || ""; renameError = ""; renameOpen = true; }
  async function saveRename(event: SubmitEvent) {
    event.preventDefault();
    if (!renaming) return;
    const template = renaming;
    renameError = "";
    try {
      await call(`/api/templates/${template.id}`, "PATCH", { displayName: renameDraft });
      renameOpen = false;
      await invalidateAll();
      toast.success(renameDraft.trim() ? "Nama tampilan disimpan." : `Nama kembali ke nama bank “${template.bankName}”.`);
    } catch (error) {
      renameError = error instanceof Error ? error.message : "Nama gagal disimpan.";
    }
  }

  // Template builder designs of this workspace.
  type LayerRow = { id: string; name: string; doc: LayerDoc; updatedAt: string | Date };
  const layerTemplates = $derived((data.layerTemplates || []) as LayerRow[]);
  let deleting = $state<LayerRow | null>(null);
  let deleteOpen = $state(false);
  function askDelete(template: LayerRow) { deleting = template; deleteOpen = true; }
  async function confirmDelete() {
    if (!deleting) return;
    const template = deleting;
    deleteOpen = false;
    await run(template.id, () => call(`/api/layer-templates/${template.id}`, "DELETE", {}), `“${template.name}” dihapus. Konten yang sudah dibuat dengannya tetap utuh.`);
  }

  /**
   * A copy of a design, as it is or on another canvas ("Buat ukuran lain"): a new template of its
   * own, so the original and the content made from it stay as they are.
   */
  function copyLayerTemplate(template: LayerRow, format?: LayerFormat) {
    const name = `${template.name} (${format ?? "salinan"})`.slice(0, 120);
    return run(template.id, () => call("/api/layer-templates", "POST", { name, doc: format ? resizeLayerDoc(template.doc, format) : template.doc }),
      format ? `“${name}” dibuat. Buka untuk merapikan tata letaknya di ukuran baru.` : `“${name}” dibuat.`);
  }

  /**
   * Impor desain: finished pictures (an export from Canva or Figma) become a new template, one page
   * per file with the picture as its locked background, and the builder opens on it.
   */
  let importInput: HTMLInputElement | undefined = $state();
  let importing = $state(false);
  async function importDesign(files: File[]) {
    if (!files.length || importing) return;
    importing = true;
    try {
      const doc = layerDocFromImages(await uploadDesignImages(files.slice(0, MAX_LAYER_PAGES)));
      const { template } = await call("/api/layer-templates", "POST", { name: designNameFromFile(files[0].name), doc });
      toast.success(files.length > MAX_LAYER_PAGES ? `${MAX_LAYER_PAGES} file pertama diimpor. Tambahkan teks dan foto di atasnya.` : "Desain diimpor sebagai latar terkunci. Tambahkan teks dan foto di atasnya.");
      await goto(`/templates/builder/${template.id}`);
    } catch (error) {
      toast.error(error instanceof Error && error.message ? error.message : "Desain belum bisa diimpor. Coba lagi.");
    } finally {
      importing = false;
    }
  }

</script>

<svelte:head><title>Template · Ngomten</title></svelte:head>

<div data-slot="page" class="grid gap-6">
  <PageHeader title="Template" description={`Template yang dipakai ${$page.data.workspace?.name || "workspace ini"}. Creator hanya melihat template di daftar ini, dengan urutan dan nama di sini. Default template disimpan dari editor (menu ⋯ → “Jadikan default template”) dan bisa dikembalikan ke bawaan dari menu ⋯ kartunya di sini.`}>
    {#snippet actions()}
      <Button variant="outline" href="/brand"><Icon name="brand" />Brand &amp; brand kit</Button>
      <Button variant="outline" href="/templates/logo"><Icon name="stamp" />Ukuran logo</Button>
      {#if mine.length}<Button variant="outline" href="/templates/pilih"><Icon name="add-template" />Pilih template</Button>{/if}
    {/snippet}
  </PageHeader>

  <section class="grid gap-3" aria-labelledby="layer-templates-heading">
    <div class="flex flex-wrap items-end justify-between gap-2">
      <div class="grid gap-0.5">
        <h2 id="layer-templates-heading" class="text-base font-semibold">Template buatan</h2>
        <p class="text-muted-foreground text-sm">Desain yang kamu gambar sendiri: kotak, bentuk, teks, foto, dan video yang terisi dari konten. Untuk gambar tunggal, carousel (beberapa halaman), dan Reels (9:16). Desain dari Canva atau Figma bisa diimpor sebagai latar.</p>
      </div>
      <div class="flex flex-wrap gap-2">
        <Button variant="outline" disabled={importing} onclick={() => importInput?.click()} data-testid="import-design"><Icon name={importing ? "loader" : "upload"} class={importing ? "is-spinning" : ""} />{importing ? "Mengimpor…" : "Impor desain"}</Button>
        <Button href="/templates/builder/new"><Icon name="plus" />Buat template</Button>
      </div>
      <input bind:this={importInput} type="file" class="sr-only" tabindex="-1" aria-hidden="true" multiple accept={DESIGN_IMAGE_ACCEPT}
        onchange={(e) => { const files = Array.from(e.currentTarget.files || []); e.currentTarget.value = ""; void importDesign(files); }} />
    </div>
    {#if layerTemplates.length}
      <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {#each layerTemplates as template (template.id)}
          <article class="bg-card flex flex-col overflow-hidden rounded-xl border" aria-label={`Template ${template.name}`}>
            <a href={`/templates/builder/${template.id}`} class="bg-muted grid h-72 place-items-center border-b p-4" aria-label={`Edit ${template.name}`}>
              <NearView class="pointer-events-none h-full max-w-full rounded-lg" style={`aspect-ratio: ${LAYER_FORMATS[template.doc.format].width} / ${LAYER_FORMATS[template.doc.format].height}`}><LayerTemplatePreview doc={template.doc} /></NearView>
            </a>
            <div class="grid flex-1 content-start gap-1 p-4">
              <h3 class="font-semibold">{template.name}</h3>
              <p class="text-muted-foreground text-xs">{["Gambar tunggal", ...(template.doc.pages?.length ? [`Carousel ${template.doc.pages.length + 1} halaman`] : []), ...(template.doc.format === "9:16" ? ["Reels"] : [])].join(" · ")} · {LAYER_FORMATS[template.doc.format].label}</p>
            </div>
            <div class="flex gap-2 border-t p-3">
              <Button variant="outline" class="flex-1" href={`/content/new?mode=template&layer=${template.id}`}><Icon name="plus" />Buat konten</Button>
              <Button variant="outline" href={`/templates/builder/${template.id}`}><Icon name="edit" />Edit</Button>
              <!-- The same row as the built-in cards: the main actions, everything else in the menu. -->
              <DropdownMenu.Root>
                <DropdownMenu.Trigger class={buttonVariants({ variant: "outline", size: "icon" })} aria-label={`Opsi ${template.name}`}><Icon name="more" /></DropdownMenu.Trigger>
                <DropdownMenu.Content align="end" side="top" class="w-60">
                  <DropdownMenu.Item disabled={!!busy} onSelect={() => copyLayerTemplate(template)}><Icon name="copy" />Duplikat</DropdownMenu.Item>
                  <DropdownMenu.Separator />
                  <DropdownMenu.Label>Buat ukuran lain</DropdownMenu.Label>
                  {#each Object.entries(LAYER_FORMATS).filter(([key]) => key !== template.doc.format) as [key, format] (key)}
                    <DropdownMenu.Item disabled={!!busy} onSelect={() => copyLayerTemplate(template, key as LayerFormat)}><Icon name="copy-plus" />{format.label}</DropdownMenu.Item>
                  {/each}
                  <DropdownMenu.Separator />
                  <DropdownMenu.Item variant="destructive" disabled={!!busy} onSelect={() => askDelete(template)}><Icon name="trash" />Hapus</DropdownMenu.Item>
                </DropdownMenu.Content>
              </DropdownMenu.Root>
            </div>
          </article>
        {/each}
      </div>
    {:else}
      <div class="text-muted-foreground rounded-xl border border-dashed p-6 text-sm">Belum ada template buatan. Klik <strong class="text-foreground">Buat template</strong> untuk mulai dari contoh desain, atau <strong class="text-foreground">Impor desain</strong> untuk membawa desain dari Canva atau Figma (ekspor sebagai PNG atau JPG).</div>
    {/if}
  </section>

  <h2 class="text-base font-semibold">Template bawaan</h2>
  <div class="flex flex-wrap items-center gap-2">
    <Segmented label="Filter format template" items={TEMPLATE_FORMATS} bind:value={filter} />
    <span class="text-muted-foreground ml-auto text-sm tabular-nums">{mine.length} template aktif · {addable.length} lagi di bank</span>
  </div>

  {#if visible.length}
    <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {#each visible as template (template.id)}
        {@const design = imageDesignForTemplate(template.id)}
        {@const position = mine.findIndex((item) => item.id === template.id)}
        <article class="bg-card flex flex-col overflow-hidden rounded-xl border" aria-label={`Template ${template.name}`}>
          <!-- Same preview height on every card; the width follows the format (9:16 or 4:5). -->
          <div class="bg-muted pointer-events-none grid h-72 place-items-center border-b p-4">
            <div class="catalog-frame h-full max-w-full overflow-hidden rounded-lg" style:aspect-ratio={`${templateSize(template).w} / ${templateSize(template).h}`}><NearView class="h-full"><TemplatePreview {template} /></NearView></div>
          </div>
          <div class="grid flex-1 content-start gap-1 p-4">
            <h2 class="font-semibold">{template.name}</h2>
            <p class="text-muted-foreground text-xs">{templateFormatLabel(template)} · {templateSize(template).w} × {templateSize(template).h}{#if template.displayName}{" · "}bank: {template.bankName}{/if}</p>
            {#if !template.bankActive}<p class="text-xs text-amber-700 dark:text-amber-400">Dinonaktifkan di bank oleh App Admin; tidak bisa dipilih untuk output baru.</p>{/if}
          </div>
          <!-- One row: the main action, everything else (rename, order, remove) in the menu. -->
          <div class="flex gap-2 border-t p-3">
            {#if isReelsCoverTemplate(template.id)}
              <p class="text-muted-foreground flex-1 self-center text-xs">Dipakai di editor Reels: Cover → Desain.</p>
            {:else}
              <Button variant="outline" class="flex-1" href={design && easyImageTemplate(template.id) ? `/content/new?mode=template&template=${template.id}` : "/content/new"}><Icon name="plus" />Buat konten</Button>
            {/if}
            <DropdownMenu.Root>
              <DropdownMenu.Trigger class={buttonVariants({ variant: "outline", size: "icon" })} aria-label={`Opsi ${template.name}`}><Icon name="more" /></DropdownMenu.Trigger>
              <DropdownMenu.Content align="end" side="top" class="w-56">
                <DropdownMenu.Item onSelect={() => openRename(template)}><Icon name="edit" />Ganti nama</DropdownMenu.Item>
                <DropdownMenu.Item disabled={position <= 0 || !!busy} onSelect={() => move(template, -1)}><Icon name="arrow-up" />Pindah ke atas</DropdownMenu.Item>
                <DropdownMenu.Item disabled={position >= mine.length - 1 || !!busy} onSelect={() => move(template, 1)}><Icon name="arrow-down" />Pindah ke bawah</DropdownMenu.Item>
                {#if template.hasSavedDefault}<DropdownMenu.Item disabled={!!busy} onSelect={() => resetDefault(template)}><Icon name="undo" />Kembalikan default bawaan</DropdownMenu.Item>{/if}
                <DropdownMenu.Separator />
                <DropdownMenu.Item variant="destructive" disabled={!!busy} onSelect={() => remove(template)}><Icon name="trash" />Hapus dari workspace</DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Root>
          </div>
        </article>
      {/each}
    </div>
  {:else}
    <Empty.Root class="border">
      <Empty.Header>
        <Empty.Media variant="icon"><Icon name="templates" /></Empty.Media>
        <Empty.Title>{mine.length ? "Tidak ada template untuk format ini" : "Belum ada template di workspace ini"}</Empty.Title>
        <Empty.Description>Pilih dulu template dari bank. Creator hanya bisa memakai template yang ada di sini.</Empty.Description>
      </Empty.Header>
      <Empty.Content><Button variant="outline" href="/templates/pilih"><Icon name="add-template" />Pilih template</Button></Empty.Content>
    </Empty.Root>
  {/if}
</div>

<Dialog.Root bind:open={renameOpen}>
  <Dialog.Content>
    <form class="grid gap-4" onsubmit={saveRename}>
      <Dialog.Header><Dialog.Title>Nama template di workspace ini</Dialog.Title></Dialog.Header>
      <div class="grid gap-2">
        <Label for="template-display-name">Nama tampilan</Label>
        <Input id="template-display-name" maxlength={120} placeholder={renaming?.bankName} bind:value={renameDraft} />
        <p class="text-muted-foreground text-xs">Kosongkan untuk memakai nama di bank: “{renaming?.bankName}”.</p>
        {#if renameError}<p class="text-destructive text-xs" role="alert">{renameError}</p>{/if}
      </div>
      <Dialog.Footer>
        <Button type="button" variant="outline" onclick={() => (renameOpen = false)}>Batal</Button>
        <Button type="submit">Simpan nama</Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>

<style>
  .catalog-frame :global(.template-preview-placeholder) { height: 100%; max-height: none; border: 1px dashed var(--border); border-radius: .5rem; }
</style>

<Dialog.Root bind:open={deleteOpen}>
  <Dialog.Content class="sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title>Hapus “{deleting?.name}”?</Dialog.Title>
      <Dialog.Description>Template hilang dari daftar dan tidak bisa dipakai untuk konten baru. Konten yang sudah dibuat dengannya tetap bisa diedit dan dirender.</Dialog.Description>
    </Dialog.Header>
    <Dialog.Footer>
      <Button variant="outline" onclick={() => (deleteOpen = false)}>Batal</Button>
      <Button variant="destructive" onclick={confirmDelete}>Hapus template</Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
