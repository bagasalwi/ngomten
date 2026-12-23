<script lang="ts">
  import FoldCard from "$lib/components/FoldCard.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import * as Card from "$lib/components/ui/card/index.js";
  import { Button, buttonVariants } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { uploadBrandingImage } from "$lib/brand-kits";
  import LogoDarkVersion from "./LogoDarkVersion.svelte";
  import { BRAND_LIMITS, MASCOT_POSES, brandSocialFooterHtml, type WorkspaceBrand } from "@ngomten/template-engine";

  /**
   * "Identitas" on /brand: who the workspace is. Logos, social accounts, the social footer and the
   * brand texts; one per workspace, every template draws them. The page owns saving.
   */
  let { brand = $bindable(), workspaceName, uploading = $bindable(""), onError }: {
    brand: WorkspaceBrand;
    workspaceName: string;
    uploading?: string;
    onError: (message: string) => void;
  } = $props();

  type PoseKey = (typeof MASCOT_POSES)[number]["key"];
  type DesignLogoKey = "monoLogoUrl" | "arcadeLogoUrl";
  type UrlKey = "primaryLogoUrl" | "secondaryLogoUrl" | "socialFooterUrl" | PoseKey | DesignLogoKey;
  const LOGO_SLOTS: Array<{ key: UrlKey; nameKey: "primaryLogoName" | "secondaryLogoName"; darkKey: "primaryLogoDarkUrl" | "secondaryLogoDarkUrl"; label: string; hint: string }> = [
    { key: "primaryLogoUrl", nameKey: "primaryLogoName", darkKey: "primaryLogoDarkUrl", label: "Logo utama", hint: "Tampil di semua template." },
    { key: "secondaryLogoUrl", nameKey: "secondaryLogoName", darkKey: "secondaryLogoDarkUrl", label: "Logo kedua", hint: "Opsional. Tampil di samping logo utama bila template memilih “Keduanya”." },
  ];
  /** Logos only some designs draw; without one, the design takes the main logo. */
  const DESIGN_LOGOS: Array<{ key: DesignLogoKey; label: string; hint: string }> = [
    { key: "monoLogoUrl", label: "Logo putih satu warna", hint: "Untuk desain Mengenang. Kosong berarti logo utama tanpa warna." },
    { key: "arcadeLogoUrl", label: "Logo untuk desain Arcade", hint: "Versi piksel atau versi gaming. Kosong berarti logo utama." },
  ];
  const UPLOAD_NAMES: Record<UrlKey, string> = {
    primaryLogoUrl: "logo", secondaryLogoUrl: "logo-second", socialFooterUrl: "footer", monoLogoUrl: "logo-mono", arcadeLogoUrl: "logo-arcade",
    ...(Object.fromEntries(MASCOT_POSES.map((pose) => [pose.key, pose.id === "sapa" ? "mascot" : `mascot-${pose.id}`])) as Record<PoseKey, string>),
  };
  const HANDLES: Array<{ key: "instagram" | "website" | "tiktok" | "youtube" | "x"; label: string; icon: string; placeholder: string; optional?: boolean }> = [
    { key: "instagram", label: "Instagram", icon: "instagram", placeholder: "@namamedia" },
    { key: "tiktok", label: "TikTok", icon: "tiktok", placeholder: "@namamedia" },
    { key: "website", label: "Website", icon: "website", placeholder: "namamedia.com" },
    { key: "youtube", label: "YouTube", icon: "youtube", placeholder: "@namamedia", optional: true },
    { key: "x", label: "X", icon: "x", placeholder: "@namamedia", optional: true },
  ];
  // What each card holds, for its row on a phone. What every design needs has a dot while it is missing.
  const logoNote = $derived(!brand.primaryLogoUrl ? "Belum ada" : brand.secondaryLogoUrl ? "Logo utama dan logo kedua" : "Logo utama");
  const designNote = $derived.by(() => {
    const poses = MASCOT_POSES.filter((pose) => brand[pose.key]).length, logos = DESIGN_LOGOS.filter((slot) => brand[slot.key]).length;
    return [poses ? `${poses} pose maskot` : "", logos ? `${logos} logo` : ""].filter(Boolean).join(", ") || "Belum ada, opsional";
  });
  const accounts = $derived(HANDLES.filter((handle) => brand[handle.key]).map((handle) => handle.label));
  const socialNote = $derived(accounts.join(", ") || (brand.socialFooterUrl ? "Gambar footer" : "Belum ada"));
  const TEXTS = ["watermark", "tagline", "byline", "topic", "category"] as const;
  const textNote = $derived(`${TEXTS.filter((key) => brand[key]).length} dari ${TEXTS.length} diisi`);
  const socialsPreview = $derived(brandSocialFooterHtml(brand, { fontSize: "14px", color: "currentColor", justify: "flex-start" }));

  async function upload(event: Event, key: UrlKey) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    uploading = key;
    onError("");
    try {
      const url = await uploadBrandingImage(file, UPLOAD_NAMES[key]);
      brand = { ...brand, [key]: url };
    } catch (error) {
      onError(error instanceof Error ? error.message : "Gambar gagal diunggah.");
    } finally {
      uploading = "";
      input.value = "";
    }
  }
  const hint = "text-muted-foreground text-xs";
</script>

{#snippet uploadButton(key: UrlKey, newLabel: string, replaceLabel: string, what = "")}
  <label class={buttonVariants({ variant: "outline", size: "sm" })}>
    <Icon name="upload" size={15} />{uploading === key ? "Mengunggah…" : brand[key] ? replaceLabel : newLabel}{#if what}<span class="sr-only">{` ${what}`}</span>{/if}
    <input class="sr-only" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" disabled={!!uploading} onchange={(event) => upload(event, key)} />
  </label>
{/snippet}

<div class="grid min-w-0 gap-4">
  <FoldCard title="Logo" titleId="brand-logos" note={logoNote} tone={brand.primaryLogoUrl ? undefined : "warning"} description="PNG transparan, WebP, atau SVG. Dicek di latar terang dan gelap.">
    <div class="grid min-w-0 gap-6">
      {#each LOGO_SLOTS as slot (slot.key)}
        {@const url = brand[slot.key]}
        <div class="grid items-start gap-4 sm:grid-cols-[9rem_minmax(0,1fr)]">
          <div class="grid grid-cols-2 gap-1.5 sm:grid-cols-1" aria-hidden={!url}>
            {#if url}
              <span class="flex h-12 items-center justify-center rounded-md border bg-white p-1.5"><img class="max-h-full max-w-full object-contain" src={url} alt={`${slot.label} di latar terang`} /></span>
              <span class="flex h-12 items-center justify-center rounded-md border bg-neutral-900 p-1.5"><img class="max-h-full max-w-full object-contain" src={brand[slot.darkKey] || url} alt={`${slot.label} di latar gelap`} /></span>
            {:else}
              <span class="bg-muted text-muted-foreground col-span-2 flex h-12 items-center justify-center gap-1.5 rounded-md border border-dashed text-xs sm:col-span-1 sm:h-[6.375rem]"><Icon name="image" size={16} />Belum ada</span>
            {/if}
          </div>
          <div class="grid min-w-0 gap-2">
            <div class="grid gap-0.5"><span class="text-sm font-medium">{slot.label}</span><span class={hint}>{slot.hint}</span></div>
            <div class="flex flex-wrap gap-2">
              {@render uploadButton(slot.key, "Unggah", "Ganti")}
              {#if url}<Button variant="ghost" size="sm" onclick={() => (brand = { ...brand, [slot.key]: "", [slot.darkKey]: "" })}>Hapus</Button>{/if}
            </div>
            {#if url}<LogoDarkVersion logoUrl={url} bind:darkUrl={brand[slot.darkKey]} label={slot.label} category={slot.key === "primaryLogoUrl" ? "logo-dark" : "logo-second-dark"} {onError} />{/if}
            <div class="grid gap-1.5 pt-1">
              <Label for={`brand-${slot.nameKey}`} class="text-xs">Nama logo (teks alternatif)</Label>
              <Input id={`brand-${slot.nameKey}`} maxlength={BRAND_LIMITS.name} placeholder={slot.key === "primaryLogoUrl" ? workspaceName : "Nama program atau mitra"} bind:value={brand[slot.nameKey]} />
            </div>
          </div>
        </div>
      {/each}
    </div>
  </FoldCard>

  <FoldCard title="Gambar untuk desain tertentu" titleId="brand-design-images" note={designNote} description="Opsional. Disimpan di workspace ini saja dan dipakai semua konten dengan desain itu.">
    <div class="grid min-w-0 gap-6">
      <div class="grid gap-3">
        <div class="grid gap-0.5">
          <span class="text-sm font-medium">Maskot</span>
          <span class={hint}>Dipakai desain Cahaya dan Arcade. PNG atau WebP transparan, posisi berdiri. Pose yang kosong memakai gambar “Menyapa”.</span>
        </div>
        <ul class="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {#each MASCOT_POSES as pose (pose.key)}
            <li class="box-tile grid min-w-0 content-start justify-items-start gap-2">
              {#if brand[pose.key]}
                <span class="flex h-24 w-full items-center justify-center rounded-md bg-neutral-900 p-2"><img class="max-h-full max-w-full object-contain" src={brand[pose.key]} alt={`Maskot, ${pose.name.toLowerCase()}`} /></span>
              {:else}
                <span class="bg-muted text-muted-foreground flex h-24 w-full items-center justify-center rounded-md border border-dashed" aria-hidden="true"><Icon name="image" size={16} /></span>
              {/if}
              <span class="text-xs font-medium">{pose.name}</span>
              <div class="flex flex-wrap gap-1">
                {@render uploadButton(pose.key, "Unggah", "Ganti", `maskot ${pose.name.toLowerCase()}`)}
                {#if brand[pose.key]}<Button variant="ghost" size="sm" aria-label={`Hapus maskot ${pose.name.toLowerCase()}`} onclick={() => (brand = { ...brand, [pose.key]: "" })}>Hapus</Button>{/if}
              </div>
            </li>
          {/each}
        </ul>
        <div class="grid max-w-sm gap-1.5">
          <Label for="brand-mascot-name" class="text-xs">Nama maskot</Label>
          <Input id="brand-mascot-name" maxlength={BRAND_LIMITS.mascot} placeholder="Nama yang tampil di balon dialog" bind:value={brand.mascotName} />
        </div>
      </div>
      {#each DESIGN_LOGOS as slot (slot.key)}
        <div class="grid items-start gap-4 sm:grid-cols-[9rem_minmax(0,1fr)]">
          {#if brand[slot.key]}
            <span class="flex h-24 items-center justify-center rounded-md border bg-neutral-900 p-2"><img class="max-h-full max-w-full object-contain" src={brand[slot.key]} alt={slot.label} /></span>
          {:else}
            <span class="bg-muted text-muted-foreground flex h-12 items-center justify-center gap-1.5 rounded-md border border-dashed text-xs sm:h-24" aria-hidden="true"><Icon name="image" size={16} />Belum ada</span>
          {/if}
          <div class="grid min-w-0 gap-2">
            <div class="grid gap-0.5"><span class="text-sm font-medium">{slot.label}</span><span class={hint}>{slot.hint}</span></div>
            <div class="flex flex-wrap gap-2">
              {@render uploadButton(slot.key, "Unggah", "Ganti")}
              {#if brand[slot.key]}<Button variant="ghost" size="sm" onclick={() => (brand = { ...brand, [slot.key]: "" })}>Hapus</Button>{/if}
            </div>
          </div>
        </div>
      {/each}
    </div>
  </FoldCard>

  <FoldCard title="Akun media sosial" titleId="brand-socials" note={socialNote} tone={accounts.length || brand.socialFooterUrl ? undefined : "warning"}
    description="Tampil di footer “Media sosial resmi”. Instagram juga jadi teks footer bawaan.">
    <div class="grid min-w-0 gap-4 sm:grid-cols-2">
      {#each HANDLES as handle (handle.key)}
        <div class="grid gap-2">
          <Label for={`brand-${handle.key}`}>{handle.label}{#if handle.optional}<span class="text-muted-foreground font-normal"> (opsional)</span>{/if}</Label>
          <div class="relative">
            <span class="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2"><Icon name={handle.icon} size={16} /></span>
            <Input id={`brand-${handle.key}`} class="pl-8" maxlength={handle.key === "website" ? BRAND_LIMITS.website : BRAND_LIMITS.handle} placeholder={handle.placeholder} bind:value={brand[handle.key]} />
          </div>
        </div>
      {/each}
    </div>
    {#snippet footer()}
      <Card.Footer class="grid gap-3 border-t">
        <div class="grid gap-0.5">
          <span class="text-sm font-medium">Footer media sosial</span>
          <span class={hint}>{brand.socialFooterUrl ? "Memakai gambar footer unggahan." : "Dibuat otomatis dari akun di atas. Unggah gambar bila media punya desain footer sendiri."}</span>
        </div>
        {#if brand.socialFooterUrl}
          <div class="flex min-h-11 items-center overflow-x-auto rounded-md border bg-white px-3 py-2 text-black"><img class="max-h-7 max-w-full object-contain" src={brand.socialFooterUrl} alt="Gambar footer media sosial" /></div>
        {:else if socialsPreview}
          <div class="flex min-h-11 items-center overflow-x-auto rounded-md border bg-white px-3 py-2 text-black" aria-label="Contoh footer otomatis">{@html socialsPreview}</div>
        {:else}
          <p class="text-muted-foreground text-sm">Isi minimal satu akun agar footer tampil.</p>
        {/if}
        <div class="flex flex-wrap gap-2">
          {@render uploadButton("socialFooterUrl", "Unggah gambar footer", "Ganti gambar footer")}
          {#if brand.socialFooterUrl}<Button variant="ghost" size="sm" onclick={() => (brand = { ...brand, socialFooterUrl: "" })}>Pakai footer otomatis</Button>{/if}
        </div>
      </Card.Footer>
    {/snippet}
  </FoldCard>

  <FoldCard title="Teks brand" titleId="brand-texts" note={textNote} description="Teks yang muncul di template dan caption bila desain tidak mengisinya sendiri.">
    <div class="grid min-w-0 gap-4 sm:grid-cols-2">
      <div class="grid gap-2">
        <Label for="brand-watermark">Watermark</Label>
        <Input id="brand-watermark" class="uppercase" maxlength={BRAND_LIMITS.watermark} placeholder="NAMAMEDIA" bind:value={brand.watermark} />
        <span class={hint}>Pengganti logo dan label seperti “… PERSPEKTIF”.</span>
      </div>
      <div class="grid gap-2">
        <Label for="brand-tagline">Tagline berita</Label>
        <Input id="brand-tagline" maxlength={BRAND_LIMITS.tagline} placeholder="NAMAMEDIA NEWS" bind:value={brand.tagline} />
        <span class={hint}>Label berita di reels, poster berita, dan desain Bincang.</span>
      </div>
      <div class="grid gap-2">
        <Label for="brand-byline">Byline</Label>
        <Input id="brand-byline" maxlength={BRAND_LIMITS.byline} placeholder="Redaksi" bind:value={brand.byline} />
        <span class={hint}>Penulis bawaan “Oleh …” pada gambar dari sumber otomatis.</span>
      </div>
      <div class="grid gap-2 sm:col-span-2">
        <Label for="brand-topic">Topik konten</Label>
        <Input id="brand-topic" maxlength={BRAND_LIMITS.topic} placeholder="Contoh: kopi dan kuliner Bandung" bind:value={brand.topic} />
        <span class={hint}>Apa yang biasa dibahas workspace ini. AI menulis caption, judul, fakta, dan saran gambar sebagai editor untuk topik ini; kosong berarti topik umum.</span>
      </div>
      <div class="grid gap-2">
        <Label for="brand-category">Kategori utama</Label>
        <Input id="brand-category" maxlength={BRAND_LIMITS.category} placeholder="Contoh: Info" bind:value={brand.category} />
        <span class={hint}>Kategori pertama di setiap caption, mis. “{brand.category || "Info"}, Berita”.</span>
      </div>
    </div>
  </FoldCard>
</div>
