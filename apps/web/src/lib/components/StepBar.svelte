<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import { cn } from "$lib/utils.js";

  /**
   * The wizards' step bar (Siapkan publikasi, Buat post; the pattern of Siapkan workspace): one
   * thin bar per step, filled up to the current one, the short label under it, every step a
   * button. A bar narrower than 42rem (phones, a tablet beside the sidebar) names only the current
   * step, with "langkah N dari M": seven labels do not fit under seven ~60px bars.
   */
  let { steps, current, onselect, label = "Langkah", id = undefined }: {
    steps: Array<{ id: string; label: string; skipped?: boolean }>;
    current: number;
    onselect: (index: number) => void;
    label?: string;
    id?: string;
  } = $props();
</script>

<nav {id} aria-label={label} class="@container scroll-mt-20">
  <ol class="grid gap-1.5 @2xl:gap-2" style:grid-template-columns={`repeat(${steps.length}, minmax(0, 1fr))`}>
    {#each steps as item, index (item.id)}
      <li>
        <button type="button" class="focus-visible:ring-ring/50 grid w-full gap-1.5 rounded-md py-1 text-start outline-none focus-visible:ring-[3px]"
          aria-current={index === current ? "step" : undefined} onclick={() => onselect(index)} data-testid={`step-${item.id}`}>
          <span class={cn("h-1 rounded-full", index <= current ? "bg-primary" : "bg-muted", item.skipped && index > current && "bg-muted/50")} aria-hidden="true"></span>
          <span class={cn("flex items-center gap-1 text-xs whitespace-nowrap @max-2xl:sr-only", index === current ? "text-foreground font-medium" : "text-muted-foreground")}>
            <span class="tabular-nums">{index + 1}.</span>{item.label}
            {#if index < current}<Icon name="check" size={12} /><span class="sr-only">(dilewati atau selesai)</span>{/if}
          </span>
        </button>
      </li>
    {/each}
  </ol>
  <!-- A narrow bar: the labels do not fit under it; the current step is named once below. -->
  <p class="mt-1 text-xs @2xl:hidden" aria-hidden="true"><span class="font-medium">{steps[current]?.label}</span><span class="text-muted-foreground">{" · "}langkah {current + 1} dari {steps.length}</span></p>
</nav>
