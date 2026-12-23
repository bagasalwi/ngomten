<script lang="ts" module>
  /** One choice of a Segmented. */
  export type SegmentedItem<T extends string = string> = { value: T; label: string; count?: number; disabled?: boolean; title?: string; testid?: string };
</script>

<script lang="ts" generics="T extends string">
  import { cn } from "$lib/utils.js";

  /**
   * One of a few, wherever it is asked: the muted tray with the chosen one raised on it. The same
   * look as `LinkTabs` (kept in the address), `Tabs` (parts of a panel) and the editors' `.seg`.
   * As wide as its words; `fill` gives every choice an equal share of the row (`"phone"`: only there). `columns` breaks a
   * tray that is too long for a dialog into rows.
   */
  let { items, value = $bindable(), onselect, label, labelledby, role = "group", fill = false, columns, disabled = false, class: className = "" }: {
    items: ReadonlyArray<SegmentedItem<T>>;
    value: T;
    /** Called with the choice; without it the value is simply bound. */
    onselect?: (value: T) => void;
    label?: string;
    labelledby?: string;
    /** `radiogroup` for a setting that is saved, `tablist` for parts of a page, `group` for a filter. */
    role?: "group" | "radiogroup" | "tablist";
    /** Equal shares of the whole row: always, or only on a phone. */
    fill?: boolean | "phone";
    columns?: number;
    disabled?: boolean;
    class?: string;
  } = $props();

  const itemRole = $derived(role === "radiogroup" ? "radio" : role === "tablist" ? "tab" : undefined);
  function choose(next: T) {
    if (onselect) onselect(next);
    else value = next;
  }
</script>

<div class={cn("bg-muted text-muted-foreground max-w-full rounded-lg p-[3px]", columns ? "grid h-auto gap-[3px]" : "inline-flex h-9 w-fit items-center overflow-x-auto", fill === true && !columns && "flex w-full", fill === "phone" && !columns && "max-md:flex max-md:w-full", className)}
  style:grid-template-columns={columns ? `repeat(${columns}, minmax(0, 1fr))` : undefined} {role} aria-label={label} aria-labelledby={labelledby}>
  {#each items as item (item.value)}
    {@const on = value === item.value}
    <button type="button" role={itemRole} data-active={on} aria-pressed={role === "group" ? on : undefined} aria-checked={role === "radiogroup" ? on : undefined} aria-selected={role === "tablist" ? on : undefined}
      disabled={disabled || item.disabled} title={item.title} data-testid={item.testid} onclick={() => choose(item.value)}
      class={cn("data-active:bg-background data-active:text-foreground focus-visible:ring-ring/50 inline-flex shrink-0 items-center justify-center rounded-md px-3 text-sm font-medium whitespace-nowrap outline-none hover:text-foreground focus-visible:ring-[3px] disabled:pointer-events-none disabled:opacity-50 data-active:shadow-sm", columns ? "h-7.5 max-md:h-9.5" : "h-full", fill === true && "min-w-0 flex-1 px-2", fill === "phone" && "max-md:min-w-0 max-md:flex-1 max-md:px-1.5")}>{item.label}{#if item.count !== undefined}<span class="ms-1.5 text-xs tabular-nums">{item.count}</span>{/if}</button>
  {/each}
</div>
