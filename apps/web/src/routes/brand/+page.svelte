<script lang="ts">
  import { invalidateAll } from "$app/navigation";
  import { page } from "$app/stores";
  import { untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import * as Card from "$lib/components/ui/card/index.js";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import { Button, buttonVariants } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import HexColorControl from "$lib/components/HexColorControl.svelte";
  import EditorialPreview from "$lib/components/EditorialPreview.svelte";
  import ScaledPreview from "$lib/components/ScaledPreview.svelte";
  import { uploadBrandingImage } from "$lib/brand-kits";
  import {
    BRAND_LIMITS, brandGaps, brandSocialFooterHtml, getBuiltInTemplateDefaults, validateBrand,
    type WorkspaceBrand,
  } from "@mokusocial/template-engine";

  let { data }: { data: { savedBrand: WorkspaceBrand } } = $props();

  let brand = $state<WorkspaceBrand>(untrack(() => ({ ...data.savedBrand })));
  let saved = $state(untrack(() => JSON.stringify(data.savedBrand)));
  const dirty = $derived(JSON.stringify(brand) !== saved);
  const workspaceName = $derived($page.data?.workspace?.name || brand.name || "workspace ini");
  const gaps = $derived(brandGaps(brand));
  const socialsPreview = $derived(brandSocialFooterHtml(brand, { fontSize: "14px", color: "currentColor", justify: "flex-start" }));

  let saving = $state(false);
  let uploading = $state("");
  let formError = $state("");

  type UrlKey = "primaryLogoUrl" | "secondaryLogoUrl" | "socialFooterUrl";
  const LOGO_SLOTS: Array<{ key: UrlKey; nameKey: "primaryLogoName" | "secondaryLogoName"; label: string; hint: string }> = [
    { key: "primaryLogoUrl", nameKey: "primaryLogoName", label: "Logo utama", hint: "Tampil di semua template (pilihan “Logo utama”)." },
    { key: "secondaryLogoUrl", nameKey: "secondaryLogoName", label: "Logo kedua (opsional)", hint: "Tampil di samping logo utama bila template memilih “Keduanya”." },
  ];
  const HANDLES: Array<{ key: "instagram" | "website" | "tiktok" | "youtube" | "x"; label: string; icon: string; placeholder: string }> = [
    { key: "instagram", label: "Instagram", icon: "instagram", placeholder: "@namamedia" },
    { key: "website", label: "Website", icon: "website", placeholder: "namamedia.com" },
    { key: "tiktok", label: "TikTok", icon: "tiktok", placeholder: "@namamedia" },
    { key: "youtube", label: "YouTube (opsional)", icon: "youtube", placeholder: "@namamedia" },
    { key: "x", label: "X (opsional)", icon: "x", placeholder: "@namamedia" },
  ];
  const COLORS: Array<{ key: "accent" | "ink" | "highlight"; label: string; hint: string; fallback: string }> = [
    { key: "highlight", label: "Warna sorotan", hint: "Badge kategori dan penanda.", fallback: "#F1FF32" },
    { key: "accent", label: "Warna aksen", hint: "Kata tebal di judul.", fallback: "#AD171C" },
    { key: "ink", label: "Warna tinta", hint: "Teks judul.", fallback: "#000000" },
  ];

  async function upload(event: Event, key: UrlKey) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    uploading = key;
    formError = "";
    try {
      const url = await uploadBrandingImage(file, key === "socialFooterUrl" ? "footer" : key === "secondaryLogoUrl" ? "logo-second" : "logo");
      brand = { ...brand, [key]: url };
    } catch (error) {
      formError = error instanceof Error ? error.message : "Gambar gagal diunggah.";
    } finally {
      uploading = "";
      input.value = "";
    }
  }

  async function save(event: SubmitEvent) {
    event.preventDefault();
    formError = validateBrand(brand) || "";
    if (formError) return;
    saving = true;
    try {
      const response = await fetch("/api/brand", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ brand }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || payload.message || "Brand gagal disimpan.");
      brand = { ...payload.brand };
      saved = JSON.stringify(payload.brand);
      toast.success("Brand disimpan. Render berikutnya memakai logo, akun dan teks ini.");
      // Previews everywhere read the brand from the layout.
      await invalidateAll();
    } catch (error) {
      formError = error instanceof Error ? error.message : "Brand gagal disimpan.";
    } finally {
      saving = false;
    }
  }

  // Previews: the Classic White image (main logo, social footer, category) and the single image (both logos, byline).
  const SAMPLE_IMAGE = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="720"><defs><linearGradient id="g" x2="1" y2="1"><stop offset="0" stop-color="#3D5C65"/><stop offset="1" stop-color="#BD9B74"/></linearGradient></defs><rect width="1080" height="720" fill="url(#g)"/><circle cx="760" cy="300" r="170" fill="#E9D8B4" opacity=".75"/></svg>');
  const classicStyle = (getBuiltInTemplateDefaults("mokultur-white-images").editorialStyle as Record<string, any>) || {};
  const singleStyle = (getBuiltInTemplateDefaults("mokultur-single-image").editorialStyle as Record<string, any>) || {};
  const classicPreview = $derived({
    design: "classic" as const, headline: "Cerita **di balik** layar", category: brand.category || "Kategori",
    source: "© Pemilik karya", imageUrl: SAMPLE_IMAGE, style: { ...classicStyle, footerType: "official-socials" },
    brand, logoUrl: brand.primaryLogoUrl, footerUrl: brand.socialFooterUrl,
  });
  const singlePreview = $derived({
    design: "single-image" as const, headline: "Judul berita **pilihan**", category: brand.tagline || "Berita",
    source: "© Pemilik karya", author: brand.byline, imageUrl: SAMPLE_IMAGE, style: { ...singleStyle, logoVariant: "dual" },
    brand, logoUrl: brand.primaryLogoUrl, logoAltUrl: brand.secondaryLogoUrl, footerUrl: brand.socialFooterUrl,
  });
  const hint = "text-muted-foreground text-xs";
</script>

<svelte:head><title>Brand · Mokusocial</title></svelte:head>

{#snippet uploadButton(key: UrlKey, newLabel: string, replaceLabel: string)}
  <label class={buttonVariants({ variant: "outline" })}>
    <Icon name="upload" />{uploading === key ? "Mengunggah…" : brand[key] ? replaceLabel : newLabel}
    <input class="sr-only" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" disabled={!!uploading} onchange={(event) => upload(event, key)} />
  </label>
{/snippet}

<div data-slot="page" class="grid gap-6">
  <PageHeader title="Brand" description={`Logo, akun media sosial, dan teks yang dipakai setiap template untuk ${workspaceName}. Bagian yang kosong tidak tampil di hasil render.`} />

  {#if gaps.length}
    <Alert.Root class="border-amber-500/50" role="status"><Icon name="info" /><Alert.Description>Belum diisi: {gaps.join(" dan ")}. Template tetap bisa dipakai, tetapi bagian itu tidak tampil.</Alert.Description></Alert.Root>
  {/if}

  <form class="grid items-start gap-4 lg:grid-cols-12" onsubmit={save} novalidate>
    <div class="grid min-w-0 gap-4 lg:col-span-7">
      <Card.Root role="region" aria-labelledby="brand-logos">
        <Card.Header><Card.Title id="brand-logos" class="text-base">Logo</Card.Title></Card.Header>
        <Card.Content class="grid gap-6">
          {#each LOGO_SLOTS as slot (slot.key)}
            {@const url = brand[slot.key]}
            <div class="grid items-start gap-4 sm:grid-cols-[10.5rem_minmax(0,1fr)]">
              <div class="grid gap-1.5" aria-hidden={!url}>
                {#if url}
                  <span class="flex h-13 items-center justify-center rounded-md border bg-white p-1.5"><img class="max-h-full max-w-full object-contain" src={url} alt={`${slot.label} di latar terang`} /></span>
                  <span class="flex h-13 items-center justify-center rounded-md border bg-[#1A1916] p-1.5"><img class="max-h-full max-w-full object-contain" src={url} alt={`${slot.label} di latar gelap`} /></span>
                {:else}
                  <span class="bg-muted text-muted-foreground flex h-13 items-center justify-center rounded-md border border-dashed text-sm sm:h-28">Belum ada</span>
                {/if}
              </div>
              <div class="grid min-w-0 gap-2">
                <span class="text-sm font-medium">{slot.label}</span>
                <span class={hint}>{slot.hint} PNG transparan, WebP, atau SVG.</span>
                <div class="flex flex-wrap gap-2">
                  {@render uploadButton(slot.key, "Unggah", "Ganti")}
                  {#if url}<Button variant="ghost" onclick={() => (brand = { ...brand, [slot.key]: "" })}>Hapus</Button>{/if}
                </div>
                <Label for={`brand-${slot.nameKey}`}>Nama logo (teks alternatif)</Label>
                <Input id={`brand-${slot.nameKey}`} maxlength={BRAND_LIMITS.name} placeholder={slot.key === "primaryLogoUrl" ? workspaceName : "Nama program atau mitra"} bind:value={brand[slot.nameKey]} />
              </div>
            </div>
          {/each}
        </Card.Content>
      </Card.Root>

      <Card.Root role="region" aria-labelledby="brand-socials">
        <Card.Header>
          <Card.Title id="brand-socials" class="text-base">Akun media sosial</Card.Title>
          <Card.Description>Dipakai di footer “Media sosial resmi” dan sebagai teks footer bawaan (Instagram).</Card.Description>
        </Card.Header>
        <Card.Content class="grid gap-4 sm:grid-cols-2">
          {#each HANDLES as handle (handle.key)}
            <div class="grid gap-2">
              <Label for={`brand-${handle.key}`}>{handle.label}</Label>
              <div class="relative">
                <span class="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2"><Icon name={handle.icon} size={16} /></span>
                <Input id={`brand-${handle.key}`} class="pl-8" maxlength={handle.key === "website" ? BRAND_LIMITS.website : BRAND_LIMITS.handle} placeholder={handle.placeholder} bind:value={brand[handle.key]} />
              </div>
            </div>
          {/each}
        </Card.Content>
      </Card.Root>

      <Card.Root role="region" aria-labelledby="brand-footer">
        <Card.Header>
          <Card.Title id="brand-footer" class="text-base">Footer media sosial</Card.Title>
          <Card.Description>Tanpa gambar, footer dibuat otomatis dari akun di atas. Unggah gambar bila media punya desain footer sendiri.</Card.Description>
        </Card.Header>
        <Card.Content class="grid gap-4">
          {#if brand.socialFooterUrl}
            <div class="flex min-h-11 items-center overflow-x-auto rounded-md border bg-white px-3 py-2 text-black"><img class="max-h-7 max-w-full object-contain" src={brand.socialFooterUrl} alt="Gambar footer media sosial" /></div>
          {:else if socialsPreview}
            <div class="flex min-h-11 items-center overflow-x-auto rounded-md border bg-white px-3 py-2 text-black" aria-label="Contoh footer otomatis">{@html socialsPreview}</div>
          {:else}
            <p class="text-muted-foreground text-sm">Isi minimal satu akun agar footer tampil.</p>
          {/if}
          <div class="flex flex-wrap gap-2">
            {@render uploadButton("socialFooterUrl", "Unggah gambar footer", "Ganti gambar footer")}
            {#if brand.socialFooterUrl}<Button variant="ghost" onclick={() => (brand = { ...brand, socialFooterUrl: "" })}>Pakai footer otomatis</Button>{/if}
          </div>
        </Card.Content>
      </Card.Root>

      <Card.Root role="region" aria-labelledby="brand-texts">
        <Card.Header><Card.Title id="brand-texts" class="text-base">Teks brand</Card.Title></Card.Header>
        <Card.Content class="grid gap-4 sm:grid-cols-2">
          <div class="grid gap-2">
            <Label for="brand-watermark">Watermark</Label>
            <Input id="brand-watermark" class="uppercase" maxlength={BRAND_LIMITS.watermark} placeholder="NAMAMEDIA" bind:value={brand.watermark} />
            <span class={hint}>Teks pengganti logo dan label seperti “… PERSPEKTIF”.</span>
          </div>
          <div class="grid gap-2">
            <Label for="brand-tagline">Tagline berita</Label>
            <Input id="brand-tagline" maxlength={BRAND_LIMITS.tagline} placeholder="NAMAMEDIA NEWS" bind:value={brand.tagline} />
            <span class={hint}>Label berita di reels dan poster berita.</span>
          </div>
          <div class="grid gap-2">
            <Label for="brand-byline">Byline</Label>
            <Input id="brand-byline" maxlength={BRAND_LIMITS.byline} placeholder="Redaksi" bind:value={brand.byline} />
            <span class={hint}>Penulis bawaan “Oleh …” pada gambar dari sumber otomatis.</span>
          </div>
          <div class="grid gap-2">
            <Label for="brand-category">Kategori utama</Label>
            <Input id="brand-category" maxlength={BRAND_LIMITS.category} placeholder="Contoh: Pop Culture" bind:value={brand.category} />
            <span class={hint}>Kategori pertama di setiap caption, mis. “{brand.category || "Pop Culture"}, Anime”.</span>
          </div>
        </Card.Content>
      </Card.Root>

      <Card.Root role="region" aria-labelledby="brand-colors">
        <Card.Header>
          <Card.Title id="brand-colors" class="text-base">Warna</Card.Title>
          <Card.Description>Dipakai saat membuat brand kit dari brand dan sebagai pilihan warna di editor. Kosongkan untuk memakai warna template.</Card.Description>
        </Card.Header>
        <Card.Content class="grid gap-4 sm:grid-cols-3">
          {#each COLORS as color (color.key)}
            <div class="grid content-start gap-1.5">
              <HexColorControl label={color.label} value={brand[color.key] || color.fallback} on:change={(event) => (brand = { ...brand, [color.key]: event.detail })} />
              <span class={hint}>{color.hint}{#if brand[color.key]} <button type="button" class="text-foreground underline underline-offset-4" onclick={() => (brand = { ...brand, [color.key]: "" })}>Kosongkan</button>{:else} Belum diatur.{/if}</span>
            </div>
          {/each}
        </Card.Content>
      </Card.Root>

      <div class="bg-background sticky bottom-0 z-10 flex flex-wrap items-center gap-3 border-t py-3">
        {#if formError}<p class="text-destructive text-sm" role="alert">{formError}</p>{/if}
        {#if !dirty}<p class="text-muted-foreground flex items-center gap-1.5 text-sm"><Icon name="check" size={14} />Semua perubahan tersimpan</p>{/if}
        <Button type="submit" class="ml-auto" disabled={saving || !!uploading || !dirty}>{saving ? "Menyimpan…" : "Simpan brand"}</Button>
      </div>
    </div>

    <aside class="min-w-0 max-lg:order-first lg:sticky lg:top-4 lg:col-span-5" aria-label="Contoh tampilan">
      <Card.Root>
        <Card.Header><Card.Title class="text-base">Contoh</Card.Title></Card.Header>
        <Card.Content class="grid gap-3">
          <div class="grid grid-cols-2 gap-2">
            <div class="grid gap-1.5"><span class="text-sm font-medium">Classic White</span><div class="bg-muted pointer-events-none overflow-hidden rounded-lg border"><ScaledPreview baseWidth={240} ratio="4 / 5"><EditorialPreview input={classicPreview} /></ScaledPreview></div></div>
            <div class="grid gap-1.5"><span class="text-sm font-medium">Single Image</span><div class="bg-muted pointer-events-none overflow-hidden rounded-lg border"><ScaledPreview baseWidth={240} ratio="4 / 5"><EditorialPreview input={singlePreview} /></ScaledPreview></div></div>
          </div>
          <p class={hint}>Contoh memakai isi yang belum disimpan. Output yang sudah dirender tidak berubah sampai dirender ulang.</p>
        </Card.Content>
      </Card.Root>
    </aside>
  </form>
</div>
