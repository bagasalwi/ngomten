<script lang="ts">
  import { invalidateAll } from "$app/navigation";
  import { toast } from "svelte-sonner";
  import { groupFamilies, templateTag } from "$lib/template-cards";
  import { TEMPLATE_FORMATS, templateFormat } from "$lib/template-catalog";
  import EmptyState from "$lib/components/EmptyState.svelte";
  import FoldGroup from "$lib/components/FoldGroup.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import SearchField from "$lib/components/SearchField.svelte";
  import Segmented from "$lib/components/Segmented.svelte";
  import TemplateShot from "$lib/components/TemplateShot.svelte";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import * as DropdownMenu from "$lib/components/ui/dropdown-menu/index.js";
  import * as NativeSelect from "$lib/components/ui/native-select/index.js";
  import { Button, buttonVariants } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { Switch } from "$lib/components/ui/switch/index.js";

  let { data } = $props();

  type BankRow = { id: string; slug: string; name: string; type: string; isActive: boolean; defaultConfig: Record<string, any>; workspaceCount: number };
  const templates = $derived((data.templates || []) as BankRow[]);
  let search = $state("");
  let filter = $state("all");
  let status = $state<"all" | "on" | "off">("all");
  const active = $derived(templates.filter((template) => template.isActive).length);
  const tabs = $derived([{ value: "all" as const, label: "Semua", count: templates.length }, { value: "on" as const, label: "Aktif", count: active }, { value: "off" as const, label: "Mati", count: templates.length - active }]);
  // Filtered by what the page came with, so a card does not leave while its switch is being set.
  const visible = $derived(templates.filter((template) => (filter === "all" || templateFormat(template) === filter) && (status === "all" || template.isActive === (status === "on"))
    && `${template.name} ${template.id} ${templateTag(template)}`.toLowerCase().includes(search.trim().toLowerCase())));
  const filtered = $derived(visible.length < templates.length);
  let opened = $state(new Set<string>());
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
      toast.success(isActive ? `“${template.name}” aktif lagi di bank.` : `“${template.name}” dinonaktifkan untuk semua workspace. Desain yang sudah dibuat tetap bisa dirender.`);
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
  async function copyId(template: BankRow) {
    await navigator.clipboard.writeText(template.id).then(() => toast.success("ID disalin."), () => toast.error("ID belum bisa disalin."));
  }
</script>

<svelte:head><title>Bank template · Ngomten</title></svelte:head>

<div data-slot="page">
  <PageHeader title="Bank template" description="Semua template yang bisa diambil workspace. Yang dimatikan tidak bisa dipilih untuk konten baru di workspace mana pun; desain yang sudah dibuat tetap bisa dirender." />

  <section class="@container/alat" aria-label="Cari dan saring template">
    <div class="flex flex-wrap items-center gap-2">
      <SearchField id="bank-search" label="Cari template" placeholder="Cari nama…" bind:value={search} onsearch={() => {}} slash class="flex-1 basis-40 @2xl/alat:max-w-80" />
      <Segmented label="Status di bank" items={tabs} bind:value={status} fill="phone" class="order-last basis-full @2xl/alat:order-none @2xl/alat:basis-auto" />
      <NativeSelect.Root aria-label="Format template" bind:value={filter} class="w-40 @2xl/alat:ms-auto">
        {#each TEMPLATE_FORMATS as item (item.value)}<NativeSelect.Option value={item.value}>{item.value === "all" ? "Semua format" : item.label}</NativeSelect.Option>{/each}
      </NativeSelect.Root>
    </div>
  </section>

  {#if visible.length}
    <div class="grid gap-2 md:gap-8">
      {#each groupFamilies(visible) as family (family.name)}
        <FoldGroup title={family.name} note={`${family.templates.filter((template) => template.isActive).length} dari ${family.templates.length} aktif`} bind:open={() => filtered || opened.has(family.name), (on) => (opened = new Set(on ? [...opened, family.name] : [...opened].filter((name) => name !== family.name)))}>
          <div class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {#each family.templates as template (template.id)}
              <article class="box-flush flex flex-col" aria-label={`Bank ${template.name}`}>
                <TemplateShot {template} dim={!template.isActive} />
                <div class="flex flex-1 flex-col gap-2 p-3">
                  <div class="flex items-start gap-1">
                    <h3 class="min-w-0 flex-1 text-sm leading-snug font-medium">{template.name}</h3>
                    <DropdownMenu.Root>
                      <DropdownMenu.Trigger class={buttonVariants({ variant: "ghost", size: "icon-sm", class: "text-muted-foreground -my-1.5 -me-1.5" })} aria-label={`Opsi ${template.name}`}><Icon name="more" /></DropdownMenu.Trigger>
                      <DropdownMenu.Content align="end" class="w-60">
                        <DropdownMenu.Item onSelect={() => openRename(template)}><Icon name="edit" />Ganti nama</DropdownMenu.Item>
                        <DropdownMenu.Item onSelect={() => copyId(template)}><Icon name="copy" />Salin ID</DropdownMenu.Item>
                      </DropdownMenu.Content>
                    </DropdownMenu.Root>
                  </div>
                  <p class="text-muted-foreground text-xs">{templateTag(template)}<br />Dipakai {template.workspaceCount} workspace</p>
                  <div class="mt-auto flex min-h-8 items-center justify-between gap-2">
                    <Label for={`bank-active-${template.id}`} class="font-normal">{template.isActive ? "Aktif" : "Mati"}<span class="sr-only">{" "}di bank</span></Label>
                    <Switch id={`bank-active-${template.id}`} checked={template.isActive} disabled={busy === template.id} onCheckedChange={(checked) => setActive(template, checked)} />
                  </div>
                </div>
              </article>
            {/each}
          </div>
        </FoldGroup>
      {/each}
    </div>
  {:else}
    <EmptyState card icon="templates" text="Tidak ada template yang cocok."><Button variant="outline" onclick={() => { search = ""; filter = "all"; status = "all"; }}>Tampilkan semua</Button></EmptyState>
  {/if}
</div>

<Dialog.Root bind:open={renameOpen}>
  <Dialog.Content>
    <form class="grid gap-4" onsubmit={saveRename}>
      <Dialog.Header><Dialog.Title>Nama template di bank</Dialog.Title></Dialog.Header>
      <div class="grid gap-2">
        <Label for="bank-name">Nama</Label>
        <Input id="bank-name" maxlength={120} bind:value={renameDraft} />
        <p class="text-muted-foreground text-xs">ID-nya tidak berubah, jadi desain lama tetap memakai template ini.</p>
        {#if renameError}<p class="text-destructive text-xs" role="alert">{renameError}</p>{/if}
      </div>
      <Dialog.Footer>
        <Button type="button" variant="ghost" onclick={() => (renameOpen = false)}>Batal</Button>
        <Button type="submit">Simpan nama</Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
