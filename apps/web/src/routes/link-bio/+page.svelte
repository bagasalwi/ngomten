<script lang="ts">
  import { beforeNavigate } from "$app/navigation";
  import { page } from "$app/state";
  import { untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import * as Card from "$lib/components/ui/card/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { Switch } from "$lib/components/ui/switch/index.js";
  import { Textarea } from "$lib/components/ui/textarea/index.js";

  type LinkBio = { enabled: boolean; description: string; links: Array<{ label: string; url: string }>; showPosts: boolean };
  let { data }: { data: { linkBio: LinkBio; slug: string; origin: string } } = $props();

  const MAX_LINKS = 12;
  let bio = $state<LinkBio>(untrack(() => structuredClone(data.linkBio)));
  let saved = $state(untrack(() => JSON.stringify(data.linkBio)));
  let savedEnabled = $state(untrack(() => data.linkBio.enabled));
  const dirty = $derived(JSON.stringify(bio) !== saved);
  let saving = $state(false);
  let formError = $state("");

  const address = $derived(`${data.origin}/b/${data.slug}`);
  const brand = $derived(page.data?.brand);
  const name = $derived(brand?.name || page.data?.workspace?.name || "");

  function addLink() {
    if (bio.links.length < MAX_LINKS) bio.links.push({ label: "", url: "https://" });
  }
  function moveLink(index: number, step: -1 | 1) {
    const target = index + step;
    if (target < 0 || target >= bio.links.length) return;
    [bio.links[index], bio.links[target]] = [bio.links[target], bio.links[index]];
  }

  async function save() {
    saving = true;
    formError = "";
    try {
      // Rows left empty (or with only the "https://" prefix) are dropped.
      const links = bio.links.filter((link) => link.label.trim() || link.url.trim().replace(/^https?:\/\/$/, ""));
      const response = await fetch("/api/link-bio", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ linkBio: { ...bio, links } }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || payload.message || "Link in bio gagal disimpan.");
      bio = structuredClone(payload.linkBio);
      saved = JSON.stringify(payload.linkBio);
      savedEnabled = payload.linkBio.enabled;
      toast.success(payload.linkBio.enabled ? "Link in bio disimpan dan tayang." : "Link in bio disimpan. Halaman belum tayang.");
    } catch (error) {
      formError = error instanceof Error ? error.message : "Link in bio gagal disimpan.";
    } finally {
      saving = false;
    }
  }
  function discard() {
    bio = JSON.parse(saved);
    formError = "";
  }
  async function copyAddress() {
    try { await navigator.clipboard.writeText(address); toast.success("Alamat disalin."); } catch { toast.error("Alamat tidak bisa disalin."); }
  }

  beforeNavigate((navigation) => {
    if (dirty && !saving && !confirm("Perubahan link in bio belum disimpan. Tinggalkan halaman ini?")) navigation.cancel();
  });
</script>

<svelte:head><title>Link in bio · Mokusocial</title></svelte:head>

<div class="grid gap-6">
  <PageHeader title="Link in bio" description="Satu halaman publik untuk tautan di bio Instagram dan TikTok: logo, akun, tautan pilihan, dan post terbaru yang sudah tayang.">
    {#snippet actions()}
      {#if savedEnabled}
        <Button variant="outline" href="/b/{data.slug}" target="_blank" rel="noopener"><Icon name="external-link" />Buka halaman</Button>
      {/if}
    {/snippet}
  </PageHeader>

  <div class="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
    <Card.Root>
      <Card.Content class="grid gap-6">
        <div class="flex items-start gap-3 rounded-lg border p-4">
          <Switch id="bio-enabled" bind:checked={bio.enabled} class="mt-0.5" />
          <Label for="bio-enabled" class="grid min-w-0 gap-1 font-normal">
            <span class="font-medium">Halaman tayang</span>
            <span class="text-muted-foreground text-xs leading-snug">Mati: alamatnya menampilkan "tidak ditemukan". Pasang alamat ini di bio akun setelah tayang.</span>
          </Label>
        </div>

        <div class="grid gap-2">
          <Label for="bio-address">Alamat</Label>
          <div class="flex gap-2">
            <Input id="bio-address" readonly value={address} class="font-mono text-xs" onfocus={(event) => (event.currentTarget as HTMLInputElement).select()} />
            <Button variant="outline" onclick={copyAddress}><Icon name="copy" />Salin</Button>
          </div>
        </div>

        <div class="grid gap-2">
          <Label for="bio-description">Deskripsi</Label>
          <Textarea id="bio-description" rows={2} maxlength={200} bind:value={bio.description} placeholder="Ngobrolin film, musik, game, dan internet." />
          <p class="text-muted-foreground text-xs">Opsional, di bawah nama. Nama, logo, dan akun diambil dari halaman <a href="/brand" class="text-foreground underline underline-offset-4">Brand</a>.</p>
        </div>

        <fieldset class="grid gap-3">
          <legend class="mb-2 text-sm font-medium">Tautan</legend>
          {#each bio.links as link, index (index)}
            <div class="grid gap-2 rounded-lg border p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto] sm:items-end">
              <div class="grid gap-1.5">
                <Label for="bio-link-label-{index}" class="text-xs">Judul</Label>
                <Input id="bio-link-label-{index}" maxlength={60} bind:value={link.label} placeholder="Podcast terbaru" />
              </div>
              <div class="grid gap-1.5">
                <Label for="bio-link-url-{index}" class="text-xs">Alamat</Label>
                <Input id="bio-link-url-{index}" type="url" maxlength={500} bind:value={link.url} placeholder="https://" />
              </div>
              <div class="flex gap-1">
                <Button variant="ghost" size="icon" onclick={() => moveLink(index, -1)} disabled={index === 0} aria-label="Naikkan {link.label || 'tautan'}"><Icon name="arrow-up" /></Button>
                <Button variant="ghost" size="icon" onclick={() => moveLink(index, 1)} disabled={index === bio.links.length - 1} aria-label="Turunkan {link.label || 'tautan'}"><Icon name="arrow-down" /></Button>
                <Button variant="ghost" size="icon" onclick={() => bio.links.splice(index, 1)} aria-label="Hapus {link.label || 'tautan'}"><Icon name="trash" /></Button>
              </div>
            </div>
          {:else}
            <p class="text-muted-foreground text-sm">Belum ada tautan. Contoh: podcast, toko, formulir kolaborasi.</p>
          {/each}
          <div><Button variant="outline" onclick={addLink} disabled={bio.links.length >= MAX_LINKS}><Icon name="plus" />Tambah tautan</Button></div>
          {#if bio.links.length >= MAX_LINKS}<p class="text-muted-foreground text-xs">Maksimal {MAX_LINKS} tautan.</p>{/if}
        </fieldset>

        <div class="flex items-start gap-3 rounded-lg border p-4">
          <Switch id="bio-posts" bind:checked={bio.showPosts} class="mt-0.5" />
          <Label for="bio-posts" class="grid min-w-0 gap-1 font-normal">
            <span class="font-medium">Tampilkan post terbaru</span>
            <span class="text-muted-foreground text-xs leading-snug">12 post terakhir yang tayang lewat Mokusocial (tanpa Story). Setiap gambar membuka post-nya di Instagram atau TikTok.</span>
          </Label>
        </div>

        {#if formError}<p class="text-destructive text-sm" role="alert">{formError}</p>{/if}
      </Card.Content>
      <Card.Footer class="flex flex-col-reverse justify-end gap-2 border-t sm:flex-row">
        <Button variant="ghost" onclick={discard} disabled={!dirty || saving}>Batalkan perubahan</Button>
        <Button onclick={save} disabled={!dirty || saving}>{saving ? "Menyimpan…" : "Simpan"}</Button>
      </Card.Footer>
    </Card.Root>

    <aside class="grid gap-2 lg:sticky lg:top-4" aria-label="Pratinjau">
      <p class="text-muted-foreground text-xs font-medium">Pratinjau</p>
      <div class="bg-background grid justify-items-center gap-3 rounded-xl border p-5 text-center">
        {#if brand?.primaryLogoUrl}<img src={brand.primaryLogoUrl} alt="" class="bg-muted size-14 rounded-full border object-contain p-1.5" />{/if}
        <p class="text-sm font-semibold">{name}</p>
        {#if bio.description}<p class="text-muted-foreground text-xs text-pretty">{bio.description}</p>{/if}
        <div class="grid w-full gap-2">
          {#each bio.links.filter((link) => link.label.trim()) as link, index (index)}
            <span class="bg-card truncate rounded-md border px-3 py-2 text-xs font-medium">{link.label}</span>
          {/each}
        </div>
        {#if bio.showPosts}
          <div class="grid w-full grid-cols-3 gap-1" aria-hidden="true">
            {#each Array(6) as _, index (index)}<span class="bg-muted aspect-[3/4] rounded"></span>{/each}
          </div>
        {/if}
      </div>
    </aside>
  </div>
</div>
