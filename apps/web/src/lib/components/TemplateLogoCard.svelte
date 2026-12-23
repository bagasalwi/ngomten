<script lang="ts">
  /**
   * One template on Template → Ukuran logo: its preview with the logo at the size new content gets,
   * and whether it follows the workspace's size or has one of its own.
   */
  import { LOGO_SIZE_LIMITS, setLogoSize } from "@ngomten/template-engine";
  import SizeField from "$lib/components/editor/SizeField.svelte";
  import TemplatePreview from "$lib/components/TemplatePreview.svelte";
  import { Switch } from "$lib/components/ui/switch/index.js";
  import { inView } from "$lib/in-view";
  import { templateFormatLabel, templateSize } from "$lib/template-catalog";
  import { TEMPLATE_USAGE_DAYS } from "$lib/template-usage";
  import { cn } from "$lib/utils.js";

  type Template = { id: string; name: string; type: string; defaultConfig: Record<string, any> };
  let { template, general, drawn = general, own, uses = 0, onchange }: {
    template: Template;
    /** The workspace's size. */
    general: number;
    /** The size the preview draws, a moment behind while the slider moves. */
    drawn?: number;
    /** The template's own size; null = it follows the workspace's. */
    own: number | null;
    uses?: number;
    onchange: (own: number | null) => void;
  } = $props();

  const uid = $props.id();
  let near = $state(false);
  const frame = $derived(templateSize(template));
  const shown = $derived({ ...template, defaultConfig: setLogoSize(template.id, template.defaultConfig, own ?? drawn) });
</script>

<article data-testid={`logo-${template.id}`} aria-label={template.name} class={cn("bg-card grid content-start gap-3 rounded-xl border p-2", own !== null && "border-foreground/50")}>
  <div class="bg-muted pointer-events-none grid h-64 place-items-center overflow-hidden rounded-lg p-2" aria-hidden="true" use:inView={{ onChange: (visible) => (near = visible), margin: "600px 0px" }}>
    <span class={cn("block h-full max-w-full overflow-hidden rounded-md", !near && "bg-background/60")} style:aspect-ratio={`${frame.w} / ${frame.h}`}>
      {#if near}<TemplatePreview template={shown} baseWidth={240} />{/if}
    </span>
  </div>
  <div class="grid gap-2 px-1 pb-1">
    <div class="grid gap-0.5">
      <h2 class="text-sm leading-tight font-medium">{template.name}</h2>
      <p class="text-muted-foreground text-xs">{templateFormatLabel(template)} · {uses}× dalam {TEMPLATE_USAGE_DAYS} hari</p>
    </div>
    <div class="flex items-center justify-between gap-2">
      <label for="{uid}-own" class="text-sm">Ukuran sendiri</label>
      <Switch id="{uid}-own" checked={own !== null} onCheckedChange={(on) => onchange(on ? general : null)} />
    </div>
    {#if own !== null}
      <SizeField label="Ukuran logo" name={`Ukuran logo ${template.name}`} value={own} min={LOGO_SIZE_LIMITS.min} max={LOGO_SIZE_LIMITS.max} step={LOGO_SIZE_LIMITS.step} factor={100} unit="%" {onchange} />
    {:else}
      <p class="text-muted-foreground text-xs tabular-nums">Ikut ukuran umum, {Math.round(general * 100)}%</p>
    {/if}
  </div>
</article>
