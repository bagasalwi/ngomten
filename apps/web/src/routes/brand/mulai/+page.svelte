<script lang="ts">
  import { beforeNavigate, invalidateAll } from "$app/navigation";
  import { page } from "$app/stores";
  import { onMount, tick, untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import TemplatePreview from "$lib/components/TemplatePreview.svelte";
  import HexColorControl from "$lib/components/HexColorControl.svelte";
  import WorkspaceFontOptions from "$lib/components/WorkspaceFontOptions.svelte";
  import * as Card from "$lib/components/ui/card/index.js";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import * as NativeSelect from "$lib/components/ui/native-select/index.js";
  import { Button, buttonVariants } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { Checkbox } from "$lib/components/ui/checkbox/index.js";
  import LogoDarkVersion from "$lib/components/brand/LogoDarkVersion.svelte";
  import SetupDesignStep from "$lib/components/setup/SetupDesignStep.svelte";
  import SetupCaptionStep, { type CaptionDraft } from "$lib/components/setup/SetupCaptionStep.svelte";
  import SetupInvite from "$lib/components/setup/SetupInvite.svelte";
  import { uploadBrandingImage } from "$lib/brand-kits";
  import { CAPTION_ADDRESSES, CAPTION_TONES, CAPTION_VOICE_LANGUAGES, captionVoiceFrom, hashtagsFrom, parseHashtags } from "$lib/caption-voice";
  import { REQUIRED_SETUP_TEMPLATES, SETUP_TEMPLATE_GROUPS, SETUP_TEMPLATE_IDS } from "$lib/setup-templates";
  import { provideWorkspaceBrand } from "$lib/workspace-brand";
  import { logoPalette } from "$lib/logo-palette";
  import { cn } from "$lib/utils.js";
  import {
    CLASSIC_WHITE_REELS_ID, EDITORIAL_FONT_OPTIONS, REELS_CARD_ID, SETUP_FONT_PAIRS, SETUP_PALETTES,
    applyBrandKit, brandColorsFromSetup, brandKitDesignFor, brandKitFamilyFor, brandKitForNewImage, brandKitFromSetup, customFontFaces, editorialFontFacesCss, fontStackOf,
    getBuiltInTemplateDefaults, matchingFontPair, matchingPalette, normalizeBrand, paletteFromLogoPixels, setupStyleWarnings, validateSetupStyle,
    type BrandKit, type SetupPalette, type SetupStyle, type WorkspaceBrand,
  } from "@ngomten/template-engine";

  type SetupTemplate = { id: string; name: string; type: string; isEnabled: boolean; bankActive: boolean };
  type SavedCaption = { styleInstruction: string; footerInstruction: string; disclaimer: string; language: string };
  let { data }: { data: { savedBrand: WorkspaceBrand; style: SetupStyle; defaultKit: { name: string; config: BrandKit } | null; canRename: boolean; templates: SetupTemplate[]; caption: SavedCaption } } = $props();

  /**
   * Siapkan workspace: six short steps (name and accounts, logo, colours, fonts, designs, caption
   * voice) and a summary, with the workspace's most used designs drawn in the draft beside the
   * brand steps. Every step can be skipped; nothing is saved until "Simpan dan selesai", and an
   * unsaved draft is kept in this browser to pick up later.
   */
  const STEPS = [
    { id: "nama", label: "Nama", title: "Nama dan akun", description: "Siapa workspace ini di media sosial. Nama dan akun tampil di template yang menulisnya, misalnya footer media sosial." },
    { id: "logo", label: "Logo", title: "Logo", description: "Logo utama tampil di semua template. PNG transparan, WebP, atau SVG; dicek di latar terang dan gelap." },
    { id: "warna", label: "Warna", title: "Warna", description: "Empat warna untuk latar, judul, kata yang ditekankan, dan badge kategori." },
    { id: "font", label: "Font", title: "Font", description: "Satu font untuk judul dan satu untuk teks lain." },
    { id: "desain", label: "Desain", title: "Desain", description: "Desain yang muncul saat membuat konten, di brand Anda. Centang yang cocok; sisanya tetap ada di halaman Template." },
    { id: "caption", label: "Caption", title: "Suara caption", description: "Cara AI menulis caption untuk workspace ini. Semuanya bisa diatur lebih rinci di Profil caption." },
    { id: "ringkasan", label: "Selesai", title: "Ringkasan", description: "Periksa sekali lagi sebelum disimpan. Semua bisa diubah lagi di halaman Brand." },
  ] as const;
  const LAST = STEPS.length - 1;

  const initialName = untrack(() => $page.data?.workspace?.name || data.savedBrand.name || "");
  let step = $state(0);
  let name = $state(initialName);
  let brand = $state<WorkspaceBrand>(untrack(() => ({ ...data.savedBrand })));
  let style = $state<SetupStyle>(untrack(() => ({ ...data.style })));
  // "Pakai juga untuk gambar baru": what the default kit has. Without a kit and until it is ticked
  // or cleared, it is on once the colours or fonts differ from Bawaan + Netral, so a workspace that
  // keeps the templates' look keeps it on images too.
  const savedNewImages = untrack(() => (data.defaultKit ? data.defaultKit.config.newImages === true : null));
  let newImagesChoice = $state<boolean | null>(savedNewImages);
  // Desain: the offered designs this workspace uses (Classic White always).
  const sortedIds = (ids: string[]) => [...new Set(ids)].sort();
  const initialTemplates = untrack(() => sortedIds(data.templates.filter((template) => template.isEnabled || REQUIRED_SETUP_TEMPLATES.includes(template.id)).map((template) => template.id)));
  let enabledTemplates = $state<string[]>(untrack(() => [...initialTemplates]));
  // Caption: the active profile read back into the step's choices.
  const savedVoice = untrack(() => captionVoiceFrom(data.caption.styleInstruction));
  const savedTags = untrack(() => hashtagsFrom(data.caption.footerInstruction));
  const manualStyle = savedVoice ? "" : untrack(() => data.caption.styleInstruction.trim());
  const initialCaption: CaptionDraft = untrack(() => ({
    tone: savedVoice?.tone ?? null, address: savedVoice?.address ?? "kamu", hashtags: (savedTags ?? []).join(" "), manualFooter: savedTags === null,
    closing: data.caption.disclaimer, language: CAPTION_VOICE_LANGUAGES.some((language) => language.id === data.caption.language) ? data.caption.language : "id", example: "",
  }));
  let captionDraft = $state<CaptionDraft>({ ...initialCaption });
  const templatesDirty = $derived(sortedIds(enabledTemplates).join() !== initialTemplates.join());
  const captionDirty = $derived(JSON.stringify(captionDraft) !== JSON.stringify(initialCaption));

  const initial = untrack(() => JSON.stringify({ name: initialName, brand: data.savedBrand, style: data.style, newImages: savedNewImages }));
  const dirty = $derived(JSON.stringify({ name, brand, style, newImages: newImagesChoice }) !== initial || templatesDirty || captionDirty);

  let uploading = $state("");
  let saving = $state(false);
  let done = $state(false);
  let formError = $state("");
  let fromLogo = $state<SetupPalette["colors"] | null>(null);

  const current = $derived(STEPS[step]);
  const fontPairId = $derived(matchingFontPair(style));
  const newImages = $derived(newImagesChoice ?? !(matchingPalette(style) === "bawaan" && fontPairId === "netral"));
  const warnings = $derived(setupStyleWarnings(style));
  const kit = $derived(brandKitFromSetup(style, data.defaultKit?.config));
  const kitName = $derived(data.defaultKit?.name || `Gaya ${name.trim() || "workspace"}`);
  const handles = $derived([brand.instagram, brand.tiktok, brand.website].filter(Boolean));
  const fontLabel = (id: string) => EDITORIAL_FONT_OPTIONS.find((font) => font.id === id)?.label
    || ($page.data?.workspaceFonts || []).find((font: { id: string; name: string }) => font.id === id)?.name || id;

  // The previews draw the draft: the brand through the same context the editors read, and the
  // designs dressed in the draft kit the way the default kit dresses new content (the image only
  // with "Pakai juga untuk gambar baru"). Updates wait a moment so dragging a colour does not
  // redraw every frame.
  const draftBrand = provideWorkspaceBrand(untrack(() => normalizeBrand({ ...data.savedBrand }, initialName)));
  let previewKit = $state<BrandKit>(untrack(() => brandKitFromSetup(data.style, data.defaultKit?.config)));
  $effect(() => {
    const next = normalizeBrand({ ...$state.snapshot(brand), ...brandColorsFromSetup(style) }, name);
    const nextKit = $state.snapshot(kit) as BrandKit;
    const timer = setTimeout(() => { draftBrand.set(next); previewKit = nextKit; }, 150);
    return () => clearTimeout(timer);
  });
  const reelsCardBase = getBuiltInTemplateDefaults(REELS_CARD_ID);
  const classicReelsBase = getBuiltInTemplateDefaults(CLASSIC_WHITE_REELS_ID);
  const classicImageStyle = (getBuiltInTemplateDefaults("tmpl_classic_white_images").editorialStyle as Record<string, any>) || {};
  const previews = $derived([
    { label: "Classic White", kind: "Reel", template: { id: CLASSIC_WHITE_REELS_ID, name: "Classic White", type: "video", defaultConfig: applyBrandKit("video", classicReelsBase, previewKit) } },
    { label: "Reels Card", kind: "Reel", template: { id: REELS_CARD_ID, name: "Reels Card", type: "video", defaultConfig: applyBrandKit("reels-card", reelsCardBase, previewKit) } },
    { label: "Classic White", kind: "Gambar", template: { id: "tmpl_classic_white_images", name: "Classic White", type: "carousel", defaultConfig: { editorialStyle: (newImages && brandKitForNewImage(classicImageStyle, previewKit, "classic")) || classicImageStyle } } },
  ]);

  /** A design's defaults dressed in the draft kit the way the default kit dresses new content. */
  function dressed(id: string, type: string): Record<string, any> {
    const base = getBuiltInTemplateDefaults(id) as Record<string, any>;
    const family = brandKitFamilyFor({ type, templateId: id, config: base });
    if (!family || family === "easy-image") return base;
    if (family === "editorial") {
      const editorialStyle = newImages ? brandKitForNewImage(base.editorialStyle, previewKit, brandKitDesignFor(id)) : null;
      return editorialStyle ? { ...base, editorialStyle } : base;
    }
    return applyBrandKit(family, base, previewKit);
  }

  // The font cards show each face in itself: the editorial faces and the workspace's own fonts.
  onMount(() => {
    const css = document.createElement("style");
    const own = ($page.data?.workspaceFonts || []).map((font: { id: string }) => `'${font.id}'`).join(",");
    css.textContent = editorialFontFacesCss() + customFontFaces(own);
    document.head.append(css);
    return () => css.remove();
  });

  async function go(index: number) {
    formError = "";
    step = Math.max(0, Math.min(LAST, index));
    await tick();
    document.getElementById("setup-step-title")?.focus();
    if (window.matchMedia("(max-width: 1023px)").matches) document.getElementById("setup-steps")?.scrollIntoView({ block: "start" });
  }

  // --- Logo ---
  type LogoKey = "primaryLogoUrl" | "secondaryLogoUrl";
  async function upload(event: Event, key: LogoKey) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    uploading = key;
    formError = "";
    try {
      const url = await uploadBrandingImage(file, key === "secondaryLogoUrl" ? "logo-second" : "logo");
      // A new logo drops the old one's dark version: it was made from (or for) the old logo.
      brand = { ...brand, [key]: url, [DARK_KEY[key]]: "" };
      if (key === "primaryLogoUrl") void readLogoColors(url);
    } catch (error) {
      formError = error instanceof Error ? error.message : "Logo gagal diunggah. Coba lagi.";
    } finally {
      uploading = "";
      input.value = "";
    }
  }
  const DARK_KEY = { primaryLogoUrl: "primaryLogoDarkUrl", secondaryLogoUrl: "secondaryLogoDarkUrl" } as const;
  const removeLogo = (key: LogoKey) => { brand = { ...brand, [key]: "", [DARK_KEY[key]]: "" }; if (key === "primaryLogoUrl") fromLogo = null; };
  async function readLogoColors(url: string) { fromLogo = url ? await logoPalette(url).catch(() => null) : null; }
  onMount(() => { if (brand.primaryLogoUrl) void readLogoColors(brand.primaryLogoUrl); });

  // --- Isi dari website: empty fields only; a theme colour becomes the "Dari website" palette.
  let siteBusy = $state(false);
  let siteNote = $state("");
  let siteName = $state("");
  let fromSite = $state<SetupPalette["colors"] | null>(null);
  async function importWebsite() {
    const url = brand.website.trim();
    if (!url) { formError = "Tulis alamat website dulu, misalnya namamedia.com."; return; }
    siteBusy = true;
    formError = "";
    siteNote = "";
    try {
      const response = await fetch("/api/workspace-setup/website", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { formError = result.error || "Website tidak bisa dibaca. Isi manual saja."; return; }
      const found: string[] = [];
      const next: WorkspaceBrand = { ...brand };
      if (typeof result.website === "string" && result.website) next.website = result.website;
      for (const [key, label] of [["instagram", "Instagram"], ["tiktok", "TikTok"], ["youtube", "YouTube"], ["x", "X"]] as const) {
        const handle = result.handles?.[key];
        if (typeof handle === "string" && handle && !next[key]) { next[key] = handle; found.push(`${label} ${handle}`); }
      }
      if (typeof result.logoUrl === "string" && result.logoUrl) {
        if (!next.primaryLogoUrl) { next.primaryLogoUrl = result.logoUrl; next.primaryLogoDarkUrl = ""; found.push("logo"); void readLogoColors(result.logoUrl); }
        else found.push("logo (tidak dipakai, sudah ada logo)");
      }
      brand = next;
      const hex = typeof result.themeColor === "string" && /^#[0-9a-f]{6}$/i.test(result.themeColor) ? result.themeColor : "";
      const rgb = hex ? [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as [number, number, number] : null;
      fromSite = rgb ? paletteFromLogoPixels(Array.from({ length: 40 }, () => rgb)) : null;
      if (fromSite) found.push("warna tema (palet “Dari website” di langkah Warna)");
      siteName = data.canRename && typeof result.name === "string" && result.name && result.name !== name.trim() ? result.name : "";
      siteNote = found.length ? `Ditemukan: ${found.join(", ")}.` : "Tidak ada logo, warna, atau akun yang bisa diambil. Isi manual saja.";
    } catch {
      formError = "Website tidak bisa dibaca. Periksa koneksi lalu coba lagi.";
    } finally {
      siteBusy = false;
    }
  }

  // --- Colours and fonts ---
  const usePalette = (colors: SetupPalette["colors"]) => { style = { ...style, ...colors }; };
  const setColor = (key: "background" | "ink" | "accent" | "highlight", value: string) => { style = { ...style, [key]: value }; };
  const COLORS = [
    { key: "background", label: "Latar", hint: "Kartu dan kanvas." },
    { key: "ink", label: "Judul", hint: "Teks judul." },
    { key: "accent", label: "Aksen", hint: "Kata tebal di judul." },
    { key: "highlight", label: "Sorotan", hint: "Badge kategori dan penanda." },
  ] as const;
  const swatches = (colors: SetupPalette["colors"]) => [colors.background, colors.ink, colors.accent, colors.highlight];

  /** Arrow keys move the choice inside a radio group of cards, as native radios do. */
  function radioKeys(event: KeyboardEvent, ids: readonly string[], selected: string, choose: (index: number) => void) {
    const keys = ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp", "Home", "End"];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const at = Math.max(0, ids.indexOf(selected));
    const next = event.key === "Home" ? 0 : event.key === "End" ? ids.length - 1 : (at + (["ArrowRight", "ArrowDown"].includes(event.key) ? 1 : -1) + ids.length) % ids.length;
    choose(next);
    void tick().then(() => (event.currentTarget as HTMLElement).querySelectorAll<HTMLElement>("[role=radio]")[next]?.focus());
  }
  /** "Dari logo" first when the logo has a vivid colour, then the ready palettes. */
  const paletteChoices = $derived([
    ...(fromLogo ? [{ id: "logo", label: "Dari logo", colors: fromLogo }] : []),
    ...(fromSite ? [{ id: "website", label: "Dari website", colors: fromSite }] : []),
    ...SETUP_PALETTES,
  ]);
  const selectedPalette = $derived(paletteChoices.find((choice) => swatches(choice.colors).join() === swatches(style).join())?.id ?? "");
  const pairIds = SETUP_FONT_PAIRS.map((pair) => pair.id);

  // --- Save ---
  async function save() {
    formError = validateSetupStyle(style) || "";
    if (formError) return;
    saving = true;
    try {
      const response = await fetch("/api/workspace-setup", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(), brand, style, newImages,
          ...(templatesDirty ? { templates: enabledTemplates.filter((id) => SETUP_TEMPLATE_IDS.includes(id)) } : {}),
          ...(captionDirty ? { caption: {
            tone: captionDraft.tone, address: captionDraft.address, closing: captionDraft.closing.trim(), language: captionDraft.language, example: captionDraft.example.trim(),
            // A footer written by hand stays unless hashtags are typed.
            hashtags: captionDraft.manualFooter && !captionDraft.hashtags.trim() ? null : parseHashtags(captionDraft.hashtags),
          } } : {}),
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        formError = payload.error || "Workspace gagal disimpan. Coba lagi.";
        const at = ({ name: 0, brand: 0, style: 2, templates: 4, caption: 5 } as Record<string, number>)[payload.field];
        if (at !== undefined) void go(at);
        return;
      }
      forgetDraft();
      done = true;
      toast.success("Workspace siap. Konten baru memakai brand ini.");
      // The sidebar, the switcher and every preview read the name and brand from the layout.
      await invalidateAll();
      await tick();
      document.getElementById("setup-done-title")?.focus();
    } catch {
      formError = "Workspace gagal disimpan. Periksa koneksi lalu coba lagi.";
    } finally {
      saving = false;
    }
  }

  // --- Draft: an unsaved run is kept in this browser and offered again on the next visit.
  const draftKey = untrack(() => `ngomten.setup-draft.${$page.data?.workspace?.id ?? "workspace"}`);
  type Draft = { at: string; step: number; name: string; brand: WorkspaceBrand; style: SetupStyle; newImages: boolean | null; templates: string[]; caption: CaptionDraft };
  let pendingDraft = $state<Draft | null>(null);
  function forgetDraft() { try { localStorage.removeItem(draftKey); } catch { /* storage off */ } }
  onMount(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(draftKey) || "null");
      if (stored && typeof stored === "object" && stored.style && !validateSetupStyle(stored.style)) pendingDraft = stored;
    } catch { /* storage off or a broken draft: start fresh */ }
  });
  $effect(() => {
    const draft: Draft = { at: "", step, name, brand: $state.snapshot(brand), style: $state.snapshot(style), newImages: newImagesChoice, templates: $state.snapshot(enabledTemplates), caption: $state.snapshot(captionDraft) };
    if (done || pendingDraft) return;
    const changed = dirty;
    const timer = setTimeout(() => {
      try {
        if (changed) localStorage.setItem(draftKey, JSON.stringify({ ...draft, at: new Date().toISOString() }));
        else localStorage.removeItem(draftKey);
      } catch { /* storage off */ }
    }, 400);
    return () => clearTimeout(timer);
  });
  function resumeDraft() {
    const draft = pendingDraft;
    if (!draft) return;
    if (data.canRename && typeof draft.name === "string") name = draft.name;
    brand = { ...data.savedBrand, ...draft.brand };
    style = { ...style, ...draft.style };
    newImagesChoice = typeof draft.newImages === "boolean" ? draft.newImages : newImagesChoice;
    if (Array.isArray(draft.templates)) enabledTemplates = draft.templates.filter((id) => SETUP_TEMPLATE_IDS.includes(id));
    if (draft.caption && typeof draft.caption === "object") captionDraft = { ...initialCaption, ...draft.caption };
    pendingDraft = null;
    if (brand.primaryLogoUrl) void readLogoColors(brand.primaryLogoUrl);
    void go(Number.isInteger(draft.step) ? draft.step : 0);
  }
  function dropDraft() { forgetDraft(); pendingDraft = null; }
  const draftTime = (at: string) => { try { return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" }).format(new Date(at)); } catch { return ""; } };

  // --- Summary
  const designCount = $derived(SETUP_TEMPLATE_GROUPS.map((group) => ({ label: group.id === "video" ? "video" : "gambar", count: group.templates.filter((item) => enabledTemplates.includes(item.id) || REQUIRED_SETUP_TEMPLATES.includes(item.id)).length })));
  const captionSummary = $derived([
    captionDraft.tone ? CAPTION_TONES.find((tone) => tone.id === captionDraft.tone)?.label : "Gaya seperti sekarang",
    captionDraft.tone ? `sapaan ${CAPTION_ADDRESSES.find((item) => item.id === captionDraft.address)?.label}` : "",
    CAPTION_VOICE_LANGUAGES.find((language) => language.id === captionDraft.language)?.label,
    parseHashtags(captionDraft.hashtags).join(" "),
  ].filter(Boolean).join(" · "));
  const wide = $derived(current.id === "desain" || current.id === "caption");

  beforeNavigate((navigation) => {
    // Closing or reloading the tab: the browser's own prompt (onbeforeunload below) asks instead.
    if (navigation.willUnload) return;
    if (dirty && !done && !saving && !confirm("Pilihan Anda belum disimpan. Tinggalkan panduan ini?")) navigation.cancel();
  });

  const hint = "text-muted-foreground text-xs";
  const choiceCard = (active: boolean) => cn(
    "bg-card focus-visible:ring-ring/50 grid gap-2 rounded-xl border p-3 text-start transition-[border-color,box-shadow] outline-none focus-visible:ring-[3px]",
    active ? "border-foreground/80 shadow-sm" : "hover:border-foreground/30",
  );
</script>

<svelte:head><title>Siapkan workspace · Ngomten</title></svelte:head>
<svelte:window onbeforeunload={(event) => { if (dirty && !done) event.preventDefault(); }} />

{#snippet logoSlot(key: LogoKey, label: string, help: string)}
  {@const url = brand[key]}
  {@const darkKey = DARK_KEY[key]}
  <div class="grid items-start gap-3 sm:grid-cols-[10rem_minmax(0,1fr)]">
    {#if url}
      <div class="grid grid-cols-2 gap-1.5 sm:grid-cols-1">
        <span class="flex h-14 items-center justify-center rounded-md border bg-white p-2"><img class="max-h-full max-w-full object-contain" src={url} alt={`${label} di latar terang`} /></span>
        <span class="flex h-14 items-center justify-center rounded-md border bg-neutral-900 p-2"><img class="max-h-full max-w-full object-contain" src={brand[darkKey] || url} alt={`${label} di latar gelap`} /></span>
      </div>
    {:else}
      <label class="bg-muted/40 text-muted-foreground hover:border-foreground/30 focus-within:ring-ring/50 flex h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-md border border-dashed text-xs focus-within:ring-[3px] sm:h-[7.375rem]">
        <Icon name="upload" size={18} />{uploading === key ? "Mengunggah…" : "Pilih file"}
        <input class="sr-only" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" aria-label={`Unggah ${label.toLowerCase()}`} disabled={!!uploading} onchange={(event) => upload(event, key)} />
      </label>
    {/if}
    <div class="grid min-w-0 gap-2">
      <div class="grid gap-0.5"><span class="text-sm font-medium">{label}</span><span class={hint}>{help}</span></div>
      <div class="flex flex-wrap gap-2">
        <label class={buttonVariants({ variant: "outline", size: "sm" })}>
          <Icon name="upload" size={15} />{uploading === key ? "Mengunggah…" : url ? "Ganti" : "Unggah"}
          <input class="sr-only" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" disabled={!!uploading} onchange={(event) => upload(event, key)} />
        </label>
        {#if url}<Button variant="ghost" size="sm" onclick={() => removeLogo(key)}>Hapus</Button>{/if}
      </div>
      {#if url}<LogoDarkVersion logoUrl={url} bind:darkUrl={brand[darkKey]} {label} category={key === "primaryLogoUrl" ? "logo-dark" : "logo-second-dark"} onError={(message) => (formError = message)} />{/if}
    </div>
  </div>
{/snippet}

<div data-slot="page" class="grid gap-6">
  <!-- The dashboard's voice: a serif title with the workspace name in the bold italic. -->
  <header class="grid gap-3">
    <span class="text-muted-foreground font-mono text-xs tracking-[.08em] uppercase">Siapkan workspace</span>
    <h1 class="font-serif text-4xl leading-[1.05] font-normal tracking-tight text-balance md:text-5xl">
      Siapkan <em class="font-semibold">{name.trim() || "workspace"}.</em>
    </h1>
    <p class="text-muted-foreground max-w-2xl text-base">Nama, logo, warna, font, desain, dan caption dalam enam langkah. Setiap langkah boleh dilewati, dan semuanya bisa diubah lagi nanti.</p>
  </header>

  {#if done}
    <Card.Root role="region" aria-labelledby="setup-done-title" data-testid="setup-done">
      <Card.Header>
        <Card.Title id="setup-done-title" tabindex={-1} class="flex items-center gap-2 outline-none"><Icon name="check-circle" size={18} class="text-emerald-600 dark:text-emerald-400" />Workspace siap</Card.Title>
        <Card.Description>Brand dan brand kit default “{kitName}” sudah disimpan. {newImages ? "Video, gambar, dan carousel baru langsung memakainya." : "Video baru langsung memakainya; di gambar dan carousel, pilih Brand kit di editor."}</Card.Description>
      </Card.Header>
      <Card.Content><SetupInvite /></Card.Content>
      <Card.Footer class="flex flex-wrap gap-2 border-t">
        <Button href="/content/new"><Icon name="plus" size={16} />Buat konten pertama</Button>
        <Button variant="outline" href="/dashboard">Ke dashboard</Button>
        <Button variant="ghost" href="/brand">Teks lain di Brand</Button>
      </Card.Footer>
    </Card.Root>
  {:else}
    {#if pendingDraft}
      <Alert.Root role="status" data-testid="setup-draft">
        <Icon name="clock" size={16} />
        <Alert.Title>Ada draf yang belum disimpan</Alert.Title>
        <Alert.Description class="grid gap-2">
          <p>Dari {draftTime(pendingDraft.at) || "kunjungan sebelumnya"}, di browser ini.</p>
          <div class="flex flex-wrap gap-2">
            <Button size="sm" onclick={resumeDraft}>Lanjutkan draf</Button>
            <Button size="sm" variant="ghost" onclick={dropDraft}>Mulai dari yang tersimpan</Button>
          </div>
        </Alert.Description>
      </Alert.Root>
    {/if}

    <!-- Steps: a bar per step, filled up to the current one; every step can be opened. On phones
         only the current step is named. -->
    <nav id="setup-steps" aria-label="Langkah panduan" class="scroll-mt-20">
      <ol class="grid grid-cols-7 gap-1.5 sm:gap-2">
        {#each STEPS as item, index (item.id)}
          <li>
            <button type="button" class="focus-visible:ring-ring/50 grid w-full gap-1.5 rounded-md py-1 text-start outline-none focus-visible:ring-[3px]" aria-current={index === step ? "step" : undefined} onclick={() => go(index)}>
              <span class={cn("h-1 rounded-full", index <= step ? "bg-primary" : "bg-muted")} aria-hidden="true"></span>
              <span class={cn("flex items-center gap-1 text-xs whitespace-nowrap", index === step ? "text-foreground font-medium max-sm:col-span-full" : "text-muted-foreground max-sm:sr-only")}>
                <span class="tabular-nums max-sm:hidden">{index + 1}.</span>{item.label}
                {#if index < step}<Icon name="check" size={12} /><span class="sr-only">(dilewati atau selesai)</span>{/if}
              </span>
            </button>
          </li>
        {/each}
      </ol>
    </nav>

    <div class="grid items-start gap-4 lg:grid-cols-12">
      <Card.Root class={cn("min-w-0", wide ? "lg:col-span-12" : "lg:col-span-7")} role="region" aria-labelledby="setup-step-title" data-testid={`setup-step-${current.id}`}>
        <Card.Header>
          <span class="text-muted-foreground text-xs tabular-nums">{step < LAST ? `Langkah ${step + 1} dari ${LAST}` : "Langkah terakhir"}</span>
          <Card.Title id="setup-step-title" tabindex={-1} class="text-lg outline-none">{current.title}</Card.Title>
          <Card.Description>{current.description}</Card.Description>
        </Card.Header>

        <Card.Content class="grid grid-cols-[minmax(0,1fr)] gap-5">
          {#if current.id === "nama"}
            <div class="bg-muted/40 grid gap-2 rounded-lg border p-3" data-testid="setup-website">
              <Label for="setup-website">Website</Label>
              <div class="flex flex-wrap gap-2">
                <Input id="setup-website" class="min-w-0 flex-1 basis-48" value={brand.website} placeholder="namamedia.com" maxlength={100} autocomplete="off" inputmode="url"
                  oninput={(event) => (brand = { ...brand, website: event.currentTarget.value })}
                  onkeydown={(event) => { if (event.key === "Enter") { event.preventDefault(); void importWebsite(); } }} />
                <Button variant="outline" onclick={importWebsite} disabled={siteBusy || !brand.website.trim()} data-testid="setup-website-import"><Icon name="sparkles" size={15} />{siteBusy ? "Membaca…" : "Isi dari website"}</Button>
              </div>
              <span class={hint} aria-live="polite">{siteNote || "Ngomten membaca logo, warna tema, dan akun media sosial dari halaman depan website Anda. Hanya kolom yang masih kosong yang diisi."}</span>
              {#if siteName}
                <div class="flex flex-wrap items-center gap-2 text-sm">
                  <span>Nama di website: <span class="font-medium">{siteName}</span></span>
                  <Button variant="ghost" size="sm" onclick={() => { name = siteName; siteName = ""; }}>Pakai nama ini</Button>
                </div>
              {/if}
            </div>
            <div class="grid gap-2">
              <Label for="setup-name">Nama workspace</Label>
              <Input id="setup-name" bind:value={name} maxlength={100} autocomplete="organization" disabled={!data.canRename} />
              <span class={hint}>{data.canRename ? "Nama media Anda. Juga teks alternatif logo dan logo teks di desain Bincang." : "Hanya App Admin yang bisa mengganti nama workspace."}</span>
            </div>
            <div class="grid gap-2">
              <Label for="setup-topic">Topik konten</Label>
              <Input id="setup-topic" value={brand.topic} placeholder="Contoh: kopi dan kuliner Bandung" maxlength={120} autocomplete="off" oninput={(event) => (brand = { ...brand, topic: event.currentTarget.value })} />
              <span class={hint}>Apa yang biasa Anda bahas. AI menulis caption, judul, dan saran lain sebagai editor untuk topik ini. Kosongkan untuk topik umum.</span>
            </div>
            <fieldset class="grid gap-3">
              <legend class="mb-1 text-sm font-medium">Akun media sosial</legend>
              {#each [{ key: "instagram", label: "Instagram", icon: "instagram" }, { key: "tiktok", label: "TikTok", icon: "tiktok" }, { key: "youtube", label: "YouTube", icon: "youtube" }, { key: "x", label: "X", icon: "x" }] as field (field.key)}
                {@const key = field.key as "instagram" | "tiktok" | "youtube" | "x"}
                <div class="grid gap-1.5 sm:grid-cols-[7rem_minmax(0,1fr)] sm:items-center">
                  <Label for={`setup-${key}`} class="flex items-center gap-2"><Icon name={field.icon} size={15} />{field.label}</Label>
                  <Input id={`setup-${key}`} value={brand[key]} placeholder="@namamedia" maxlength={60} autocomplete="off" oninput={(event) => (brand = { ...brand, [key]: event.currentTarget.value })} />
                </div>
              {/each}
              <span class={hint}>Tampil di footer media sosial (bersama website) dan di ajakan follow. Isi yang dipakai saja.</span>
            </fieldset>
            <fieldset class="grid gap-3">
              <legend class="mb-1 text-sm font-medium">Label di desain</legend>
              <div class="grid gap-3 sm:grid-cols-2">
                <div class="grid content-start gap-1.5">
                  <Label for="setup-category">Kategori utama</Label>
                  <Input id="setup-category" value={brand.category} placeholder="Info" maxlength={40} autocomplete="off" oninput={(event) => (brand = { ...brand, category: event.currentTarget.value })} />
                  <span class={hint}>Badge kategori bawaan, misalnya “{brand.category || "Info"}, Berita”.</span>
                </div>
                <div class="grid content-start gap-1.5">
                  <Label for="setup-watermark">Watermark</Label>
                  <Input id="setup-watermark" value={brand.watermark} placeholder="NAMAMEDIA" maxlength={30} autocomplete="off" oninput={(event) => (brand = { ...brand, watermark: event.currentTarget.value })} />
                  <span class={hint}>Tanda teks pendek di Classic White dan label “{brand.watermark || "NAMAMEDIA"} PERSPEKTIF”.</span>
                </div>
              </div>
            </fieldset>

          {:else if current.id === "logo"}
            {@render logoSlot("primaryLogoUrl", "Logo utama", "Tampil di semua template yang memakai logo.")}
            {@render logoSlot("secondaryLogoUrl", "Logo kedua", "Opsional, misalnya logo program atau mitra. Tampil di samping logo utama bila template memilih “Keduanya”.")}
            {#if !brand.primaryLogoUrl}<p class={hint}>Belum punya logo? Lewati saja: template tampil tanpa logo sampai Anda mengunggahnya di halaman Brand.</p>{/if}

          {:else if current.id === "warna"}
            <div class="grid gap-2">
              <span class="text-sm font-medium" id="setup-palettes">Palet siap pakai</span>
              <div class="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-labelledby="setup-palettes" tabindex="-1"
                onkeydown={(event) => radioKeys(event, paletteChoices.map((choice) => choice.id), selectedPalette, (index) => usePalette(paletteChoices[index].colors))}>
                {#each paletteChoices as choice, index (choice.id)}
                  {@const active = selectedPalette === choice.id}
                  <button type="button" role="radio" aria-checked={active} tabindex={active || (!selectedPalette && index === 0) ? 0 : -1} class={choiceCard(active)} onclick={() => usePalette(choice.colors)} data-testid={`palette-${choice.id}`}>
                    <span class="flex h-8 overflow-hidden rounded-md border" aria-hidden="true">{#each swatches(choice.colors) as color, i (i)}<span class="flex-1" style:background={color}></span>{/each}</span>
                    <span class="flex items-center gap-1.5 text-sm font-medium">{#if choice.id === "logo"}<Icon name="sparkles" size={14} />{/if}{choice.label}</span>
                  </button>
                {/each}
              </div>
              <span class={hint}>{selectedPalette === "bawaan" ? "Bawaan: warna asli template, tanpa perubahan." : selectedPalette === "logo" ? "Diambil dari warna logo utama." : selectedPalette ? "Urutan warna: latar, judul, aksen, sorotan." : "Warna diatur sendiri."}</span>
            </div>
            <fieldset class="grid gap-3">
              <legend class="mb-1 text-sm font-medium">Atur sendiri</legend>
              <div class="grid gap-3 sm:grid-cols-2">
                {#each COLORS as color (color.key)}
                  <div class="grid gap-1">
                    <HexColorControl label={color.label} value={style[color.key]} on:change={(event) => setColor(color.key, event.detail)} />
                    <span class={hint}>{color.hint}</span>
                  </div>
                {/each}
              </div>
            </fieldset>
            {#if warnings.length}
              <Alert.Root class="border-amber-500/40" role="status">
                <Icon name="alert-triangle" size={16} class="text-amber-600 dark:text-amber-400" />
                <Alert.Title>Periksa kontrasnya</Alert.Title>
                <Alert.Description>{#each warnings as warning (warning)}<p>{warning}</p>{/each}</Alert.Description>
              </Alert.Root>
            {/if}

          {:else if current.id === "font"}
            <div class="grid gap-2">
              <span class="text-sm font-medium" id="setup-fonts">Pasangan font</span>
              <div class="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-labelledby="setup-fonts" tabindex="-1"
                onkeydown={(event) => radioKeys(event, pairIds, fontPairId, (index) => { const pair = SETUP_FONT_PAIRS[index]; style = { ...style, headlineFont: pair.headline, bodyFont: pair.body }; })}>
                {#each SETUP_FONT_PAIRS as pair (pair.id)}
                  {@const active = fontPairId === pair.id}
                  <button type="button" role="radio" aria-checked={active} tabindex={active || (!fontPairId && pair.id === "netral") ? 0 : -1} class={cn(choiceCard(active), "gap-1")} onclick={() => (style = { ...style, headlineFont: pair.headline, bodyFont: pair.body })}>
                    <span class="flex items-baseline justify-between gap-2">
                      <span class="truncate text-2xl leading-tight font-bold" style:font-family={fontStackOf(pair.headline)}>Judul berita</span>
                      <span class="text-muted-foreground shrink-0 text-xs font-medium">{pair.label}</span>
                    </span>
                    <span class="text-sm" style:font-family={fontStackOf(pair.body)}>Ringkasan dan sumber memakai font ini.</span>
                    <span class={hint}>{fontLabel(pair.headline)}{pair.body !== pair.headline ? ` + ${fontLabel(pair.body)}` : ""}. {pair.hint}</span>
                  </button>
                {/each}
              </div>
            </div>
            <fieldset class="grid gap-3">
              <legend class="mb-1 text-sm font-medium">Atur sendiri</legend>
              <div class="grid gap-3 sm:grid-cols-2">
                <div class="grid gap-1.5">
                  <Label for="setup-headline-font">Font judul</Label>
                  <NativeSelect.Root id="setup-headline-font" class="w-full" bind:value={style.headlineFont}>{#each EDITORIAL_FONT_OPTIONS as font (font.id)}<NativeSelect.Option value={font.id}>{font.label}</NativeSelect.Option>{/each}<WorkspaceFontOptions /></NativeSelect.Root>
                </div>
                <div class="grid gap-1.5">
                  <Label for="setup-body-font">Font teks</Label>
                  <NativeSelect.Root id="setup-body-font" class="w-full" bind:value={style.bodyFont}>{#each EDITORIAL_FONT_OPTIONS as font (font.id)}<NativeSelect.Option value={font.id}>{font.label}</NativeSelect.Option>{/each}<WorkspaceFontOptions /></NativeSelect.Root>
                </div>
              </div>
              <span class={hint}>Punya font sendiri? Unggah di <a href="/brand?tab=gaya" target="_blank" rel="noopener" class="text-foreground underline underline-offset-2">Brand → Gaya</a>, lalu pilih di sini. Reels Card dan Highlight hanya memakai Inter, Arial, atau Georgia.</span>
            </fieldset>

          {:else if current.id === "desain"}
            <SetupDesignStep templates={data.templates} bind:enabled={enabledTemplates} configFor={dressed} />

          {:else if current.id === "caption"}
            <SetupCaptionStep bind:draft={captionDraft} {manualStyle} />

          {:else}
            <dl class="divide-y rounded-lg border">
              {#each [
                { label: "Nama", go: 0 }, { label: "Akun", go: 0 }, { label: "Logo", go: 1 }, { label: "Warna", go: 2 }, { label: "Font", go: 3 }, { label: "Desain", go: 4 }, { label: "Caption", go: 5 },
              ] as row (row.label)}
                <div class="flex items-center gap-3 px-4 py-2.5">
                  <dt class="text-muted-foreground w-16 shrink-0 text-sm">{row.label}</dt>
                  <dd class="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-sm">
                    {#if row.label === "Nama"}<span class="truncate font-medium">{name.trim() || "—"}</span>
                    {:else if row.label === "Akun"}<span class={cn("truncate", !handles.length && "text-muted-foreground")}>{handles.length ? handles.join(" · ") : "Belum diisi"}</span>
                    {:else if row.label === "Logo"}
                      {#if brand.primaryLogoUrl}<span class="flex h-8 w-20 items-center justify-center rounded border bg-white p-1"><img class="max-h-full max-w-full object-contain" src={brand.primaryLogoUrl} alt="Logo utama" /></span>{#if brand.secondaryLogoUrl}<span class="flex h-8 w-20 items-center justify-center rounded border bg-white p-1"><img class="max-h-full max-w-full object-contain" src={brand.secondaryLogoUrl} alt="Logo kedua" /></span>{/if}
                      {:else}<span class="text-muted-foreground">Belum ada</span>{/if}
                    {:else if row.label === "Warna"}
                      <span class="flex h-6 w-24 overflow-hidden rounded border" aria-hidden="true">{#each swatches(style) as color, i (i)}<span class="flex-1" style:background={color}></span>{/each}</span>
                      <span class="text-muted-foreground truncate">{paletteChoices.find((choice) => choice.id === selectedPalette)?.label || "Diatur sendiri"}</span>
                      <span class="sr-only">Latar {style.background}, judul {style.ink}, aksen {style.accent}, sorotan {style.highlight}</span>
                    {:else if row.label === "Font"}<span class="min-w-0 truncate">{fontLabel(style.headlineFont)} + {fontLabel(style.bodyFont)}</span>
                    {:else if row.label === "Desain"}<span class="min-w-0 truncate">{designCount.map((group) => `${group.count} ${group.label}`).join(" · ")}</span>
                    {:else}<span class="min-w-0 truncate" title={captionSummary}>{captionSummary}</span>{/if}
                  </dd>
                  <Button variant="ghost" size="sm" class="shrink-0" onclick={() => go(row.go)}>Ubah<span class="sr-only">{" "}{row.label.toLowerCase()}</span></Button>
                </div>
              {/each}
            </dl>
            <div class="flex items-start gap-2 rounded-lg border p-3">
              <Checkbox id="setup-new-images" data-testid="setup-new-images" checked={newImages} onCheckedChange={(checked) => (newImagesChoice = checked === true)} class="mt-0.5" />
              <Label for="setup-new-images" class="grid gap-1 font-normal">
                <span>Pakai juga untuk gambar dan carousel baru</span>
                <span class="text-muted-foreground text-xs">Warna dan font, di Classic White, Single Image, News New, Kartu Fakta, Editorial Notes, Cinema, Pop Culture Spotlight, dan News Poster. Desain gelap tetap gelap di warna terang (dan sebaliknya): hanya font dan badge yang ikut.</span>
              </Label>
            </div>
            <div class="grid gap-2 text-sm">
              <span class="font-medium">Di mana dipakai</span>
              <ul class="text-muted-foreground grid list-disc gap-1 ps-5">
                <li>Logo dan akun: semua template yang menampilkannya.</li>
                <li>Video baru (Reels Card, Classic White, Highlight): warna langsung terpakai lewat brand kit default “{kitName}”.</li>
                {#if newImages}<li>Gambar dan carousel baru: warna dan font ikut otomatis di desain di atas.</li>
                {:else}<li>Gambar dan carousel: pilih Brand kit di editor untuk memakai warna dan font ini.</li>{/if}
                <li>Konten yang sudah ada tidak berubah.</li>
              </ul>
            </div>
          {/if}

          {#if formError}<p class="text-destructive text-sm" role="alert">{formError}</p>{/if}
        </Card.Content>

        <Card.Footer class="flex flex-wrap items-center gap-2 border-t">
          {#if step > 0}<Button variant="ghost" onclick={() => go(step - 1)}><Icon name="chevron-left" size={16} />Kembali</Button>{/if}
          <div class="ms-auto flex gap-2">
            {#if step < LAST}
              <Button onclick={() => go(step + 1)} disabled={!!uploading}>Lanjut<Icon name="chevron-right" size={16} /></Button>
            {:else}
              <Button onclick={save} disabled={saving || !!uploading} data-testid="setup-save">{saving ? "Menyimpan…" : "Simpan dan selesai"}</Button>
            {/if}
          </div>
        </Card.Footer>
      </Card.Root>

      <!-- The designs this workspace uses most, in the draft. On phones they sit above the step
           (so a colour or font chosen below shows right there), from the logo step on. -->
      <aside class={cn("min-w-0 max-lg:order-first lg:sticky lg:top-4 lg:col-span-5", step === 0 && "max-lg:hidden", wide && "hidden")} aria-label="Contoh tampilan">
        <Card.Root>
          <Card.Header>
            <Card.Title>Contoh</Card.Title>
            <Card.Description class="max-lg:sr-only">Pilihan Anda di tiga desain yang paling sering dipakai.</Card.Description>
          </Card.Header>
          <Card.Content class="grid grid-cols-3 gap-2">
            {#each previews as preview, index (index)}
              <div class="grid content-start gap-1.5">
                <span class="grid text-xs"><span class="truncate font-medium">{preview.label}</span><span class="text-muted-foreground">{preview.kind}</span></span>
                <div class="bg-muted pointer-events-none overflow-hidden rounded-lg border" aria-hidden="true">
                  <TemplatePreview template={preview.template} baseWidth={240} />
                </div>
              </div>
            {/each}
          </Card.Content>
        </Card.Root>
      </aside>
    </div>
  {/if}
</div>
