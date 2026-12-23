<script lang="ts">
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Checkbox } from "$lib/components/ui/checkbox/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { Progress } from "$lib/components/ui/progress/index.js";
  import {
    buildShareFiles, byteText, canShareFileTypes, downloadEach, fetchShareFiles, isAppleWebKit, shareDataFor, shareFailure, shouldShareAtOnce,
    type FetchProgress, type RenderAssetRef, type ShareFile, type ShareKind,
  } from "$lib/share-render";

  /**
   * Simpan / Bagikan for one render: copies the caption, fetches the files (progress, Batal) and
   * opens the phone's share sheet (Simpan ke Foto, Instagram, WhatsApp…). Browsers that cannot
   * share files download them one by one instead. Call `start()` from a tap.
   */
  let { kind, stem, files, cover = null, caption = "", onMarkPosted, onShared }: {
    kind: ShareKind;
    /** "<judul konten> - <nama output>" (shareStem). */
    stem: string;
    /** The active render's files, in page order. */
    files: RenderAssetRef[];
    /** A video's cover (JPEG), offered as "Sertakan cover". */
    cover?: RenderAssetRef | null;
    caption?: string;
    /** "Tandai sudah diposting" in the toast after a share or download. */
    onMarkPosted?: () => void;
    /** The files left the app: shared from the sheet, or saved one by one (recorded as a download). */
    onShared?: (via: "share" | "files") => void;
  } = $props();

  type Phase = "idle" | "fetching" | "ready" | "sharing";
  let phase = $state<Phase>("idle");
  let open = $state(false);
  let includeCover = $state(false);
  let captionCopied = $state(false);
  let progress = $state<FetchProgress>({ loaded: 0, total: 0, fraction: 0, byBytes: true });
  let fetched: { list: ShareFile[]; files: File[] } | null = null;
  let controller: AbortController | null = null;
  let showTimer: ReturnType<typeof setTimeout> | undefined;

  const what = $derived(kind === "video" ? "video" : kind === "carousel" ? `${files.length} halaman carousel` : "gambar");
  const percent = $derived(Math.round(progress.fraction * 100));

  function reset() {
    clearTimeout(showTimer);
    phase = "idle";
    open = false;
    fetched = null;
    controller = null;
    includeCover = false;
  }

  function cancel() {
    controller?.abort();
    reset();
  }

  /** From a tap: the caption to the clipboard first, then the files. */
  export function start() {
    if (phase !== "idle") { open = true; return; }
    const all = buildShareFiles({ kind, stem, files, cover, includeCover: true });
    if (!all.length) { toast.error("Belum ada hasil render untuk dibagikan."); return; }
    void copyCaption();
    const shareable = typeof navigator.share === "function" && canShareFileTypes(navigator, all.map((file) => file.type));
    if (!shareable) {
      const list = all.filter((file) => file.role !== "cover");
      downloadEach(list.map((file) => ({ href: file.downloadUrl, name: file.name })));
      done(list.length > 1 ? `${list.length} file di-download` : "File di-download");
      return;
    }
    void prepare(all);
  }

  async function copyCaption() {
    captionCopied = false;
    const text = caption.trim();
    if (!text || !navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(text);
      captionCopied = true;
      toast.success("Caption disalin", { description: "Tempel di kolom caption setelah memilih aplikasi." });
    } catch {
      // Clipboard blocked: the caption stays in the editor (Konten → Salin caption).
    }
  }

  async function prepare(list: ShareFile[]) {
    phase = "fetching";
    progress = { loaded: 0, total: 0, fraction: 0, byBytes: true };
    const own = (controller = new AbortController());
    const startedAt = performance.now();
    // Quick files never flash a dialog; big ones (videos) show their progress and Batal.
    showTimer = setTimeout(() => { if (phase === "fetching") open = true; }, 400);
    try {
      const result = await fetchShareFiles(list, { signal: own.signal, onProgress: (next) => (progress = next) });
      if (own.signal.aborted || controller !== own) return;
      fetched = { list, files: result };
    } catch {
      if (own.signal.aborted || controller !== own) return;
      reset();
      toast.error("File belum bisa disiapkan. Periksa koneksi, lalu coba lagi.");
      return;
    }
    clearTimeout(showTimer);
    if (shouldShareAtOnce(kind, Boolean(cover), performance.now() - startedAt)) await share(false);
    else { phase = "ready"; open = true; }
  }

  async function share(freshTap: boolean) {
    if (!fetched) return;
    const chosen = fetched.list.map((file, index) => ({ file, blob: fetched!.files[index] })).filter(({ file }) => file.role !== "cover" || includeCover);
    const data = shareDataFor(chosen.map(({ blob }) => blob), caption, isAppleWebKit(navigator));
    if (typeof navigator.canShare === "function" && !navigator.canShare(data)) {
      saveFetched(chosen, "Perangkat ini tidak bisa membagikan file ini sekaligus, jadi file di-download satu per satu.");
      return;
    }
    phase = "sharing";
    try {
      await navigator.share(data);
      reset();
      onShared?.("share");
      done("Dibagikan");
    } catch (error) {
      const next = shareFailure(error, freshTap);
      if (next === "cancelled") {
        if (open) phase = "ready";
        else reset();
      } else if (next === "tap-again") {
        phase = "ready";
        open = true;
      } else saveFetched(chosen, "Menu berbagi tidak bisa dibuka untuk file ini, jadi file di-download satu per satu.");
    }
  }

  function saveFetched(chosen: Array<{ file: ShareFile; blob: File }>, why: string) {
    const items = chosen.map(({ file, blob }) => ({ href: URL.createObjectURL(blob), name: file.name }));
    downloadEach(items);
    setTimeout(() => items.forEach((item) => URL.revokeObjectURL(item.href)), 60_000);
    reset();
    onShared?.("files");
    done(items.length > 1 ? `${items.length} file di-download` : "File di-download", why);
  }

  /** The moment it was posted by hand: offer to record it. */
  function done(title: string, description = "Sudah diposting? Tandai supaya tercatat di Konten.") {
    toast.success(title, {
      description,
      duration: 30_000,
      ...(onMarkPosted ? { action: { label: "Tandai sudah diposting", onClick: () => onMarkPosted?.() } } : {}),
    });
  }
</script>

<Dialog.Root bind:open onOpenChange={(value) => { if (!value) cancel(); }}>
  <Dialog.Content class="sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title>{phase === "fetching" ? "Menyiapkan file…" : "Siap dibagikan"}</Dialog.Title>
      <Dialog.Description>
        {#if phase === "fetching"}
          Mengambil {what} dari server{kind === "video" ? "; video besar butuh waktu, biarkan halaman ini terbuka" : ""}.
        {:else}
          Ketuk Bagikan, lalu pilih Simpan ke Foto, Instagram, TikTok, atau WhatsApp.
        {/if}
      </Dialog.Description>
    </Dialog.Header>

    {#if phase === "fetching"}
      <div class="grid gap-2" aria-live="polite">
        <Progress value={percent} max={100} aria-label="Menyiapkan file" />
        <p class="text-muted-foreground flex justify-between gap-2 text-xs tabular-nums">
          <span>{percent}%</span>
          {#if progress.total}<span>{progress.byBytes ? `${byteText(progress.loaded)} dari ${byteText(progress.total)}` : `${progress.loaded} dari ${progress.total} file`}</span>{/if}
        </p>
      </div>
    {:else}
      {#if kind === "video" && cover}
        <div class="flex items-start gap-3">
          <Checkbox id="share-include-cover" bind:checked={includeCover} class="mt-0.5" />
          <div class="grid gap-1">
            <Label for="share-include-cover">Sertakan cover (JPG)</Label>
            <p class="text-muted-foreground text-xs">Untuk Simpan ke Foto. Kosongkan bila langsung ke Instagram atau TikTok, supaya tidak jadi carousel.</p>
          </div>
        </div>
      {/if}
      <p class="text-muted-foreground text-xs">{captionCopied ? "Caption sudah disalin: tempel di kolom caption." : "Caption bisa disalin dari menu Konten → Salin caption."}</p>
    {/if}

    <Dialog.Footer>
      <Button variant="ghost" onclick={cancel}>Batal</Button>
      {#if phase !== "fetching"}
        <Button onclick={() => void share(true)} disabled={phase === "sharing"}><Icon name="share" />{phase === "sharing" ? "Membuka…" : "Bagikan"}</Button>
      {/if}
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
