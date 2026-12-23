<script lang="ts">
  /**
   * Siapkan workspace → Desain: the well-known designs of each format as cards with a preview in
   * the draft brand, ticked when the workspace uses them. Classic White (reel and image) is always
   * on; a design the App Admin turned off in the bank shows as unavailable.
   */
  import Icon from "$lib/components/Icon.svelte";
  import TemplatePreview from "$lib/components/TemplatePreview.svelte";
  import { Checkbox } from "$lib/components/ui/checkbox/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { REQUIRED_SETUP_TEMPLATES, SETUP_TEMPLATE_GROUPS } from "$lib/setup-templates";
  import { cn } from "$lib/utils.js";

  type Row = { id: string; name: string; type: string; isEnabled: boolean; bankActive: boolean };
  let {
    templates,
    enabled = $bindable([]),
    configFor,
  }: { templates: Row[]; enabled?: string[]; configFor: (id: string, type: string) => Record<string, any> } = $props();

  const byId = $derived(new Map(templates.map((template) => [template.id, template])));
  const groups = $derived(SETUP_TEMPLATE_GROUPS.map((group) => ({
    ...group,
    templates: group.templates.filter((item) => byId.has(item.id)).map((item) => ({ ...item, row: byId.get(item.id)! })),
  })).filter((group) => group.templates.length));

  const toggle = (id: string, on: boolean) => {
    enabled = on ? [...new Set([...enabled, id])] : enabled.filter((item) => item !== id);
  };
  const setGroup = (ids: string[], on: boolean) => {
    const usable = ids.filter((id) => byId.get(id)?.bankActive && !REQUIRED_SETUP_TEMPLATES.includes(id));
    enabled = on ? [...new Set([...enabled, ...usable])] : enabled.filter((id) => !usable.includes(id));
  };
  const ratio = (type: string, config: Record<string, any>) => `${Number(config.width) || 1080} / ${Number(config.height) || (type === "video" ? 1920 : 1350)}`;
</script>

<div class="grid gap-6">
  {#each groups as group (group.id)}
    {@const ids = group.templates.map((item) => item.id)}
    {@const count = ids.filter((id) => enabled.includes(id)).length}
    <section class="grid gap-3" aria-labelledby={`setup-designs-${group.id}-title`} data-testid={`setup-designs-${group.id}`}>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h3 id={`setup-designs-${group.id}-title`} class="text-sm font-medium">{group.label} <span class="text-muted-foreground font-normal tabular-nums">· {count} dipakai</span></h3>
        <div class="flex gap-1">
          <Button variant="ghost" size="sm" onclick={() => setGroup(ids, true)}>Pilih semua</Button>
          <Button variant="ghost" size="sm" onclick={() => setGroup(ids, false)}>Kosongkan<span class="sr-only">{" "}{group.label.toLowerCase()}</span></Button>
        </div>
      </div>
      <div class="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
        {#each group.templates as item (item.id)}
          {@const required = REQUIRED_SETUP_TEMPLATES.includes(item.id)}
          {@const available = item.row.bankActive}
          {@const on = required || enabled.includes(item.id)}
          {@const config = configFor(item.id, item.row.type)}
          <label class={cn(
            "bg-card focus-within:ring-ring/50 grid content-start gap-2 rounded-xl border p-2 transition-[border-color,box-shadow] focus-within:ring-[3px]",
            on && available ? "border-foreground/80 shadow-sm" : "hover:border-foreground/30",
            !available && "opacity-60",
            available && !required && "cursor-pointer",
          )} data-testid={`setup-design-${item.id}`}>
            <span class="bg-muted pointer-events-none grid h-40 place-items-center overflow-hidden rounded-lg" aria-hidden="true">
              <span class="block h-full max-w-full overflow-hidden" style:aspect-ratio={ratio(item.row.type, config)}>
                <TemplatePreview template={{ id: item.id, name: item.row.name, type: item.row.type, defaultConfig: config }} baseWidth={180} />
              </span>
            </span>
            <span class="flex items-start gap-2">
              <Checkbox checked={on && available} disabled={required || !available} onCheckedChange={(checked) => toggle(item.id, checked === true)} class="mt-0.5" aria-describedby={`setup-design-hint-${item.id}`} />
              <span class="grid min-w-0 gap-0.5">
                <span class="text-sm leading-tight font-medium">{item.row.name}</span>
                <span id={`setup-design-hint-${item.id}`} class="text-muted-foreground text-xs">
                  {#if required}<Icon name="lock" size={11} class="me-0.5 inline" />Selalu aktif: unggahan baru mulai dari sini.
                  {:else if !available}Sedang dinonaktifkan oleh App Admin.
                  {:else}{item.hint}{/if}
                </span>
              </span>
            </span>
          </label>
        {/each}
      </div>
    </section>
  {/each}
  <p class="text-muted-foreground text-xs">Desain lain (Bincang, Stiker, Music, dan lainnya) ada di halaman Template. Desain yang tidak dicentang hanya hilang dari pilihan; konten yang sudah memakainya tetap utuh.</p>
</div>
