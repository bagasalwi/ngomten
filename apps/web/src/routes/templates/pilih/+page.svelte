<script lang="ts">
  /**
   * Template → Pilih template: the whole bank as cards to tick, saved at once. What is ticked is
   * what the workspace's pickers offer; the rest goes off (content made with it stays).
   */
  import { untrack } from "svelte";
  import { beforeNavigate, goto, invalidateAll } from "$app/navigation";
  import { page } from "$app/stores";
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import Segmented from "$lib/components/Segmented.svelte";
  import TemplateChoiceCard from "$lib/components/TemplateChoiceCard.svelte";
  import { Button } from "$lib/components/ui/button/index.js";
  import * as Empty from "$lib/components/ui/empty/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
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

<div class="grid gap-6">
  <PageHeader title="Pilih template" description={`Centang template yang dipakai ${$page.data.workspace?.name || "workspace ini"}. Hanya yang dicentang muncul saat membuat konten dan di editor. Konten yang sudah dibuat dengan template lain tetap utuh.`}>
    {#snippet actions()}<Button variant="outline" href="/templates"><Icon name="arrow-left" />Kembali ke Template</Button>{/snippet}
  </PageHeader>

  <div class="grid gap-3">
    <div class="flex flex-wrap items-center gap-2">
      <div class="relative w-full sm:w-64">
        <Icon name="search" size={16} class="text-muted-foreground pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2" />
        <Input type="search" bind:value={search} placeholder="Cari nama template" aria-label="Cari template" autocomplete="off" class="bg-background h-9 ps-8" />
      </div>
      <Segmented label="Filter format template" items={TEMPLATE_FORMATS} bind:value={format} />
      <Segmented label="Filter pilihan" items={PICKED} bind:value={picked} />
    </div>
    <div class="flex flex-wrap items-center justify-between gap-2">
      <p class="text-sm" role="status"><strong class="font-semibold tabular-nums">{chosen.length}</strong> <span class="text-muted-foreground tabular-nums">dari {templates.length} template dipilih</span></p>
      <div class="flex gap-1">
        <Button variant="ghost" size="sm" disabled={!visible.length} onclick={() => setVisible(true)}>{filtered ? "Pilih yang tampil" : "Pilih semua"}</Button>
        <Button variant="ghost" size="sm" disabled={!visible.length} onclick={() => setVisible(false)}>{filtered ? "Kosongkan yang tampil" : "Kosongkan"}</Button>
      </div>
    </div>
  </div>

  {#if visible.length}
    <div class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5" role="group" aria-label="Template di bank">
      {#each visible as template (template.id)}
        <TemplateChoiceCard {template} checked={chosenIds.has(template.id)} uses={data.usage[template.id]} automatic={data.automatic[template.id]} onToggle={(on) => toggle(template.id, on)} />
      {/each}
    </div>
  {:else}
    <Empty.Root class="border">
      <Empty.Header>
        <Empty.Media variant="icon"><Icon name="templates" /></Empty.Media>
        <Empty.Title>Tidak ada template yang cocok</Empty.Title>
        <Empty.Description>Ubah kata pencarian atau filternya.</Empty.Description>
      </Empty.Header>
      <Empty.Content><Button variant="outline" onclick={() => { search = ""; format = "all"; picked = "all"; }}>Tampilkan semua</Button></Empty.Content>
    </Empty.Root>
  {/if}

  {#if dirty || formError}
    <div class="bg-background/95 supports-backdrop-filter:bg-background/80 sticky bottom-(--bottom-nav) z-10 -mx-1 flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3 shadow-sm backdrop-blur" role="region" aria-label="Simpan pilihan template">
      {#if formError}<p class="text-destructive text-sm" role="alert">{formError}</p>
      {:else}<p class="text-muted-foreground flex items-center gap-2 text-sm"><span class="size-1.5 shrink-0 rounded-full bg-amber-500" aria-hidden="true"></span><span><strong class="text-foreground font-medium tabular-nums">{chosen.length} template aktif</strong>{added ? ` · ${added} ditambah` : ""}{removed ? ` · ${removed} dimatikan` : ""} · belum disimpan</span></p>{/if}
      <div class="ms-auto flex gap-2">
        {#if dirty}<Button variant="ghost" onclick={discard} disabled={saving}>Batalkan</Button>{/if}
        <Button onclick={save} disabled={saving || !dirty}>{saving ? "Menyimpan…" : "Simpan pilihan"}</Button>
      </div>
    </div>
  {/if}
</div>
