<script lang="ts">
  /**
   * One bank template to tick (Template → Pilih template): its preview, name and how often the
   * workspace used it. The whole card is the checkbox's label. The preview is mounted only near
   * the view: the bank has more designs than a phone can draw at once.
   */
  import TemplatePreview from "$lib/components/TemplatePreview.svelte";
  import { Checkbox } from "$lib/components/ui/checkbox/index.js";
  import { inView } from "$lib/in-view";
  import { templateFormatLabel, templateSize } from "$lib/template-catalog";
  import { TEMPLATE_USAGE_DAYS } from "$lib/template-usage";
  import { cn } from "$lib/utils.js";

  type Template = { id: string; name: string; type: string; defaultConfig: Record<string, any>; bankActive: boolean };
  let { template, checked, uses = 0, automatic = [], onToggle }: {
    template: Template; checked: boolean; uses?: number; automatic?: string[]; onToggle: (checked: boolean) => void;
  } = $props();

  let near = $state(false);
  const size = $derived(templateSize(template));
  const hintId = $derived(`choice-hint-${template.id}`);
</script>

<label data-testid={`choice-${template.id}`} class={cn(
  "bg-card focus-within:ring-ring/50 grid cursor-pointer content-start gap-2 rounded-xl border p-2 transition-[border-color,box-shadow] focus-within:ring-[3px]",
  checked ? "border-foreground/80 shadow-sm" : "hover:border-foreground/30",
)}>
  <span class="bg-muted pointer-events-none grid h-48 place-items-center overflow-hidden rounded-lg p-2" aria-hidden="true" use:inView={{ onChange: (visible) => (near = visible), margin: "600px 0px" }}>
    <span class={cn("block h-full max-w-full overflow-hidden rounded-md", !near && "bg-background/60")} style:aspect-ratio={`${size.w} / ${size.h}`}>
      {#if near}<TemplatePreview {template} baseWidth={180} />{/if}
    </span>
  </span>
  <span class="flex items-start gap-2">
    <Checkbox {checked} onCheckedChange={(value) => onToggle(value === true)} class="mt-0.5" aria-describedby={hintId} />
    <span class="grid min-w-0 gap-0.5">
      <span class="text-sm leading-tight font-medium">{template.name}</span>
      <span id={hintId} class="text-muted-foreground grid gap-0.5 text-xs">
        <span>{templateFormatLabel(template)} · {uses}× dalam {TEMPLATE_USAGE_DAYS} hari</span>
        {#if !template.bankActive}<span class="text-amber-700 dark:text-amber-400">Dinonaktifkan di bank oleh App Admin.</span>{/if}
        {#if automatic.length}<span class={cn(!checked && "text-amber-700 dark:text-amber-400")}>{checked ? `Dipakai ${automatic.join(", ")}.` : `Tanpa ini, ${automatic.join(", ")} tidak membuat output.`}</span>{/if}
      </span>
    </span>
  </span>
</label>
