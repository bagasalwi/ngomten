<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import { cn } from "$lib/utils.js";

  /**
   * The step bar of every wizard (Siapkan workspace, Siapkan publikasi, Buat post): one thin bar per
   * step, filled up to the current one, the short label under it, every step a button 44px high on a
   * phone. A bar narrower than 42rem (phones, a tablet beside the sidebar) names only the current
   * step, with "langkah N dari M": seven labels do not fit under seven ~60px bars.
   */
  let { steps, current, onselect, label = "Langkah", id = undefined }: {
    steps: ReadonlyArray<{ readonly id: string; readonly label: string; readonly skipped?: boolean }>;
    current: number;
    onselect: (index: number) => void;
    label?: string;
    id?: string;
  } = $props();
</script>

<nav {id} aria-label={label} class="@container scroll-mt-20">
  <ol class="grid gap-1.5 max-md:-mt-2 @2xl:gap-2" style:grid-template-columns={`repeat(${steps.length}, minmax(0, 1fr))`}>
    {#each steps as item, index (item.id)}
      <li>
        <!-- The bar is 4px; what is tapped is the whole height around it. -->
        <button type="button" class="focus-visible:ring-ring/50 group/step flex w-full flex-col justify-center gap-1.5 rounded-md py-1 text-start outline-none focus-visible:ring-[3px] max-md:h-11 max-md:py-0"
          aria-current={index === current ? "step" : undefined} onclick={() => onselect(index)} data-testid={`step-${item.id}`}>
          <span class={cn("h-1 rounded-full transition-colors", index <= current ? "bg-foreground" : "bg-foreground/15 group-hover/step:bg-foreground/30", item.skipped && index > current && "bg-foreground/5")} aria-hidden="true"></span>
          <span class={cn("flex items-center gap-1 text-xs whitespace-nowrap @max-2xl:sr-only", index === current ? "text-foreground font-medium" : "text-muted-foreground")}>
            <span class="tabular-nums">{index + 1}.</span>{item.label}
            {#if index < current}<Icon name="check" size={12} /><span class="sr-only">(dilewati atau selesai)</span>{/if}
          </span>
        </button>
      </li>
    {/each}
  </ol>
  <!-- A narrow bar: the labels do not fit under it; the current step is named once below. -->
  <p class="text-sm @2xl:hidden max-md:-mt-2" aria-hidden="true"><span class="font-medium">{steps[current]?.label}</span><span class="text-muted-foreground">{" · "}langkah {current + 1} dari {steps.length}</span></p>
</nav>
