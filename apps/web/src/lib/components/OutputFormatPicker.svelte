<script lang="ts">
  import { createEventDispatcher } from "svelte";
  import Icon from "./Icon.svelte";
  import { DEFAULT_OUTPUT_TEMPLATE, OUTPUT_FORMATS, orderOutputRequests, templatesForFormat, type OutputFormat, type OutputRequest, type WorkspaceTemplateChoice } from "$lib/output-formats";

  /** Chosen outputs, in display order (Reels, Carousel, Gambar tunggal). */
  export let value: OutputRequest[] = [];
  /** 1 when the source already makes an output by default, so one always stays chosen. */
  export let minSelected = 1;
  /** The workspace's templates (listWorkspaceTemplates): only the enabled ones are offered, under their names. */
  export let workspaceTemplates: WorkspaceTemplateChoice[] | null = null;
  export let disabled = false;
  /** Extra hint per format, e.g. that a single image uses the first upload. */
  export let notes: Partial<Record<OutputFormat, string>> = {};
  export let legend = "Buat juga";
  export let hint = "Pilih output yang langsung disiapkan dari source ini. Setiap output punya editor sendiri dan memakai judul, kategori, dan sumber yang sama.";

  const dispatch = createEventDispatcher<{ change: OutputRequest[] }>();
  $: options = OUTPUT_FORMATS.map((format) => ({ ...format, templates: templatesForFormat(format.id, workspaceTemplates) }));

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
</script>

<fieldset class="output-plan" {disabled}>
  <legend class="form-label mb-1">{legend}</legend>
  <p class="form-hint mt-0 mb-2">{hint}</p>
  <div class="output-plan__grid">
    {#each options as option (option.id)}
      {@const selected = value.find((request) => request.format === option.id)}
      {@const locked = !!selected && value.length <= minSelected}
      <div class="output-plan__item" class:is-selected={!!selected}>
        <button type="button" class="output-plan__toggle" aria-pressed={!!selected} aria-describedby={locked ? "output-plan-min" : undefined} disabled={!selected && !option.templates.length} on:click={() => toggle(option.id, option.templates)}>
          <span class="output-plan__check" aria-hidden="true"><Icon name={selected ? "check" : "plus"} size={14} /></span>
          <Icon name={option.icon} size={18} />
          <span class="min-w-0"><strong>{option.label}</strong><small>{option.templates.length ? option.hint : "Belum ada template aktif di workspace ini"}</small></span>
        </button>
        {#if selected}
          <label class="output-plan__template">
            <span class="visually-hidden">Template {option.label}</span>
            <select class="form-select" value={selected.templateId} on:change={(event) => setTemplate(option.id, event.currentTarget.value)}>
              {#each option.templates as template (template.id)}<option value={template.id}>{template.name}</option>{/each}
            </select>
          </label>
          {#if notes[option.id]}<p class="form-hint m-0">{notes[option.id]}</p>{/if}
        {/if}
      </div>
    {/each}
  </div>
  <p class="form-hint mb-0 mt-2" id="output-plan-min">
    {#if minSelected > 0}Minimal satu output tetap dipilih.{:else}Opsional. Tanpa pilihan, hanya caption yang dibuat; output bisa ditambahkan nanti.{/if}
  </p>
</fieldset>

<style>
  .output-plan { min-width: 0; margin: 0; padding: 0; border: 0; }
  .output-plan__grid { display: grid; gap: .5rem; }
  @media (min-width: 768px) { .output-plan__grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
  .output-plan__item { display: grid; align-content: start; gap: .5rem; min-width: 0; padding: .5rem; border: 1px solid var(--tblr-border-color); border-radius: var(--tblr-border-radius-lg, .5rem); background: var(--tblr-bg-surface); }
  /* Selected toggles are ink, never terracotta (DESIGN.md: The One Voice Rule). */
  .output-plan__item.is-selected { border-color: var(--tblr-body-color); box-shadow: inset 0 0 0 1px var(--tblr-body-color); }
  .output-plan__toggle { display: flex; width: 100%; min-height: 2.75rem; align-items: center; gap: .6rem; padding: .25rem; border: 0; border-radius: .375rem; background: transparent; color: var(--tblr-body-color); text-align: left; cursor: pointer; }
  .output-plan__toggle:hover { background: var(--tblr-bg-surface-secondary); }
  .output-plan__toggle:focus-visible { outline: 2px solid var(--tblr-primary); outline-offset: 2px; }
  .output-plan__toggle strong { display: block; font-size: .8125rem; font-weight: 700; line-height: 1.3; }
  .output-plan__toggle small { display: block; color: var(--tblr-secondary-color); font-size: .75rem; line-height: 1.35; }
  .output-plan__check { display: inline-grid; width: 1.25rem; height: 1.25rem; flex-shrink: 0; place-items: center; border: 1px solid var(--tblr-border-color-active); border-radius: .3rem; color: var(--tblr-secondary-color); }
  .output-plan__toggle[aria-pressed="true"] .output-plan__check { border-color: var(--tblr-body-color); background: var(--tblr-body-color); color: var(--tblr-bg-surface); }
  .output-plan__template { display: block; min-width: 0; margin: 0; }
  fieldset:disabled .output-plan__toggle, .output-plan__toggle:disabled { cursor: not-allowed; opacity: .6; }
</style>
