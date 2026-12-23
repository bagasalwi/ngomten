<script lang="ts">
  /**
   * Template → Ukuran logo: one size for the logo in every template of the workspace, saved at
   * once, with the templates that keep a size of their own. New content starts from it; content
   * that exists is not touched.
   */
  import { untrack } from "svelte";
  import { beforeNavigate, goto, invalidateAll } from "$app/navigation";
  import { page } from "$app/stores";
  import { toast } from "svelte-sonner";
  import { LOGO_SIZE_LIMITS, ownLogoSize } from "@ngomten/template-engine";
  import * as Card from "$lib/components/ui/card/index.js";
  import EmptyState from "$lib/components/EmptyState.svelte";
  import SizeField from "$lib/components/editor/SizeField.svelte";
  import FoldGroup from "$lib/components/FoldGroup.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import SaveBar from "$lib/components/SaveBar.svelte";
  import Segmented from "$lib/components/Segmented.svelte";
  import TemplateLogoCard from "$lib/components/TemplateLogoCard.svelte";
  import { Button } from "$lib/components/ui/button/index.js";
  import { groupFamilies } from "$lib/template-cards";
  import { useWorkspaceBrand } from "$lib/workspace-brand";

  let { data } = $props();
  const brand = useWorkspaceBrand();

  type Own = Record<string, number | null>;
  const savedOwn = $derived<Own>(Object.fromEntries(data.templates.map((template) => [template.id, ownLogoSize(template.id, template.defaultConfig)])));
  let size = $state(untrack(() => data.size));
  let own = $state<Own>(untrack(() => ({ ...savedOwn })));
  const changed = $derived(data.templates.map((template) => template.id).filter((id) => own[id] !== savedOwn[id]));
  const dirty = $derived(size !== data.size || changed.length > 0);
  const withOwn = $derived(data.templates.filter((template) => own[template.id] !== null).length);
  const percent = (value: number) => `${Math.round(value * 100)}%`;

  // The previews follow a moment after the slider: every card near the view is drawn again.
  let drawnSize = $state(untrack(() => data.size));
  let drawTimer: ReturnType<typeof setTimeout> | undefined;
  function setSize(next: number) {
    size = next;
    clearTimeout(drawTimer);
    drawTimer = setTimeout(() => (drawnSize = next), 120);
  }

  const SHOW = [{ value: "all", label: "Semua" }, { value: "general", label: "Ukuran umum" }, { value: "own", label: "Ukuran sendiri" }];
  let show = $state("all");
  let opened = $state(new Set<string>());
  // Filtered by what was saved, so a card does not leave while its switch is being set.
  const visible = $derived(data.templates.filter((template) => show === "all" || (savedOwn[template.id] !== null) === (show === "own")));

  let saving = $state(false);
  let formError = $state("");
  async function put(body: { size: number; own: Own }) {
    const response = await fetch("/api/templates/logo-size", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || payload.message || "Ukuran logo belum bisa disimpan. Coba lagi.");
  }
  async function undo(previous: { size: number; own: Own }) {
    try {
      await put(previous);
      await invalidateAll();
      toast.success("Ukuran logo dikembalikan.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Ukuran logo belum bisa dikembalikan.");
    }
  }
  async function save() {
    const previous = { size: data.size, own: Object.fromEntries(changed.map((id) => [id, savedOwn[id]])) };
    const next = { size, own: Object.fromEntries(changed.map((id) => [id, own[id]])) };
    saving = true;
    formError = "";
    try {
      await put(next);
      await goto("/templates", { invalidateAll: true });
      toast.success(`Ukuran logo ${percent(next.size)} dipakai untuk konten baru.`, { action: { label: "Urungkan", onClick: () => void undo(previous) } });
    } catch (error) {
      formError = error instanceof Error ? error.message : "Ukuran logo belum bisa disimpan. Coba lagi.";
    } finally {
      saving = false;
    }
  }
  function discard() { setSize(data.size); own = { ...savedOwn }; formError = ""; }

  beforeNavigate((navigation) => {
    if (dirty && !saving && !confirm("Ukuran logo belum disimpan. Tinggalkan halaman ini?")) navigation.cancel();
  });
</script>

<svelte:head><title>Ukuran logo · Ngomten</title></svelte:head>

<div data-slot="page">
  <PageHeader title="Ukuran logo" description={`Satu ukuran untuk logo di semua template ${$page.data.workspace?.name || "workspace ini"}. Berlaku untuk konten baru; konten yang sudah dibuat tidak berubah.`} />

  {#if data.templates.length}
    <!-- By the width the card really has: beside an open sidebar a tablet leaves no room for two columns. -->
    <Card.Root role="region" aria-label="Ukuran umum">
      <Card.Content class="@container">
      <div class="grid gap-4 @2xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] @2xl:items-center @2xl:gap-8">
        <SizeField label="Ukuran umum" name="Ukuran logo semua template" value={size} min={LOGO_SIZE_LIMITS.min} max={LOGO_SIZE_LIMITS.max} step={LOGO_SIZE_LIMITS.step} factor={100} unit="%"
          hint="100% = ukuran asli di tiap desain." onchange={setSize} />
        <div class="text-muted-foreground grid gap-1 text-sm">
          <p role="status"><strong class="text-foreground font-semibold tabular-nums">{data.templates.length - withOwn}</strong> template ikut ukuran umum{#if withOwn}, <strong class="text-foreground font-semibold tabular-nums">{withOwn}</strong> punya ukuran sendiri dan tidak ikut berubah{/if}.</p>
          {#if data.kitWithSize}<p class="text-amber-700 dark:text-amber-400">Brand kit default “{data.kitWithSize}” punya ukuran logo sendiri. Reels baru memakai ukuran dari brand kit itu.</p>{/if}
          {#if !$brand.primaryLogoUrl}<p>Workspace ini belum punya logo. <a class="text-foreground underline underline-offset-4" href="/brand#brand-logos">Unggah di Brand</a></p>{/if}
        </div>
      </div>
      </Card.Content>
    </Card.Root>

    <div class="flex flex-wrap items-center justify-between gap-2">
      <Segmented label="Filter ukuran" items={SHOW} bind:value={show} fill="phone" />
      {#if withOwn}<Button variant="ghost" size="sm" onclick={() => (own = Object.fromEntries(Object.keys(own).map((id) => [id, null])))}>Ikutkan semua ke ukuran umum</Button>{/if}
    </div>

    {#if visible.length}
      <div class="grid gap-2 md:gap-8">
        {#each groupFamilies(visible) as family (family.name)}
          {@const apart = family.templates.filter((template) => own[template.id] !== null).length}
          <!-- Phones: a family is one row until it is opened; what a filter found is open. -->
          <FoldGroup title={family.name} note={`${family.templates.length} template${apart ? `, ${apart} ukuran sendiri` : ""}`} bind:open={() => show !== "all" || opened.has(family.name), (on) => (opened = new Set(on ? [...opened, family.name] : [...opened].filter((name) => name !== family.name)))}>
            <div class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {#each family.templates as template (template.id)}
                <TemplateLogoCard {template} general={size} drawn={drawnSize} own={own[template.id]} uses={data.usage[template.id]} onchange={(next) => (own[template.id] = next)} />
              {/each}
            </div>
          </FoldGroup>
        {/each}
      </div>
    {:else}
      <EmptyState card icon="stamp" text={show === "own" ? "Belum ada template dengan ukuran sendiri." : "Semua template punya ukuran sendiri."} />
    {/if}
  {:else}
    <EmptyState card icon="templates" text="Belum ada template yang logonya bisa diatur."><Button variant="outline" href="/templates/pilih"><Icon name="add-template" />Pilih dari bank</Button></EmptyState>
  {/if}

  {#if data.without.length || data.hasBuilderDesigns}
    <div class="text-muted-foreground grid gap-1 text-sm">
      {#if data.without.length}<p>Logonya tidak bisa diatur di sini: {data.without.join(", ")}.</p>{/if}
      {#if data.hasBuilderDesigns}<p>Logo di Template buatan diatur di kanvas desainnya.</p>{/if}
    </div>
  {/if}

  <SaveBar label="Simpan ukuran logo" {dirty} {saving} error={formError} saveLabel="Simpan ukuran" onsave={save} ondiscard={discard}><strong class="text-foreground font-medium tabular-nums">Ukuran umum {percent(size)}</strong>{changed.length ? ` · ${changed.length} template diubah sendiri` : ""} · belum disimpan</SaveBar>
</div>
