<script lang="ts">
  import { invalidateAll } from "$app/navigation";
  import { toast } from "svelte-sonner";
  import { getBuiltInTemplateDefaults, isReelsCoverTemplate } from "@ngomten/template-engine";
  import TemplatePreview from "$lib/components/TemplatePreview.svelte";
  import NearView from "$lib/components/NearView.svelte";
  import { templateSize } from "$lib/template-catalog";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import Segmented from "$lib/components/Segmented.svelte";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { Switch } from "$lib/components/ui/switch/index.js";
  import { cn } from "$lib/utils.js";

  let { data } = $props();

  type BankRow = { id: string; slug: string; name: string; type: string; isActive: boolean; defaultConfig: Record<string, any>; workspaceCount: number };
  const templates = $derived((data.templates || []) as BankRow[]);
  let filter = $state("all");
  /** Reels covers are stored as image templates but belong with video (the Reels editor's Cover panel). */
  const formatOf = (template: BankRow) => (isReelsCoverTemplate(template.id) ? "video" : template.type);
  const visible = $derived(templates.filter((template) => filter === "all" || formatOf(template) === filter));
  let busy = $state("");

  async function patch(template: BankRow, body: Record<string, unknown>) {
    const response = await fetch(`/api/template-bank/${template.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.message || payload.error || "Template gagal diubah.");
    return payload;
  }

  async function setActive(template: BankRow, isActive: boolean) {
    busy = template.id;
    try {
      await patch(template, { isActive });
      await invalidateAll();
      toast.success(isActive ? `“${template.name}” aktif lagi di bank.` : `“${template.name}” dinonaktifkan untuk semua workspace. Output yang sudah ada tetap bisa dirender.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Template gagal diubah.");
    } finally {
      busy = "";
    }
  }

  let renaming = $state<BankRow | null>(null);
  let renameOpen = $state(false);
  let renameDraft = $state("");
  let renameError = $state("");
  function openRename(template: BankRow) { renaming = template; renameDraft = template.name; renameError = ""; renameOpen = true; }
  async function saveRename(event: SubmitEvent) {
    event.preventDefault();
    if (!renaming) return;
    renameError = "";
    try {
      await patch(renaming, { name: renameDraft });
      renameOpen = false;
      await invalidateAll();
      toast.success("Nama di bank disimpan.");
    } catch (error) {
      renameError = error instanceof Error ? error.message : "Nama gagal disimpan.";
    }
  }
  const size = (template: BankRow) => { const d = { ...getBuiltInTemplateDefaults(template.id), ...template.defaultConfig }; return `${d.width || 1080} × ${d.height || (template.type === "video" ? 1920 : 1350)}`; };
</script>

<svelte:head><title>Bank template · Ngomten</title></svelte:head>

<div data-slot="page" class="grid gap-6">
  <PageHeader title="Bank template" description="Semua template yang bisa diambil workspace. Nama di sini netral; tiap workspace bisa memberi nama tampilannya sendiri. Template yang dinonaktifkan tidak bisa dipilih untuk output baru di workspace mana pun." />

  <div class="flex flex-wrap items-center gap-2">
    <Segmented label="Filter format" items={[{ value: "all", label: "Semua" }, { value: "carousel", label: "Gambar & carousel" }, { value: "video", label: "Video & reels" }]} bind:value={filter} />
    <span class="text-muted-foreground ml-auto text-sm tabular-nums">{templates.filter((template) => template.isActive).length} dari {templates.length} aktif</span>
  </div>

  <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
    {#each visible as template (template.id)}
      <article class="bg-card flex flex-col overflow-hidden rounded-xl border" aria-label={`Bank ${template.name}`}>
        <!-- Same preview height on every card, as on the Template page. -->
        <div class={cn("bg-muted pointer-events-none grid h-72 place-items-center border-b p-4", !template.isActive && "opacity-55")}>
          <NearView class="h-full max-w-full rounded-lg" style={`aspect-ratio: ${templateSize(template).w} / ${templateSize(template).h}`}><TemplatePreview {template} /></NearView>
        </div>
        <div class="grid flex-1 content-start gap-1 p-4">
          <div class="flex items-start gap-2">
            <h2 class="flex-1 font-semibold">{template.name}</h2>
            {#if !template.isActive}<Badge variant="secondary">Nonaktif</Badge>{/if}
          </div>
          <p class="text-muted-foreground text-xs">{isReelsCoverTemplate(template.id) ? "Cover Reels" : template.type === "carousel" ? "Gambar & carousel" : "Video & reels"} · {size(template)}</p>
          <p class="text-muted-foreground text-xs"><span class="font-mono">{template.id}</span> · dipakai {template.workspaceCount} workspace</p>
        </div>
        <div class="grid gap-2 border-t p-3">
          <div class="flex min-h-11 items-center gap-2">
            <Switch id={`bank-active-${template.id}`} checked={template.isActive} disabled={busy === template.id} onCheckedChange={(checked) => setActive(template, checked)} />
            <Label for={`bank-active-${template.id}`} class="font-normal">Aktif di bank</Label>
          </div>
          <Button variant="outline" class="w-full" onclick={() => openRename(template)}><Icon name="edit" />Ganti nama</Button>
        </div>
      </article>
    {/each}
  </div>
</div>

<Dialog.Root bind:open={renameOpen}>
  <Dialog.Content>
    <form class="grid gap-4" onsubmit={saveRename}>
      <Dialog.Header><Dialog.Title>Nama template di bank</Dialog.Title></Dialog.Header>
      <div class="grid gap-2">
        <Label for="bank-name">Nama</Label>
        <Input id="bank-name" maxlength={120} bind:value={renameDraft} />
        <p class="text-muted-foreground text-xs">ID dan slug tidak berubah, jadi output lama tetap memakai template ini.</p>
        {#if renameError}<p class="text-destructive text-xs" role="alert">{renameError}</p>{/if}
      </div>
      <Dialog.Footer>
        <Button type="button" variant="outline" onclick={() => (renameOpen = false)}>Batal</Button>
        <Button type="submit">Simpan nama</Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
