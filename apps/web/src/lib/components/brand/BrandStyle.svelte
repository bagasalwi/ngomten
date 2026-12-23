<script lang="ts">
  import EmptyState from "$lib/components/EmptyState.svelte";
  import FoldCard from "$lib/components/FoldCard.svelte";
  import WorkspaceFontOptions from "$lib/components/WorkspaceFontOptions.svelte";
  import { untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import * as DropdownMenu from "$lib/components/ui/dropdown-menu/index.js";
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
  } from "@ngomten/template-engine";

  /**
   * "Gaya" on /brand: how posts look. The brand palette (saved with the identity by the page) and
   * the brand kits: colours, fonts, logo and footer placement, applied per output from the editor.
   * The default kit dresses every new output.
   */
  let { brand = $bindable(), initialKits, brandKit, loadError = "", workspaceName }: {
    brand: WorkspaceBrand;
    initialKits: BrandKitRecord[];
    /** A kit made from the palette over the Reels Card defaults ("Buat dari palet brand"). */
    brandKit?: BrandKit;
    loadError?: string;
    workspaceName: string;
  } = $props();

  let kits = $state<BrandKitRecord[]>(untrack(() => initialKits));

  const PALETTE: Array<{ key: "accent" | "ink" | "highlight"; label: string; hint: string; fallback: string }> = [
    { key: "highlight", label: "Sorotan", hint: "Badge kategori dan penanda.", fallback: "#F1FF32" },
    { key: "accent", label: "Aksen", hint: "Kata tebal di judul.", fallback: "#AD171C" },
    { key: "ink", label: "Tinta", hint: "Teks judul.", fallback: "#000000" },
  ];

  const palette = $derived(PALETTE.map((color) => brand[color.key]).filter(Boolean));
  const defaultKit = $derived(kits.find((item) => item.isDefault));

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

  export function openEditor(record?: BrandKitRecord, preset?: BrandKit, presetName = "") {
    editingId = record?.id || "";
    name = record?.name || presetName;
    isDefault = record?.isDefault ?? !kits.length;
    kit = structuredClone($state.snapshot(record?.config || preset || DEFAULT_BRAND_KIT));
    formError = "";
    editorOpen = true;
  }
  const fromPalette = () => openEditor(undefined, brandKit || DEFAULT_BRAND_KIT, workspaceName);

  // Classic White carousel defaults dressed in the draft kit: the same pipeline the editors use.
  const SAMPLE_IMAGE = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="720"><defs><linearGradient id="g" x2="1" y2="1"><stop offset="0" stop-color="#3D5C65"/><stop offset="1" stop-color="#BD9B74"/></linearGradient></defs><rect width="1080" height="720" fill="url(#g)"/><circle cx="760" cy="300" r="170" fill="#E9D8B4" opacity=".75"/></svg>');
  const previewBase = (getBuiltInTemplateDefaults("classic-white-images").editorialStyle as Record<string, any>) || {};
  const previewInput = $derived({
    design: "classic" as const,
    headline: "Cerita **di balik** layar",
    category: brand.category || "Kategori",
    summary: "Ruang untuk perspektif, detail, dan cerita pilihan Anda.",
    source: "© Pemilik karya",
    imageUrl: SAMPLE_IMAGE,
    style: applyBrandKit("editorial", previewBase, kit, { design: "classic" }),
    ...brandEditorialInput(brand),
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

  async function deleteKit(record: BrandKitRecord) {
    const confirmed = await confirmAction({ title: "Hapus brand kit?", description: `“${record.name}” akan dihapus permanen. Desain yang sudah memakai brand kit ini tidak berubah.`, confirmLabel: "Hapus", destructive: true });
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

{#snippet uploadField(target: "logo" | "footer", url: string | undefined, labelNew: string, labelReplace: string, alt: string)}
  <div class="flex items-center gap-3">
    {#if url}<img src={url} alt={alt} class="bg-muted max-h-11 max-w-32 rounded-md border border-dashed object-contain p-1" />{/if}
    <label class={buttonVariants({ variant: "outline", size: "sm" })}>
      <Icon name="upload" size={15} />{uploading === target ? "Mengunggah…" : url ? labelReplace : labelNew}
      <input class="sr-only" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" disabled={!!uploading} onchange={(event) => upload(event, target)} />
    </label>
  </div>
{/snippet}

<div class="grid min-w-0 gap-4">
  {#snippet paletteNote()}
    {#if palette.length}<span class="flex items-center gap-1.5">{#each palette as color, index (index)}<span class="size-3.5 rounded-full border" style:background={color} aria-hidden="true"></span>{/each}<span class="ms-0.5">{palette.length} warna</span></span>{:else}Belum diatur{/if}
  {/snippet}
  <FoldCard title="Palet brand" titleId="brand-palette" note={paletteNote} description="Tiga warna dasar. Jadi titik awal brand kit baru dan muncul sebagai pilihan warna di editor. Kosongkan untuk memakai warna template.">
    <div class="grid min-w-0 gap-4 sm:grid-cols-3">
      {#each PALETTE as color (color.key)}
        <div class="grid content-start gap-1.5">
          <HexColorControl label={color.label} value={brand[color.key] || color.fallback} on:change={(event) => (brand = { ...brand, [color.key]: event.detail })} />
          <span class="text-muted-foreground text-xs">{color.hint}{#if brand[color.key]}{" "}<button type="button" class="text-foreground underline underline-offset-4" onclick={() => (brand = { ...brand, [color.key]: "" })}>Kosongkan</button>{:else}{" "}Belum diatur.{/if}</span>
        </div>
      {/each}
    </div>
  </FoldCard>

  {#snippet kitDescription()}Paket gaya siap pakai. Yang <strong class="text-foreground font-medium">default</strong> otomatis dipakai konten baru; konten lain bisa memilih dari menu editor.{/snippet}
  {#snippet kitActions()}
    <!-- With no kit yet this is the empty state's button. -->
    {#if kits.length}<Button variant="outline" size="sm" onclick={fromPalette}><Icon name="palette" size={15} />Dari palet brand</Button>{/if}
    <Button size="sm" onclick={() => openEditor(undefined, undefined, "")}><Icon name="plus" size={15} />Brand kit baru</Button>
  {/snippet}
  <FoldCard title="Brand kit" titleId="brand-kits-title" note={defaultKit ? `Default: ${defaultKit.name}` : kits.length ? `${kits.length} brand kit` : "Belum ada"} description={kitDescription} actions={kitActions}>
    {#if loadError}<Alert.Root variant="destructive"><Icon name="x-circle" /><Alert.Description>{loadError}</Alert.Description></Alert.Root>{/if}

    {#if kits.length}
      <div class="grid grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),1fr))] gap-3">
        {#each kits as record (record.id)}
          <article class="box-flush flex flex-col" aria-label={`Brand kit ${record.name}`}>
            <div class="grid flex-1 content-start gap-3 p-3">
              <div class="flex items-start gap-2">
                <h3 class="min-w-0 flex-1 truncate font-medium">{record.name}</h3>
                {#if record.isDefault}<Badge variant="secondary">Default</Badge>{/if}
                <DropdownMenu.Root>
                  <DropdownMenu.Trigger class={buttonVariants({ variant: "ghost", size: "icon-sm", class: "text-muted-foreground -me-1.5 -mt-1" })} aria-label={`Opsi brand kit ${record.name}`}><Icon name="more" size={16} /></DropdownMenu.Trigger>
                  <DropdownMenu.Content align="end" class="w-48">
                    <DropdownMenu.Item onSelect={() => openEditor(record)}><Icon name="edit" />Ubah</DropdownMenu.Item>
                    {#if !record.isDefault}<DropdownMenu.Item onSelect={() => makeDefault(record)}><Icon name="check" />Jadikan default</DropdownMenu.Item>{/if}
                    <DropdownMenu.Item onSelect={() => openEditor(undefined, record.config, `${record.name} (salinan)`)}><Icon name="copy" />Duplikat</DropdownMenu.Item>
                    <DropdownMenu.Separator />
                    <DropdownMenu.Item variant="destructive" onSelect={() => deleteKit(record)}><Icon name="trash" />Hapus</DropdownMenu.Item>
                  </DropdownMenu.Content>
                </DropdownMenu.Root>
              </div>
              <BrandKitSwatches kit={record.config} />
              <p class="text-muted-foreground text-xs">Logo: {LOGO_LABELS[record.config.logo.variant]} · Footer: {FOOTER_LABELS[record.config.footer.type]}{record.config.footer.type === "text" && record.config.footer.text ? ` “${record.config.footer.text}”` : ""}{record.isDefault ? (record.config.newImages ? " · Video dan gambar baru" : " · Video baru") : ""}</p>
            </div>
            <div class="border-t p-2"><Button variant="ghost" size="sm" class="w-full" onclick={() => openEditor(record)}><Icon name="edit" size={15} />Ubah brand kit</Button></div>
          </article>
        {/each}
      </div>
    {:else if !loadError}
      <EmptyState icon="palette" text="Belum ada brand kit untuk rubrik atau kampanye." class="py-4"><Button variant="outline" onclick={fromPalette}><Icon name="palette" />Dari palet brand</Button></EmptyState>
    {/if}
  </FoldCard>
</div>

<Dialog.Root bind:open={editorOpen}>
  <!-- Header and footer stay put; only the fields scroll. -->
  <Dialog.Content class="flex max-h-[92vh] flex-col gap-0 p-0 sm:max-w-4xl">
    {#if editorOpen}
      <form class="flex min-h-0 flex-col" onsubmit={save} novalidate>
        <Dialog.Header class="border-b p-6 pb-4">
          <Dialog.Title>{editingId ? "Ubah brand kit" : "Brand kit baru"}</Dialog.Title>
          <Dialog.Description>Logo dan akun tetap diambil dari Identitas; brand kit hanya mengatur tampilannya.</Dialog.Description>
        </Dialog.Header>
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
                <input id="brand-kit-radius" class="ui-range h-5 w-full" type="range" min="0" max={BRAND_KIT_LIMITS.radiusMax} step="1" value={kit.categoryRadius} oninput={(event) => (kit = { ...kit, categoryRadius: Number(event.currentTarget.value) })} />
              </div>
            </fieldset>

            <fieldset class="m-0 grid min-w-0 gap-3 border-0 p-0">
              <legend class={legend}>Font</legend>
              <div class="grid gap-3 sm:grid-cols-2">
                <div class={field}><Label for="brand-kit-headline-font">Font judul</Label>
                  <NativeSelect.Root id="brand-kit-headline-font" class="w-full" bind:value={kit.headlineFont}>{#each EDITORIAL_FONT_OPTIONS as font (font.id)}<NativeSelect.Option value={font.id}>{font.label}</NativeSelect.Option>{/each}<WorkspaceFontOptions /></NativeSelect.Root>
                </div>
                <div class={field}><Label for="brand-kit-body-font">Font teks</Label>
                  <NativeSelect.Root id="brand-kit-body-font" class="w-full" bind:value={kit.bodyFont}>{#each EDITORIAL_FONT_OPTIONS as font (font.id)}<NativeSelect.Option value={font.id}>{font.label}</NativeSelect.Option>{/each}<WorkspaceFontOptions /></NativeSelect.Root>
                </div>
              </div>
              <p class="text-muted-foreground text-xs">Reels Card hanya memakai Inter, Arial, atau Georgia; font lain dilewati di sana.</p>
            </fieldset>

            <fieldset class="m-0 grid min-w-0 gap-3 border-0 p-0">
              <legend class={legend}>Logo</legend>
              <div class="grid gap-3 sm:grid-cols-2">
                <div class={field}><Label for="brand-kit-logo">Logo yang dipakai</Label>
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
                <p class="text-muted-foreground text-xs">Logo unggahan dipakai di video. Template gambar tetap memakai logo dari Identitas.</p>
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
                  <Input id="brand-kit-footer-text" maxlength={BRAND_KIT_LIMITS.footerTextMax} placeholder={brand.instagram || "@akun"} value={kit.footer.text ?? ""} oninput={(event) => (kit = { ...kit, footer: { ...kit.footer, text: event.currentTarget.value } })} />
                </div>
              </div>
              {#if kit.footer.type === "custom"}
                {@render uploadField("footer", kit.footer.customUrl, "Unggah footer", "Ganti footer", "Footer unggahan")}
              {/if}
            </fieldset>

            <div class="grid gap-3">
            <div class="flex items-start gap-2">
              <Checkbox id="brand-kit-default" bind:checked={isDefault} class="mt-0.5" />
              <Label for="brand-kit-default" class="grid gap-1 font-normal"><span>Jadikan brand kit default</span><span class="text-muted-foreground text-xs">Otomatis dipakai untuk video baru. Desain yang sudah ada tidak berubah.</span></Label>
            </div>
            <div class="flex items-start gap-2 ps-6">
              <Checkbox id="brand-kit-new-images" checked={kit.newImages === true} disabled={!isDefault} onCheckedChange={(checked) => (kit = { ...kit, newImages: checked === true ? true : undefined })} class="mt-0.5" />
              <Label for="brand-kit-new-images" class="grid gap-1 font-normal"><span>Pakai juga untuk gambar dan carousel baru</span><span class="text-muted-foreground text-xs">Warna dan font saja, di desain teks dan badge (Classic White, Cinema, Kartu Fakta, dan lainnya). Logo dan footer mengikuti template.</span></Label>
            </div>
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
