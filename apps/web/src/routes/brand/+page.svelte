<script lang="ts">
  import { beforeNavigate, invalidateAll, replaceState } from "$app/navigation";
  import { page } from "$app/stores";
  import { tick, untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import * as Card from "$lib/components/ui/card/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import EditorialPreview from "$lib/components/EditorialPreview.svelte";
  import ScaledPreview from "$lib/components/ScaledPreview.svelte";
  import BrandIdentity from "$lib/components/brand/BrandIdentity.svelte";
  import BrandStyle from "$lib/components/brand/BrandStyle.svelte";
  import BrandFonts from "$lib/components/brand/BrandFonts.svelte";
  import { cn } from "$lib/utils.js";
  import { brandGaps, getBuiltInTemplateDefaults, validateBrand, type BrandKit, type BrandKitRecord, type WorkspaceBrand } from "@ngomten/template-engine";

  let { data }: { data: { savedBrand: WorkspaceBrand; kits: BrandKitRecord[]; loadError: string; brandKit: BrandKit; tab: "identitas" | "gaya"; fonts: Array<{ id: string; name: string; format: string; sizeBytes: number }> } } = $props();

  // One draft for Identitas and the palette (both are the workspace brand, saved together).
  let brand = $state<WorkspaceBrand>(untrack(() => ({ ...data.savedBrand })));
  let saved = $state(untrack(() => JSON.stringify(data.savedBrand)));
  const dirty = $derived(JSON.stringify(brand) !== saved);
  const workspaceName = $derived($page.data?.workspace?.name || brand.name || "workspace ini");
  const gaps = $derived(brandGaps(brand));
  const defaultKit = $derived(data.kits.find((kit) => kit.isDefault));

  let tab = $state<"identitas" | "gaya">(untrack(() => data.tab));
  let saving = $state(false);
  let uploading = $state("");
  let formError = $state("");

  const TABS = [
    { id: "identitas", icon: "brand", title: "Identitas", body: "Siapa Anda: logo, akun media sosial, dan teks. Satu untuk workspace, dipakai semua template." },
    { id: "gaya", icon: "palette", title: "Gaya", body: "Seperti apa tampilannya: palet, font, posisi logo dan footer. Disimpan sebagai brand kit." },
  ] as const;

  /** Tabs are buttons (event-driven URL update, never an effect: see DESIGN.md). */
  async function selectTab(id: "identitas" | "gaya", focus = false) {
    tab = id;
    const url = new URL(window.location.href);
    if (id === "gaya") url.searchParams.set("tab", "gaya"); else url.searchParams.delete("tab");
    replaceState(url, $page.state);
    if (focus) { await tick(); document.getElementById(`brand-tab-${id}`)?.focus(); }
  }
  function tabKey(event: KeyboardEvent) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    void selectTab(event.key === "Home" ? "identitas" : event.key === "End" ? "gaya" : tab === "identitas" ? "gaya" : "identitas", true);
  }

  async function save() {
    formError = validateBrand(brand) || "";
    if (formError) return;
    saving = true;
    try {
      const response = await fetch("/api/brand", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ brand }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || payload.message || "Brand gagal disimpan.");
      brand = { ...payload.brand };
      saved = JSON.stringify(payload.brand);
      toast.success("Brand disimpan. Render berikutnya memakai identitas dan palet ini.");
      // Previews everywhere read the brand from the layout.
      await invalidateAll();
    } catch (error) {
      formError = error instanceof Error ? error.message : "Brand gagal disimpan.";
    } finally {
      saving = false;
    }
  }
  function discard() {
    brand = JSON.parse(saved);
    formError = "";
  }

  beforeNavigate((navigation) => {
    if (dirty && !saving && !confirm("Perubahan brand belum disimpan. Tinggalkan halaman ini?")) navigation.cancel();
  });

  // The aside: the brand as two templates draw it (unsaved changes included).
  const SAMPLE_IMAGE = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="720"><defs><linearGradient id="g" x2="1" y2="1"><stop offset="0" stop-color="#3D5C65"/><stop offset="1" stop-color="#BD9B74"/></linearGradient></defs><rect width="1080" height="720" fill="url(#g)"/><circle cx="760" cy="300" r="170" fill="#E9D8B4" opacity=".75"/></svg>');
  const classicStyle = (getBuiltInTemplateDefaults("classic-white-images").editorialStyle as Record<string, any>) || {};
  const singleStyle = (getBuiltInTemplateDefaults("single-image").editorialStyle as Record<string, any>) || {};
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
</script>

<svelte:head><title>Brand · Ngomten</title></svelte:head>
<svelte:window onbeforeunload={(event) => { if (dirty) event.preventDefault(); }} />

<div data-slot="page" class="grid gap-6">
  <PageHeader title="Brand" description={`Identitas dan gaya visual ${workspaceName}. Semua template mengambil dari sini; bagian yang kosong tidak tampil di hasil render.`}>
    {#snippet actions()}
      <!-- The guided version of this page: name, logo, colours, fonts. -->
      <Button variant="outline" href="/brand/mulai"><Icon name="sparkles" size={16} />Panduan singkat</Button>
    {/snippet}
  </PageHeader>

  <!-- The two tabs explain the two halves: who you are, and how posts look. -->
  <div class="grid gap-3 sm:grid-cols-2" role="tablist" aria-label="Bagian brand" tabindex="-1" onkeydown={tabKey}>
    {#each TABS as item (item.id)}
      {@const active = tab === item.id}
      <button id={`brand-tab-${item.id}`} type="button" role="tab" aria-selected={active} aria-controls={`brand-panel-${item.id}`} tabindex={active ? 0 : -1} onclick={() => selectTab(item.id)}
        class={cn("bg-card focus-visible:ring-ring/50 grid gap-1.5 rounded-xl border p-4 text-start transition-[border-color,box-shadow] outline-none focus-visible:ring-[3px]",
          active ? "border-foreground/80 shadow-sm" : "hover:border-foreground/30")}>
        <span class="flex items-center gap-2.5">
          <span class={cn("grid size-8 shrink-0 place-items-center rounded-lg", active ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}><Icon name={item.icon} size={16} /></span>
          <span class="font-semibold">{item.title}</span>
          {#if item.id === "identitas"}
            {#if gaps.length}<span class="ms-auto inline-flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400"><span class="size-1.5 rounded-full bg-amber-500" aria-hidden="true"></span>Belum lengkap</span>
            {:else}<span class="text-muted-foreground ms-auto inline-flex items-center gap-1 text-xs"><Icon name="check" size={13} />Lengkap</span>{/if}
          {:else}
            <span class="text-muted-foreground ms-auto text-xs tabular-nums">{data.kits.length} brand kit</span>
          {/if}
        </span>
        <span class="text-muted-foreground text-sm">{item.body}</span>
        <span class="text-muted-foreground text-xs max-sm:hidden">
          {#if item.id === "identitas"}{gaps.length ? `Belum diisi: ${gaps.join(" dan ")}.` : "Logo, akun, dan teks sudah diisi."}
          {:else}{defaultKit ? `Default untuk output baru: ${defaultKit.name}.` : "Belum ada brand kit default."}{/if}
        </span>
      </button>
    {/each}
  </div>

  <div class="grid items-start gap-4 lg:grid-cols-12">
    <div class="min-w-0 lg:col-span-7">
      <div id="brand-panel-identitas" role="tabpanel" aria-labelledby="brand-tab-identitas" hidden={tab !== "identitas"}>
        <BrandIdentity bind:brand bind:uploading {workspaceName} onError={(message) => (formError = message)} />
      </div>
      <div id="brand-panel-gaya" role="tabpanel" aria-labelledby="brand-tab-gaya" hidden={tab !== "gaya"}>
        <div class="grid gap-4">
          <BrandStyle bind:brand initialKits={data.kits} brandKit={data.brandKit} loadError={data.loadError} {workspaceName} />
          <BrandFonts fonts={data.fonts} />
        </div>
      </div>
    </div>

    <aside class="min-w-0 lg:sticky lg:top-4 lg:col-span-5" aria-label="Contoh tampilan">
      <Card.Root>
        <Card.Header>
          <Card.Title>Contoh</Card.Title>
          <Card.Description>Memakai perubahan yang belum disimpan. Output yang sudah dirender tidak berubah sampai dirender ulang.</Card.Description>
        </Card.Header>
        <Card.Content class="grid grid-cols-2 gap-2">
          <div class="grid gap-1.5"><span class="text-xs font-medium">Classic White</span><div class="bg-muted pointer-events-none overflow-hidden rounded-lg border"><ScaledPreview baseWidth={240} ratio="4 / 5"><EditorialPreview input={classicPreview} /></ScaledPreview></div></div>
          <div class="grid gap-1.5"><span class="text-xs font-medium">Single Image</span><div class="bg-muted pointer-events-none overflow-hidden rounded-lg border"><ScaledPreview baseWidth={240} ratio="4 / 5"><EditorialPreview input={singlePreview} /></ScaledPreview></div></div>
        </Card.Content>
      </Card.Root>
    </aside>
  </div>

  <!-- Identitas and the palette save together; brand kits save in their own dialog. -->
  {#if dirty || formError}
    <div class="bg-background/95 supports-backdrop-filter:bg-background/80 sticky bottom-(--bottom-nav) z-10 -mx-1 flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3 shadow-sm backdrop-blur" role="region" aria-label="Simpan brand">
      {#if formError}<p class="text-destructive text-sm" role="alert">{formError}</p>
      {:else}<p class="text-muted-foreground flex items-center gap-2 text-sm"><span class="size-1.5 rounded-full bg-amber-500" aria-hidden="true"></span>Ada perubahan identitas atau palet yang belum disimpan.</p>{/if}
      <div class="ms-auto flex gap-2">
        {#if dirty}<Button variant="ghost" onclick={discard} disabled={saving}>Batalkan</Button>{/if}
        <Button onclick={save} disabled={saving || !!uploading || !dirty}>{saving ? "Menyimpan…" : "Simpan brand"}</Button>
      </div>
    </div>
  {/if}
</div>
