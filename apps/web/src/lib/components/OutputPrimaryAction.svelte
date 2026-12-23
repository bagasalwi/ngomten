<script lang="ts">
  import Icon from "./Icon.svelte";
  import { Button, buttonVariants } from "$lib/components/ui/button/index.js";
  import * as DropdownMenu from "$lib/components/ui/dropdown-menu/index.js";
  import { shortProgress, type OutputRenderState } from "$lib/workflow";

  /**
   * The editor's main button and, once there is a file, the ▾ beside it: everything that is done
   * with the finished file is in that one menu (audit A1, 23 Dec 2026). The button is the next step:
   * Render, Render ulang after a change, else Download (or Publikasikan, a workspace setting).
   */
  type DownloadFile = { href: string; filename: string };
  type Lead = "render" | "download" | "publish" | "share";

  let {
    // Named renderState in here: a variable called `state` would turn `$state` into a store read.
    state: renderState = "idle",
    renderLabel = "Render",
    files = [],
    downloadHref = "",
    coverFile = null,
    formatLabel = "",
    progress = "",
    blocked = false,
    blockedReason = "",
    primaryAction = "download",
    onRender = () => {},
    onPublish = undefined,
    onShare = undefined,
    shareFirst = false,
    onDownload = undefined,
    onCancel = undefined,
    onPreview = undefined,
    previewLabel = "Putar hasil",
    onMarkPosted = undefined,
  }: {
    /** Current render state of the selected output (see getOutputRenderState). */
    state?: OutputRenderState;
    /** Label for the render action, e.g. "Render video" or "Render carousel". */
    renderLabel?: string;
    /** Files of the active render, in slide order for carousels. */
    files?: DownloadFile[];
    /**
     * One link to the active render (/api/outputs/<id>/download: the file, or a ZIP of slides),
     * recorded as a download by the server. A single file uses it as the Download button's href.
     */
    downloadHref?: string;
    /** Cover image of a rendered video (JPEG 1080 × 1920). */
    coverFile?: DownloadFile | null;
    /** Short format hint shown on the download button, e.g. "MP4" or "4 PNG". */
    formatLabel?: string;
    /** Progress text reported by the renderer while it runs. */
    progress?: string;
    /** Blocks rendering, e.g. while the source is still being prepared. */
    blocked?: boolean;
    blockedReason?: string;
    /** The main button once the render is ready (workspace setting primaryActionAfterRender). */
    primaryAction?: "download" | "publish";
    onRender?: () => void | Promise<void>;
    /** Publikasikan (the editor's dialog). */
    onPublish?: () => void;
    /** Simpan / bagikan (ShareRenderDialog): the phone's share sheet, else the files one by one. */
    onShare?: () => void;
    /** With primaryAction "publish": sharing leads (carousels while Instagram carousels are paused). */
    shareFirst?: boolean;
    /** After a download starts (the editor refreshes "Di-download" and offers "Tandai sudah diposting"). */
    onDownload?: (via: "link" | "files") => void;
    /** Batalkan (a render that can be stopped: a video on the server). Absent: no button. */
    onCancel?: () => void | Promise<void>;
    /** Opens the finished render in the editor (the video plays, images are shown). */
    onPreview?: () => void;
    /** "Putar hasil" for a video, "Lihat hasil" for images. */
    previewLabel?: string;
    /** Tandai sudah diposting: posted by hand, outside Ngomten. */
    onMarkPosted?: () => void;
  } = $props();

  let cancelling = $state(false);
  async function cancel() {
    if (cancelling) return;
    cancelling = true;
    try { await onCancel?.(); } finally { cancelling = false; }
  }

  const stale = $derived(renderState === "stale");
  const hasFile = $derived(files.length > 0 && (renderState === "rendered" || stale));
  const lead = $derived<Lead>(!hasFile || stale ? "render" : primaryAction !== "publish" ? "download" : onShare && shareFirst ? "share" : onPublish ? "publish" : "download");
  const downloadText = $derived(formatLabel ? `Download ${formatLabel}` : "Download");
  /** One file: a plain link (agents can read its href). Several: each file on its own. */
  const singleHref = $derived(files.length === 1 ? (downloadHref || files[0].href) : "");
  const how = $derived(shortProgress(progress));

  function downloadAll() {
    // Carousel renders produce one PNG per slide. Trigger them one after
    // another so browsers treat every file as its own download.
    files.forEach((file, index) => {
      window.setTimeout(() => {
        const anchor = document.createElement("a");
        anchor.href = file.href;
        anchor.download = file.filename;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
      }, index * 350);
    });
    onDownload?.("files");
  }

  /** In Layar penuh only what is inside the full-screen element is drawn: the menu opens there. */
  let host = $state<Element | undefined>();
</script>

{#snippet leadButton()}
  {@const shape = hasFile ? "rounded-r-none" : ""}
  {#if lead === "render"}
    <Button class={shape} onclick={() => onRender()} disabled={blocked} title={blocked ? blockedReason : undefined} data-testid="render">
      <Icon name={renderState === "failed" || stale ? "refresh" : "film"} size={17} />{stale ? "Render ulang" : renderState === "failed" ? "Coba render lagi" : renderLabel}
    </Button>
  {:else if lead === "publish"}
    <Button class={shape} data-testid="publish" onclick={() => onPublish?.()}><Icon name="send" size={17} />Publikasikan</Button>
  {:else if lead === "share"}
    <Button class={shape} data-testid="share" onclick={() => onShare?.()} title="Simpan ke galeri, atau bagikan ke Instagram, WhatsApp, dan aplikasi lain"><Icon name="share" size={17} />Bagikan</Button>
  {:else if singleHref}
    <Button class={shape} href={singleHref} download={files[0].filename} data-testid="download-mp4" aria-label={downloadText} onclick={() => onDownload?.("link")}><Icon name="download" size={17} />Download{#if formatLabel}<span class="max-sm:hidden">{formatLabel}</span>{/if}</Button>
  {:else}
    <Button class={shape} data-testid="download-mp4" aria-label={downloadText} onclick={downloadAll}><Icon name="download" size={17} />Download{#if formatLabel}<span class="max-sm:hidden">{formatLabel}</span>{/if}</Button>
  {/if}
{/snippet}

{#snippet downloadItem(label: string)}
  {#if singleHref}
    <DropdownMenu.Item data-testid="download-file">{#snippet child({ props })}<a {...props} href={singleHref} download={files[0].filename} onclick={() => onDownload?.("link")}><Icon name="download" />{label}</a>{/snippet}</DropdownMenu.Item>
  {:else}
    <DropdownMenu.Item data-testid="download-file" onSelect={downloadAll}><Icon name="download" />{label}</DropdownMenu.Item>
  {/if}
{/snippet}

<div class="flex min-w-0 items-center gap-2 *:whitespace-nowrap" data-state={renderState} data-primary-action={primaryAction}>
  {#if renderState === "rendering"}
    <!-- How far it is stands on the button, so a phone shows it too; the full sentence is its title. -->
    <Button disabled title={progress || undefined} data-testid="rendering"><Icon name="loader" class="animate-spin" />Merender…{#if how}<span class="tabular-nums">{how}</span>{/if}</Button>
    <span class="sr-only" role="status">{progress}</span>
    {#if onCancel}
      <Button variant="outline" data-testid="render-cancel" disabled={cancelling} onclick={cancel} title="Hentikan render ini. Desain tidak berubah."><Icon name="close" size={15} /><span class="max-sm:sr-only">{cancelling ? "Membatalkan…" : "Batalkan"}</span></Button>
    {/if}
  {:else if hasFile}
    <div class="flex min-w-0 items-center" role="group" aria-label="Hasil render">
      {@render leadButton()}
      <DropdownMenu.Root onOpenChange={(open) => { if (open) host = document.fullscreenElement ?? undefined; }}>
        <DropdownMenu.Trigger data-testid="download-more" data-size="icon" class={buttonVariants({ variant: "default", size: "icon", class: "rounded-l-none border-l border-l-primary-foreground/20" })} aria-label="Publikasikan, bagikan, dan pilihan lain untuk hasil render" title="Publikasikan, bagikan, putar hasil">
          <Icon name="chevron-down" size={16} />
        </DropdownMenu.Trigger>
        <DropdownMenu.Content align="end" class="min-w-56" portalProps={{ to: host }}>
          {#if stale}<DropdownMenu.Label class="text-muted-foreground text-xs font-normal">Hasil render sebelum desain diubah</DropdownMenu.Label>{/if}
          {#if lead !== "download"}{@render downloadItem(stale ? "Download versi lama" : downloadText)}{/if}
          {#if onPublish && lead !== "publish"}<DropdownMenu.Item data-testid="publish" onSelect={() => onPublish?.()}><Icon name="send" />Publikasikan</DropdownMenu.Item>{/if}
          {#if onShare && lead !== "share"}<DropdownMenu.Item data-testid="share" onSelect={() => onShare?.()}><Icon name="share" />Simpan / bagikan</DropdownMenu.Item>{/if}
          <DropdownMenu.Separator />
          {#if onPreview}<DropdownMenu.Item data-testid="render-preview" onSelect={() => onPreview?.()}><Icon name={previewLabel.startsWith("Putar") ? "play" : "eye"} />{previewLabel}</DropdownMenu.Item>{/if}
          {#if lead !== "render"}<DropdownMenu.Item data-testid="render-again" disabled={blocked} title={blocked ? blockedReason : undefined} onSelect={() => void onRender()}><Icon name="refresh" />Render ulang</DropdownMenu.Item>{/if}
          {#if coverFile}
            <DropdownMenu.Item data-testid="download-cover">
              {#snippet child({ props })}<a {...props} href={coverFile.href} download={coverFile.filename} onclick={() => onDownload?.("link")}><Icon name="image" />Download cover<span class="text-muted-foreground ms-auto text-xs">JPEG</span></a>{/snippet}
            </DropdownMenu.Item>
          {/if}
          {#if files.length > 1 && downloadHref}
            <DropdownMenu.Item data-testid="download-zip">{#snippet child({ props })}<a {...props} href={downloadHref} onclick={() => onDownload?.("link")}><Icon name="folder" />Download satu ZIP</a>{/snippet}</DropdownMenu.Item>
          {/if}
          {#if onMarkPosted}
            <DropdownMenu.Separator />
            <DropdownMenu.Item data-testid="mark-posted" onSelect={() => onMarkPosted?.()}><Icon name="check-circle" />Tandai sudah diposting</DropdownMenu.Item>
          {/if}
        </DropdownMenu.Content>
      </DropdownMenu.Root>
    </div>
  {:else}
    {@render leadButton()}
    <!-- Present (disabled) before the render is ready, so it is clear where the file will be. -->
    <Button variant="outline" class="max-lg:hidden" disabled aria-disabled="true" data-testid="download-mp4" title="Bisa di-download setelah render selesai"><Icon name="download" size={15} />Download</Button>
  {/if}
</div>
