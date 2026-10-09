<script lang="ts">
  import { goto } from "$app/navigation";
  import { onMount } from "svelte";
  import { IMAGE_DESIGNS } from "@mokusocial/template-engine";
  import Icon from "$lib/components/Icon.svelte";

  import WorkIdentityFields from "$lib/components/WorkIdentityFields.svelte";
  import type { WorkIdentity } from "@mokusocial/shared";
  let workIdentity: WorkIdentity = { title: "", entityType: "anime", season: "" };

  let mode: "url" | "upload" | "text" = "url";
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
  $: imageTemplateOptions = IMAGE_DESIGNS.filter((template) => template.allowedModes.includes(imageMode));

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

  function handleImageModeChange(event: Event) {
    const nextMode = (event.currentTarget as HTMLSelectElement).value as typeof imageMode;
    if (nextMode === "single" && sourceFiles.length > 3) {
      errorMessage = "Mokultur News New menerima maksimal 3 gambar untuk satu output.";
      return;
    }
    imageMode = nextMode;
    errorMessage = "";
    if (imageMode === "single" && sourceFiles.length > 1) imageTemplateId = newsNewTemplateId;
    if (imageMode === "carousel" && imageTemplateId === newsNewTemplateId) imageTemplateId = "tmpl_mokultur_white_images";
  }

  onMount(() => () => previewUrls.forEach((url) => URL.revokeObjectURL(url)));

  async function handleSubmit() {
    errorMessage = "";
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
      errorMessage = "Editorial Context wajib untuk upload agar AI memahami isi media.";
      return;
    }
    if (mode === "upload" && imageMode === "single" && imageTemplateId === newsNewTemplateId && sourceFiles.length > 3) {
      errorMessage = "Mokultur News New menerima maksimal 3 gambar untuk satu output.";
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
        body = form;
      } else {
        headers = { "Content-Type": "application/json" };
        body = JSON.stringify({
          sourceType: mode,
          workIdentity,
          sourceUrl: mode === "url" ? sourceUrl.trim() : undefined,
          sourceText: mode === "text" ? sourceText.trim() : undefined,
          context: context.trim() || undefined,
        });
      }

      const response = await fetch("/api/content", { method: "POST", headers, body });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || "Content gagal dibuat.");
      await goto(`/content/${result.content.id}${result.created ? "" : "?existing=1"}`);
    } catch (error: any) {
      errorMessage = error?.message || "Content gagal dibuat. Coba lagi.";
    } finally {
      isSubmitting = false;
    }
  }
</script>

<div class="w-full min-w-0 space-y-6">
  <div>
    <h1 class="text-2xl font-black tracking-tight text-neutral-900 dark:text-white">Create Content</h1>
    <p class="mt-1 max-w-2xl text-sm leading-relaxed text-neutral-600 dark:text-slate-400">
      Tambahkan satu source. AI Caption dibuat otomatis; jika source berisi video, draft Studio &amp; Reels juga langsung disiapkan.
    </p>
  </div>

  {#if errorMessage}
    <div class="rounded-xl border border-neutral-300 bg-neutral-100 p-4 text-sm text-neutral-900 dark:border-white/20 dark:bg-white/10 dark:text-white" role="alert" aria-live="polite">
      {errorMessage}
    </div>
  {/if}

  <div class="create-workspace rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs dark:border-white/10 dark:bg-[#12151C] sm:p-6">
    <fieldset class="create-source-kind">
      <legend class="mb-3 text-sm font-semibold text-neutral-800 dark:text-slate-200">Pilih source content</legend>
      <div class="grid gap-3 sm:grid-cols-3">
        {#each [
          { key: "url", label: "Post / video link", icon: "video", description: "X, YouTube, TikTok, Facebook" },
          { key: "upload", label: "Upload", icon: "assets", description: "Video, gambar, atau dokumen" },
          { key: "text", label: "Source Text", icon: "captions", description: "Materi editorial tertulis" },
        ] as option}
          <button
            type="button"
            aria-pressed={mode === option.key}
            on:click={() => selectMode(option.key as typeof mode)}
            class="min-w-0 min-h-11 rounded-xl border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white {mode === option.key
              ? 'border-black bg-black text-white dark:border-white dark:bg-white dark:text-black'
              : 'border-neutral-200 bg-neutral-50 text-neutral-900 hover:border-neutral-400 dark:border-white/10 dark:bg-[#0B0D11] dark:text-white dark:hover:border-white/30'}"
          >
            <span class="flex items-center gap-2 text-sm font-bold"><Icon name={option.icon} size={16} />{option.label}</span>
            <span class="mt-1 block text-xs opacity-70">{option.description}</span>
          </button>
        {/each}
      </div>
    </fieldset>

    <div class="create-source space-y-4">
      {#if mode === "url"}
        <div>
          <label for="sourceUrl" class="mb-1.5 block text-sm font-semibold text-neutral-800 dark:text-slate-200">Link post atau video</label>
          <input id="sourceUrl" type="url" bind:value={sourceUrl} placeholder="https://www.youtube.com/watch?v=..." class="w-full rounded-lg border border-neutral-300 bg-white px-3.5 py-2.5 text-base text-neutral-900 placeholder:text-neutral-400 focus:border-black focus:outline-none dark:border-white/10 dark:bg-[#0B0D11] dark:text-white dark:focus:border-white" />
          <p class="mt-1.5 text-xs text-neutral-600 dark:text-slate-400">Gunakan link publik ke satu post atau video. Playlist, live stream, dan konten privat belum didukung.</p>
        </div>
      {:else if mode === "upload"}
        <div>
          <label for="sourceFile" class="mb-1.5 block text-sm font-semibold text-neutral-800 dark:text-slate-200">File source</label>
          <input id="sourceFile" type="file" multiple accept="video/*,image/*,.pdf" on:change={handleFileChange} class="block w-full rounded-lg border border-neutral-300 bg-white p-2.5 text-base text-neutral-700 file:mr-3 file:rounded-md file:border-0 file:bg-black file:px-3 file:py-2 file:text-sm file:font-semibold file:text-white dark:border-white/10 dark:bg-[#0B0D11] dark:text-slate-300 dark:file:bg-white dark:file:text-black" />
          <p class="mt-1.5 text-xs text-neutral-500 dark:text-slate-400">Pilih satu gambar untuk Gambar Tunggal atau beberapa gambar untuk Carousel. File yang sama akan membuka content existing.</p>
          {#if sourceFiles.length > 0 && sourceFiles.every((file) => file.type.startsWith("image/"))}
            <div class="mt-4 space-y-3 rounded-xl border border-neutral-200 p-3 dark:border-white/10">
              <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {#each previewUrls as url, index}
                  <div class="overflow-hidden rounded-lg border border-neutral-200 dark:border-white/10">
                    <img src={url} alt={`Preview gambar ${index + 1}`} class="aspect-square w-full object-cover" />
                    <div class="px-2 py-1 text-[10px] text-neutral-500">{index + 1}. {sourceFiles[index]?.name}</div>
                  </div>
                {/each}
              </div>
              <div class="grid gap-3 sm:grid-cols-2">
                <label class="text-xs font-semibold text-neutral-700 dark:text-slate-300">Output
                  <select value={imageMode} on:change={handleImageModeChange} class="mt-1 block min-h-11 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-[#0B0D11] dark:text-white">
                    <option value="single">Gambar Tunggal</option>
                    <option value="carousel">Carousel</option>
                  </select>
                </label>
                <label class="text-xs font-semibold text-neutral-700 dark:text-slate-300">Template gambar
                  <select bind:value={imageTemplateId} class="mt-1 block min-h-11 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-[#0B0D11] dark:text-white">
                    {#each imageTemplateOptions as template}
                      <option value={template.id}>{template.name}</option>
                    {/each}
                  </select>
                </label>
              </div>
              {#if imageMode === 'carousel'}
                <p class="text-xs leading-relaxed text-neutral-500 dark:text-slate-400">Carousel dapat berisi satu atau lebih slide. Setiap gambar menjadi satu slide.</p>
              {/if}
              {#if imageTemplateId === newsNewTemplateId}
                <p class="text-xs leading-relaxed text-neutral-500 dark:text-slate-400">Satu hingga tiga gambar akan disusun menjadi satu desain. Urutan panel dan crop dapat diatur setelah draft dibuat.</p>
              {/if}
            </div>
          {/if}
        </div>
      {:else}
        <div>
          <label for="sourceText" class="mb-1.5 block text-sm font-semibold text-neutral-800 dark:text-slate-200">Source text</label>
          <textarea id="sourceText" bind:value={sourceText} rows="6" placeholder="Tempel materi, kutipan, atau catatan sumber…" class="w-full rounded-lg border border-neutral-300 bg-white p-3 text-base text-neutral-900 placeholder:text-neutral-400 focus:border-black focus:outline-none dark:border-white/10 dark:bg-[#0B0D11] dark:text-white dark:focus:border-white"></textarea>
        </div>
      {/if}

      <div>
        <div class="mb-1.5 flex flex-wrap items-center justify-between gap-2">
          <label for="context" class="text-sm font-semibold text-neutral-800 dark:text-slate-200">Editorial Context &amp; Angle</label>
          <span class="text-xs text-neutral-500 dark:text-slate-400">{mode === "upload" ? "Wajib untuk upload" : "Opsional"}</span>
        </div>
        <textarea id="context" bind:value={context} rows="4" placeholder="Sudut pandang, fokus cerita, dan konteks yang harus dipahami AI…" class="w-full rounded-lg border border-neutral-300 bg-white p-3 text-base text-neutral-900 placeholder:text-neutral-400 focus:border-black focus:outline-none dark:border-white/10 dark:bg-[#0B0D11] dark:text-white dark:focus:border-white"></textarea>
        <p class="mt-1.5 text-xs leading-relaxed text-neutral-500 dark:text-slate-400">AI Caption dimulai segera setelah source tersimpan. Video akan menyiapkan draft Studio &amp; Reels tanpa auto-render.</p>
      </div>
    </div>

    <aside class="create-identity"><WorkIdentityFields bind:value={workIdentity} disabled={isSubmitting} /></aside>

    <div class="create-submit flex flex-col-reverse gap-3 border-t border-neutral-200 pt-5 dark:border-white/10 sm:flex-row sm:items-center sm:justify-between">
      <a href="/content" class="btn-secondary text-center text-sm">Cancel</a>
      <button type="button" on:click={handleSubmit} disabled={isSubmitting} class="btn-primary min-h-11 justify-center text-sm disabled:cursor-not-allowed disabled:opacity-[0.55]" aria-busy={isSubmitting}>
        {#if isSubmitting}
          <span class="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"></span>
          <span>Menyimpan source…</span>
        {:else}
          <Icon name="sparkles" size={16} />
          <span>Create Content</span>
        {/if}
      </button>
    </div>
  </div>
</div>

<style>
  .create-workspace { display: grid; gap: 1.5rem; min-width: 0; }
  .create-source, .create-identity { min-width: 0; }
  @media (min-width: 1100px) {
    .create-workspace { grid-template-columns: minmax(0, 1.6fr) minmax(20rem, 1fr); gap: 2rem; }
    .create-source-kind, .create-submit { grid-column: 1 / -1; }
    .create-identity { border-left: 1px solid var(--dashboard-line); padding-left: 2rem; }
  }
</style>
