<script lang="ts">
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import StatusBadge, { type StatusTone } from "$lib/components/StatusBadge.svelte";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import { Button, buttonVariants } from "$lib/components/ui/button/index.js";

  /**
   * Lihat cepat (Konten): a content's designs with what they rendered, and its newest caption,
   * without opening the editor. Read only; "Buka editor" is the way to change anything.
   */
  let { open = $bindable(false), content }: { open?: boolean; content: { id: string; displayTitle: string } | null } = $props();

  type Output = { id: string; name: string; type: string; status: string };
  type Asset = { id: string; outputId: string | null; role: string; type: string; storageKey: string; position: number | null; originalFilename: string | null };
  let detail = $state<{ outputs: Output[]; assets: Asset[]; caption: string } | null>(null);
  let failed = $state(false);

  $effect(() => {
    const target = open ? content : null;
    detail = null;
    failed = false;
    if (!target) return;
    let current = true;
    fetch(`/api/content/${target.id}`).then(async (response) => {
      if (!response.ok) throw new Error();
      const body = await response.json();
      if (!current) return;
      const captions = Array.isArray(body.captions) ? body.captions : [];
      detail = { outputs: body.outputs || [], assets: body.assets || [], caption: String(captions[0]?.renderedContent || "") };
    }).catch(() => { if (current) failed = true; });
    return () => { current = false; };
  });

  const STATUS: Record<string, { tone: StatusTone; label: string }> = {
    rendered: { tone: "success", label: "Dirender" }, rendering: { tone: "info", label: "Merender…" }, queued: { tone: "info", label: "Dalam antrean" },
    failed: { tone: "danger", label: "Render gagal" }, draft: { tone: "neutral", label: "Belum dirender" },
  };
  const statusOf = (status: string) => STATUS[status] || { tone: "neutral" as StatusTone, label: status };
  const rendersOf = (output: Output) => (detail?.assets || []).filter((asset) => asset.outputId === output.id && asset.role === "render").sort((a, b) => (a.position ?? 0) - (b.position ?? 0));

  async function copyCaption() {
    if (!detail?.caption) return;
    try {
      await navigator.clipboard.writeText(detail.caption);
      toast.success("Caption disalin.");
    } catch {
      toast.error("Caption belum bisa disalin. Salin dari editor.");
    }
  }
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="flex max-h-[92vh] flex-col gap-0 p-0 sm:max-w-2xl" data-testid="quick-look">
    {#if content}
      <Dialog.Header class="border-b px-5 py-4 pr-12">
        <Dialog.Title class="truncate text-base" title={content.displayTitle}>{content.displayTitle}</Dialog.Title>
        <Dialog.Description class="sr-only">Hasil render dan caption konten ini.</Dialog.Description>
      </Dialog.Header>
      <div class="grid min-h-40 flex-1 content-start gap-5 overflow-y-auto p-5">
        {#if failed}
          <p class="text-muted-foreground text-sm">Konten ini belum bisa dibuka. Tutup lalu coba lagi.</p>
        {:else if !detail}
          <p class="text-muted-foreground flex items-center gap-2 text-sm"><Icon name="loader" size={14} class="animate-spin" />Membuka…</p>
        {:else}
          {#if detail.outputs.length === 0}
            <p class="text-muted-foreground text-sm">Konten ini belum punya desain.</p>
          {/if}
          {#each detail.outputs as output (output.id)}
            {@const renders = rendersOf(output)}
            <section class="grid gap-2" aria-label={output.name}>
              <div class="flex items-center gap-2">
                <Icon name={output.type === "video" ? "film" : "carousel"} size={15} class="text-muted-foreground shrink-0" />
                <h3 class="min-w-0 flex-1 truncate text-sm font-semibold">{output.name}</h3>
                <StatusBadge tone={statusOf(output.status).tone} label={statusOf(output.status).label} />
              </div>
              {#if renders.length === 0}
                <p class="text-muted-foreground bg-muted/50 rounded-lg border border-dashed px-3 py-4 text-center text-sm">Belum ada hasil render.</p>
              {:else if renders[0].type === "video"}
                <!-- svelte-ignore a11y_media_has_caption -->
                <video src="/api/storage/{renders[0].storageKey}" controls preload="metadata" playsinline class="mx-auto max-h-[50vh] rounded-lg bg-black" poster="/api/assets/{renders[0].id}/thumbnail"></video>
              {:else}
                <div class="flex gap-2 overflow-x-auto pb-1">
                  {#each renders as render, index (render.id)}
                    <a href="/api/storage/{render.storageKey}" target="_blank" rel="noreferrer" class="bg-muted block h-56 shrink-0 overflow-hidden rounded-lg border" aria-label={`Buka halaman ${index + 1} ukuran penuh`}>
                      <img src="/api/storage/{render.storageKey}" alt={`Halaman ${index + 1}`} loading="lazy" class="h-full w-auto" />
                    </a>
                  {/each}
                </div>
              {/if}
            </section>
          {/each}

          <section class="grid gap-2" aria-label="Caption">
            <div class="flex items-center gap-2">
              <h3 class="flex-1 text-sm font-semibold">Caption</h3>
              {#if detail.caption}<Button variant="outline" size="sm" onclick={copyCaption}><Icon name="copy" />Salin caption</Button>{/if}
            </div>
            {#if detail.caption}
              <p class="bg-muted/50 max-h-48 overflow-y-auto rounded-lg border px-3 py-2.5 text-sm whitespace-pre-wrap">{detail.caption}</p>
            {:else}
              <p class="text-muted-foreground text-sm">Belum ada caption.</p>
            {/if}
          </section>
        {/if}
      </div>
      <Dialog.Footer class="flex-row gap-2 border-t px-5 py-3 sm:justify-start">
        <a href="/content/{content.id}" class={buttonVariants({ size: "sm" })}><Icon name="pen" />Buka editor</a>
        <Button variant="ghost" size="sm" onclick={() => (open = false)}>Tutup</Button>
      </Dialog.Footer>
    {/if}
  </Dialog.Content>
</Dialog.Root>
