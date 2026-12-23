<script lang="ts">
  import { invalidateAll } from "$app/navigation";
  import { page } from "$app/stores";
  import { toast } from "svelte-sonner";
  import { customFontStack } from "@ngomten/template-engine";
  import EmptyState from "$lib/components/EmptyState.svelte";
  import FoldCard from "$lib/components/FoldCard.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { confirmAction } from "$lib/confirm.svelte";

  /**
   * Font sendiri (Brand → Gaya): the workspace's uploaded font files. Each file is one choice
   * ("Font sendiri" group) in every font menu: brand kits, the editors and the template builder.
   * Uploading, renaming and removing save at once; they are not part of "Simpan brand".
   */
  type Font = { id: string; name: string; format: string; sizeBytes: number };
  let { fonts = [] }: { fonts?: Font[] } = $props();
  const isAdmin = $derived($page.data?.workspaceRole === "admin");

  let fileInput = $state<HTMLInputElement | null>(null);
  let uploading = $state(0);
  let busyId = $state("");
  let renaming = $state<Font | null>(null);
  let renameOpen = $state(false);
  let renameValue = $state("");
  const kb = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

  async function upload(list: FileList | null) {
    const files = [...(list || [])];
    if (!files.length || uploading) return;
    let added = 0;
    let reused = 0;
    let failure = "";
    uploading = files.length;
    for (const file of files) {
      try {
        const form = new FormData();
        form.append("file", file);
        const response = await fetch("/api/fonts", { method: "POST", body: form });
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.message || body.error || "Font gagal diunggah.");
        if (body.reused) reused += 1; else added += 1;
      } catch (error) {
        failure = `${file.name}: ${error instanceof Error && error.message ? error.message : "Font gagal diunggah."}`;
      }
      uploading -= 1;
    }
    uploading = 0;
    if (fileInput) fileInput.value = "";
    await invalidateAll();
    if (added) toast.success(`${added} font ditambahkan. Pilih dari grup “Font sendiri” di menu font mana pun.`);
    if (reused) toast(`${reused} font sudah ada, tidak diunggah lagi.`);
    if (failure) toast.error(failure);
  }

  function askRename(font: Font) { renaming = font; renameValue = font.name; renameOpen = true; }
  async function rename(event: SubmitEvent) {
    event.preventDefault();
    if (!renaming) return;
    const response = await fetch(`/api/fonts/${renaming.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: renameValue }) });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) return void toast.error(body.message || body.error || "Nama belum bisa diganti.");
    renameOpen = false;
    await invalidateAll();
    toast.success("Nama font diganti.");
  }

  async function remove(font: Font) {
    busyId = font.id;
    try {
      const usage = await fetch(`/api/fonts/${font.id}`).then((response) => (response.ok ? response.json() : { uses: 0 })).catch(() => ({ uses: 0 }));
      const used = Number(usage.uses) || 0;
      const confirmed = await confirmAction({
        title: `Hapus font “${font.name}”?`,
        description: `${used ? `${used} desain atau default template masih memakainya. ` : ""}Filenya dihapus dari storage. Teks yang memakai font ini akan tampil dengan Inter, termasuk saat dirender ulang.`,
        confirmLabel: used ? "Tetap hapus" : "Hapus", destructive: true,
      });
      if (!confirmed) return;
      const response = await fetch(`/api/fonts/${font.id}`, { method: "DELETE" });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || "Font belum bisa dihapus.");
      await invalidateAll();
      toast.success(`Font “${font.name}” dihapus.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Font belum bisa dihapus.");
    } finally {
      busyId = "";
    }
  }
</script>

<input bind:this={fileInput} type="file" class="hidden" multiple accept=".woff2,.woff,.ttf,.otf,font/woff2,font/woff,font/ttf,font/otf" onchange={(event) => void upload(event.currentTarget.files)} data-testid="font-file-input" />

{#snippet uploadButton()}
  <Button variant="outline" size="sm" onclick={() => fileInput?.click()} disabled={uploading > 0} data-testid="font-upload">
    <Icon name={uploading ? "loader" : "upload"} class={uploading ? "animate-spin" : ""} />{uploading ? `Mengunggah ${uploading}…` : "Unggah font"}
  </Button>
{/snippet}

<!-- With no font yet the button stands in the empty place itself. -->
<FoldCard title="Font sendiri" titleId="brand-fonts-title" note={fonts.length ? `${fonts.length} font` : "Belum ada"} actions={isAdmin && fonts.length ? uploadButton : undefined} data-testid="brand-fonts"
  description="Unggah font merek (WOFF2, WOFF, TTF, atau OTF, sampai 5 MB). Tiap file jadi satu pilihan di semua menu font: brand kit, editor, dan template builder. Unggah gaya tebal dan tipis sebagai file terpisah.">
  {#if fonts.length === 0}
    <EmptyState icon="type" text="Belum ada font sendiri; pastikan lisensinya mengizinkan pemakaian di web." class="py-4">{#if isAdmin}{@render uploadButton()}{/if}</EmptyState>
  {:else}
    <ul class="box-flush divide-y" data-testid="font-list">
      {#each fonts as font (font.id)}
        <li class="flex flex-wrap items-center gap-3 px-4 py-3">
          <div class="grid min-w-0 flex-1 basis-56 gap-0.5">
            <span class="truncate text-xl leading-tight" style:font-family={customFontStack(font.id)} title={font.name}>{font.name}</span>
            <span class="text-muted-foreground text-xs tabular-nums">{font.format.toUpperCase()} · {kb(font.sizeBytes)}</span>
          </div>
          {#if isAdmin}
            <div class="flex items-center gap-1">
              <Button variant="ghost" size="sm" onclick={() => askRename(font)}><Icon name="edit" />Ganti nama</Button>
              <Button variant="ghost" size="icon-sm" class="text-muted-foreground hover:text-destructive" onclick={() => void remove(font)} disabled={busyId === font.id} aria-label={`Hapus font ${font.name}`}><Icon name={busyId === font.id ? "loader" : "trash"} class={busyId === font.id ? "animate-spin" : ""} /></Button>
            </div>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</FoldCard>

<Dialog.Root bind:open={renameOpen}>
  <Dialog.Content class="sm:max-w-sm">
    <form class="grid gap-4" onsubmit={rename}>
      <Dialog.Header>
        <Dialog.Title>Ganti nama font</Dialog.Title>
        <Dialog.Description>Nama ini yang tampil di menu font. Desain yang sudah memakainya tidak berubah.</Dialog.Description>
      </Dialog.Header>
      <div class="grid gap-1.5">
        <Label for="font-name">Nama font</Label>
        <Input id="font-name" bind:value={renameValue} maxlength={60} required autocomplete="off" class="h-9" />
      </div>
      <Dialog.Footer>
        <Button type="button" variant="ghost" onclick={() => (renameOpen = false)}>Batal</Button>
        <Button type="submit">Simpan</Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
