<script lang="ts">
  import { createEventDispatcher } from "svelte";
  import type { LayerDoc } from "@mokusocial/template-engine";
  import Icon from "./Icon.svelte";
  import TemplatePreview from "./TemplatePreview.svelte";
  import LayerTemplatePreview from "./builder/LayerTemplatePreview.svelte";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import { cn } from "$lib/utils.js";
  import { DEFAULT_OUTPUT_TEMPLATE, OUTPUT_FORMATS, orderOutputRequests, templatesForFormat, type LayerTemplateChoice, type OutputFormat, type OutputRequest, type WorkspaceTemplateChoice } from "$lib/output-formats";

  let {
    value = $bindable([]),
    minSelected = 1,
    workspaceTemplates = null,
    frequentIds = [],
    layerTemplates = [],
    disabled = false,
    notes = {},
    legend = "Buat juga",
    hint = "Pilih output yang langsung disiapkan dari source ini. Setiap output punya editor sendiri dan memakai judul, kategori, dan sumber yang sama.",
    layerDocs = {},
    sample = {},
  }: {
    /** Chosen outputs, in display order (Reels, Carousel, Gambar tunggal). */
    value?: OutputRequest[];
    /** 1 when the source already makes an output by default, so one always stays chosen. */
    minSelected?: number;
    /** The workspace's templates (listWorkspaceTemplates): only the enabled ones are offered, under their names. */
    workspaceTemplates?: WorkspaceTemplateChoice[] | null;
    /** "Sering dipakai" templates (they also come first in workspaceTemplates). */
    frequentIds?: string[];
    /** The workspace's template builder designs, offered first for image outputs. */
    layerTemplates?: LayerTemplateChoice[];
    disabled?: boolean;
    /** Extra hint per format, e.g. that a single image uses the first upload. */
    notes?: Partial<Record<OutputFormat, string>>;
    legend?: string;
    hint?: string;
    /** The builder designs' documents ("layer:<id>"), drawn in the "Lihat contoh" gallery. */
    layerDocs?: Record<string, LayerDoc>;
    /** Words and a picture the gallery's examples use (the context typed, the first upload). */
    sample?: { headline?: string; imageUrl?: string };
  } = $props();


  const dispatch = createEventDispatcher<{ change: OutputRequest[] }>();
  const options = $derived(OUTPUT_FORMATS.map((format) => ({ ...format, templates: templatesForFormat(format.id, workspaceTemplates, layerTemplates) })));

  function emit(next: OutputRequest[]) {
    value = orderOutputRequests(next);
    dispatch("change", value);
  }

  function toggle(format: OutputFormat, templates: Array<{ id: string }>) {
    if (value.some((request) => request.format === format)) {
      if (value.length <= minSelected) return;
      emit(value.filter((request) => request.format !== format));
    } else {
      const templateId = templates.some((template) => template.id === DEFAULT_OUTPUT_TEMPLATE[format]) ? DEFAULT_OUTPUT_TEMPLATE[format] : templates[0]?.id;
      if (templateId) emit([...value, { format, templateId }]);
    }
  }

  function setTemplate(format: OutputFormat, templateId: string) {
    emit(value.map((request) => (request.format === format ? { ...request, templateId } : request)));
  }

  // "Lihat contoh": every template of one format drawn as an example; tapping one picks it.
  let galleryFormat = $state<OutputFormat | null>(null);
  let galleryOpen = $state(false);
  const gallery = $derived(galleryFormat ? options.find((option) => option.id === galleryFormat) ?? null : null);
  function openGallery(format: OutputFormat) { galleryFormat = format; galleryOpen = true; }
  function pick(format: OutputFormat, templateId: string) {
    if (value.some((request) => request.format === format)) setTemplate(format, templateId);
    else emit([...value, { format, templateId }]);
    galleryOpen = false;
  }
</script>

<fieldset class="m-0 grid min-w-0 gap-2 border-0 p-0" {disabled}>
  <legend class="mb-1 text-sm font-medium">{legend}</legend>
  <p class="text-muted-foreground text-xs">{hint}</p>
  <div class="grid gap-2 md:grid-cols-3">
    {#each options as option (option.id)}
      {@const selected = value.find((request) => request.format === option.id)}
      {@const locked = !!selected && value.length <= minSelected}
      <!-- Selected outputs are marked in ink, never in an accent colour. -->
      <div class={cn("bg-card grid min-w-0 content-start gap-2 rounded-lg border p-2", selected && "border-foreground ring-foreground ring-1")}>
        <button type="button" class="hover:bg-accent focus-visible:ring-ring/50 flex min-h-11 w-full items-center gap-2.5 rounded-md p-1 text-left outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-60"
          aria-pressed={!!selected} aria-describedby={locked ? "output-plan-min" : undefined} disabled={disabled || (!selected && !option.templates.length)} onclick={() => toggle(option.id, option.templates)}>
          <span class={cn("grid size-5 shrink-0 place-items-center rounded border", selected ? "border-foreground bg-foreground text-background" : "text-muted-foreground")} aria-hidden="true"><Icon name={selected ? "check" : "plus"} size={14} /></span>
          <Icon name={option.icon} size={18} />
          <span class="min-w-0">
            <strong class="block text-[0.8125rem] leading-tight font-semibold">{option.label}</strong>
            <small class="text-muted-foreground block text-xs leading-snug">{option.templates.length ? option.hint : "Belum ada template aktif di workspace ini"}</small>
          </span>
        </button>
        {#if selected}
          <!-- The template as a theme picker: its picture and name; tapping opens every template of the format. -->
          {@const current = option.templates.find((template) => template.id === selected.templateId)}
          {@const choosable = option.templates.length > 1}
          <button type="button" id={`output-template-${option.id}`} class="theme-pick" disabled={disabled || !choosable} aria-haspopup="dialog" title={current?.name}
            aria-label={`Template ${option.label}: ${current?.name ?? "belum dipilih"}${choosable ? ". Ganti template" : ""}`} onclick={() => openGallery(option.id)}>
            <span class={cn("theme-pick__art", option.id === "video" && "is-tall")} aria-hidden="true" inert>
              {#if layerDocs[selected.templateId]}
                <LayerTemplatePreview doc={layerDocs[selected.templateId]} baseWidth={64} />
              {:else}
                <TemplatePreview template={{ id: selected.templateId, name: current?.name ?? "", type: option.id === "video" ? "video" : "carousel" }} baseWidth={64} sample={sample} />
              {/if}
            </span>
            <span class="grid min-w-0 gap-0.5">
              <span class="text-muted-foreground text-xs">Template</span>
              <strong class="truncate text-sm leading-tight font-semibold">{current?.name ?? "Pilih template"}</strong>
              {#if frequentIds.includes(selected.templateId)}<span class="text-muted-foreground text-xs">Sering dipakai</span>{/if}
            </span>
            {#if choosable}<span class="theme-pick__action">Ganti<Icon name="chevron-right" size={14} /></span>{/if}
          </button>
          {#if notes[option.id]}<p class="text-muted-foreground text-xs">{notes[option.id]}</p>{/if}
        {/if}
      </div>
    {/each}
  </div>
  <Dialog.Root bind:open={galleryOpen}>
    <Dialog.Content class="max-h-[90dvh] gap-4 overflow-y-auto sm:max-w-4xl">
      <Dialog.Header>
        <Dialog.Title>Template {gallery?.label ?? ""}</Dialog.Title>
        <Dialog.Description>Contoh memakai {sample.headline || sample.imageUrl ? "teks dan gambarmu" : "teks dan gambar contoh"}. Ketuk template untuk memakainya; bisa diganti lagi di editor.</Dialog.Description>
      </Dialog.Header>
      {#if gallery}
        {@const chosen = value.find((request) => request.format === gallery.id)?.templateId}
        <ul class="template-gallery grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {#each gallery.templates as template (template.id)}
            <li>
              <button type="button" class={cn("template-choice", chosen === template.id && "is-on")} aria-pressed={chosen === template.id} aria-label={`Pakai template ${template.name}`} onclick={() => pick(gallery.id, template.id)}>
                <span class="template-choice__art" aria-hidden="true" inert>
                  {#if layerDocs[template.id]}
                    <LayerTemplatePreview doc={layerDocs[template.id]} baseWidth={180} />
                  {:else}
                    <TemplatePreview template={{ id: template.id, name: template.name, type: gallery.id === "video" ? "video" : "carousel" }} baseWidth={180} sample={sample} />
                  {/if}
                </span>
                <span class="flex items-start justify-between gap-2 text-start">
                  <strong class="text-sm leading-tight font-semibold">{template.name}</strong>
                  {#if chosen === template.id}<span class="text-xs font-semibold">Dipakai</span>{:else if frequentIds.includes(template.id)}<span class="text-muted-foreground text-xs">Sering dipakai</span>{/if}
                </span>
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    </Dialog.Content>
  </Dialog.Root>

  <p class="text-muted-foreground text-xs" id="output-plan-min">
    {#if minSelected > 0}Minimal satu output tetap dipilih.{:else}Opsional. Tanpa pilihan, hanya caption yang dibuat; output bisa ditambahkan nanti.{/if}
  </p>
</fieldset>

<style>
  .theme-pick { display: grid; width: 100%; min-height: 4.5rem; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: .75rem; padding: .5rem; border: 1px solid var(--border); border-radius: .625rem; background: var(--background); color: var(--foreground); text-align: start; cursor: pointer; }
  .theme-pick:hover:not(:disabled) { border-color: var(--foreground); }
  .theme-pick:focus-visible { outline: 2px solid var(--ring); outline-offset: 2px; }
  .theme-pick:disabled { cursor: default; }
  .theme-pick__art { display: block; width: 3.25rem; overflow: hidden; border-radius: .375rem; background: var(--muted); pointer-events: none; }
  .theme-pick__art.is-tall { width: 2.5rem; }
  .theme-pick__action { display: inline-flex; align-items: center; gap: .125rem; color: var(--muted-foreground); font-size: .75rem; font-weight: 600; }
  .template-choice { display: grid; width: 100%; gap: .5rem; padding: .5rem; border: 1px solid var(--border); border-radius: .75rem; background: var(--card); color: var(--foreground); cursor: pointer; text-align: start; }
  .template-choice:hover { border-color: var(--foreground); }
  .template-choice:focus-visible { outline: 2px solid var(--ring); outline-offset: 2px; }
  .template-choice.is-on { border-color: var(--foreground); box-shadow: inset 0 0 0 1px var(--foreground); }
  .template-choice__art { display: block; overflow: hidden; border-radius: .5rem; background: var(--muted); pointer-events: none; }
</style>
