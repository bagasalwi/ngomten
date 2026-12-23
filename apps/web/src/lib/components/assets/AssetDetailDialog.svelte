<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import { Button, buttonVariants } from "$lib/components/ui/button/index.js";
  import { downloadHref, formatBytes, formatDay, formatSeconds, isRenderFile, roleLabel, typeLabel, type AssetFile } from "$lib/asset-files";

  /**
   * Detail of one file: a large preview (a video plays here), the facts, and for a content's
   * file "Dipakai di": the designs and pages that use it, each a link into the editor.
   */
  let { open = $bindable(false), file, onrename, onmove, onsave, ondelete }: {
    open?: boolean;
    file: AssetFile | null;
    onrename: (file: AssetFile) => void;
    onmove?: (file: AssetFile) => void;
    onsave?: (file: AssetFile) => void;
    ondelete: (file: AssetFile) => void;
  } = $props();

  type Use = { outputId: string; outputName: string; outputType: string; where: string };
  let uses = $state<Use[] | null>(null);
  let usesFailed = $state(false);
  let natural = $state<{ width: number; height: number } | null>(null);

  // "Dipakai di" is asked when the dialog opens for a content's file.
  $effect(() => {
    const target = open && file?.source === "content" ? file : null;
    uses = null;
    usesFailed = false;
    natural = null;
    if (!target) return;
    let current = true;
    fetch(`/api/assets/${target.id}/usage`).then(async (response) => {
      if (!response.ok) throw new Error();
      const body = await response.json();
      if (current) uses = Array.isArray(body.uses) ? body.uses : [];
    }).catch(() => { if (current) usesFailed = true; });
    return () => { current = false; };
  });

  const size = $derived(file ? (file.width && file.height ? { width: file.width, height: file.height } : natural) : null);
  const facts = $derived(file ? [
    ["Jenis", `${typeLabel(file.type)} · ${roleLabel(file.role)}`],
    ["Ukuran file", file.isStored ? formatBytes(file.sizeBytes) : "File hilang"],
    ...(size ? [["Dimensi", `${size.width} × ${size.height} px`]] : []),
    ...(file.duration ? [["Durasi", formatSeconds(file.duration)]] : []),
    ["Ditambahkan", formatDay(file.createdAt)],
    ...(file.source === "library" ? [["Koleksi", file.folder || "Tanpa koleksi"]] : []),
  ] as Array<[string, string]> : []);
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="flex max-h-[92vh] flex-col gap-0 p-0 sm:max-w-3xl" data-testid="asset-detail">
    {#if file}
      <Dialog.Header class="border-b px-5 py-4 pr-12">
        <Dialog.Title class="truncate text-base" title={file.name}>{file.name}</Dialog.Title>
        <Dialog.Description class="sr-only">Pratinjau dan keterangan file.</Dialog.Description>
      </Dialog.Header>
      <!-- Rows as tall as what is in them: in a low dialog an auto row stops at min-h, and the video covered the facts. -->
      <div class="grid min-h-0 flex-1 auto-rows-max overflow-y-auto md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div class="bg-muted text-muted-foreground grid min-h-56 place-items-center p-4 md:min-h-80">
          {#if !file.isStored}
            <div class="grid justify-items-center gap-2 text-center text-sm"><Icon name="alert-triangle" size={24} />File ini sudah tidak ada di storage.</div>
          {:else if file.type === "image"}
            <img src={file.url} alt={file.name} class="max-h-[44vh] max-w-full rounded-md object-contain md:max-h-[60vh]" onload={(event) => { const image = event.currentTarget as HTMLImageElement; natural = { width: image.naturalWidth, height: image.naturalHeight }; }} />
          {:else if file.type === "video"}
            <!-- svelte-ignore a11y_media_has_caption -->
            <video src={file.url} controls preload="metadata" playsinline class="max-h-[44vh] w-full rounded-md bg-black md:max-h-[60vh]" style:aspect-ratio={file.width && file.height ? `${file.width} / ${file.height}` : undefined} poster={file.thumbnailUrl || undefined}></video>
          {:else}
            <Icon name="assets" size={32} />
          {/if}
        </div>
        <div class="grid content-start gap-5 p-5">
          <dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
            {#each facts as [label, value] (label)}
              <dt class="text-muted-foreground">{label}</dt><dd class="min-w-0 truncate tabular-nums" title={value}>{value}</dd>
            {/each}
            {#if file.contentId}
              <dt class="text-muted-foreground">Konten</dt>
              <dd class="min-w-0 truncate"><a href="/content/{file.contentId}" class="underline underline-offset-2">{file.contentTitle || "Buka konten"}</a></dd>
            {/if}
          </dl>

          {#if file.source === "content"}
            <section class="grid gap-2" aria-labelledby="asset-uses-title">
              <h3 id="asset-uses-title" class="text-sm font-semibold">Dipakai di</h3>
              {#if usesFailed}
                <p class="text-muted-foreground text-sm">Pemakaian belum bisa dicek. Tutup lalu buka lagi.</p>
              {:else if uses === null}
                <p class="text-muted-foreground flex items-center gap-2 text-sm"><Icon name="loader" size={14} class="animate-spin" />Mengecek…</p>
              {:else if uses.length === 0}
                <p class="text-muted-foreground text-sm">{isRenderFile(file) ? "Desainnya sudah tidak ada." : "Belum dipakai desain mana pun. Aman dihapus."}</p>
              {:else}
                <ul class="box-flush divide-y" data-testid="asset-uses">
                  {#each uses as use (use.outputId)}
                    <li><a href="/content/{file.contentId}?output={use.outputId}" class="hover:bg-accent flex items-center justify-between gap-3 px-3 py-2 text-sm no-underline">
                      <span class="text-foreground min-w-0 truncate font-medium">{use.outputName}</span><span class="text-muted-foreground shrink-0 text-xs">{use.where}</span>
                    </a></li>
                  {/each}
                </ul>
              {/if}
            </section>
          {:else}
            <p class="text-muted-foreground text-sm">File Pustaka disalin ke konten saat dipilih di editor, jadi menghapusnya dari sini tidak mengubah desain yang sudah memakainya.</p>
          {/if}
        </div>
      </div>
      <Dialog.Footer class="flex-row flex-wrap gap-2 border-t px-5 py-3 sm:justify-start">
        {#if file.isStored}<a href={downloadHref(file)} download={file.name} class={buttonVariants({ size: "sm" })}><Icon name="download" />Download</a>{/if}
        <Button variant="outline" size="sm" onclick={() => onrename(file)}><Icon name="edit" />Ganti nama</Button>
        {#if onmove && file.source === "library"}<Button variant="outline" size="sm" onclick={() => onmove(file)}><Icon name="folder" />Koleksi</Button>{/if}
        {#if onsave && file.source === "content" && file.isStored && !isRenderFile(file) && (file.type === "image" || file.type === "video")}<Button variant="outline" size="sm" onclick={() => onsave(file)}><Icon name="assets" />Simpan ke Pustaka</Button>{/if}
        <Button variant="ghost" size="sm" class="hover:text-destructive sm:ms-auto" onclick={() => ondelete(file)}><Icon name="trash" />Hapus</Button>
      </Dialog.Footer>
    {/if}
  </Dialog.Content>
</Dialog.Root>
