<script lang="ts">
  import { highlightSelection, partForGroup } from "$lib/highlight-selection";
  import { createEventDispatcher } from "svelte";
  import { HIGHLIGHT_FIELDS, resolveHighlight, type HighlightField } from "@mokusocial/template-engine";
  import HexColorControl from "./HexColorControl.svelte";
  import Icon from "./Icon.svelte";
  export let value: Record<string, any>;
  /** "media": video frame and canvas; "style": logos (with the partner upload), headline, label, footer. */
  export let section: "media" | "style" = "style";
  const dispatch = createEventDispatcher();
  $: config = resolveHighlight(value);
  $: fields = HIGHLIGHT_FIELDS.filter(f => (section === "media" ? f.group === "Video" : f.group !== "Video"));
  $: groups = [...new Set(fields.map(f => f.group))];
  const groupTitles: Record<string, string> = { Logo: "Logo", Judul: "Judul & kotak", Label: "Label artis/lagu", Footer: "Footer", Video: "Bingkai video" };
  let uploading = false;
  let uploadError = "";
  function update(key: string, next: unknown) { dispatch("change", { ...value, [key]: next }); }
  function patch(next: Record<string, unknown>) { dispatch("change", { ...value, ...next }); }
  $: framingChanged = config.mediaScale !== 1 || config.mediaOffsetX !== 0 || config.mediaOffsetY !== 0;

  async function uploadPartner(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    uploading = true;
    uploadError = "";
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("category", "logo");
      const response = await fetch("/api/branding/upload", { method: "POST", body: form });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.storageKey) throw new Error(body.message || "Logo partner gagal diunggah.");
      update("partnerLogoUrl", `/api/storage/${body.storageKey}`);
    } catch (error) {
      uploadError = error instanceof Error ? error.message : "Logo partner gagal diunggah.";
    } finally {
      uploading = false;
      input.value = "";
    }
  }
</script>

{#if section === "style"}
  <section class="ins-section" aria-labelledby="hl-partner-heading" on:focusin={() => highlightSelection.set("logo")}>
    <div class="ins-heading"><h3 id="hl-partner-heading">Logo partner</h3></div>
    <div class="upload-box">
      {#if config.partnerLogoUrl}
        <img src={config.partnerLogoUrl} alt="Logo partner terpasang" class="partner-thumb" />
      {/if}
      <label class="btn btn-sm btn-outline-secondary mb-0">
        <Icon name="image" size={14} />{uploading ? "Mengunggah…" : config.partnerLogoUrl ? "Ganti logo partner" : "Unggah logo partner"}
        <input type="file" accept="image/png,image/webp,image/jpeg,image/svg+xml" class="visually-hidden" disabled={uploading} on:change={uploadPartner} />
      </label>
      {#if config.partnerLogoUrl}
        <button type="button" class="btn btn-sm btn-outline-secondary" on:click={() => update("partnerLogoUrl", "")}>Hapus logo partner</button>
      {/if}
    </div>
    <p class="form-hint">Tampil di kanan logo Mokultur. PNG transparan atau WebP. Admin bisa menyimpannya sebagai default template lewat menu ⋯.</p>
    {#if uploadError}<p class="form-hint text-danger" role="alert">{uploadError}</p>{/if}
  </section>
{/if}

{#snippet control(field: HighlightField)}
  <div class={field.type === 'checkbox' ? 'col-12' : field.type === 'color' ? 'col-12 col-sm-6' : 'col-6'}>
    {#if field.type === 'checkbox'}
      <label class="ins-check"><input type="checkbox" checked={config[field.key]} on:change={e => update(field.key, e.currentTarget.checked)} />{field.label}</label>
    {:else if field.type === 'select'}
      <label class="ins-label">{field.label}<select class="form-select" value={config[field.key]} on:change={e => update(field.key, e.currentTarget.value)}>{#each field.options || [] as option, i}<option value={option}>{field.optionLabels?.[i] ?? option}</option>{/each}</select></label>
    {:else if field.type === 'color'}
      <HexColorControl label={field.label} value={config[field.key]} on:change={e => update(field.key, e.detail)} />
    {:else}
      <label class="ins-label">{field.label}<input type="number" class="form-control" min={field.min} max={field.max} step={field.step} value={config[field.key]} on:input={e => { if (Number.isFinite(e.currentTarget.valueAsNumber)) update(field.key, e.currentTarget.valueAsNumber); }} /></label>
    {/if}
  </div>
{/snippet}

{#if section === "media"}
  <section class="ins-section" aria-labelledby="hl-frame-heading" on:focusin={() => highlightSelection.set("media")}>
    <div class="ins-heading">
      <h3 id="hl-frame-heading">Bingkai video</h3>
      <button type="button" class="btn btn-sm btn-outline-secondary" title="Kembalikan zoom dan posisi video" disabled={!framingChanged} on:click={() => patch({ mediaScale: 1, mediaOffsetX: 0, mediaOffsetY: 0 })}><Icon name="refresh" size={13} />Reset</button>
    </div>
    <div class="row g-2">
      {#each fields as field (field.key)}{@render control(field)}{/each}
    </div>
    <p class="form-hint">Atau geser video, judul, label, dan logo langsung di preview. Klik salah satunya untuk memperbesar atau memperkecil.</p>
  </section>
{:else}
  <div class="ins-section">
    <div class="ins-heading"><h3>Gaya highlight</h3></div>
    {#each groups as group}
      <details class="ins-details" open={group === 'Judul' || group === 'Label'} on:focusin={() => { const part = partForGroup(group); if (part) highlightSelection.set(part); }}>
        <summary>{groupTitles[group] || group}</summary>
        <div class="row g-2">
          {#each fields.filter(f => f.group === group) as field (field.key)}{@render control(field)}{/each}
        </div>
        {#if group === 'Judul'}
          <button type="button" class="btn btn-sm btn-outline-secondary mt-2" on:click={() => patch(Object.fromEntries(fields.filter(f => f.group === 'Judul').map(f => [f.key, f.default])))}>Kembalikan gaya judul</button>
        {/if}
      </details>
    {/each}
  </div>
{/if}

<style>
  .upload-box { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem .75rem; padding: .75rem; border: 1px dashed var(--tblr-border-color-active); border-radius: .75rem; }
  .partner-thumb { height: 2rem; max-width: 7.5rem; object-fit: contain; }
</style>
