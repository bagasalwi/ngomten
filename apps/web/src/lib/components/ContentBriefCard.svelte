<script lang="ts">
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import { Button } from "$lib/components/ui/button/index.js";
  import { badgeVariants } from "$lib/components/ui/badge/index.js";
  import type { ContentBrief } from "@ngomten/shared";

  type Brief = { status: string; sourceUrl: string | null; siteName: string | null; error: string | null; updatedAt: string | Date; data: ContentBrief | Record<string, any> | null } | null;

  /**
   * Bedah's brief (tab Sumber): what was taken from the source article, apart from the caption, as
   * material to develop the content with. Each block copies on its own; "Bedah ulang" reads again.
   */
  let { brief, contentId, articleUrl = "", onQueued }: { brief: Brief; contentId: string; articleUrl?: string; onQueued?: () => void } = $props();

  const data = $derived((brief?.data || null) as ContentBrief | null);
  const plain = (text: string) => text.replace(/\*\*/g, "");
  let queuing = $state(false);

  async function bedah() {
    queuing = true;
    try {
      const response = await fetch(`/api/content/${contentId}/bedah`, { method: "POST" });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || "Bedah belum bisa dijalankan.");
      toast.success("Artikel sedang dibedah. Teks halaman yang masih kosong ikut diisi.");
      onQueued?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Bedah belum bisa dijalankan.");
    } finally { queuing = false; }
  }
  async function copy(text: string, what: string) {
    await navigator.clipboard.writeText(text);
    toast.success(`${what} disalin.`);
  }
</script>

{#snippet block(title: string, text: string)}
  <div class="grid gap-1">
    <div class="flex items-center justify-between gap-2">
      <h3 class="text-sm font-semibold">{title}</h3>
      <Button variant="ghost" size="sm" onclick={() => copy(text, title)} aria-label={`Salin ${title}`}><Icon name="copy" size={14} />Salin</Button>
    </div>
    <p class="text-sm whitespace-pre-line">{text}</p>
  </div>
{/snippet}

<section class="editor-card" aria-labelledby="brief-heading">
  <div class="editor-card__head flex flex-wrap items-center justify-between gap-2">
    <h2 id="brief-heading" class="flex items-center gap-2">Bahan dari artikel
      {#if brief?.status === "pending"}<span class={badgeVariants({ variant: "secondary" })}><Icon name="loader" size={12} class="animate-spin" />Sedang dibedah</span>
      {:else if brief?.status === "failed"}<span class={badgeVariants({ variant: "destructive" })}>Gagal</span>{/if}
    </h2>
    {#if articleUrl}
      <Button variant="outline" size="sm" disabled={queuing || brief?.status === "pending"} onclick={bedah}><Icon name="sparkles" size={14} />{brief ? "Bedah ulang" : "Bedah artikel"}</Button>
    {/if}
  </div>
  <div class="grid gap-4">
    {#if !brief}
      <p class="text-muted-foreground text-sm">{articleUrl ? "Belum dibedah. Bedah membaca artikel, mengecek fakta di web, lalu menyiapkan bahan dan mengisi teks halaman yang masih kosong." : "Konten ini tidak berasal dari artikel."}</p>
    {:else if brief.status === "failed" && !data}
      <p class="text-destructive text-sm">{brief.error || "Bedah gagal."}</p>
    {:else if data}
      <p class="text-muted-foreground text-xs">
        {data.article.siteName || brief.siteName || "Artikel"}{data.article.publishedAt ? ` · ${new Date(data.article.publishedAt).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })}` : ""}
        · {data.article.read ? `${data.article.words} kata dibaca` : "halaman artikel tidak terbaca, dari ringkasan feed"}{data.webSources.length ? ` · dicek dengan ${data.webSources.length} sumber web` : ""}
        {#if brief.sourceUrl}· <a href={brief.sourceUrl} target="_blank" rel="noopener noreferrer" class="underline underline-offset-4">Buka artikel</a>{/if}
      </p>
      {#if data.headline}{@render block("Judul", plain(data.headline))}{/if}
      {#if data.summary}{@render block("Ringkasan", data.summary)}{/if}
      {#if data.points.length}{@render block("Poin penting", data.points.map((point) => `• ${point}`).join("\n"))}{/if}
      {#if data.facts.length}{@render block("Fakta", data.facts.map((fact) => `${fact.label}: ${fact.value}`).join("\n"))}{/if}
      {#if data.keyNumber}{@render block("Angka penting", `${data.keyNumber.value}: ${data.keyNumber.sentence}`)}{/if}
      {#if data.funFact}{@render block(data.funFact.opener || "Tahukah kamu?", data.funFact.text)}{/if}
      {#if data.quotes.length}{@render block("Kutipan", data.quotes.map((quote) => `“${quote.text}”${quote.by ? ` — ${quote.by}` : ""}`).join("\n\n"))}{/if}
      {#if data.pages.length}{@render block("Usulan teks halaman", [plain(data.cover.title), ...data.pages.map((page, index) => `${String(index + 1).padStart(2, "0")} ${plain(page.title)}\n${page.body}`), data.cta ? plain(data.cta) : ""].filter(Boolean).join("\n\n"))}{/if}
      {#if data.images.length}
        <div class="grid gap-1">
          <h3 class="text-sm font-semibold">Gambar dari artikel</h3>
          <p class="text-muted-foreground text-xs">Yang berhasil di-download ada di Media konten dan bisa dipilih di panel Gambar.</p>
          <ul class="m-0 flex list-none flex-wrap gap-2 p-0">
            {#each data.images as image (image.url)}
              <li><a href={image.url} target="_blank" rel="noopener noreferrer" class="block size-20 overflow-hidden rounded-md border" title={image.assetId ? "Tersimpan di Media" : "Tidak bisa di-download"}><img src={image.url} alt="" class="size-full object-cover" loading="lazy" referrerpolicy="no-referrer" /></a></li>
            {/each}
          </ul>
        </div>
      {/if}
      {#if data.webSources.length}
        <div class="grid gap-1">
          <h3 class="text-sm font-semibold">Sumber cek web</h3>
          <ul class="m-0 grid list-none gap-0.5 p-0 text-sm">{#each data.webSources as source (source.url)}<li class="truncate"><a href={source.url} target="_blank" rel="noopener noreferrer" class="underline underline-offset-4">{source.title || source.url}</a></li>{/each}</ul>
        </div>
      {/if}
      {#if brief.status === "failed"}<p class="text-destructive text-xs">Bedah terakhir gagal: {brief.error}</p>{/if}
    {:else}
      <p class="text-muted-foreground text-sm">Artikel sedang dibaca dan dicek…</p>
    {/if}
  </div>
</section>
