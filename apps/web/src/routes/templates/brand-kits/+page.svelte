<script lang="ts">
  import { page } from "$app/stores";
  import { untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import * as Empty from "$lib/components/ui/empty/index.js";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import * as NativeSelect from "$lib/components/ui/native-select/index.js";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import { Button, buttonVariants } from "$lib/components/ui/button/index.js";
  import { Checkbox } from "$lib/components/ui/checkbox/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { confirmAction } from "$lib/confirm.svelte";
  import HexColorControl from "$lib/components/HexColorControl.svelte";
  import BrandKitSwatches from "$lib/components/BrandKitSwatches.svelte";
  import EditorialPreview from "$lib/components/EditorialPreview.svelte";
  import ScaledPreview from "$lib/components/ScaledPreview.svelte";
  import { FOOTER_LABELS, LOGO_LABELS, uploadBrandingImage } from "$lib/brand-kits";
  import {
    BRAND_KIT_LIMITS, EDITORIAL_FONT_OPTIONS, EDITORIAL_FOOTER_TYPES, DEFAULT_BRAND_KIT, BRAND_KIT_LOGO_VARIANTS,
    applyBrandKit, brandEditorialInput, getBuiltInTemplateDefaults, validateBrandKit, validateBrandKitName,
    type BrandKit, type BrandKitRecord, type WorkspaceBrand,
  } from "@mokusocial/template-engine";

  let { data }: { data: { kits: BrandKitRecord[]; loadError?: string; brandKit?: BrandKit; brand?: WorkspaceBrand } } = $props();
  const workspaceName = $derived($page.data?.workspace?.name || "Brand workspace");

  let kits = $state<BrandKitRecord[]>(untrack(() => data.kits || []));
  const canEdit = $derived($page.data?.workspaceRole === "admin");

  // --- Create / edit dialog ---
  let editorOpen = $state(false);
  let editingId = $state("");
  let name = $state("");
  let isDefault = $state(false);
  let kit = $state<BrandKit>(structuredClone(DEFAULT_BRAND_KIT));
  let formError = $state("");
  let saving = $state(false);
  let uploading = $state<"" | "logo" | "footer">("");

  const colorFields: { key: "accent" | "ink" | "background" | "mutedText" | "categoryBackground" | "categoryText"; label: string }[] = [
    { key: "background", label: "Latar" },
    { key: "ink", label: "Judul" },
    { key: "accent", label: "Aksen (penekanan)" },
    { key: "mutedText", label: "Teks pendukung" },
    { key: "categoryBackground", label: "Latar kategori" },
    { key: "categoryText", label: "Teks kategori" },
  ];
  const alignLabels: Record<string, string> = { left: "Kiri", center: "Tengah", right: "Kanan" };

  function openEditor(record?: BrandKitRecord, preset?: BrandKit, presetName = "") {
    editingId = record?.id || "";
    name = record?.name || presetName;
    isDefault = record?.isDefault ?? !kits.length;
    kit = structuredClone($state.snapshot(record?.config || preset || DEFAULT_BRAND_KIT));
    formError = "";
    editorOpen = true;
  }

  // Classic White carousel defaults dressed in the draft kit: the same pipeline the editors use.
  const SAMPLE_IMAGE = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="720"><defs><linearGradient id="g" x2="1" y2="1"><stop offset="0" stop-color="#3D5C65"/><stop offset="1" stop-color="#BD9B74"/></linearGradient></defs><rect width="1080" height="720" fill="url(#g)"/><circle cx="760" cy="300" r="170" fill="#E9D8B4" opacity=".75"/></svg>');
  const previewBase = (getBuiltInTemplateDefaults("mokultur-white-images").editorialStyle as Record<string, any>) || {};
  const previewInput = $derived({
    design: "classic" as const,
    headline: "Cerita **di balik** layar",
    category: data.brand?.category || "Kategori",
    summary: "Ruang untuk perspektif, detail, dan cerita pilihan Anda.",
    source: "© Pemilik karya",
    imageUrl: SAMPLE_IMAGE,
    style: applyBrandKit("editorial", previewBase, kit, { design: "classic" }),
    ...brandEditorialInput(data.brand),
  });

  function setOptionalNumber(target: "logo" | "footer", value: string) {
    const parsed = value === "" ? undefined : Number(value);
    kit = { ...kit, [target]: { ...kit[target], scale: parsed } };
  }

  async function upload(event: Event, target: "logo" | "footer") {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    uploading = target;
    formError = "";
    try {
      const url = await uploadBrandingImage(file, target);
      kit = target === "logo" ? { ...kit, logo: { ...kit.logo, variant: "custom", customUrl: url } } : { ...kit, footer: { ...kit.footer, type: "custom", customUrl: url } };
    } catch (error) {
      formError = error instanceof Error ? error.message : "Gagal mengunggah gambar.";
    } finally {
      uploading = "";
      input.value = "";
    }
  }

  function clean(value: BrandKit): BrandKit {
    const logo = { ...value.logo };
    const footer = { ...value.footer };
    for (const key of Object.keys(logo) as (keyof typeof logo)[]) if (logo[key] === undefined || logo[key] === "") delete logo[key];
    for (const key of Object.keys(footer) as (keyof typeof footer)[]) if (footer[key] === undefined || footer[key] === "") delete footer[key];
    return { ...value, logo, footer };
  }

  async function request(url: string, method: string, body?: unknown) {
    const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "Permintaan gagal. Coba lagi.");
    return payload;
  }

  function replaceKit(saved: BrandKitRecord) {
    const others = kits.filter((item) => item.id !== saved.id).map((item) => saved.isDefault ? { ...item, isDefault: false } : item);
    kits = [saved, ...others].sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name));
  }

  async function save(event: SubmitEvent) {
    event.preventDefault();
    const config = clean($state.snapshot(kit));
    formError = validateBrandKitName(name) || validateBrandKit(config) || "";
    if (formError) return;
    saving = true;
    try {
      const payload = editingId
        ? await request(`/api/brand-kits/${editingId}`, "PATCH", { name, config, isDefault })
        : await request("/api/brand-kits", "POST", { name, config, isDefault });
      replaceKit(payload.kit);
      toast.success(editingId ? `Brand kit “${payload.kit.name}” diperbarui.` : `Brand kit “${payload.kit.name}” dibuat.`);
      editorOpen = false;
    } catch (error) {
      formError = error instanceof Error ? error.message : "Brand kit gagal disimpan.";
    } finally {
      saving = false;
    }
  }

  async function makeDefault(record: BrandKitRecord) {
    try {
      const payload = await request(`/api/brand-kits/${record.id}`, "PATCH", { isDefault: true });
      replaceKit(payload.kit);
      toast.success(`“${record.name}” sekarang brand kit default.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Gagal menjadikan default.");
    }
  }

  // --- Delete confirmation ---
  async function deleteKit(record: BrandKitRecord) {
    const confirmed = await confirmAction({ title: "Hapus brand kit?", description: `“${record.name}” akan dihapus permanen. Output yang sudah memakai brand kit ini tidak berubah.`, confirmLabel: "Hapus", destructive: true });
    if (!confirmed) return;
    try {
      await request(`/api/brand-kits/${record.id}`, "DELETE");
      kits = kits.filter((item) => item.id !== record.id);
      toast.success(`Brand kit “${record.name}” dihapus.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Brand kit gagal dihapus.");
    }
  }
  const legend = "mb-1 text-sm font-semibold";
  const field = "grid min-w-0 gap-2";
</script>

<svelte:head><title>Brand kit · Mokusocial</title></svelte:head>

{#snippet uploadField(target: "logo" | "footer", url: string | undefined, labelNew: string, labelReplace: string, alt: string)}
  <div class="flex items-center gap-3">
    {#if url}<img src={url} alt={alt} class="bg-muted max-h-11 max-w-32 rounded-md border border-dashed object-contain p-1" />{/if}
    <label class={buttonVariants({ variant: "outline" })}>
      <Icon name="upload" />{uploading === target ? "Mengunggah…" : url ? labelReplace : labelNew}
      <input class="sr-only" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" disabled={!!uploading} onchange={(event) => upload(event, target)} />
    </label>
  </div>
{/snippet}

<div data-slot="page" class="grid gap-6">
  <div class="grid gap-1">
    <a class="text-muted-foreground hover:text-foreground inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-medium no-underline" href="/templates"><Icon name="arrow-left" size={15} />Template</a>
    <PageHeader title="Brand kit">
      {#snippet description()}Simpan warna, font, logo, footer, dan gaya kategori, lalu terapkan ke output mana pun dari menu editor. Brand kit <strong class="text-foreground font-medium">default</strong> otomatis dipakai untuk output baru.{/snippet}
      {#snippet actions()}
        {#if canEdit}
          <Button variant="outline" onclick={() => openEditor(undefined, data.brandKit || DEFAULT_BRAND_KIT, workspaceName)}><Icon name="sparkles" />Buat dari brand workspace</Button>
          <Button onclick={() => openEditor(undefined, undefined, "")}><Icon name="plus" />Brand kit baru</Button>
        {/if}
      {/snippet}
    </PageHeader>
  </div>

  {#if data.loadError}<Alert.Root variant="destructive"><Icon name="x-circle" /><Alert.Description>{data.loadError}</Alert.Description></Alert.Root>{/if}
  {#if !canEdit}<p class="text-muted-foreground text-sm">Hanya admin yang dapat membuat atau mengubah brand kit. Semua editor dapat menerapkannya dari menu editor.</p>{/if}

  {#if kits.length}
    <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {#each kits as record (record.id)}
        <article class="bg-card flex flex-col rounded-xl border" aria-label={`Brand kit ${record.name}`}>
          <div class="grid flex-1 content-start gap-4 p-5">
            <div class="flex items-center gap-2">
              <h2 class="truncate font-semibold">{record.name}</h2>
              {#if record.isDefault}<Badge variant="secondary">Default</Badge>{/if}
            </div>
            <BrandKitSwatches kit={record.config} />
            <p class="text-muted-foreground text-xs">Logo {LOGO_LABELS[record.config.logo.variant]} · Footer {FOOTER_LABELS[record.config.footer.type]}{record.config.footer.type === "text" && record.config.footer.text ? ` “${record.config.footer.text}”` : ""}</p>
          </div>
          {#if canEdit}
            <div class="flex items-center gap-2 border-t p-3">
              <Button variant="outline" onclick={() => openEditor(record)}><Icon name="edit" />Ubah</Button>
              {#if !record.isDefault}<Button variant="ghost" onclick={() => makeDefault(record)}>Jadikan default</Button>{/if}
              <Button variant="ghost" size="icon" class="text-muted-foreground hover:bg-destructive/10 hover:text-destructive ml-auto" aria-label={`Hapus brand kit ${record.name}`} onclick={() => deleteKit(record)}><Icon name="trash" /></Button>
            </div>
          {/if}
        </article>
      {/each}
    </div>
  {:else if !data.loadError}
    <Empty.Root class="border">
      <Empty.Header>
        <Empty.Media variant="icon"><Icon name="palette" /></Empty.Media>
        <Empty.Title>Belum ada brand kit</Empty.Title>
        <Empty.Description>Mulai dari warna brand workspace dan gaya template yang sudah dipakai, lalu sesuaikan untuk rubrik atau kampanye lain.</Empty.Description>
      </Empty.Header>
      {#if canEdit}<Empty.Content><Button variant="outline" onclick={() => openEditor(undefined, data.brandKit || DEFAULT_BRAND_KIT, workspaceName)}><Icon name="sparkles" />Buat dari brand workspace</Button></Empty.Content>{/if}
    </Empty.Root>
  {/if}
</div>

<Dialog.Root bind:open={editorOpen}>
  <!-- Header and footer stay put; only the fields scroll. -->
  <Dialog.Content class="flex max-h-[92vh] flex-col gap-0 p-0 sm:max-w-4xl">
    {#if editorOpen}
      <form class="flex min-h-0 flex-col" onsubmit={save} novalidate>
        <Dialog.Header class="border-b p-6 pb-4"><Dialog.Title>{editingId ? "Ubah brand kit" : "Brand kit baru"}</Dialog.Title></Dialog.Header>
        <div class="brand-kit-form grid min-h-0 items-start gap-5 overflow-y-auto p-6 md:grid-cols-[minmax(0,1fr)_15.5rem]">
          <div class="grid min-w-0 gap-6">
            <div class={field}>
              <Label for="brand-kit-name">Nama</Label>
              <Input id="brand-kit-name" bind:value={name} maxlength={BRAND_KIT_LIMITS.nameMax} placeholder="Contoh: Rubrik musik" required />
            </div>

            <fieldset class="m-0 grid min-w-0 gap-3 border-0 p-0">
              <legend class={legend}>Warna</legend>
              <div class="grid gap-3 sm:grid-cols-2">
                {#each colorFields as color (color.key)}
                  <HexColorControl label={color.label} value={kit[color.key]} on:change={(event) => (kit = { ...kit, [color.key]: event.detail })} />
                {/each}
              </div>
              <div class={field}>
                <div class="flex items-center justify-between"><Label for="brand-kit-radius">Sudut kategori</Label><Badge variant="secondary" class="tabular-nums">{kit.categoryRadius}px</Badge></div>
                <input id="brand-kit-radius" class="accent-primary h-5 w-full" type="range" min="0" max={BRAND_KIT_LIMITS.radiusMax} step="1" value={kit.categoryRadius} oninput={(event) => (kit = { ...kit, categoryRadius: Number(event.currentTarget.value) })} />
              </div>
            </fieldset>

            <fieldset class="m-0 grid min-w-0 gap-3 border-0 p-0">
              <legend class={legend}>Font</legend>
              <div class="grid gap-3 sm:grid-cols-2">
                <div class={field}><Label for="brand-kit-headline-font">Font judul</Label>
                  <NativeSelect.Root id="brand-kit-headline-font" class="w-full" bind:value={kit.headlineFont}>{#each EDITORIAL_FONT_OPTIONS as font (font.id)}<NativeSelect.Option value={font.id}>{font.label}</NativeSelect.Option>{/each}</NativeSelect.Root>
                </div>
                <div class={field}><Label for="brand-kit-body-font">Font teks</Label>
                  <NativeSelect.Root id="brand-kit-body-font" class="w-full" bind:value={kit.bodyFont}>{#each EDITORIAL_FONT_OPTIONS as font (font.id)}<NativeSelect.Option value={font.id}>{font.label}</NativeSelect.Option>{/each}</NativeSelect.Root>
                </div>
              </div>
              <p class="text-muted-foreground text-xs">Reels Card hanya memakai Inter, Arial, atau Georgia; font lain dilewati di sana.</p>
            </fieldset>

            <fieldset class="m-0 grid min-w-0 gap-3 border-0 p-0">
              <legend class={legend}>Logo</legend>
              <div class="grid gap-3 sm:grid-cols-2">
                <div class={field}><Label for="brand-kit-logo">Logo</Label>
                  <NativeSelect.Root id="brand-kit-logo" class="w-full" value={kit.logo.variant} onchange={(event) => (kit = { ...kit, logo: { ...kit.logo, variant: event.currentTarget.value as BrandKit["logo"]["variant"] } })}>
                    {#each BRAND_KIT_LOGO_VARIANTS as variant (variant)}<NativeSelect.Option value={variant}>{LOGO_LABELS[variant]}</NativeSelect.Option>{/each}
                  </NativeSelect.Root>
                </div>
                <div class={field}><Label for="brand-kit-logo-position">Posisi logo</Label>
                  <NativeSelect.Root id="brand-kit-logo-position" class="w-full" value={kit.logo.position || ""} onchange={(event) => (kit = { ...kit, logo: { ...kit.logo, position: (event.currentTarget.value || undefined) as BrandKit["logo"]["position"] } })}>
                    <NativeSelect.Option value="">Ikuti template</NativeSelect.Option>
                    {#each Object.entries(alignLabels) as [value, label] (value)}<NativeSelect.Option {value}>{label}</NativeSelect.Option>{/each}
                  </NativeSelect.Root>
                </div>
                <div class={field}><Label for="brand-kit-logo-scale">Ukuran logo</Label>
                  <Input id="brand-kit-logo-scale" class="tabular-nums" type="number" min={BRAND_KIT_LIMITS.scaleMin} max={BRAND_KIT_LIMITS.scaleMax} step="0.1" placeholder="Ikuti template" value={kit.logo.scale ?? ""} oninput={(event) => setOptionalNumber("logo", event.currentTarget.value)} />
                </div>
              </div>
              {#if kit.logo.variant === "custom"}
                {@render uploadField("logo", kit.logo.customUrl, "Unggah logo", "Ganti logo", "Logo unggahan")}
                <p class="text-muted-foreground text-xs">Logo unggahan dipakai di video. Template gambar tetap memakai logo dari halaman Brand.</p>
              {/if}
            </fieldset>

            <fieldset class="m-0 grid min-w-0 gap-3 border-0 p-0">
              <legend class={legend}>Footer</legend>
              <div class="grid gap-3 sm:grid-cols-2">
                <div class={field}><Label for="brand-kit-footer">Jenis footer</Label>
                  <NativeSelect.Root id="brand-kit-footer" class="w-full" value={kit.footer.type} onchange={(event) => (kit = { ...kit, footer: { ...kit.footer, type: event.currentTarget.value as BrandKit["footer"]["type"] } })}>
                    {#each EDITORIAL_FOOTER_TYPES as type (type)}<NativeSelect.Option value={type}>{FOOTER_LABELS[type]}</NativeSelect.Option>{/each}
                  </NativeSelect.Root>
                </div>
                <div class={field}><Label for="brand-kit-footer-align">Posisi footer</Label>
                  <NativeSelect.Root id="brand-kit-footer-align" class="w-full" value={kit.footer.align || ""} onchange={(event) => (kit = { ...kit, footer: { ...kit.footer, align: (event.currentTarget.value || undefined) as BrandKit["footer"]["align"] } })}>
                    <NativeSelect.Option value="">Ikuti template</NativeSelect.Option>
                    {#each Object.entries(alignLabels) as [value, label] (value)}<NativeSelect.Option {value}>{label}</NativeSelect.Option>{/each}
                  </NativeSelect.Root>
                </div>
                <div class={field}><Label for="brand-kit-footer-scale">Ukuran footer</Label>
                  <Input id="brand-kit-footer-scale" class="tabular-nums" type="number" min={BRAND_KIT_LIMITS.scaleMin} max={BRAND_KIT_LIMITS.scaleMax} step="0.1" placeholder="Ikuti template" value={kit.footer.scale ?? ""} oninput={(event) => setOptionalNumber("footer", event.currentTarget.value)} />
                </div>
                <div class={field}><Label for="brand-kit-footer-text">Teks footer</Label>
                  <Input id="brand-kit-footer-text" maxlength={BRAND_KIT_LIMITS.footerTextMax} placeholder={data.brand?.instagram || "@akun"} value={kit.footer.text ?? ""} oninput={(event) => (kit = { ...kit, footer: { ...kit.footer, text: event.currentTarget.value } })} />
                </div>
              </div>
              {#if kit.footer.type === "custom"}
                {@render uploadField("footer", kit.footer.customUrl, "Unggah footer", "Ganti footer", "Footer unggahan")}
              {/if}
            </fieldset>

            <div class="flex items-start gap-2">
              <Checkbox id="brand-kit-default" bind:checked={isDefault} class="mt-0.5" />
              <Label for="brand-kit-default" class="grid gap-1 font-normal"><span>Jadikan brand kit default</span><span class="text-muted-foreground text-xs">Brand kit default otomatis dipakai untuk setiap output baru (kecuali Music). Output yang sudah ada tidak berubah.</span></Label>
            </div>
          </div>

          <aside class="grid min-w-0 gap-2.5 max-md:order-first max-md:grid-cols-[7.5rem_minmax(0,1fr)] max-md:items-center md:sticky md:top-0" aria-label="Contoh tampilan">
            <span class="text-sm font-medium max-md:col-span-2">Contoh · Classic White</span>
            <div class="bg-muted pointer-events-none overflow-hidden rounded-lg border"><ScaledPreview baseWidth={240} ratio="4 / 5"><EditorialPreview input={previewInput} /></ScaledPreview></div>
            <BrandKitSwatches {kit} />
          </aside>
          {#if formError}<p class="text-destructive text-sm md:col-span-2" role="alert">{formError}</p>{/if}
        </div>
        <Dialog.Footer class="border-t p-4">
          <Button type="button" variant="outline" onclick={() => (editorOpen = false)}>Batal</Button>
          <Button type="submit" disabled={saving || !!uploading}>{saving ? "Menyimpan…" : "Simpan brand kit"}</Button>
        </Dialog.Footer>
      </form>
    {/if}
  </Dialog.Content>
</Dialog.Root>
