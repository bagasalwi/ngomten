<script lang="ts">
  /**
   * Easy creation ("Mode mudah"): paste a link or pick files, choose one of the workspace's
   * enabled templates for that format, start. The content page then shows the worker's progress
   * and opens the easy review. Uses the same POST /api/content as the full form.
   */
  import { goto } from "$app/navigation";
  import { onMount, tick } from "svelte";
  import Icon from "./Icon.svelte";
  import TemplatePreview from "./TemplatePreview.svelte";
  import type { WorkspaceTemplateChoice } from "$lib/output-formats";
  import { EASY_FORMAT_LABEL, easySourceFormat, easyTemplateChoices, isImageFile, pickEasyTemplate } from "$lib/easy-create";

  export let workspaceTemplates: WorkspaceTemplateChoice[] = [];
  /** Enabled templates with their workspace default, for the thumbnails. */
  export let templates: Array<{ id: string; name: string; type: string; defaultConfig?: Record<string, any> | null }> = [];
  /** Outputs per template in this workspace; the most used one is pre-selected. */
  export let templateUses: Record<string, number> = {};

  let link = "";
  let files: File[] = [];
  let previews: string[] = [];
  let context = "";
  let fileInput: HTMLInputElement;
  let dragging = false;
  let isSubmitting = false;
  let errorMessage = "";

  $: source = easySourceFormat(link, files);
  $: format = source.format;
  $: choices = easyTemplateChoices(format, workspaceTemplates)
    .map((choice) => ({ ...choice, template: templates.find((template) => template.id === choice.id) }))
    .filter((choice) => Boolean(choice.template));
  $: suggested = pickEasyTemplate(choices, format, templateUses);
  let templateId = "";
  let pickedFor = "";
  // A new format pre-selects again; a choice the user made for this format stays.
  $: if (`${format}` !== pickedFor || !choices.some((choice) => choice.id === templateId)) { pickedFor = `${format}`; templateId = suggested || ""; }
  $: isUpload = files.length > 0;
  $: needsContext = isUpload;
  $: ready = Boolean(format && templateId && !source.error && (!needsContext || context.trim()));

  function setFiles(list: FileList | File[] | null | undefined) {
    previews.forEach((url) => URL.revokeObjectURL(url));
    files = Array.from(list || []);
    previews = files.map((file) => (isImageFile(file) ? URL.createObjectURL(file) : ""));
    if (files.length) link = "";
    errorMessage = "";
  }
  function removeFile(index: number) {
    setFiles(files.filter((_, i) => i !== index));
  }
  function onDrop(event: DragEvent) {
    event.preventDefault();
    dragging = false;
    if (event.dataTransfer?.files?.length) setFiles(event.dataTransfer.files);
  }
  onMount(() => () => previews.forEach((url) => URL.revokeObjectURL(url)));

  // Radio group of template cards: arrows move and select, like native radios.
  async function onCardKeydown(event: KeyboardEvent, index: number) {
    const keys: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
    if (!(event.key in keys)) return;
    event.preventDefault();
    const next = choices[(index + keys[event.key] + choices.length) % choices.length];
    templateId = next.id;
    await tick();
    document.getElementById(`easy-template-${next.id}`)?.focus();
  }

  /** API messages are Indonesian already, except a few technical English ones: those get plain text. */
  function friendlyError(message: string | undefined, status: number): string {
    if (status === 401) return "Sesi Anda berakhir. Muat ulang halaman lalu masuk lagi.";
    if (status === 413) return "File terlalu besar untuk diunggah. Pilih file yang lebih kecil, atau tempel link-nya saja.";
    if (status >= 500) return "Server sedang bermasalah. Coba lagi sebentar lagi.";
    if (message && !/\b(is required|not found|invalid|unsupported)\b/i.test(message)) return message;
    return "Konten belum bisa dibuat. Periksa sumbernya lalu coba lagi.";
  }

  async function start() {
    errorMessage = "";
    if (source.error) { errorMessage = source.error; return; }
    if (!format) { errorMessage = "Tempel link atau pilih file dulu."; return; }
    if (!templateId) { errorMessage = "Belum ada template aktif untuk format ini. Minta admin workspace mengaktifkannya."; return; }
    if (needsContext && !context.trim()) { errorMessage = "Tulis satu kalimat tentang isi file, supaya AI bisa menulis caption."; return; }
    isSubmitting = true;
    try {
      const outputs = JSON.stringify([{ format, templateId }]);
      let response: Response;
      if (isUpload) {
        const form = new FormData();
        files.forEach((file) => form.append("sourceFiles", file));
        form.set("context", context.trim());
        form.set("outputs", outputs);
        response = await fetch("/api/content", { method: "POST", body: form });
      } else {
        response = await fetch("/api/content", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sourceType: "url", sourceUrl: link.trim(), context: context.trim() || undefined, outputs: JSON.parse(outputs) }),
        });
      }
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(friendlyError(body.message || body.error, response.status));
      const query = new URLSearchParams();
      if (!body.created) query.set("existing", "1");
      if (body.outputs?.[0]?.id) query.set("output", body.outputs[0].id);
      await goto(`/content/${body.content.id}${query.size ? `?${query}` : ""}`);
    } catch (error) {
      errorMessage = error instanceof TypeError ? "Koneksi terputus. Periksa internet lalu coba lagi." : error instanceof Error ? error.message : "Konten belum bisa dibuat. Coba lagi.";
      isSubmitting = false;
    }
  }
</script>

<form class="easy-create" aria-label="Buat konten, mode mudah" on:submit|preventDefault={start}>
  <section class="card easy-step" aria-labelledby="easy-step-source">
    <div class="card-body">
      <h2 class="easy-step__title" id="easy-step-source"><span class="easy-step__num" aria-hidden="true">1</span>Sumber</h2>
      <label class="form-label" for="easy-link">Tempel link video</label>
      <input id="easy-link" class="form-control form-control-lg" type="url" inputmode="url" autocomplete="off" placeholder="https://www.tiktok.com/@akun/video/…" bind:value={link} disabled={isSubmitting || isUpload} aria-describedby="easy-link-hint" />
      <p class="form-hint" id="easy-link-hint">YouTube, TikTok, X, atau Facebook. Satu video publik per link.</p>

      <div class="easy-or" aria-hidden="true"><span>atau</span></div>

      <div class="easy-drop" class:is-dragging={dragging} on:dragover|preventDefault={() => (dragging = true)} on:dragleave={() => (dragging = false)} on:drop={onDrop} role="group" aria-label="Unggah file">
        <button type="button" class="btn btn-outline-secondary easy-drop__button" on:click={() => fileInput.click()} disabled={isSubmitting}>
          <Icon name="upload" size={18} />{files.length ? "Ganti file" : "Unggah video atau gambar"}
        </button>
        <span class="form-hint m-0">Satu video (maks. 95 MB), atau 1–10 gambar (maks. 20 MB per gambar).</span>
        <input bind:this={fileInput} type="file" multiple accept="video/*,image/*" class="visually-hidden" tabindex="-1" aria-hidden="true" on:change={(event) => setFiles(event.currentTarget.files)} />
      </div>

      {#if files.length}
        <ul class="easy-files" aria-label="File terpilih">
          {#each files as file, index (file.name + index)}
            <li class="easy-file">
              {#if previews[index]}<img src={previews[index]} alt="" />{:else}<span class="easy-file__icon"><Icon name="film" size={18} /></span>{/if}
              <span class="easy-file__name">{file.name}</span>
              <button type="button" class="btn btn-ghost-secondary btn-icon" aria-label={`Hapus ${file.name}`} on:click={() => removeFile(index)} disabled={isSubmitting}><Icon name="close" size={16} /></button>
            </li>
          {/each}
        </ul>
        <label class="form-label mt-3" for="easy-context">Tentang apa ini?</label>
        <textarea id="easy-context" class="form-control" rows="2" maxlength="1000" bind:value={context} disabled={isSubmitting} placeholder="Contoh: Trailer kedua anime Frieren musim 2, tayang Januari." aria-describedby="easy-context-hint"></textarea>
        <p class="form-hint" id="easy-context-hint">Satu kalimat cukup. AI menulis caption dari sini.</p>
      {:else}
        <details class="easy-context-details">
          <summary>Tambah catatan untuk caption (opsional)</summary>
          <textarea class="form-control mt-2" rows="2" maxlength="1000" bind:value={context} disabled={isSubmitting} aria-label="Catatan untuk caption" placeholder="Sudut pandang atau info yang harus ada di caption."></textarea>
        </details>
      {/if}
      {#if source.error}<p class="easy-inline-error" role="alert">{source.error}</p>{/if}
    </div>
  </section>

  <section class="card easy-step" class:is-waiting={!format} aria-labelledby="easy-step-format">
    <div class="card-body">
      <h2 class="easy-step__title" id="easy-step-format"><span class="easy-step__num" aria-hidden="true">2</span>Format{#if format}<span class="easy-step__meta">{EASY_FORMAT_LABEL[format]}</span>{/if}</h2>
      {#if !format}
        <p class="form-hint m-0">Tempel link atau pilih file dulu. Pilihan template muncul di sini.</p>
      {:else if !choices.length}
        <p class="form-hint m-0" role="note">Belum ada template {EASY_FORMAT_LABEL[format].toLowerCase()} yang aktif di workspace ini. Minta admin workspace mengaktifkannya di halaman Template.</p>
      {:else}
        <div class="easy-templates" role="radiogroup" aria-labelledby="easy-step-format" data-format={format}>
          {#each choices as choice, index (choice.id)}
            <button type="button" role="radio" id={`easy-template-${choice.id}`} class="easy-template" aria-checked={templateId === choice.id} tabindex={templateId === choice.id ? 0 : -1}
              data-template-id={choice.id} disabled={isSubmitting} on:click={() => (templateId = choice.id)} on:keydown={(event) => onCardKeydown(event, index)}>
              <span class="easy-template__thumb" aria-hidden="true">
                {#if choice.template}<TemplatePreview template={choice.template} baseWidth={format === "video" ? 200 : 240} />{/if}
              </span>
              <span class="easy-template__name">
                {#if templateId === choice.id}<Icon name="check-circle" size={16} />{/if}
                <span>{choice.name}</span>
              </span>
              {#if choice.id === suggested}<span class="easy-template__tag">{(templateUses[choice.id] || 0) > 0 ? "Paling sering dipakai" : "Bawaan"}</span>{/if}
            </button>
          {/each}
        </div>
      {/if}
    </div>
  </section>

  {#if errorMessage}<div class="alert alert-danger mb-0" role="alert">{errorMessage}</div>{/if}

  <div class="easy-submit">
    <p class="form-hint m-0 easy-submit__hint">Sumber diambil, lalu AI menulis caption dan desain disiapkan. Biasanya 1–2 menit.</p>
    <button type="submit" class="btn btn-primary btn-lg easy-submit__button" disabled={isSubmitting || !ready} aria-busy={isSubmitting}>
      {#if isSubmitting}<span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>{isUpload ? "Mengunggah…" : "Menyimpan…"}{:else}<Icon name="sparkles" size={18} class="me-1" />Mulai{/if}
    </button>
  </div>
</form>

<style>
  .easy-create { display: grid; gap: 1rem; min-width: 0; }
  .easy-step__title { display: flex; align-items: center; gap: .6rem; margin: 0 0 1rem; font-size: 1rem; font-weight: 700; }
  .easy-step__num { display: inline-grid; width: 1.75rem; height: 1.75rem; place-items: center; border-radius: 999px; background: var(--tblr-body-color); color: var(--tblr-bg-surface); font-size: .8125rem; font-weight: 700; }
  .easy-step.is-waiting .easy-step__num { background: var(--tblr-border-color-active); }
  .easy-step__meta { margin-left: auto; color: var(--tblr-secondary-color); font-size: .8125rem; font-weight: 600; }
  .easy-or { display: flex; align-items: center; gap: .75rem; margin: .75rem 0; color: var(--tblr-secondary-color); font-size: .75rem; font-weight: 600; text-transform: uppercase; letter-spacing: .04em; }
  .easy-or::before, .easy-or::after { content: ""; flex: 1; height: 1px; background: var(--tblr-border-color); }
  .easy-drop { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem 1rem; padding: 1rem; border: 1px dashed var(--tblr-border-color-active); border-radius: .5rem; background: var(--tblr-bg-surface-secondary); }
  .easy-drop.is-dragging { border-color: var(--tblr-body-color); }
  .easy-drop__button { min-height: 2.75rem; gap: .4rem; }
  .easy-files { display: grid; gap: .5rem; margin: .75rem 0 0; padding: 0; list-style: none; }
  .easy-file { display: flex; align-items: center; gap: .75rem; min-width: 0; padding: .35rem .35rem .35rem .5rem; border: 1px solid var(--tblr-border-color); border-radius: .5rem; }
  .easy-file img, .easy-file__icon { width: 2.5rem; height: 2.5rem; flex-shrink: 0; border-radius: .375rem; object-fit: cover; }
  .easy-file__icon { display: grid; place-items: center; background: var(--tblr-bg-surface-secondary); }
  .easy-file__name { min-width: 0; flex: 1; overflow: hidden; font-size: .8125rem; text-overflow: ellipsis; white-space: nowrap; }
  .easy-context-details { margin-top: .75rem; }
  .easy-context-details summary { min-height: 2.75rem; display: flex; align-items: center; color: var(--tblr-secondary-color); font-size: .8125rem; font-weight: 600; cursor: pointer; }
  .easy-inline-error { margin: .75rem 0 0; color: var(--tblr-danger); font-size: .8125rem; }

  .easy-templates { display: grid; grid-template-columns: repeat(auto-fill, minmax(9rem, 1fr)); gap: .75rem; }
  @media (max-width: 575.98px) { .easy-templates { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  .easy-template { position: relative; display: grid; align-content: start; gap: .5rem; min-width: 0; padding: .5rem; border: 1px solid var(--tblr-border-color); border-radius: .5rem; background: var(--tblr-bg-surface); color: var(--tblr-body-color); text-align: left; cursor: pointer; }
  .easy-template:hover { border-color: var(--tblr-border-color-active); }
  /* Selected in ink, never terracotta (DESIGN.md: The One Voice Rule). */
  .easy-template[aria-checked="true"] { border-color: var(--tblr-body-color); box-shadow: inset 0 0 0 1px var(--tblr-body-color); }
  .easy-template:focus-visible { outline: 2px solid var(--tblr-primary); outline-offset: 2px; }
  .easy-template:disabled { cursor: not-allowed; opacity: .7; }
  .easy-template__thumb { display: block; overflow: hidden; border-radius: .375rem; background: var(--tblr-bg-surface-secondary); pointer-events: none; }
  .easy-template__name { display: flex; align-items: center; gap: .35rem; min-height: 1.5rem; font-size: .8125rem; font-weight: 650; line-height: 1.3; }
  .easy-template__tag { position: absolute; top: .9rem; left: .9rem; padding: .1rem .5rem; border-radius: 999px; background: var(--tblr-body-color); color: var(--tblr-bg-surface); font-size: .6875rem; font-weight: 700; }

  .easy-submit { position: sticky; bottom: 0; z-index: 10; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .75rem; margin-inline: -.25rem; padding: .75rem .25rem; background: color-mix(in srgb, var(--tblr-body-bg) 94%, transparent); backdrop-filter: blur(12px); }
  .easy-submit__button { min-height: 3rem; min-width: 10rem; }
  @media (max-width: 575.98px) {
    /* Above the phone bottom nav; the button takes the full width in thumb reach. */
    .easy-submit { bottom: calc(4.1rem + env(safe-area-inset-bottom)); }
    .easy-submit__button { width: 100%; }
    .easy-submit__hint { order: 2; }
  }
</style>
