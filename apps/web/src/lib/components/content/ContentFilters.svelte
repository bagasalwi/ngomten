<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import { Button, buttonVariants } from "$lib/components/ui/button/index.js";
  import * as NativeSelect from "$lib/components/ui/native-select/index.js";
  import * as Popover from "$lib/components/ui/popover/index.js";
  import * as Sheet from "$lib/components/ui/sheet/index.js";
  import { IsMobile } from "$lib/hooks/is-mobile.svelte.js";
  import { cn } from "$lib/utils.js";
  import { ARCHIVED_OPTIONS, DATE_FIELDS, DATE_FIELD_LABEL, DATE_PRESETS, DATE_PRESET_LABEL, DOWNLOAD_FILTERS, DOWNLOAD_FILTER_HINT, DOWNLOAD_FILTER_LABEL, FILES_OPTIONS, KIND_OPTIONS, POSTED_OPTIONS, dateFilterLabel, isDatePreset, type DateFilter } from "$lib/content-filters";
  import { DEFAULT_WORK_KINDS, WORK_KIND_IDS } from "@ngomten/caption-engine/src/work-kinds";

  /**
   * Every filter of Konten behind one button: a panel beside it on a computer, a sheet from the
   * bottom on a phone. A choice works at once; the button counts what is set. "Hari ini" are three
   * ready-made views (made, rendered, downloaded today) with their counts.
   */
  type Values = { kind: string; work: string; date: DateFilter | null; dateBy: string; downloaded: string; files?: string; posted: string; archived: string };
  let { values, today = [], active, total, timeZone, onchange, onpickdate, onclear }: {
    values: Values;
    today?: Array<{ key: string; label: string; count: number; href: string; active: boolean }>;
    /** How many filters are set. */
    active: number;
    /** What the list shows now ("Tampilkan 24 konten"). */
    total: number;
    timeZone: string;
    onchange: (change: Partial<Values>) => void;
    onpickdate: () => void;
    onclear: () => void;
  } = $props();

  const phone = new IsMobile();
  let open = $state(false);

  type Choice = { key: string; label: string; hint?: string };
  const workOptions: Choice[] = [{ key: "all", label: "Semua karya" }, ...WORK_KIND_IDS.map((id) => ({ key: id, label: DEFAULT_WORK_KINDS[id].label }))];
  const downloadOptions: Choice[] = [{ key: "all", label: "Semua" }, ...DOWNLOAD_FILTERS.map((key) => ({ key, label: DOWNLOAD_FILTER_LABEL[key], hint: DOWNLOAD_FILTER_HINT[key] }))];
  const fieldOptions: Choice[] = DATE_FIELDS.map((key) => ({ key, label: DATE_FIELD_LABEL[key] }));
  const dateValue = $derived(!values.date ? "all" : isDatePreset(values.date.key) ? values.date.key : "custom");
  const dateOptions = $derived<Choice[]>([
    { key: "all", label: "Semua waktu" },
    ...DATE_PRESETS.map((key) => ({ key, label: DATE_PRESET_LABEL[key] })),
    ...(values.date && !isDatePreset(values.date.key) ? [{ key: "custom", label: dateFilterLabel(values.date, new Date(), timeZone) }] : []),
    { key: "pick", label: "Pilih tanggal…" },
  ]);

  function pickDate(value: string, select: HTMLSelectElement) {
    if (value === "pick") { select.value = dateValue; onpickdate(); }
    else if (value === "all") onchange({ date: null });
    else if (isDatePreset(value)) onchange({ date: { key: value, from: null, to: null } });
  }
</script>

{#snippet field(name: string, label: string, options: Choice[], value: string, change: (value: string, select: HTMLSelectElement) => void)}
  {@const hint = options.find((option) => option.key === value)?.hint}
  <div class="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-1">
    <label for="filter-{name}" class={cn("text-sm", value !== options[0].key ? "font-medium" : "text-muted-foreground")}>{label}</label>
    <NativeSelect.Root id="filter-{name}" data-testid="filter-{name}" class="w-full" {value} onchange={(event) => change(event.currentTarget.value, event.currentTarget)}>
      {#each options as option (option.key)}<NativeSelect.Option value={option.key}>{option.label}</NativeSelect.Option>{/each}
    </NativeSelect.Root>
    {#if hint && value !== options[0].key}<p class="text-muted-foreground col-start-2 text-xs">{hint}</p>{/if}
  </div>
{/snippet}

{#snippet panel()}
  {#if today.length}
    <div class="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-x-3">
      <span class="text-muted-foreground text-sm" id="filter-today">Hari ini</span>
      <div class="flex flex-wrap gap-1.5" role="group" aria-labelledby="filter-today">
        {#each today as view (view.key)}
          <a href={view.href} data-sveltekit-noscroll data-sveltekit-keepfocus data-testid="shortcut-{view.key}" aria-current={view.active ? "true" : undefined}
            class={cn(buttonVariants({ variant: "outline", size: "sm" }), "gap-1.5 rounded-full px-2.5 font-normal no-underline", view.active && "border-foreground/50 bg-accent text-accent-foreground")}>{view.label}<span class="text-muted-foreground tabular-nums">{view.count}</span></a>
        {/each}
      </div>
    </div>
  {/if}
  {@render field("kind", "Jenis", KIND_OPTIONS, values.kind, (kind) => onchange({ kind }))}
  {@render field("work", "Karya", workOptions, values.work, (work) => onchange({ work }))}
  {@render field("date", "Tanggal", dateOptions, dateValue, pickDate)}
  {#if values.date || values.dateBy !== "created"}{@render field("date-by", "Hitung dari", fieldOptions, values.dateBy, (dateBy) => onchange({ dateBy }))}{/if}
  {@render field("downloaded", "Download", downloadOptions, values.downloaded, (downloaded) => onchange({ downloaded }))}
  {@render field("files", "File", FILES_OPTIONS, values.files ?? "all", (files) => onchange({ files }))}
  {@render field("posted", "Publikasi", POSTED_OPTIONS, values.posted, (posted) => onchange({ posted }))}
  {@render field("archived", "Arsip", ARCHIVED_OPTIONS, values.archived, (archived) => onchange({ archived }))}
{/snippet}

{#snippet face()}
  <Icon name="sliders" size={16} /><span class="max-md:sr-only">Filter</span>
  {#if active}<span class="bg-foreground text-background grid size-5 place-items-center rounded-full text-xs tabular-nums max-md:absolute max-md:-end-1.5 max-md:-top-1.5" data-testid="filters-count">{active}</span>{/if}
{/snippet}

{#if phone.current}
  <Button variant="outline" size="icon" class="relative" aria-expanded={open} onclick={() => (open = true)} data-testid="filters-toggle">{@render face()}</Button>
  <Sheet.Root bind:open>
    <Sheet.Content side="bottom" class="max-h-[88dvh] gap-0 rounded-t-xl" data-testid="filters-panel">
      <Sheet.Header class="border-b"><Sheet.Title>Filter</Sheet.Title><Sheet.Description class="sr-only">Pilihan langsung dipakai pada daftar.</Sheet.Description></Sheet.Header>
      <div class="grid gap-3 overflow-y-auto p-4">{@render panel()}</div>
      <div class="flex gap-2 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {#if active}<Button variant="ghost" onclick={onclear} data-testid="filters-clear">Hapus filter</Button>{/if}
        <Button class="flex-1" onclick={() => (open = false)}>Tampilkan {total} konten</Button>
      </div>
    </Sheet.Content>
  </Sheet.Root>
{:else}
  <Popover.Root bind:open>
    <Popover.Trigger class={buttonVariants({ variant: "outline", class: "relative" })} data-testid="filters-toggle">{@render face()}</Popover.Trigger>
    <Popover.Content align="end" class="max-h-(--bits-popover-content-available-height) w-[26rem] gap-3 overflow-y-auto" data-testid="filters-panel" aria-label="Filter">
      {@render panel()}
      {#if active}<div class="flex justify-end border-t pt-3"><Button variant="ghost" size="sm" onclick={onclear} data-testid="filters-clear">Hapus filter</Button></div>{/if}
    </Popover.Content>
  </Popover.Root>
{/if}
