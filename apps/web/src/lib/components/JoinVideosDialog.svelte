<script lang="ts">
  import { onDestroy } from "svelte";
  import { toast } from "svelte-sonner";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { JOIN_ITEMS_MAX, JOIN_PHOTO_SECONDS, JOIN_VIDEOS_MAX, JOIN_VIDEOS_MAX_SECONDS, joinListProblem, type JoinKind } from "@ngomten/shared/src/join-videos";
  import { clockLabel } from "$lib/playback-time";
  import { uploadContentAsset } from "$lib/upload";
  import { uploadLimitError } from "$lib/upload-limits";
  import SizeField from "./editor/SizeField.svelte";
  import Icon from "./Icon.svelte";

  /**
   * Gabung video & foto (Gambar / Video in the Reels editor): the content's videos and photos in a
   * chosen order become one new video, made by the worker (POST …/assets/join), which the reel then
   * uses. A photo is held for "Lama tiap foto" with a slow zoom; one photo alone may become a video
   * (docs/foto-jadi-video.md). The dialog may be closed while it works; the result still arrives.
   */
  let { open = $bindable(false), contentId, videos, photos = [], mainId, onasset, onjoined }: {
    open?: boolean;
    contentId: string;
    /** The content's source videos. */
    videos: any[];
    /** The content's own pictures (no render, cover or video frame). */
    photos?: any[];
    mainId: string | null;
    /** A video or photo uploaded here (for the editor's list). */
    onasset: (asset: any) => void;
    /** The joined video, and the ids it was made of. */
    onjoined: (asset: any, order: string[]) => void;
  } = $props();

  let order: string[] = $state([]);
  let photoSeconds: number = $state(JOIN_PHOTO_SECONDS.default);
  let uploading = $state(false), joining = $state(false), problem = $state("");
  let fileInput: HTMLInputElement | undefined = $state();
  let poll: ReturnType<typeof setTimeout> | undefined;
  /** The editor was closed: its config is old by the time a join answers. */
  let gone = false;
  onDestroy(() => { gone = true; clearTimeout(poll); });
  let wasOpen = false;
  // Each opening starts from the reel's media; a join still running keeps its list.
  $effect(() => {
    if (open && !wasOpen && !joining) { order = mainId && byId.has(mainId) ? [mainId] : []; problem = ""; }
    wasOpen = open;
  });

  const byId = $derived(new Map([...videos, ...photos].map((asset) => [asset.id, asset])));
  const chosen = $derived(order.map((id) => byId.get(id)).filter(Boolean));
  const isPhoto = (asset: any) => asset?.type === "image";
  const kinds = $derived(chosen.map((asset): JoinKind => (isPhoto(asset) ? "image" : "video")));
  const videoCount = $derived(kinds.filter((kind) => kind === "video").length);
  const hasPhoto = $derived(kinds.includes("image"));
  const onlyPhotos = $derived(chosen.length > 0 && videoCount === 0);
  const length = (asset: any) => (isPhoto(asset) ? photoSeconds : Number(asset.duration) || 0);
  const total = $derived(chosen.reduce((sum, asset) => sum + length(asset), 0));
  const tooLong = $derived(total > JOIN_VIDEOS_MAX_SECONDS);
  const listProblem = $derived(chosen.length ? joinListProblem(kinds) : null);
  const ready = $derived(chosen.length > 0 && !listProblem && !tooLong && !uploading && !joining);
  const full = $derived(order.length >= JOIN_ITEMS_MAX);
  const label = (asset: any) => asset.originalFilename || (isPhoto(asset) ? "Foto" : "Video");
  const canAdd = (asset: any) => !joining && !full && (isPhoto(asset) || videoCount < JOIN_VIDEOS_MAX);
  const add = (asset: any) => { if (canAdd(asset)) order = [...order, asset.id]; };
  const drop = (index: number) => { order = order.filter((_, i) => i !== index); };
  function move(index: number, to: number) {
    const next = [...order];
    [next[index], next[to]] = [next[to], next[index]];
    order = next;
  }

  async function upload(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = "";
    problem = "";
    uploading = true;
    try {
      for (const file of files) {
        const { asset } = await uploadContentAsset(contentId, file, { accept: "video", failure: "File gagal diunggah.", limits: (item) => uploadLimitError([item]) });
        if (asset.type !== "video" && asset.type !== "image") throw new Error("Pilih file video atau foto.");
        onasset(asset);
        // byId follows the editor's list a moment later; the id goes in now.
        if (!full && (asset.type === "image" || videoCount < JOIN_VIDEOS_MAX)) order = [...order, asset.id];
      }
    } catch (error) {
      problem = error instanceof Error ? error.message : "File gagal diunggah.";
    } finally {
      uploading = false;
    }
  }

  function failed(message: string) { if (gone) return; problem = message; joining = false; if (!open) toast.error(message); }
  async function join() {
    const ids = chosen.map((asset) => asset.id);
    problem = "";
    joining = true;
    try {
      const response = await fetch(`/api/content/${encodeURIComponent(contentId)}/assets/join`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ assetIds: ids, photoSeconds }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) return failed(body.error || body.message || "Video belum bisa dibuat.");
      if (gone) return;
      const started = Date.now();
      const check = async () => {
        try {
          const res = await fetch(`/api/content/${encodeURIComponent(contentId)}/assets/join?jobId=${encodeURIComponent(body.jobId)}`);
          const state = await res.json().catch(() => ({}));
          if (gone) return;
          if (res.ok && state.status === "completed" && state.asset) {
            joining = false;
            open = false;
            onjoined(state.asset, ids);
            return;
          }
          if (state.status === "failed" || res.status === 404) return failed(state.error || "Video belum bisa dibuat. Coba lagi.");
        } catch { /* a dropped connection: asked again below */ }
        if (gone) return;
        if (Date.now() - started > 40 * 60_000) return failed("Pembuatan video terlalu lama. Coba lagi nanti.");
        poll = setTimeout(check, 2000);
      };
      poll = setTimeout(check, 1500);
    } catch {
      failed("Tidak bisa menghubungi server. Coba lagi.");
    }
  }
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="sm:max-w-lg">
    <Dialog.Header>
      <Dialog.Title>Gabung video & foto</Dialog.Title>
      <Dialog.Description>Diputar sesuai urutan ini dan menjadi satu video baru untuk konten ini. Satu foto saja juga bisa dijadikan video. File aslinya tetap ada.</Dialog.Description>
    </Dialog.Header>
    <div class="grid max-h-[60dvh] gap-4 overflow-y-auto">
      <section class="grid gap-2" aria-labelledby="join-order">
        <div class="flex items-center justify-between gap-2"><h3 id="join-order" class="text-sm font-semibold">Urutan</h3><span class="text-muted-foreground text-xs tabular-nums" data-testid="join-total">Total {clockLabel(total)}</span></div>
        {#if chosen.length}
          <ol class="box-flush m-0 list-none divide-y" data-testid="join-order-list">
            {#each chosen as asset, index (`${index}-${asset.id}`)}
              <li class="flex items-center gap-2 py-1 ps-3 pe-1">
                <span class="font-semibold tabular-nums">{index + 1}</span>
                {#if isPhoto(asset) && asset.storageKey}
                  <img src="/api/storage/{asset.storageKey}" alt="" loading="lazy" class="size-8 shrink-0 rounded-sm object-cover" />
                {:else}
                  <span class="text-muted-foreground grid size-8 shrink-0 place-items-center"><Icon name={isPhoto(asset) ? "image" : "film"} size={16} /></span>
                {/if}
                <!-- The length under the name, so a phone keeps the name readable beside the three buttons. -->
                <span class="min-w-0 flex-1"><span class="block truncate text-sm">{label(asset)}</span><span class="text-muted-foreground block text-xs tabular-nums">{isPhoto(asset) ? `Foto · ${clockLabel(photoSeconds)}` : asset.duration ? `Video · ${clockLabel(asset.duration)}` : "Video"}</span></span>
                <Button variant="ghost" size="icon-sm" aria-label="Putar {label(asset)} lebih awal" title="Lebih awal" disabled={index === 0 || joining} onclick={() => move(index, index - 1)}><Icon name="arrow-up" size={14} /></Button>
                <Button variant="ghost" size="icon-sm" aria-label="Putar {label(asset)} lebih akhir" title="Lebih akhir" disabled={index === chosen.length - 1 || joining} onclick={() => move(index, index + 1)}><Icon name="arrow-down" size={14} /></Button>
                <Button variant="ghost" size="icon-sm" aria-label="Keluarkan {label(asset)}" title="Keluarkan" disabled={joining} onclick={() => drop(index)}><Icon name="close" size={14} /></Button>
              </li>
            {/each}
          </ol>
        {:else}
          <p class="text-muted-foreground text-sm">Belum ada video atau foto. Pilih atau unggah di bawah.</p>
        {/if}
        <p class="text-muted-foreground text-xs">Yang pertama menentukan ukuran gambarnya. Bentuk lain tampil utuh di atas latar buramnya sendiri. Foto bergerak pelan, bergantian mendekat dan menjauh.</p>
      </section>
      {#if hasPhoto}
        <SizeField label="Lama tiap foto" value={photoSeconds} min={JOIN_PHOTO_SECONDS.min} max={JOIN_PHOTO_SECONDS.max} step={1} unit="dtk" disabled={joining} testid="join-photo-seconds" onchange={(next) => (photoSeconds = Math.round(next))} />
      {/if}
      <section class="grid gap-2" aria-labelledby="join-add">
        <h3 id="join-add" class="text-sm font-semibold">Tambah video atau foto</h3>
        <div class="flex flex-wrap gap-2">
          {#each [...videos, ...photos] as asset (asset.id)}
            <Button variant="outline" size="sm" class="max-w-full" disabled={!canAdd(asset)} title="Tambahkan {label(asset)}" onclick={() => add(asset)}><Icon name={isPhoto(asset) ? "image" : "film"} size={13} /><span class="truncate">{label(asset)}</span></Button>
          {/each}
          <Button variant="outline" size="sm" disabled={uploading || joining || full} onclick={() => fileInput?.click()}><Icon name={uploading ? "loader" : "upload"} size={13} class={uploading ? "is-spinning" : ""} />{uploading ? "Mengunggah…" : "Unggah video atau foto"}</Button>
          <input bind:this={fileInput} type="file" multiple class="sr-only" tabindex="-1" aria-hidden="true" accept="video/mp4,video/quicktime,video/webm,image/png,image/jpeg,image/webp" onchange={upload} />
        </div>
      </section>
    </div>
    {#if tooLong}<p role="alert" class="text-destructive text-sm">Total maksimal {JOIN_VIDEOS_MAX_SECONDS / 60} menit.</p>{/if}
    <!-- What is still missing (one video alone), not a failure: quiet, beside the button that waits for it. -->
    {#if listProblem}<p class="text-muted-foreground text-sm" data-testid="join-list-problem">{listProblem}</p>{/if}
    {#if problem}<p role="alert" class="text-destructive text-sm">{problem}</p>{/if}
    <p class="text-muted-foreground text-xs" role="status">{joining ? "Membuat video. Dialog ini boleh ditutup, hasilnya tetap masuk ke editor." : ""}</p>
    <Dialog.Footer>
      <Button variant="outline" onclick={() => (open = false)}>{joining ? "Tutup" : "Batal"}</Button>
      <Button disabled={!ready} onclick={join} data-testid="join-submit">{#if joining}<Icon name="loader" size={15} class="is-spinning" />Membuat video…{:else}{onlyPhotos ? "Buat video" : "Gabungkan"}{/if}</Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
