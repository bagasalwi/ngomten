<script lang="ts">
  /**
   * Template: the designs this workspace makes content with, its own and the bank's. One card per
   * design: a design drawn as Post and as Reels has a tag for each. A card opens the design; what
   * else can be done with it is in its "⋯". On a phone the cards are small, three across, and an own
   * design opens large as the bank's do: the builder is made for a computer.
   */
  import { goto, invalidateAll } from "$app/navigation";
  import { page } from "$app/stores";
  import { toast } from "svelte-sonner";
  import { confirmAction } from "$lib/confirm.svelte";
  import { DESIGN_IMAGE_ACCEPT, MAX_LAYER_PAGES, easyImageTemplate, imageDesignForTemplate, isReelsCoverTemplate, layerDocFromImages, resizeLayerDoc, type LayerFormat } from "@ngomten/template-engine";
  import { designNameFromFile, uploadDesignImages } from "$lib/design-images";
  import { DESIGN_FORMATS, groupDesigns, templateTag, versionName, type DesignCard, type DesignRow } from "$lib/template-cards";
  import { IsMobile } from "$lib/hooks/is-mobile.svelte.js";
  import { TEMPLATE_FORMATS, templateFormat, templateSize } from "$lib/template-catalog";
  import EmptyState from "$lib/components/EmptyState.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import SearchField from "$lib/components/SearchField.svelte";
  import Segmented from "$lib/components/Segmented.svelte";
  import TemplateShot from "$lib/components/TemplateShot.svelte";
  import { Badge, badgeVariants } from "$lib/components/ui/badge/index.js";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import * as DropdownMenu from "$lib/components/ui/dropdown-menu/index.js";
  import * as NativeSelect from "$lib/components/ui/native-select/index.js";
  import { Button, buttonVariants } from "$lib/components/ui/button/index.js";
  import { Checkbox } from "$lib/components/ui/checkbox/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";

  let { data } = $props();

  type Row = { id: string; name: string; bankName: string; displayName: string | null; type: string; isActive: boolean; bankActive: boolean; isEnabled: boolean; sort: number; defaultConfig: Record<string, any>; hasSavedDefault: boolean };
  // The bank's templates this workspace uses, in its own order, and the designs drawn here.
  const mine = $derived(((data.templates || []) as Row[]).filter((template) => template.isEnabled));
  const designs = $derived(groupDesigns((data.layerTemplates || []) as DesignRow[]));

  let search = $state("");
  let tab = $state<"all" | "own" | "bank">("all");
  let format = $state("all");
  const term = $derived(search.trim().toLowerCase());
  const matches = (text: string) => !term || text.toLowerCase().includes(term);
  const shownDesigns = $derived(designs.filter((design) => matches(`${design.name} ${design.versions.map((version) => version.tag).join(" ")}`)
    && (format === "all" || design.versions.some((version) => (version.format === "9:16") === (format === "video")))));
  const shownBank = $derived(mine.filter((template) => matches(`${template.name} ${template.bankName} ${templateTag(template)}`) && (format === "all" || templateFormat(template) === format)));
  const tabs = $derived([{ value: "all" as const, label: "Semua", count: designs.length + mine.length }, { value: "own" as const, label: "Buatan", count: designs.length }, { value: "bank" as const, label: "Bawaan", count: mine.length }]);
  const nothing = $derived((tab === "bank" || !shownDesigns.length) && (tab === "own" || !shownBank.length));
  const filtered = $derived(Boolean(term) || format !== "all");
  function showAll() { search = ""; format = "all"; tab = "all"; }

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
      // Part of it may have gone through (one of two sizes): show what there is now.
      await invalidateAll();
    } finally {
      busy = "";
    }
  }

  const add = (template: Row) => run(template.id, () => call(`/api/templates/${template.id}/enabled`, "PATCH", { isEnabled: true }), `“${template.name}” ditambahkan ke workspace.`);
  const remove = (template: Row) => run(template.id, () => call(`/api/templates/${template.id}/enabled`, "PATCH", { isEnabled: false }), `“${template.name}” dihapus dari workspace. Desain yang sudah dibuat tetap bisa diedit dan dirender.`, () => void add(template));
  // The workspace's saved default for a template is emptied (the template's built-in design is
  // what remains). It replaces a saved design, so it asks first.
  async function resetDefault(template: Row) {
    if (!(await confirmAction({ title: `Kembalikan default “${template.name}”?`, description: "Default yang disimpan workspace ini dihapus. Konten baru memakai desain bawaan template; konten yang sudah ada tidak berubah.", confirmLabel: "Kembalikan" }))) return;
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

  // A bank template opens large, with what it is for; on a phone an own design too, one size at a time.
  const phone = new IsMobile();
  let shown = $state<Row | null>(null);
  let shownDesign = $state<DesignCard | null>(null);
  let shownFormat = $state<LayerFormat>("4:5");
  const shownVersion = $derived(shownDesign?.versions.find((version) => version.format === shownFormat) ?? shownDesign?.versions[0]);
  let showOpen = $state(false);
  const openBank = (template: Row) => { shown = template; shownDesign = null; showOpen = true; };
  function openDesign(event: MouseEvent, design: DesignCard) {
    if (!phone.current) return;
    event.preventDefault();
    shown = null;
    shownDesign = design;
    shownFormat = design.versions[0].format;
    showOpen = true;
  }
  /** Under the name on a phone, where the tags do not fit: "Post, Reels", or the one size in full. */
  const sizes = (design: DesignCard) => (design.versions.length > 1 ? design.versions.map((version) => version.tag.split(" ")[0]) : [design.versions[0].tag]).join(", ");

  // The same small tile for own designs and the bank's (phones); from 768px an ordinary card.
  // A phone shows twelve at once, so fewer wait below: each preview is a document of its own.
  const margin = $derived(phone.current ? "120px 0px" : undefined);
  const tile = { shot: "max-md:h-28 max-md:p-1.5", body: "flex flex-1 flex-col gap-2 p-3 max-md:gap-0.5 max-md:p-2", name: "min-w-0 flex-1 text-sm leading-snug font-medium max-md:text-xs max-md:leading-snug", sizes: "text-muted-foreground mt-auto truncate pe-6 text-xs md:hidden" };
  const more = buttonVariants({ variant: "ghost", size: "icon-sm", class: "text-muted-foreground relative z-1 -my-1.5 -me-1.5 max-md:absolute max-md:end-0.5 max-md:bottom-0.5 max-md:m-0 max-md:size-7 max-md:after:absolute max-md:after:-inset-2" });
  const makeHref = (template: Row) => (imageDesignForTemplate(template.id) && easyImageTemplate(template.id) ? `/content/new?mode=template&template=${template.id}` : "/content/new");

  // --- Designs drawn in the builder ---
  let deleting = $state<DesignCard | null>(null);
  let deleteOpen = $state(false);
  let deleteIds = $state<string[]>([]);
  function askDelete(design: DesignCard) { deleting = design; deleteIds = design.versions.map((version) => version.id); deleteOpen = true; }
  async function confirmDelete() {
    if (!deleting || !deleteIds.length) return;
    const design = deleting, ids = [...deleteIds], gone = design.versions.filter((version) => ids.includes(version.id));
    deleteOpen = false;
    await run(design.key, () => Promise.all(ids.map((id) => call(`/api/layer-templates/${id}`, "DELETE", {}))),
      `“${design.name}”${gone.length < design.versions.length ? ` ${gone.map((version) => version.tag).join(", ")}` : ""} dihapus. Konten yang sudah dibuat dengannya tetap utuh.`);
  }

  /** A copy of the design, every size of it. The original and its content stay as they are. */
  function duplicate(design: DesignCard) {
    const name = `${design.name} salinan`;
    return run(design.key, () => Promise.all(design.versions.map((version) => call("/api/layer-templates", "POST", { name: design.versions.length > 1 ? versionName(name, version.format) : name.slice(0, 120), doc: version.doc }))), `“${name}” dibuat.`);
  }
  /** The same design on another canvas: a version of its own on this card. */
  function addSize(design: DesignCard, format: LayerFormat) {
    const name = versionName(design.name, format);
    return run(design.key, () => call("/api/layer-templates", "POST", { name, doc: resizeLayerDoc(design.versions[0].doc, format) }), `“${name}” dibuat. Buka untuk merapikan tata letaknya di ukuran baru.`);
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

<div data-slot="page">
  <PageHeader title="Template" listFirst description={`Desain yang bisa dipakai saat membuat konten di ${$page.data.workspace?.name || "workspace ini"}.`}>
    {#snippet actions()}
      <Button variant="outline" href="/templates/pilih" class="max-md:hidden">Pilih dari bank</Button>
      <Button href="/templates/builder/new"><Icon name="plus" />Buat template</Button>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger class={buttonVariants({ variant: "outline", size: "icon" })} aria-label="Opsi halaman Template"><Icon name={importing ? "loader" : "more"} class={importing ? "is-spinning" : ""} /></DropdownMenu.Trigger>
        <DropdownMenu.Content align="end" class="w-60">
          <DropdownMenu.Item class="md:hidden">{#snippet child({ props })}<a {...props} href="/templates/pilih"><Icon name="add-template" />Pilih dari bank</a>{/snippet}</DropdownMenu.Item>
          <DropdownMenu.Item disabled={importing} onSelect={() => importInput?.click()} data-testid="import-design"><Icon name="upload" />Impor dari Canva atau Figma</DropdownMenu.Item>
          <DropdownMenu.Item>{#snippet child({ props })}<a {...props} href="/templates/logo"><Icon name="stamp" />Ukuran logo</a>{/snippet}</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Root>
      <input bind:this={importInput} type="file" class="sr-only" tabindex="-1" aria-hidden="true" multiple accept={DESIGN_IMAGE_ACCEPT}
        onchange={(e) => { const files = Array.from(e.currentTarget.files || []); e.currentTarget.value = ""; void importDesign(files); }} />
    {/snippet}
  </PageHeader>

  <section class="@container/alat" aria-label="Cari dan saring template">
    <div class="flex flex-wrap items-center gap-2">
      <SearchField id="template-search" label="Cari template" placeholder="Cari nama…" bind:value={search} onsearch={() => {}} slash class="flex-1 basis-40 @2xl/alat:max-w-80" />
      <Segmented label="Jenis template" items={tabs} bind:value={tab} fill="phone" class="order-last basis-full @2xl/alat:order-none @2xl/alat:basis-auto" />
      <NativeSelect.Root aria-label="Format template" bind:value={format} class="w-40 @2xl/alat:ms-auto">
        {#each TEMPLATE_FORMATS as item (item.value)}<NativeSelect.Option value={item.value}>{item.value === "all" ? "Semua format" : item.label}</NativeSelect.Option>{/each}
      </NativeSelect.Root>
    </div>
  </section>

  {#if nothing}
    <EmptyState card icon="templates" text={filtered ? "Tidak ada template yang cocok." : tab === "own" ? "Belum ada template buatan." : tab === "bank" ? "Belum ada template bawaan yang dipilih dari bank." : "Belum ada template di workspace ini."}>
      {#if filtered}<Button variant="outline" onclick={showAll}>Tampilkan semua</Button>
      {:else if tab === "own"}<Button variant="outline" href="/templates/builder/new"><Icon name="plus" />Buat template</Button>
      {:else}<Button variant="outline" href="/templates/pilih"><Icon name="add-template" />Pilih dari bank</Button>{/if}
    </EmptyState>
  {:else}
    <div class="grid grid-cols-3 gap-2 md:gap-3 lg:grid-cols-4 xl:grid-cols-5" data-testid="template-cards">
      {#if tab !== "bank"}
        {#each shownDesigns as design (design.key)}
          {@const first = design.versions[0]}
          <article class="box-flush focus-within:border-foreground/30 hover:border-foreground/30 relative flex flex-col transition-colors" aria-label={design.name}>
            <TemplateShot doc={first.doc} class={tile.shot} {margin} />
            <div class={tile.body}>
              <div class="flex items-start gap-1">
                <!-- The whole card is the link; its tags and "⋯" lie above it. -->
                <h2 class={tile.name}><a href={`/templates/builder/${first.id}`} onclick={(event) => openDesign(event, design)} class="text-foreground no-underline outline-none after:absolute max-md:line-clamp-2 after:inset-0 after:rounded-xl focus-visible:after:ring-3 focus-visible:after:ring-ring/50">{design.name}</a></h2>
                <DropdownMenu.Root>
                  <DropdownMenu.Trigger class={more} aria-label={`Opsi ${design.name}`} disabled={busy === design.key}><Icon name={busy === design.key ? "loader" : "more"} class={busy === design.key ? "is-spinning" : ""} /></DropdownMenu.Trigger>
                  <DropdownMenu.Content align="end" class="w-60">
                    <DropdownMenu.Item>{#snippet child({ props })}<a {...props} href={`/content/new?mode=template&layer=${first.id}`}><Icon name="plus" />Buat konten</a>{/snippet}</DropdownMenu.Item>
                    {#each design.versions as version (version.id)}
                      <DropdownMenu.Item>{#snippet child({ props })}<a {...props} href={`/templates/builder/${version.id}`}><Icon name="edit" />Edit {design.versions.length > 1 ? version.tag : "desain"}</a>{/snippet}</DropdownMenu.Item>
                    {/each}
                    <DropdownMenu.Item disabled={!!busy} onSelect={() => duplicate(design)}><Icon name="copy" />Duplikat</DropdownMenu.Item>
                    {#each DESIGN_FORMATS.filter((item) => !design.versions.some((version) => version.format === item.format)) as item (item.format)}
                      <DropdownMenu.Item disabled={!!busy} onSelect={() => addSize(design, item.format)}><Icon name="copy-plus" />Buat versi {item.tag}</DropdownMenu.Item>
                    {/each}
                    <DropdownMenu.Separator />
                    <DropdownMenu.Item variant="destructive" disabled={!!busy} onSelect={() => askDelete(design)}><Icon name="trash" />Hapus</DropdownMenu.Item>
                  </DropdownMenu.Content>
                </DropdownMenu.Root>
              </div>
              <p class={tile.sizes}>{sizes(design)}</p>
              <div class="mt-auto flex flex-wrap gap-1 max-md:hidden">
                {#each design.versions as version (version.id)}
                  <a href={`/templates/builder/${version.id}`} class={badgeVariants({ variant: "outline", class: "relative z-1 font-normal no-underline" })} aria-label={`Edit ${design.name}, ${version.tag}`}>{version.tag}</a>
                {/each}
                {#if (first.doc.pages?.length ?? 0) > 0}<Badge variant="outline" class="font-normal">{(first.doc.pages?.length ?? 0) + 1} halaman</Badge>{/if}
              </div>
            </div>
          </article>
        {/each}
      {/if}
      {#if tab !== "own"}
        {#each shownBank as template (template.id)}
          {@const position = mine.findIndex((item) => item.id === template.id)}
          <article class="box-flush focus-within:border-foreground/30 hover:border-foreground/30 relative flex flex-col transition-colors" aria-label={template.name}>
            <TemplateShot {template} dim={!template.bankActive} class={tile.shot} {margin} />
            <div class={tile.body}>
              <div class="flex items-start gap-1">
                <h2 class={tile.name}><button type="button" onclick={() => openBank(template)} class="text-start outline-none after:absolute max-md:line-clamp-2 after:inset-0 after:rounded-xl focus-visible:after:ring-3 focus-visible:after:ring-ring/50">{template.name}</button></h2>
                <DropdownMenu.Root>
                  <DropdownMenu.Trigger class={more} aria-label={`Opsi ${template.name}`} disabled={busy === template.id}><Icon name={busy === template.id ? "loader" : "more"} class={busy === template.id ? "is-spinning" : ""} /></DropdownMenu.Trigger>
                  <DropdownMenu.Content align="end" class="w-60">
                    {#if !isReelsCoverTemplate(template.id)}<DropdownMenu.Item>{#snippet child({ props })}<a {...props} href={makeHref(template)}><Icon name="plus" />Buat konten</a>{/snippet}</DropdownMenu.Item>{/if}
                    <DropdownMenu.Item onSelect={() => openRename(template)}><Icon name="edit" />Ganti nama</DropdownMenu.Item>
                    <DropdownMenu.Item disabled={position <= 0 || !!busy} onSelect={() => move(template, -1)}><Icon name="arrow-up" />Pindah ke depan</DropdownMenu.Item>
                    <DropdownMenu.Item disabled={position >= mine.length - 1 || !!busy} onSelect={() => move(template, 1)}><Icon name="arrow-down" />Pindah ke belakang</DropdownMenu.Item>
                    {#if template.hasSavedDefault}<DropdownMenu.Item disabled={!!busy} onSelect={() => resetDefault(template)}><Icon name="undo" />Kembalikan default bawaan</DropdownMenu.Item>{/if}
                    <DropdownMenu.Separator />
                    <DropdownMenu.Item variant="destructive" disabled={!!busy} onSelect={() => remove(template)}><Icon name="trash" />Hapus dari workspace</DropdownMenu.Item>
                  </DropdownMenu.Content>
                </DropdownMenu.Root>
              </div>
              <p class={tile.sizes}>{templateTag(template).replace("Cover Reels", "Cover")}</p>
              <div class="mt-auto flex flex-wrap gap-1 max-md:hidden"><Badge variant="outline" class="font-normal">{templateTag(template)}</Badge></div>
              {#if !template.bankActive}<p class="text-xs text-amber-700 dark:text-amber-400">Dimatikan App Admin, tidak bisa dipilih untuk konten baru.</p>{/if}
            </div>
          </article>
        {/each}
      {/if}
    </div>
  {/if}
</div>

<Dialog.Root bind:open={showOpen}>
  <Dialog.Content class="sm:max-w-md" data-testid="template-detail">
    {#if shownDesign && shownVersion}
      <Dialog.Header>
        <Dialog.Title>{shownDesign.name}</Dialog.Title>
        <Dialog.Description>{shownVersion.tag}{(shownVersion.doc.pages?.length ?? 0) > 0 ? ` · ${(shownVersion.doc.pages?.length ?? 0) + 1} halaman` : ""}</Dialog.Description>
      </Dialog.Header>
      {#if shownDesign.versions.length > 1}<Segmented label="Ukuran desain" items={shownDesign.versions.map((version) => ({ value: version.format, label: version.tag }))} bind:value={shownFormat} fill />{/if}
      {#key shownVersion.id}<div class="box-flush"><TemplateShot large doc={shownVersion.doc} class="h-[46dvh] border-b-0 md:h-[46dvh]" /></div>{/key}
      <Dialog.Footer>
        <Button variant="outline" href={`/templates/builder/${shownVersion.id}`}><Icon name="edit" />Edit</Button>
        <Button href={`/content/new?mode=template&layer=${shownVersion.id}`}><Icon name="plus" />Buat konten</Button>
      </Dialog.Footer>
    {:else if shown}
      <Dialog.Header>
        <Dialog.Title>{shown.name}</Dialog.Title>
        <Dialog.Description>{templateTag(shown)} · {templateSize(shown).w} × {templateSize(shown).h}{shown.displayName ? ` · nama di bank: ${shown.bankName}` : ""}</Dialog.Description>
      </Dialog.Header>
      <div class="box-flush"><TemplateShot large template={shown} class="h-[52dvh] border-b-0 md:h-[52dvh]" /></div>
      {#if isReelsCoverTemplate(shown.id)}<p class="text-muted-foreground text-sm">Dipakai di editor Reels, di Cover → Desain.</p>{/if}
      <Dialog.Footer>
        <Button variant="ghost" onclick={() => (showOpen = false)}>Tutup</Button>
        {#if !isReelsCoverTemplate(shown.id) && shown.bankActive}<Button href={makeHref(shown)}><Icon name="plus" />Buat konten</Button>{/if}
      </Dialog.Footer>
    {/if}
  </Dialog.Content>
</Dialog.Root>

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
        <Button type="button" variant="ghost" onclick={() => (renameOpen = false)}>Batal</Button>
        <Button type="submit">Simpan nama</Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>

<Dialog.Root bind:open={deleteOpen}>
  <Dialog.Content class="sm:max-w-md" data-testid="design-delete">
    <Dialog.Header>
      <Dialog.Title>Hapus “{deleting?.name}”?</Dialog.Title>
      <Dialog.Description>Tidak bisa dipakai lagi untuk konten baru. Konten yang sudah dibuat dengannya tetap bisa diedit dan dirender.</Dialog.Description>
    </Dialog.Header>
    {#if deleting && deleting.versions.length > 1}
      <fieldset class="grid gap-2">
        <legend class="mb-2 text-sm font-medium">Yang dihapus</legend>
        {#each deleting.versions as version (version.id)}
          <label class="flex min-h-9 items-center gap-2 text-sm"><Checkbox checked={deleteIds.includes(version.id)} onCheckedChange={(on) => (deleteIds = on === true ? [...deleteIds, version.id] : deleteIds.filter((id) => id !== version.id))} />{version.tag}</label>
        {/each}
      </fieldset>
    {/if}
    <Dialog.Footer>
      <Button variant="ghost" onclick={() => (deleteOpen = false)}>Batal</Button>
      <Button variant="destructive" onclick={confirmDelete} disabled={!deleteIds.length}>Hapus template</Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
