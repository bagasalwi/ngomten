<script lang="ts">
  import { goto } from "$app/navigation";
  import { onMount } from "svelte";
  import { page } from "$app/stores";
  import { EASY_IMAGE_TEMPLATES, IMAGE_DESIGNS, resolveTemplateConfig } from "@mokusocial/template-engine";
  import Icon from "$lib/components/Icon.svelte";
  import EditorialPreview from "$lib/components/EditorialPreview.svelte";
  import ScaledPreview from "$lib/components/ScaledPreview.svelte";

  import WorkIdentityFields from "$lib/components/WorkIdentityFields.svelte";
  import EasyCreate from "$lib/components/EasyCreate.svelte";
  import OutputFormatPicker from "$lib/components/OutputFormatPicker.svelte";
  import { defaultOutputPlan, orderOutputRequests, sameOutputRequests, type OutputRequest, type OutputSourceKind, type WorkspaceTemplateChoice } from "$lib/output-formats";
  import type { WorkIdentity } from "@mokusocial/shared";
  let workIdentity: WorkIdentity = { title: "", entityType: "anime", season: "" };

  /** Easy mode ("Mode mudah", the default for creators) first; the other modes are the full options. */
  export let data: {
    templateDefaults?: Record<string, Record<string, any>>; workspaceTemplates?: WorkspaceTemplateChoice[];
    easyTemplates?: Array<{ id: string; name: string; type: string; defaultConfig?: Record<string, any> | null }>;
    templateUses?: Record<string, number>; editorMode?: "easy" | "full";
  } = {};
  let mode: "easy" | "template" | "url" | "upload" | "text" = data.editorMode === "easy" ? "easy" : "url";
  // Easy mode offers the workspace's enabled single-image templates, under its names and in its order.
  $: easyTemplates = (data.workspaceTemplates || []).filter((row) => row.isActive)
    .map((row) => ({ row, template: EASY_IMAGE_TEMPLATES.find((item) => item.id === row.id) }))
    .filter((entry): entry is { row: WorkspaceTemplateChoice; template: (typeof EASY_IMAGE_TEMPLATES)[number] } => Boolean(entry.template))
    .map(({ row, template }) => ({ ...template, name: row.name || template.name }));
  let easyTemplateId = "";
  $: if (!easyTemplates.some((template) => template.id === easyTemplateId)) easyTemplateId = easyTemplates[0]?.id || "";
  /** Built-in defaults plus the admin-saved default, the same layering a new output gets. */
  const easyStyle = (id: string) => { const d = resolveTemplateConfig(id, data.templateDefaults?.[id]) as Record<string, any>; return { ...d, ...(d.editorialStyle || {}) }; };
  let sourceUrl = "";
  let sourceText = "";
  let context = "";
  let sourceFiles: File[] = [];
  let previewUrls: string[] = [];
  let imageMode: "single" | "carousel" = "single";
  let variantId = "classic";
  let imageTemplateId = "tmpl_mokultur_white_images";
  let isSubmitting = false;
  let errorMessage = "";
  const newsNewTemplateId = "tmpl_mokultur_news_new_images";

  // "Buat juga": the outputs this source starts with. Untouched, it is exactly the single default output.
  $: sourceKind = (mode === "url" ? "video"
    : mode === "upload" && sourceFiles.length > 0 && sourceFiles.every((file) => file.type.startsWith("image/")) ? "image"
    : mode === "upload" && sourceFiles.some((file) => file.type.startsWith("video/") || /\.(mp4|mov|m4v|webm|mkv)$/i.test(file.name)) ? "video"
    : "none") as OutputSourceKind;
  $: defaultPlan = defaultOutputPlan(sourceKind, imageMode, imageTemplateId, data.workspaceTemplates || []);
  let outputPlan: OutputRequest[] = [];
  let planTouched = false;
  let planKind = "";
  $: if (`${mode}:${sourceKind}` !== planKind) { planKind = `${mode}:${sourceKind}`; planTouched = false; }
  $: if (!planTouched) outputPlan = defaultPlan;
  $: showOutputPlan = mode === "url" || mode === "text" || (mode === "upload" && sourceFiles.length > 0);
  $: singleTemplate = IMAGE_DESIGNS.find((template) => template.id === outputPlan.find((request) => request.format === "single")?.templateId);
  $: planNotes = sourceKind === "image"
    ? (singleTemplate && sourceFiles.length > (singleTemplate.maxSingleSources || 1) ? { single: `Memakai ${singleTemplate.maxSingleSources || 1} gambar pertama.` } : {})
    : { carousel: "Gambar dipilih di editor setelah source siap.", single: "Gambar dipilih di editor setelah source siap." };
  function changeOutputPlan(next: OutputRequest[]) {
    outputPlan = next;
    planTouched = true;
    // The first image output also drives the upload's image hints and legacy fields.
    const image = next.find((request) => request.format !== "video");
    if (sourceKind === "image" && image) { imageMode = image.format as typeof imageMode; imageTemplateId = image.templateId; }
  }

  // Shortcuts deep-link here: ?mode=url|upload|text&imageMode=single|carousel&template=<id>.
  let appliedSearch: string | null = null;
  $: if ($page.url.search !== appliedSearch) applySearchParams($page.url.searchParams);
  function applySearchParams(params: URLSearchParams) {
    appliedSearch = $page.url.search;
    const nextMode = params.get("mode");
    if (nextMode === "easy" || nextMode === "template" || nextMode === "url" || nextMode === "upload" || nextMode === "text") mode = nextMode;
    const easy = easyTemplates.find((item) => item.id === params.get("template"));
    if (mode === "template" && easy) easyTemplateId = easy.id;
    const nextImageMode = params.get("imageMode");
    if (nextImageMode === "single" || nextImageMode === "carousel") imageMode = nextImageMode;
    const template = IMAGE_DESIGNS.find((item) => item.id === params.get("template") && item.allowedModes.includes(imageMode));
    if (template) imageTemplateId = template.id;
    else if (imageMode === "carousel" && imageTemplateId === newsNewTemplateId) imageTemplateId = "tmpl_mokultur_white_images";
  }

  async function startFromTemplate() {
    if (!easyTemplateId) { errorMessage = "Pilih template terlebih dahulu."; return; }
    isSubmitting = true;
    try {
      const response = await fetch("/api/content", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sourceType: "template", imageTemplateId: easyTemplateId }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.message || "Gagal membuat konten dari template.");
      await goto(`/content/${body.content.id}`);
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : "Gagal membuat konten dari template.";
      isSubmitting = false;
    }
  }

  function selectMode(nextMode: typeof mode) {
    mode = nextMode;
    errorMessage = "";
  }

  function handleFileChange(event: Event) {
    previewUrls.forEach((url) => URL.revokeObjectURL(url));
    sourceFiles = Array.from((event.currentTarget as HTMLInputElement).files || []);
    previewUrls = sourceFiles.filter((file) => file.type.startsWith("image/")).map((file) => URL.createObjectURL(file));
    if (sourceFiles.length > 3 || (sourceFiles.length > 1 && imageTemplateId !== newsNewTemplateId)) imageMode = "carousel";
    if (imageMode === "carousel" && imageTemplateId === newsNewTemplateId) imageTemplateId = "tmpl_mokultur_white_images";
  }

  onMount(() => () => previewUrls.forEach((url) => URL.revokeObjectURL(url)));

  async function handleSubmit() {
    errorMessage = "";
    if (mode === "template") return startFromTemplate();
    if (mode === "url" && !sourceUrl.trim()) {
      errorMessage = "Masukkan link post atau video yang ingin diproses.";
      return;
    }
    if (mode === "text" && !sourceText.trim()) {
      errorMessage = "Masukkan source text yang akan dijadikan content.";
      return;
    }
    if (mode === "upload" && sourceFiles.length === 0) {
      errorMessage = "Pilih file source terlebih dahulu.";
      return;
    }
    if (mode === "upload" && !context.trim() && !sourceText.trim()) {
      errorMessage = "Konteks & sudut pandang wajib diisi untuk upload agar AI memahami isi media.";
      return;
    }
    // Only send a plan the user changed, so the default path stays exactly as before.
    const orderedPlan = orderOutputRequests(outputPlan);
    const requestedOutputs = orderedPlan.length > 0 && (planTouched || !sameOutputRequests(orderedPlan, defaultPlan)) ? orderedPlan : undefined;
    // A requested single image uses the first images it can hold; only the default path rejects extras.
    if (!requestedOutputs && mode === "upload" && imageMode === "single" && imageTemplateId === newsNewTemplateId && sourceFiles.length > 3) {
      errorMessage = "Template News New menerima maksimal 3 gambar untuk satu output.";
      return;
    }

    isSubmitting = true;
    try {
      let body: BodyInit;
      let headers: HeadersInit | undefined;
      if (mode === "upload") {
        const form = new FormData();
        sourceFiles.forEach((file) => form.append("sourceFiles", file));
        form.set("context", context);
        form.set("workIdentity", JSON.stringify(workIdentity));
        if (sourceText.trim()) form.set("sourceText", sourceText);
        if (sourceFiles.every((file) => file.type.startsWith("image/"))) {
          form.set("imageMode", imageMode);
          form.set("variantId", variantId);
          form.set("imageTemplateId", imageTemplateId);
        }
        if (requestedOutputs) form.set("outputs", JSON.stringify(requestedOutputs));
        body = form;
      } else {
        headers = { "Content-Type": "application/json" };
        body = JSON.stringify({
          sourceType: mode,
          workIdentity,
          sourceUrl: mode === "url" ? sourceUrl.trim() : undefined,
          sourceText: mode === "text" ? sourceText.trim() : undefined,
          context: context.trim() || undefined,
          outputs: requestedOutputs,
        });
      }

      const response = await fetch("/api/content", { method: "POST", headers, body });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || "Content gagal dibuat.");
      const query = new URLSearchParams(result.created ? {} : { existing: "1" });
      if (result.outputs?.[0]?.id) query.set("output", result.outputs[0].id);
      await goto(`/content/${result.content.id}${query.size ? `?${query}` : ""}`);
    } catch (error: any) {
      errorMessage = error?.message || "Content gagal dibuat. Coba lagi.";
    } finally {
      isSubmitting = false;
    }
  }
</script>

<svelte:head><title>Buat konten · Mokusocial</title></svelte:head>

{#if mode === "easy"}
<div class="easy-page">
<div class="create-header">
  <div>
    <h1 class="page-title">Buat konten</h1>
    <p class="text-muted-foreground mb-0">Tempel link atau unggah file, pilih format, lalu mulai. Caption dan desain disiapkan otomatis.</p>
  </div>
  <a href="/content/new?mode=url" class="btn btn-outline-secondary create-header__switch"><Icon name="sliders" size={16} class="me-1" />Semua opsi</a>
</div>
<EasyCreate workspaceTemplates={data.workspaceTemplates || []} templates={data.easyTemplates || []} templateUses={data.templateUses || {}} />
</div>
{:else}
<div class="create-header">
  <div>
    <h1 class="page-title">Buat konten</h1>
    <p class="text-muted-foreground mb-0">Tambahkan satu sumber. Caption AI dibuat otomatis; jika sumbernya video, draft reels juga langsung disiapkan.</p>
  </div>
  <a href="/content/new?mode=easy" class="btn btn-outline-secondary create-header__switch"><Icon name="zap" size={16} class="me-1" />Mode mudah</a>
</div>

{#if errorMessage}
  <div class="alert alert-danger" role="alert" aria-live="polite">{errorMessage}</div>
{/if}

<div class="card">
  <div class="card-body create-workspace">
    <fieldset class="create-source-kind">
      <legend class="form-label">Pilih sumber konten</legend>
      <div class="row g-2">
        {#each [
          { key: "template", label: "Pakai template", icon: "templates", description: "Langsung isi gambar, judul, sumber" },
          { key: "url", label: "Link post / video", icon: "video", description: "X, YouTube, TikTok, Facebook" },
          { key: "upload", label: "Unggah", icon: "assets", description: "Video, gambar, atau dokumen" },
          { key: "text", label: "Teks sumber", icon: "captions", description: "Materi editorial tertulis" },
        ] as option}
          <div class="col-6 col-xl-3">
            <button type="button" aria-pressed={mode === option.key} class="btn btn-outline-secondary w-full h-full text-start d-block source-kind" class:active={mode === option.key} on:click={() => selectMode(option.key as typeof mode)}>
              <span class="d-flex align-items-center gap-2 fw-bold"><Icon name={option.icon} size={16} />{option.label}</span>
              <span class="d-block small opacity-75 mt-1">{option.description}</span>
            </button>
          </div>
        {/each}
      </div>
    </fieldset>

    <div class="create-source vstack gap-4">
      {#if mode === "template"}
        <fieldset>
          <legend class="form-label mb-1">Pilih template</legend>
          <p class="form-hint mb-4">Tanpa link atau konteks. Template terbuka dengan placeholder, lalu isi gambar, kategori, judul, sumber, dan byline.</p>
          {#if !easyTemplates.length}<p class="form-hint mb-4" role="note">Belum ada template gambar tunggal yang aktif di workspace ini. Admin workspace bisa menambahkannya dari bank di halaman Template.</p>{/if}
          <div class="row row-cards g-2">
            {#each easyTemplates as template (template.id)}
              <div class="col-6 col-sm-4 col-lg-3">
                <button type="button" class="card card-sm card-link w-full h-full text-start easy-template" aria-pressed={easyTemplateId === template.id} class:is-selected={easyTemplateId === template.id} on:click={() => (easyTemplateId = template.id)} on:dblclick={startFromTemplate}>
                  <span class="card-body p-2 d-block">
                    <span class="easy-template__preview d-block" aria-hidden="true">
                      <ScaledPreview baseWidth={240} ratio="4 / 5"><EditorialPreview input={{ design: template.design, headline: "Judul berita di sini", category: "KULTUR", source: "© Pemilik karya", style: easyStyle(template.id) }} /></ScaledPreview>
                    </span>
                    <strong class="d-block mt-2 small">{template.name}</strong>
                  </span>
                </button>
              </div>
            {/each}
          </div>
        </fieldset>
      {:else if mode === "url"}
        <div>
          <label for="sourceUrl" class="form-label">Link post atau video</label>
          <input id="sourceUrl" type="url" bind:value={sourceUrl} placeholder="https://www.youtube.com/watch?v=..." class="form-control" />
          <div class="form-hint">Gunakan link publik ke satu post atau video. Playlist, live stream, dan konten privat belum didukung.</div>
        </div>
      {:else if mode === "upload"}
        <div>
          <label for="sourceFile" class="form-label">File sumber</label>
          <input id="sourceFile" type="file" multiple accept="video/*,image/*,.pdf" on:change={handleFileChange} class="form-control" />
          <div class="form-hint">Pilih satu gambar untuk Gambar Tunggal atau beberapa gambar untuk Carousel. File yang sama akan membuka konten yang sudah ada.</div>
          {#if sourceFiles.length > 0 && sourceFiles.every((file) => file.type.startsWith("image/"))}
            <div class="card card-sm mt-4">
              <div class="card-body vstack gap-4">
                <div class="row g-2">
                  {#each previewUrls as url, index}
                    <div class="col-6 col-sm-3">
                      <div class="card card-sm">
                        <img src={url} alt={`Preview gambar ${index + 1}`} class="card-img-top ratio-1x1 object-cover" />
                        <div class="card-body p-2 text-muted-foreground small text-truncate">{index + 1}. {sourceFiles[index]?.name}</div>
                      </div>
                    </div>
                  {/each}
                </div>
                {#if outputPlan.some((request) => request.format === "carousel")}
                  <div class="form-hint">Carousel dapat berisi satu atau lebih slide. Setiap gambar menjadi satu slide.</div>
                {/if}
                {#if outputPlan.some((request) => request.templateId === newsNewTemplateId)}
                  <div class="form-hint">Satu hingga tiga gambar akan disusun menjadi satu desain. Urutan panel dan crop dapat diatur setelah draft dibuat.</div>
                {/if}
              </div>
            </div>
          {/if}
        </div>
      {:else}
        <div>
          <label for="sourceText" class="form-label">Teks sumber</label>
          <textarea id="sourceText" bind:value={sourceText} rows="6" placeholder="Tempel materi, kutipan, atau catatan sumber…" class="form-control"></textarea>
        </div>
      {/if}

      {#if showOutputPlan}
        <OutputFormatPicker value={outputPlan} minSelected={defaultPlan.length > 0 ? 1 : 0} workspaceTemplates={data.workspaceTemplates || []} disabled={isSubmitting} notes={planNotes} on:change={(event) => changeOutputPlan(event.detail)} />
      {/if}

      {#if mode !== "template"}
      <div>
        <div class="d-flex flex-wrap align-items-center justify-content-between gap-2">
          <label for="context" class="form-label mb-0">Konteks &amp; sudut pandang</label>
          <span class="form-hint mt-0">{mode === "upload" ? "Wajib untuk upload" : "Opsional"}</span>
        </div>
        <textarea id="context" bind:value={context} rows="4" placeholder="Sudut pandang, fokus cerita, dan konteks yang harus dipahami AI…" class="form-control mt-2"></textarea>
        <div class="form-hint">AI Caption dimulai segera setelah source tersimpan. Video akan menyiapkan draft Studio &amp; Reels tanpa auto-render.</div>
      </div>
      {/if}
    </div>

    {#if mode !== "template"}<aside class="create-identity"><WorkIdentityFields bind:value={workIdentity} disabled={isSubmitting} /></aside>{/if}

    <div class="create-submit d-flex flex-column-reverse flex-sm-row align-items-sm-center justify-content-sm-between gap-2 border-top pt-4">
      <a href="/content" class="btn btn-link link-secondary">Batal</a>
      <button type="button" on:click={handleSubmit} disabled={isSubmitting} class="btn btn-primary" aria-busy={isSubmitting}>
        {#if isSubmitting}
          <span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>{mode === "template" ? "Menyiapkan template…" : "Menyimpan source…"}
        {:else}
          <Icon name="sparkles" size={16} class="me-1" />{mode === "template" ? "Mulai dengan template ini" : "Buat konten"}
        {/if}
      </button>
    </div>
  </div>
</div>
{/if}

<style>
  .easy-page { max-width: 64rem; }
  .create-header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .75rem 1rem; margin-bottom: 1rem; }
  .create-header > div { flex: 1 1 18rem; min-width: 0; }
  .create-header .page-title { margin-bottom: .25rem; }
  .create-header__switch { min-height: 2.75rem; }
  .source-kind { white-space: normal; }
  .easy-template { border-width: 1px; }
  .easy-template.is-selected { border-color: var(--tblr-primary); box-shadow: 0 0 0 1px var(--tblr-primary); }
  .easy-template__preview { overflow: hidden; border-radius: .375rem; pointer-events: none; }
  .object-cover { object-fit: cover; aspect-ratio: 1; }
  .create-workspace { display: grid; gap: 1.5rem; min-width: 0; }
  .create-source, .create-identity { min-width: 0; }
  @media (min-width: 1100px) {
    .create-workspace { grid-template-columns: minmax(0, 1.6fr) minmax(20rem, 1fr); gap: 2rem; }
    .create-source-kind, .create-submit { grid-column: 1 / -1; }
    .create-identity { padding-left: 2rem; border-left: 1px solid var(--tblr-border-color); }
  }
</style>
