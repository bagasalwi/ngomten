<script lang="ts">
  /**
   * One bank template to tick (Template → Pilih template): its preview, name and how often the
   * workspace used it. The whole card is the checkbox's label.
   */
  import { Checkbox } from "$lib/components/ui/checkbox/index.js";
  import TemplateShot from "$lib/components/TemplateShot.svelte";
  import { templateTag } from "$lib/template-cards";
  import { TEMPLATE_USAGE_DAYS } from "$lib/template-usage";
  import { cn } from "$lib/utils.js";

  type Template = { id: string; name: string; type: string; defaultConfig: Record<string, any>; bankActive: boolean };
  let { template, checked, uses = 0, automatic = [], onToggle }: {
    template: Template; checked: boolean; uses?: number; automatic?: string[]; onToggle: (checked: boolean) => void;
  } = $props();

  const hintId = $derived(`choice-hint-${template.id}`);
</script>

<label data-testid={`choice-${template.id}`} class="box-pick box-flush flex flex-col">
  <TemplateShot {template} dim={!template.bankActive} />
  <span class="flex items-start gap-2 p-3">
    <Checkbox {checked} onCheckedChange={(value) => onToggle(value === true)} class="mt-px" aria-describedby={hintId} />
    <span class="grid min-w-0 gap-1">
      <span class="text-sm leading-snug font-medium">{template.name}</span>
      <span id={hintId} class="text-muted-foreground grid gap-0.5 text-xs">
        <span>{templateTag(template)}</span>
        <span>{uses}× dalam {TEMPLATE_USAGE_DAYS} hari</span>
        {#if !template.bankActive}<span class="text-amber-700 dark:text-amber-400">Dimatikan App Admin.</span>{/if}
        {#if automatic.length}<span class={cn(!checked && "text-amber-700 dark:text-amber-400")}>{checked ? `Dipakai ${automatic.join(", ")}.` : `Tanpa ini, ${automatic.join(", ")} tidak membuat desain.`}</span>{/if}
      </span>
    </span>
  </span>
</label>
