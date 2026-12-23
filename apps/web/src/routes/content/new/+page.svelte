<script lang="ts">
  import { goto } from "$app/navigation";
  import { onMount, untrack } from "svelte";
  import { page } from "$app/stores";
  import { EASY_IMAGE_TEMPLATES, IMAGE_DESIGNS, LAYERS_TEMPLATE_ID, imageDesignForTemplate, resolveTemplateConfig, templatePreviewSample, type LayerDoc } from "@ngomten/template-engine";
  import LayerTemplatePreview from "$lib/components/builder/LayerTemplatePreview.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import EditorialPreview from "$lib/components/EditorialPreview.svelte";
  import ScaledPreview from "$lib/components/ScaledPreview.svelte";
  import WorkIdentityFields from "$lib/components/WorkIdentityFields.svelte";
  import OutputFormatPicker from "$lib/components/OutputFormatPicker.svelte";
  import { frequentTemplateIds, orderByUsage, type TemplateUsage } from "$lib/template-usage";
  import PasteLinkButton from "$lib/components/PasteLinkButton.svelte";
  import FileDrop from "$lib/components/FileDrop.svelte";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import * as Card from "$lib/components/ui/card/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { Spinner } from "$lib/components/ui/spinner/index.js";
  import { Progress } from "$lib/components/ui/progress/index.js";
  import { Textarea } from "$lib/components/ui/textarea/index.js";
  import { cn } from "$lib/utils.js";
  import { FilePreviews } from "$lib/file-drop";
  import { defaultOutputPlan, OUTPUT_FORMATS, orderOutputRequests, sameOutputRequests, type OutputRequest, type OutputSourceKind, type WorkspaceTemplateChoice } from "$lib/output-formats";
  import type { WorkIdentity } from "@ngomten/shared";
  import { CONTENT_TYPE_IDS, DEFAULT_CONTENT_TYPES, isContentTypeId, type ContentTypeId } from "@ngomten/caption-engine/src/content-types";
  import { CAPTION_MODES, captionModeForType } from "@ngomten/caption-engine/src/modes";
  import { describeReading, readReference } from "@ngomten/caption-engine/src/reference";
  import { looksLikeArticle } from "$lib/article-link";
  import { forgetSourceParts, postWithRetry, prepareSourceFiles, sourceFilesInParts, uploadSourceParts, UploadError, UPLOAD_MESSAGES } from "$lib/upload";
  import { answerMessage, retryableStatus } from "$lib/upload/plan";
  import { EASY_UPLOAD_LIMITS, PIECED_UPLOAD_LIMITS, uploadLimitError } from "$lib/upload-limits";

  /**
   * Buat konten: a link first (nine in ten contents start from one), ready to type in; files, a template
   * or a text one row below it (audit D1, 23 Dec 2026). Every way has its own address (?mode=), so the
   * browser's Back returns to the link. What is optional waits in one folded card.
   */
  let { data = {} }: {
    data?: {
      templateDefaults?: Record<string, Record<string, any>>; workspaceTemplates?: WorkspaceTemplateChoice[]; templateUsage?: TemplateUsage;
      layerTemplates?: Array<{ id: string; name: string; doc: LayerDoc }>;
      disabledPlatforms?: string[];
    };
  } = $props();

  type Way = "url" | "upload" | "template" | "text";
  const OTHER_WAYS = [
    { key: "upload", label: "Gambar, video", icon: "image", description: "Foto, video, atau PDF dari perangkat" },
    { key: "template", label: "Template", icon: "templates", description: "Pilih desainnya dulu, isi belakangan" },
    { key: "text", label: "Teks", icon: "file-text", description: "Tempel naskah atau catatan" },
  ] as const;

  let workIdentity = $state<WorkIdentity>({ title: "", entityType: "anime", season: "" });
  let mode = $state<Way>("url");
  /** Template starts: single image (one page) or carousel (placeholder pages). */
  let templateFormat = $state<"single" | "carousel">("single");
  // The workspace's enabled image templates, under its names and in its order: single-image ones
  // (EASY_IMAGE_TEMPLATES) or the carousel designs.
  const enabledRows = $derived((data.workspaceTemplates || []).filter((row) => row.isActive));
  const easyTemplates = $derived(enabledRows
    .map((row) => ({ row, template: EASY_IMAGE_TEMPLATES.find((item) => item.id === row.id) }))
    .filter((entry): entry is { row: WorkspaceTemplateChoice; template: (typeof EASY_IMAGE_TEMPLATES)[number] } => Boolean(entry.template))
    .map(({ row, template }) => ({ id: template.id as string, design: template.design as string, name: row.name || template.name, doc: undefined as LayerDoc | undefined }))
  );
  // The workspace's own designs (template builder) come first, as "layer:<id>".
  const layerChoices = $derived((data.layerTemplates || []).map((template) => ({ id: `layer:${template.id}`, design: "layers", name: template.name, doc: template.doc as LayerDoc })));
  const carouselTemplates = $derived(enabledRows
    .map((row) => ({ row, design: IMAGE_DESIGNS.find((item) => item.id === row.id && (item.allowedModes as readonly string[]).includes("carousel")) }))
    .filter((entry) => Boolean(entry.design) && imageDesignForTemplate(entry.row.id))
    .map(({ row, design }) => ({ id: row.id, design: imageDesignForTemplate(row.id)!, name: row.name || design!.name })));
  // Builder designs with more than one page are carousels too.
  // "Sering dipakai" first (and selected first), then the workspace's own designs and the rest.
  const frequentIds = $derived(frequentTemplateIds(data.templateUsage));
  type TemplateChoice = { id: string; design: string; name: string; doc?: LayerDoc };
  const shownTemplates = $derived(orderByUsage<TemplateChoice>(templateFormat === "carousel"
    ? [...layerChoices.filter((choice) => (choice.doc.pages?.length ?? 0) > 0), ...carouselTemplates]
    : [...layerChoices, ...easyTemplates], (template) => template.id, data.templateUsage));
  let easyTemplateId = $state(untrack(() => shownTemplates[0]?.id || ""));
  $effect.pre(() => {
    if (!shownTemplates.some((template) => template.id === easyTemplateId)) easyTemplateId = shownTemplates[0]?.id || "";
  });
  /** Built-in defaults plus the admin-saved default, the same layering a new output gets. */
  const easyStyle = (id: string) => { const d = resolveTemplateConfig(id, data.templateDefaults?.[id]) as Record<string, any>; return { ...d, ...(d.editorialStyle || {}) }; };
  let sourceUrl = $state("");
  let sourceText = $state("");
  let context = $state("");
  // Tipe konten (Berita / Reupload adegan / Fan–AI): the caption's headline pattern and the design's
  // tagline follow it. The last choice is remembered on this device.
  const TYPE_MEMORY = "ngomten:content-type";
  let contentType = $state<ContentTypeId>("news");
  $effect(() => { try { const saved = localStorage.getItem(TYPE_MEMORY); if (isContentTypeId(saved)) contentType = saved; } catch { /* no storage */ } });
  function pickType(type: ContentTypeId) { contentType = type; try { localStorage.setItem(TYPE_MEMORY, type); } catch { /* no storage */ } }
  // Referensi: what the text itself names ("Anime: Frieren", "Tipe: berita"). A typed tipe selects
  // the Tipe konten for this content (the remembered choice stays as it was).
  const readingLine = $derived(describeReading(readReference(context)));
  function readTypedType(text: string) { const typed = readReference(text).contentType; if (typed) contentType = typed; }
  let sourceFiles = $state.raw<File[]>([]);
  // The first picture chosen stands in the template examples.
  const previews = new FilePreviews();
  onMount(() => () => previews.clear());
  const samplePicture = $derived(previews.of(sourceFiles.find((file) => file.type.startsWith("image/"))) || undefined);
  let imageMode = $state<"single" | "carousel">("single");
  /** What the address asks for (?imageMode=); more than one picture is a carousel anyway. */
  let askedImageMode: "single" | "carousel" = "single";
  const variantId = "classic";
  let imageTemplateId = $state("tmpl_classic_white_images");
  let isSubmitting = $state(false);
  /** Percent of the files sent (null when nothing is being sent). */
  let uploadPercent = $state<number | null>(null);
  /** "Menunggu koneksi internet…" and the like while the files are sent. */
  let uploadNotice = $state("");
  let preparingFiles = $state(false);
  let errorMessage = $state("");
  /** The last attempt broke off on the connection: "Coba lagi" continues it (sent pieces stay on the server). */
  let canRetry = $state(false);
  const newsNewTemplateId = "tmpl_news_new_images";

  // "Buat juga": the outputs this source starts with. Untouched, it is exactly the single default output.
  // A web article link (not a post or video) is read by Bedah and starts as a carousel.
  const articleUrl = $derived(mode === "url" && looksLikeArticle(sourceUrl));
  const sourceKind = $derived((mode === "url" ? (articleUrl ? "article" : "video")
    : mode === "upload" && sourceFiles.length > 0 && sourceFiles.every((file) => file.type.startsWith("image/")) ? "image"
    : mode === "upload" && sourceFiles.some((file) => file.type.startsWith("video/") || /\.(mp4|mov|m4v|webm|mkv)$/i.test(file.name)) ? "video"
    : "none") as OutputSourceKind);
  const defaultPlan = $derived(defaultOutputPlan(sourceKind, imageMode, imageTemplateId, data.workspaceTemplates || []));
  let touchedPlan = $state<OutputRequest[]>([]);
  let planTouched = $state(false);
  let planKind = "";
  // A new mode or kind of source starts from its default plan again.
  $effect.pre(() => {
    const kind = `${mode}:${sourceKind}`;
    if (kind !== planKind) { planKind = kind; planTouched = false; }
  });
  const outputPlan = $derived(planTouched ? touchedPlan : defaultPlan);
  const showOutputPlan = $derived(mode === "url" || mode === "text" || (mode === "upload" && sourceFiles.length > 0));
  const singleTemplate = $derived(IMAGE_DESIGNS.find((template) => template.id === outputPlan.find((request) => request.format === "single")?.templateId));
  const planNotes = $derived(sourceKind === "article"
    ? { carousel: "Teks dan gambar halaman diisi dari artikel.", single: "Teks dan gambar diisi dari artikel.", video: "Artikel tidak punya video; reels dilewati." }
    : sourceKind === "image"
    ? (singleTemplate && sourceFiles.length > (singleTemplate.maxSingleSources || 1) ? { single: `Memakai ${singleTemplate.maxSingleSources || 1} gambar pertama.` } : {})
    : { carousel: "Gambar dipilih di editor setelah source siap.", single: "Gambar dipilih di editor setelah source siap." });
  function changeOutputPlan(next: OutputRequest[]) {
    touchedPlan = next;
    planTouched = true;
    // The first image output also drives the upload's image hints and legacy fields.
    const image = next.find((request) => request.format !== "video");
    if (sourceKind === "image" && image) { imageMode = image.format as typeof imageMode; imageTemplateId = image.templateId; }
  }

  // Shortcuts deep-link here: ?mode=url|upload|text&imageMode=single|carousel&template=<id>.
  let appliedSearch: string | null = null;
  untrack(() => applySearchParams($page.url.searchParams));
  $effect.pre(() => {
    const url = $page.url;
    if (url.search !== appliedSearch) untrack(() => applySearchParams(url.searchParams));
  });
  function applySearchParams(params: URLSearchParams) {
    appliedSearch = $page.url.search;
    const nextMode = params.get("mode");
    mode = nextMode === "template" || nextMode === "upload" || nextMode === "text" ? nextMode : "url";
    errorMessage = "";
    if (mode === "template" && params.get("imageMode") === "carousel") templateFormat = "carousel";
    const picked = (mode === "template" && templateFormat === "carousel" ? carouselTemplates : easyTemplates).find((item) => item.id === params.get("template"));
    if (mode === "template" && picked) easyTemplateId = picked.id;
    const layer = params.get("layer");
    if (mode === "template" && layer && layerChoices.some((item) => item.id === `layer:${layer}`)) { templateFormat = "single"; easyTemplateId = `layer:${layer}`; }
    const nextImageMode = params.get("imageMode");
    if (nextImageMode === "single" || nextImageMode === "carousel") imageMode = askedImageMode = nextImageMode;
    const template = IMAGE_DESIGNS.find((item) => item.id === params.get("template") && item.allowedModes.includes(imageMode));
    if (template) imageTemplateId = template.id;
    else if (imageMode === "carousel" && imageTemplateId === newsNewTemplateId) imageTemplateId = "tmpl_classic_white_images";
  }

  async function startFromTemplate() {
    if (!easyTemplateId) { errorMessage = "Pilih template terlebih dahulu."; return; }
    isSubmitting = true;
    try {
      const response = await fetch("/api/content", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(easyTemplateId.startsWith("layer:")
        ? { sourceType: "template", imageTemplateId: LAYERS_TEMPLATE_ID, layerTemplateId: easyTemplateId.slice(6), imageMode: templateFormat }
        : { sourceType: "template", imageTemplateId: easyTemplateId, imageMode: templateFormat }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.message || "Gagal membuat konten dari template.");
      await goto(`/content/${body.content.id}${body.outputs?.[0]?.id ? `?output=${body.outputs[0].id}` : ""}`);
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : "Gagal membuat konten dari template.";
      isSubmitting = false;
    }
  }

  function filesChanged() {
    errorMessage = "";
    // Outputs picked by hand stay as picked, whatever the number of files.
    if (planTouched) return;
    if (sourceFiles.length < 2) imageMode = askedImageMode;
    else if (sourceFiles.length > 3 || imageTemplateId !== newsNewTemplateId) imageMode = "carousel";
    if (imageMode === "carousel" && imageTemplateId === newsNewTemplateId) imageTemplateId = "tmpl_classic_white_images";
  }

  // --- The field of this way is ready to type in. Not on a phone: its keyboard would cover the other ways. ---
  let linkInput = $state<HTMLInputElement | null>(null);
  let textInput = $state<HTMLTextAreaElement | null>(null);
  $effect(() => {
    const field = mode === "url" ? linkInput : mode === "text" ? textInput : null;
    if (field && matchMedia("(pointer: fine)").matches) field.focus({ preventScroll: true });
  });

  // --- "Referensi, tipe, dan desain": folded for a link (one in five gets a Referensi), open for files
  // and text, which say less about themselves. How it was last left is remembered on this device. ---
  const OPTIONS_MEMORY = "ngomten:new-options";
  const optionsKind = () => (mode === "url" ? "link" : "file");
  const lastLeft = (): Record<string, boolean> => { try { return JSON.parse(localStorage.getItem(OPTIONS_MEMORY) || "{}") || {}; } catch { return {}; } };
  let optionsOpen = $state(untrack(() => mode !== "url"));
  /** Filled when first opened, and kept after that. */
  let optionsSeen = $state(untrack(() => mode !== "url"));
  $effect(() => { const kind = optionsKind(); optionsOpen = lastLeft()[kind] ?? kind !== "link"; });
  $effect.pre(() => { if (optionsOpen) optionsSeen = true; });
  function rememberOptions(open: boolean) { try { localStorage.setItem(OPTIONS_MEMORY, JSON.stringify({ ...lastLeft(), [optionsKind()]: open })); } catch { /* no storage */ } }
  const templateName = (request: OutputRequest) => (request.templateId.startsWith("layer:")
    ? data.layerTemplates?.find((template) => `layer:${template.id}` === request.templateId)
    : data.workspaceTemplates?.find((template) => template.id === request.templateId))?.name?.replace(/\s*\(\d+\s*[×x]\s*\d+\)$/, "") || OUTPUT_FORMATS.find((format) => format.id === request.format)?.label || "";
  /** What the folded card holds, in one line. */
  const optionsLine = $derived([context.trim() ? "Referensi diisi" : "", DEFAULT_CONTENT_TYPES[contentType].label, ...orderOutputRequests(outputPlan).map(templateName)].filter(Boolean).join(" · "));

  async function handleSubmit() {
    errorMessage = "";
    if (mode === "template") return startFromTemplate();
    if (mode === "url" && !sourceUrl.trim()) {
      errorMessage = "Masukkan link post, video, atau artikel yang ingin diproses.";
      return;
    }
    if (articleUrl && !outputPlan.some((request) => request.format !== "video")) {
      errorMessage = "Pilih template carousel atau gambar tunggal untuk artikel ini.";
      optionsOpen = true;
      return;
    }
    if (mode === "text" && !sourceText.trim()) {
      errorMessage = "Tulis atau tempel teks yang ingin dijadikan konten.";
      return;
    }
    if (mode === "upload" && sourceFiles.length === 0) {
      errorMessage = "Pilih file gambar atau video terlebih dahulu.";
      return;
    }
    // Only send a plan the user changed, so the default path stays exactly as before.
    const orderedPlan = orderOutputRequests(outputPlan);
    // An article always sends its plan: its pages are made right away for Bedah to fill.
    const requestedOutputs = orderedPlan.length > 0 && (articleUrl || planTouched || !sameOutputRequests(orderedPlan, defaultPlan)) ? orderedPlan : undefined;
    // A requested single image uses the first images it can hold; only the default path rejects extras.
    if (!requestedOutputs && mode === "upload" && imageMode === "single" && imageTemplateId === newsNewTemplateId && sourceFiles.length > 3) {
      errorMessage = "Template News New menerima maksimal 3 gambar untuk satu output.";
      return;
    }

    isSubmitting = true;
    canRetry = false;
    try {
      // Photos are shrunk first (lib/upload), so the limits apply to what is sent. Files that add
      // up to more than 5 MB go in pieces that resume after a dropped connection.
      let files = sourceFiles;
      if (mode === "upload") {
        preparingFiles = true;
        files = await prepareSourceFiles(sourceFiles).finally(() => (preparingFiles = false));
      }
      const pieced = mode === "upload" && sourceFilesInParts(files);
      const limitMessage = mode === "upload" ? uploadLimitError(files, pieced ? PIECED_UPLOAD_LIMITS : EASY_UPLOAD_LIMITS) : null;
      if (limitMessage) throw new UploadError(limitMessage);

      let body: FormData | string;
      if (mode === "upload") {
        const form = new FormData();
        uploadPercent = 0;
        if (pieced) {
          const ids = await uploadSourceParts(files, (value, notice) => { uploadPercent = value; uploadNotice = notice; });
          for (const id of ids) form.append("sourceUploads", id);
        } else {
          files.forEach((file) => form.append("sourceFiles", file));
        }
        form.set("context", context);
        form.set("workIdentity", JSON.stringify(workIdentity));
        if (contentType) form.set("contentType", contentType);
        if (sourceText.trim()) form.set("sourceText", sourceText);
        if (files.every((file) => file.type.startsWith("image/"))) {
          form.set("imageMode", imageMode);
          form.set("variantId", variantId);
          form.set("imageTemplateId", imageTemplateId);
        }
        if (requestedOutputs) form.set("outputs", JSON.stringify(requestedOutputs));
        body = form;
      } else {
        body = JSON.stringify({
          sourceType: mode,
          workIdentity,
          sourceUrl: mode === "url" ? sourceUrl.trim() : undefined,
          sourceText: mode === "text" ? sourceText.trim() : undefined,
          context: context.trim() || undefined,
          outputs: requestedOutputs,
          contentType: contentType || undefined,
        });
      }

      // Pieces are on the server by now; the form itself is retried after a dropped connection.
      const response = await postWithRetry("/api/content", body, { json: typeof body === "string", onProgress: pieced ? undefined : (value) => { uploadPercent = value; } });
      if (response.status === 0) throw new UploadError(UPLOAD_MESSAGES.dropped, { retryable: true });
      if (response.status < 200 || response.status >= 300) throw new UploadError(answerMessage(response.body, "Konten gagal dibuat."), { retryable: retryableStatus(response.status) });
      if (pieced) forgetSourceParts(files);
      const result = response.body;
      const query = new URLSearchParams(result.created ? {} : { existing: "1" });
      if (result.outputs?.[0]?.id) query.set("output", result.outputs[0].id);
      await goto(`/content/${result.content.id}${query.size ? `?${query}` : ""}`);
    } catch (error: any) {
      errorMessage = error?.message || "Konten gagal dibuat. Coba lagi.";
      canRetry = error instanceof UploadError && error.retryable;
    } finally {
      isSubmitting = false;
      uploadPercent = null;
      uploadNotice = "";
    }
  }
  // YouTube links when this server turns them off (DISABLED_VIDEO_PLATFORMS): say so before the editor submits one.
  const youtubeLink = $derived((data.disabledPlatforms || []).includes("youtube") && /^(https?:\/\/)?([a-z0-9-]+\.)?(youtube\.com|youtu\.be)(\/|$)/i.test(sourceUrl.trim()));
</script>

<svelte:head><title>Buat konten · Ngomten</title></svelte:head>

<!-- Phones: room for the bar with Mulai, which stays above the bottom navigation. -->
<div data-slot="page" class="grid w-full max-w-4xl gap-4 max-md:pb-20">
  <PageHeader title="Buat konten" description="Tempel link dari X, TikTok, Facebook, atau artikel web, lalu caption dan desain disiapkan." />

  {#if errorMessage}
    <Alert.Root variant="destructive" aria-live="polite">
      <Icon name="alert-triangle" /><Alert.Description>{errorMessage}</Alert.Description>
      {#if canRetry && !isSubmitting}
        <Button variant="outline" size="sm" class="col-start-2 mt-2 justify-self-start" onclick={handleSubmit}><Icon name="refresh" />Coba lagi</Button>
      {/if}
    </Alert.Root>
  {/if}

  <Card.Root class="max-sm:[--card-spacing:--spacing(4)]">
    <Card.Content class="grid min-w-0 gap-4">
      {#if mode !== "url"}
        <a href="/content/new" class="text-muted-foreground hover:text-foreground -mb-1 inline-flex w-fit items-center gap-1.5 text-sm font-medium no-underline max-md:min-h-11"><Icon name="arrow-left" size={15} />Mulai dari link</a>
      {/if}

      {#if mode === "url"}
        <div class="grid gap-2">
          <Label for="sourceUrl">Link post, video, atau artikel</Label>
          <!-- A form of its own: Enter (Go on a phone keyboard) starts. -->
          <form class="flex gap-2 max-sm:flex-col" novalidate onsubmit={(event) => { event.preventDefault(); if (!isSubmitting && !youtubeLink) void handleSubmit(); }}>
            <Input bind:ref={linkInput} id="sourceUrl" type="url" inputmode="url" enterkeyhint="go" autocomplete="off" bind:value={sourceUrl} placeholder="https://x.com/akun/status/…" aria-invalid={youtubeLink || undefined} aria-describedby={youtubeLink || articleUrl ? "sourceUrl-hint" : undefined} class="h-11" />
            <!-- iPhone has no share target for web apps: copy the post's link, then paste it here. -->
            <PasteLinkButton label="Tempel dari clipboard" class="h-11" onlink={(link) => (sourceUrl = link)} />
          </form>
          {#if youtubeLink}
            <p id="sourceUrl-hint" class="text-destructive text-xs" role="alert">Link YouTube dimatikan di server ini karena YouTube menolak unduhan dari server. Unduh videonya, lalu mulai dari <a href="/content/new?mode=upload" class="underline underline-offset-2">gambar atau video</a>.</p>
          {:else if articleUrl}
            <p id="sourceUrl-hint" class="text-xs"><Icon name="sparkles" size={13} class="me-1 inline" />Link artikel: dibedah dengan AI. Teks halaman, fakta, dan gambar diambil dari artikel (dicek di web), lalu caption ditulis. Bahan dari artikel tersimpan di menu Konten → Sumber.</p>
          {/if}
        </div>
        <nav class="grid gap-3" aria-label="Cara mulai lain" inert={isSubmitting}>
          <p class="text-muted-foreground before:bg-border after:bg-border flex items-center gap-3 text-xs before:h-px before:flex-1 after:h-px after:flex-1">atau mulai dari</p>
          <div class="grid grid-cols-3 gap-2">
            {#each OTHER_WAYS as way (way.key)}
              <Button variant="outline" href="/content/new?mode={way.key}" class="h-auto min-h-16 flex-col justify-center gap-1.5 px-2 py-3 whitespace-normal sm:justify-start sm:gap-3 sm:px-3 sm:text-start md:flex-row" data-testid="way-{way.key}">
                <Icon name={way.icon} size={18} />
                <span class="grid min-w-0 gap-0.5 text-center text-xs font-medium sm:text-sm md:text-start">{way.label}<span class="text-muted-foreground hidden text-xs font-normal md:block">{way.description}</span></span>
              </Button>
            {/each}
          </div>
        </nav>
      {:else if mode === "upload"}
        <div class="grid min-w-0 gap-2">
          <Label for="sourceFile">Gambar atau video</Label>
          <FileDrop id="sourceFile" multiple accept="video/*,image/*,.pdf" bind:files={sourceFiles} onchange={filesChanged} disabled={isSubmitting}
            label="Pilih gambar atau video" hint="Satu gambar jadi Gambar tunggal, beberapa gambar jadi Carousel, video jadi Reels." />
          <p class="text-muted-foreground text-xs">File yang sama membuka konten yang sudah ada.{outputPlan.some((request) => request.templateId === newsNewTemplateId) ? " Satu hingga tiga gambar disusun menjadi satu desain; urutan panel dan crop diatur setelah draft dibuat." : ""}</p>
        </div>
      {:else if mode === "text"}
        <div class="grid gap-2">
          <Label for="sourceText">Teks sumber</Label>
          <Textarea bind:ref={textInput} id="sourceText" bind:value={sourceText} rows={6} placeholder="Tempel materi, kutipan, atau catatan sumber…" class="min-h-36" />
        </div>
      {:else}
        <fieldset class="grid min-w-0 gap-3">
          <legend class="mb-1 text-sm font-medium">Pilih template</legend>
          <div class="flex flex-wrap gap-2" role="group" aria-label="Format template">
            <Button size="sm" variant={templateFormat === "single" ? "default" : "outline"} aria-pressed={templateFormat === "single"} onclick={() => (templateFormat = "single")}>Gambar tunggal</Button>
            <Button size="sm" variant={templateFormat === "carousel" ? "default" : "outline"} aria-pressed={templateFormat === "carousel"} onclick={() => (templateFormat = "carousel")}>Carousel</Button>
          </div>
          <p class="text-muted-foreground text-xs">Tanpa link atau konteks. Template terbuka dengan contoh isi; ganti gambar dan judulnya di editor.{templateFormat === "single" ? "" : " Carousel mulai dengan dua halaman."} Template Reels butuh video: mulai dari <a href="/content/new?mode=upload" class="underline underline-offset-2">gambar atau video</a>.</p>
          {#if !shownTemplates.length}<p class="text-muted-foreground text-xs" role="note">Belum ada template {templateFormat === "single" ? "gambar tunggal" : "carousel"} yang aktif di workspace ini. Admin workspace bisa menambahkannya dari Bank template.</p>{/if}
          <div class="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {#each shownTemplates as template (template.id)}
              {@const selected = easyTemplateId === template.id}
              <button type="button" aria-pressed={selected} onclick={() => (easyTemplateId = template.id)} ondblclick={startFromTemplate}
                class={cn("bg-card hover:border-foreground/30 grid min-w-0 content-start gap-2 rounded-lg border p-2 text-left", selected && "border-foreground ring-foreground ring-1")}>
                <span class="pointer-events-none block overflow-hidden rounded-md" aria-hidden="true">
                  {#if "doc" in template && template.doc}
                    <LayerTemplatePreview doc={template.doc} />
                  {:else}
                    <ScaledPreview baseWidth={240} ratio={["bincang", "stiker", "cahaya", "arcade"].includes(template.design) ? `1080 / ${easyStyle(template.id).height || 1440}` : "4 / 5"}><EditorialPreview input={{ design: template.design as any, ...templatePreviewSample(template.id, { headline: "Judul berita di sini", category: "BERITA", source: "© Pemilik karya" }), style: easyStyle(template.id) }} /></ScaledPreview>
                  {/if}
                </span>
                <strong class="block truncate text-xs font-semibold">{template.name}</strong>
                {#if template.design === "layers"}<span class="text-muted-foreground -mt-1 block text-[11px]">Template buatan</span>
                {:else if frequentIds.includes(template.id)}<span class="text-muted-foreground -mt-1 block text-[11px]">Sering dipakai</span>{/if}
              </button>
            {/each}
          </div>
        </fieldset>
      {/if}
    </Card.Content>
  </Card.Root>

  {#if mode !== "template"}
    <Card.Root class="gap-0 py-0 max-sm:[--card-spacing:--spacing(4)]" data-testid="new-options">
      <details class="group" bind:open={optionsOpen}>
        <summary class="hover:bg-muted/40 flex min-h-16 cursor-pointer list-none items-center justify-between gap-3 px-(--card-spacing) py-3 [&::-webkit-details-marker]:hidden" onclick={() => rememberOptions(!optionsOpen)}>
          <span class="grid min-w-0 gap-0.5"><span class="text-sm font-medium">Referensi, tipe, dan desain</span><span class="text-muted-foreground truncate text-sm" data-testid="options-line">{context.trim() || planTouched ? "" : "Opsional. "}{optionsLine}</span></span>
          <Icon name="chevron-down" size={16} class="text-muted-foreground shrink-0 transition-transform group-open:rotate-180" />
        </summary>
        {#if optionsSeen}
        <div class="grid min-w-0 gap-6 px-(--card-spacing) pt-2 pb-(--card-spacing)">
          <div class="grid gap-2">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <Label for="context">Referensi</Label>
              <span class="text-muted-foreground text-xs">Opsional</span>
            </div>
            <Textarea id="context" bind:value={context} oninput={(event) => readTypedType(event.currentTarget.value)} rows={3} placeholder={"Tulis atau tempel bahan caption dan judul.\nNama karya dan tipe boleh ditulis di sini, misalnya:\nAnime: Frieren\nTipe: berita"} class="min-h-24" />
            <!-- What the first caption is written with: a reference is followed; else the mode of the Tipe konten. -->
            <p class="text-muted-foreground text-xs" data-testid="reference-hint">
              {#if context.trim()}Caption pertama mengikuti teks ini (mode {CAPTION_MODES.referensi.label}).{readingLine ? ` ${readingLine}.` : ""}
              {:else if mode === "upload"}Kosongkan untuk langsung mendesain; caption dibuat nanti dari editor.
              {:else}Kosong: caption pertama ditulis dari sumbernya dengan mode {CAPTION_MODES[captionModeForType(contentType)].label}. Mode bisa diganti di Caption.{/if}
            </p>
          </div>

          <fieldset class="grid gap-2">
            <legend class="text-sm font-medium">Tipe konten</legend>
            <div class="seg" role="group" aria-label="Tipe konten" data-testid="content-type">
              {#each CONTENT_TYPE_IDS as id (id)}
                <button type="button" aria-pressed={contentType === id} onclick={() => pickType(id)}>{DEFAULT_CONTENT_TYPES[id].label}</button>
              {/each}
            </div>
            <p class="text-muted-foreground text-xs">{DEFAULT_CONTENT_TYPES[contentType].hint} Mengatur pola judul, tagline desain, dan aturan caption; bisa diubah lagi di Caption → Opsi lain.</p>
          </fieldset>

          {#if showOutputPlan}
            <OutputFormatPicker frequentIds={frequentIds} value={outputPlan} minSelected={defaultPlan.length > 0 ? 1 : 0} workspaceTemplates={data.workspaceTemplates || []} layerTemplates={(data.layerTemplates || []).map((template) => ({ id: template.id, name: template.name, pages: 1 + (template.doc.pages?.length ?? 0), format: template.doc.format }))} disabled={isSubmitting} notes={planNotes}
              layerDocs={Object.fromEntries((data.layerTemplates || []).map((template) => [`layer:${template.id}`, template.doc as LayerDoc]))}
              sample={{ headline: context.trim().split("\n")[0]?.slice(0, 120) || "", imageUrl: samplePicture }}
              on:change={(event) => changeOutputPlan(event.detail)} />
          {/if}

          <details class="group/karya rounded-lg border px-4">
            <summary class="flex min-h-12 cursor-pointer list-none items-center justify-between text-sm font-medium [&::-webkit-details-marker]:hidden">Identitas karya<Icon name="chevron-down" size={16} class="transition-transform group-open/karya:rotate-180" /></summary>
            <div class="grid gap-4 pb-4">
              <WorkIdentityFields bind:value={workIdentity} disabled={isSubmitting} legend={false} />
            </div>
          </details>
        </div>
        {/if}
      </details>
    </Card.Root>
  {/if}

  <!-- The template grid is long: there the bar stays in view on a computer too. -->
  <div data-testid="create-actions" class={cn("max-md:bg-background grid gap-2 max-md:fixed max-md:inset-x-0 max-md:bottom-(--bottom-nav) max-md:z-10 max-md:border-t max-md:px-3 max-md:py-2.5",
    mode === "template" && "md:bg-background/95 md:supports-backdrop-filter:bg-background/80 md:sticky md:bottom-0 md:z-10 md:-mx-1 md:rounded-lg md:border md:px-4 md:py-3 md:shadow-sm md:backdrop-blur")}>
    {#if isSubmitting && uploadPercent !== null && uploadPercent < 100}
      <div class="grid gap-1.5" role="status" aria-live="polite">
        <Progress value={uploadPercent} max={100} aria-label="Unggahan file" />
        <p class="text-muted-foreground text-xs">{uploadNotice || "Biarkan halaman ini terbuka sampai unggahan selesai."}</p>
      </div>
    {/if}
    <div class="flex items-center justify-end gap-2">
      {#if mode === "template"}<span class="text-muted-foreground me-auto min-w-0 truncate text-sm max-md:hidden">{shownTemplates.find((template) => template.id === easyTemplateId)?.name ?? ""}</span>{/if}
      <!-- On a phone the bottom navigation is the way out. -->
      <Button variant="ghost" href="/content" class="text-muted-foreground max-md:hidden">Batal</Button>
      <Button onclick={handleSubmit} disabled={isSubmitting || (mode === "url" && youtubeLink)} aria-busy={isSubmitting} class="min-h-11 max-md:flex-1 md:min-w-32">
        {#if isSubmitting}
          <Spinner aria-hidden="true" />{mode === "template" ? "Menyiapkan template…" : preparingFiles ? "Menyiapkan file…" : uploadPercent !== null && uploadPercent < 100 ? `Mengunggah ${uploadPercent}%…` : "Menyimpan sumber…"}
        {:else}
          <Icon name="sparkles" size={16} />{mode === "template" ? "Mulai dengan template ini" : mode === "upload" && sourceFiles.length > 1 && sourceFiles.every((file) => file.type.startsWith("image/")) ? "Buat carousel" : "Mulai"}
        {/if}
      </Button>
    </div>
  </div>
</div>
