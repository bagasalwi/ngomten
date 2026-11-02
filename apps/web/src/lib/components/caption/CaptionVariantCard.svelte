<script lang="ts">
  /** One caption option: number and angle, the headline, the opening (or all of it), "Pakai yang ini". */
  import type { StoredCaptionVariant } from "@mokusocial/caption-engine/src/generation";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import Icon from "$lib/components/Icon.svelte";

  let { variant, index, choosing = false, disabled = false, onChoose }: {
    variant: StoredCaptionVariant;
    index: number;
    choosing?: boolean;
    disabled?: boolean;
    onChoose: () => void;
  } = $props();

  let expanded = $state(false);
  const headingId = $derived(`caption-option-${index + 1}`);
  const excerpt = $derived([variant.caption.hook, variant.caption.body].filter(Boolean).join("\n\n"));
</script>

<article class="bg-card grid gap-2.5 rounded-xl border p-3" aria-labelledby={headingId}>
  <div class="flex flex-wrap items-center gap-2">
    <Badge variant="secondary" class="tabular-nums">Pilihan {index + 1}</Badge>
    {#if variant.angle}<span class="text-muted-foreground min-w-0 truncate text-xs">{variant.angle}</span>{/if}
  </div>
  <h3 id={headingId} class="text-sm leading-snug font-semibold">{variant.caption.headline || "Tanpa judul"}</h3>
  <p class={["text-foreground text-sm leading-relaxed break-words whitespace-pre-wrap", !expanded && "line-clamp-5"]}>{expanded ? variant.caption.renderedCaption : excerpt}</p>
  <div class="flex flex-wrap items-center justify-between gap-2">
    <Button variant="ghost" size="sm" class="-ms-2" aria-expanded={expanded} onclick={() => (expanded = !expanded)}>
      <Icon name={expanded ? "chevron-up" : "chevron-down"} size={14} />{expanded ? "Ringkas" : "Lihat lengkap"}
    </Button>
    <Button variant="outline" size="sm" disabled={disabled || choosing} onclick={onChoose} data-testid={`caption-option-apply-${index + 1}`} aria-label={`Pakai yang ini (pilihan ${index + 1})`}>
      {#if choosing}<Icon name="loader" class="animate-spin" />Memakai…{:else}<Icon name="check" />Pakai yang ini{/if}
    </Button>
  </div>
</article>
