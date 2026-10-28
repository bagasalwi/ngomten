<script lang="ts">
  import { createEventDispatcher } from "svelte";
  import Icon from "./Icon.svelte";
  import * as NativeSelect from "$lib/components/ui/native-select/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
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
          <Label class="sr-only" for={`output-template-${option.id}`}>Template {option.label}</Label>
          <NativeSelect.Root id={`output-template-${option.id}`} class="w-full" value={selected.templateId} {disabled} onchange={(event) => setTemplate(option.id, event.currentTarget.value)}>
            {#each option.templates as template (template.id)}<NativeSelect.Option value={template.id}>{template.name}{frequentIds.includes(template.id) ? " · Sering dipakai" : ""}</NativeSelect.Option>{/each}
          </NativeSelect.Root>
          {#if notes[option.id]}<p class="text-muted-foreground text-xs">{notes[option.id]}</p>{/if}
        {/if}
      </div>
    {/each}
  </div>
  <p class="text-muted-foreground text-xs" id="output-plan-min">
    {#if minSelected > 0}Minimal satu output tetap dipilih.{:else}Opsional. Tanpa pilihan, hanya caption yang dibuat; output bisa ditambahkan nanti.{/if}
  </p>
</fieldset>
