<script lang="ts">
  /**
   * Template → Pilih template: the whole bank as cards to tick, saved at once. What is ticked is
   * what the workspace's pickers offer; the rest goes off (content made with it stays).
   */
  import { untrack } from "svelte";
  import { beforeNavigate, goto, invalidateAll } from "$app/navigation";
  import { page } from "$app/stores";
  import { toast } from "svelte-sonner";
  import EmptyState from "$lib/components/EmptyState.svelte";
  import FoldGroup from "$lib/components/FoldGroup.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import SaveBar from "$lib/components/SaveBar.svelte";
  import SearchField from "$lib/components/SearchField.svelte";
  import Segmented from "$lib/components/Segmented.svelte";
  import TemplateChoiceCard from "$lib/components/TemplateChoiceCard.svelte";
  import { Button } from "$lib/components/ui/button/index.js";
  import * as NativeSelect from "$lib/components/ui/native-select/index.js";
  import { groupFamilies } from "$lib/template-cards";
  import { TEMPLATE_FORMATS, templateFormat } from "$lib/template-catalog";

  let { data } = $props();

  // The order on screen is the order on arrival (the workspace's own first), so ticking never moves a card.
  const templates = $derived(data.templates);
  const before = $derived(templates.filter((template) => template.isEnabled).map((template) => template.id));
  let chosen = $state<string[]>(untrack(() => data.templates.filter((template) => template.isEnabled).map((template) => template.id)));
  const chosenIds = $derived(new Set(chosen));
  const beforeIds = $derived(new Set(before));
  const added = $derived(chosen.filter((id) => !beforeIds.has(id)).length);
  const removed = $derived(before.filter((id) => !chosenIds.has(id)).length);
  const dirty = $derived(added + removed > 0);

  const PICKED = [{ value: "all", label: "Semua" }, { value: "on", label: "Dipilih" }, { value: "off", label: "Tidak dipilih" }];
  let search = $state("");
  let format = $state("all");
  let picked = $state("all");
  const visible = $derived(templates.filter((template) =>
    (format === "all" || templateFormat(template) === format)
    && (picked === "all" || chosenIds.has(template.id) === (picked === "on"))
    && template.name.toLowerCase().includes(search.trim().toLowerCase())));
  const filtered = $derived(visible.length < templates.length);
  let opened = $state(new Set<string>());

  const toggle = (id: string, on: boolean) => { chosen = on ? [...chosen.filter((item) => item !== id), id] : chosen.filter((item) => item !== id); };
  function setVisible(on: boolean) {
    const ids = visible.map((template) => template.id);
    chosen = on ? [...chosen, ...ids.filter((id) => !chosenIds.has(id))] : chosen.filter((id) => !ids.includes(id));
  }
  /** Templates that stay keep their place; new ones follow in the order on screen. */
  const ordered = () => templates.filter((template) => chosenIds.has(template.id)).map((template) => template.id);

  let saving = $state(false);
  let formError = $state("");
  async function put(templateIds: string[]) {
    const response = await fetch("/api/templates/enabled", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ templateIds }) });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || payload.message || "Pilihan belum bisa disimpan. Coba lagi.");
  }
  async function undo(templateIds: string[]) {
    try {
      await put(templateIds);
      await invalidateAll();
      toast.success("Pilihan template dikembalikan.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Pilihan belum bisa dikembalikan.");
    }
  }
  async function save() {
    const previous = [...before], count = chosen.length;
    saving = true;
    formError = "";
    try {
      await put(ordered());
      await goto("/templates", { invalidateAll: true });
      toast.success(`${count} template aktif di ${$page.data.workspace?.name || "workspace ini"}.`, { action: { label: "Urungkan", onClick: () => void undo(previous) } });
    } catch (error) {
      formError = error instanceof Error ? error.message : "Pilihan belum bisa disimpan. Coba lagi.";
    } finally {
      saving = false;
    }
  }
  function discard() { chosen = [...before]; formError = ""; }

  beforeNavigate((navigation) => {
    if (dirty && !saving && !confirm("Pilihan template belum disimpan. Tinggalkan halaman ini?")) navigation.cancel();
  });
</script>

<svelte:head><title>Pilih template · Ngomten</title></svelte:head>

<div data-slot="page">
  <PageHeader title="Pilih template" back={{ href: "/templates", label: "Template" }} description={`Centang template yang dipakai ${$page.data.workspace?.name || "workspace ini"}. Hanya yang dicentang muncul saat membuat konten; konten yang sudah ada tidak berubah.`} />

  <section class="@container/alat grid gap-2" aria-label="Cari dan saring template">
    <div class="flex flex-wrap items-center gap-2">
      <SearchField id="choice-search" label="Cari template" placeholder="Cari nama…" bind:value={search} onsearch={() => {}} slash class="flex-1 basis-40 @2xl/alat:max-w-80" />
      <Segmented label="Filter pilihan" items={PICKED} bind:value={picked} fill="phone" class="order-last basis-full @2xl/alat:order-none @2xl/alat:basis-auto" />
      <NativeSelect.Root aria-label="Format template" bind:value={format} class="w-40 @2xl/alat:ms-auto">
        {#each TEMPLATE_FORMATS as item (item.value)}<NativeSelect.Option value={item.value}>{item.value === "all" ? "Semua format" : item.label}</NativeSelect.Option>{/each}
      </NativeSelect.Root>
    </div>
    <div class="flex min-h-9 flex-wrap items-center justify-between gap-x-3">
      <p class="text-sm" role="status"><strong class="font-semibold tabular-nums">{chosen.length}</strong> <span class="text-muted-foreground tabular-nums">dari {templates.length} dipilih</span></p>
      <div class="-me-2.5 flex">
        <Button variant="ghost" size="sm" disabled={!visible.length} onclick={() => setVisible(true)}>{filtered ? "Pilih yang tampil" : "Pilih semua"}</Button>
        <Button variant="ghost" size="sm" disabled={!visible.length} onclick={() => setVisible(false)}>{filtered ? "Kosongkan yang tampil" : "Kosongkan"}</Button>
      </div>
    </div>
  </section>

  {#if visible.length}
    <div class="grid gap-2 md:gap-8" role="group" aria-label="Template di bank">
      {#each groupFamilies(visible) as family (family.name)}
        <!-- Phones: a family is one row until it is opened; what a search or a filter found is open. -->
        <FoldGroup title={family.name} note={`${family.templates.filter((template) => chosenIds.has(template.id)).length} dari ${family.templates.length} dipilih`} bind:open={() => filtered || opened.has(family.name), (on) => (opened = new Set(on ? [...opened, family.name] : [...opened].filter((name) => name !== family.name)))}>
          <div class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {#each family.templates as template (template.id)}
              <TemplateChoiceCard {template} checked={chosenIds.has(template.id)} uses={data.usage[template.id]} automatic={data.automatic[template.id]} onToggle={(on) => toggle(template.id, on)} />
            {/each}
          </div>
        </FoldGroup>
      {/each}
    </div>
  {:else}
    <EmptyState card icon="templates" text="Tidak ada template yang cocok."><Button variant="outline" onclick={() => { search = ""; format = "all"; picked = "all"; }}>Tampilkan semua</Button></EmptyState>
  {/if}

  <SaveBar label="Simpan pilihan template" {dirty} {saving} error={formError} saveLabel="Simpan pilihan" onsave={save} ondiscard={discard}><strong class="text-foreground font-medium tabular-nums">{chosen.length} template aktif</strong>{added ? ` · ${added} ditambah` : ""}{removed ? ` · ${removed} dimatikan` : ""} · belum disimpan</SaveBar>
</div>
