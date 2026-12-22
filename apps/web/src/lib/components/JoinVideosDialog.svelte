<script lang="ts">
  import { onDestroy } from "svelte";
  import { toast } from "svelte-sonner";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { JOIN_VIDEOS_MAX, JOIN_VIDEOS_MAX_SECONDS, JOIN_VIDEOS_MIN } from "@ngomten/shared/src/join-videos";
  import { clockLabel } from "$lib/playback-time";
  import { uploadContentAsset } from "$lib/upload";
  import { uploadLimitError } from "$lib/upload-limits";
  import Icon from "./Icon.svelte";

  /**
   * Gabung video (Gambar / Video in the Reels editor): the content's videos in a chosen order become
   * one new video, made by the worker (POST …/assets/join), which the reel then uses. The dialog may
   * be closed while it works; the result still arrives.
   */
  let { open = $bindable(false), contentId, videos, mainId, onasset, onjoined }: {
    open?: boolean;
    contentId: string;
    /** The content's source videos. */
    videos: any[];
    mainId: string | null;
    /** A video uploaded here (for the editor's list). */
    onasset: (asset: any) => void;
    /** The joined video, and the ids it was made of. */
    onjoined: (asset: any, order: string[]) => void;
  } = $props();

  let order: string[] = $state([]);
  let uploading = $state(false), joining = $state(false), problem = $state("");
  let fileInput: HTMLInputElement | undefined = $state();
  let poll: ReturnType<typeof setTimeout> | undefined;
  /** The editor was closed: its config is old by the time a join answers. */
  let gone = false;
  onDestroy(() => { gone = true; clearTimeout(poll); });
  let wasOpen = false;
  // Each opening starts from the reel's video; a join still running keeps its list.
  $effect(() => {
    if (open && !wasOpen && !joining) { order = mainId ? [mainId] : []; problem = ""; }
    wasOpen = open;
  });

  const byId = $derived(new Map(videos.map((video) => [video.id, video])));
  const chosen = $derived(order.map((id) => byId.get(id)).filter(Boolean));
  const total = $derived(chosen.reduce((sum, video) => sum + (Number(video.duration) || 0), 0));
  const tooLong = $derived(total > JOIN_VIDEOS_MAX_SECONDS);
  const ready = $derived(chosen.length >= JOIN_VIDEOS_MIN && !tooLong && !uploading && !joining);
  const label = (video: any) => video.originalFilename || "Video";
  const add = (id: string) => { if (order.length < JOIN_VIDEOS_MAX) order = [...order, id]; };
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
        const { asset } = await uploadContentAsset(contentId, file, { accept: "video", failure: "Video gagal diunggah.", limits: (item) => uploadLimitError([item]) });
        if (asset.type !== "video") throw new Error("Pilih file video.");
        onasset(asset);
        add(asset.id);
      }
    } catch (error) {
      problem = error instanceof Error ? error.message : "Video gagal diunggah.";
    } finally {
      uploading = false;
    }
  }

  function failed(message: string) { if (gone) return; problem = message; joining = false; if (!open) toast.error(message); }
  async function join() {
    const ids = chosen.map((video) => video.id);
    problem = "";
    joining = true;
    try {
      const response = await fetch(`/api/content/${encodeURIComponent(contentId)}/assets/join`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ assetIds: ids }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) return failed(body.error || body.message || "Video belum bisa digabung.");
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
          if (state.status === "failed" || res.status === 404) return failed(state.error || "Video belum bisa digabung. Coba lagi.");
        } catch { /* a dropped connection: asked again below */ }
        if (gone) return;
        if (Date.now() - started > 40 * 60_000) return failed("Penggabungan terlalu lama. Coba lagi nanti.");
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
      <Dialog.Title>Gabung video</Dialog.Title>
      <Dialog.Description>Video diputar sesuai urutan ini dan menjadi satu video baru untuk konten ini. Video aslinya tetap ada.</Dialog.Description>
    </Dialog.Header>
    <div class="grid max-h-[60dvh] gap-4 overflow-y-auto">
      <section class="grid gap-2" aria-labelledby="join-order">
        <div class="flex items-center justify-between gap-2"><h3 id="join-order" class="text-sm font-semibold">Urutan</h3><span class="text-muted-foreground text-xs tabular-nums" data-testid="join-total">Total {clockLabel(total)}</span></div>
        {#if chosen.length}
          <ol class="m-0 grid list-none gap-1.5 p-0" data-testid="join-order-list">
            {#each chosen as video, index (`${index}-${video.id}`)}
              <li class="flex items-center gap-2 rounded-md border py-1 ps-3 pe-1">
                <span class="font-semibold tabular-nums">{index + 1}</span>
                <span class="min-w-0 flex-1 truncate text-sm">{label(video)}</span>
                {#if video.duration}<span class="text-muted-foreground text-xs tabular-nums">{clockLabel(video.duration)}</span>{/if}
                <Button variant="ghost" size="icon-sm" aria-label="Putar {label(video)} lebih awal" title="Lebih awal" disabled={index === 0 || joining} onclick={() => move(index, index - 1)}><Icon name="arrow-up" size={14} /></Button>
                <Button variant="ghost" size="icon-sm" aria-label="Putar {label(video)} lebih akhir" title="Lebih akhir" disabled={index === chosen.length - 1 || joining} onclick={() => move(index, index + 1)}><Icon name="arrow-down" size={14} /></Button>
                <Button variant="ghost" size="icon-sm" aria-label="Keluarkan {label(video)}" title="Keluarkan" disabled={joining} onclick={() => drop(index)}><Icon name="close" size={14} /></Button>
              </li>
            {/each}
          </ol>
        {:else}
          <p class="text-muted-foreground text-sm">Belum ada video. Pilih atau unggah di bawah.</p>
        {/if}
        <p class="text-muted-foreground text-xs">Video pertama menentukan ukuran gambarnya. Video dengan bentuk lain tampil utuh di atas latar buramnya sendiri.</p>
      </section>
      <section class="grid gap-2" aria-labelledby="join-add">
        <h3 id="join-add" class="text-sm font-semibold">Tambah video</h3>
        <div class="flex flex-wrap gap-2">
          {#each videos as video (video.id)}
            <Button variant="outline" size="sm" class="max-w-full" disabled={joining || order.length >= JOIN_VIDEOS_MAX} title="Tambahkan {label(video)}" onclick={() => add(video.id)}><Icon name="plus" size={13} /><span class="truncate">{label(video)}</span></Button>
          {/each}
          <Button variant="outline" size="sm" disabled={uploading || joining || order.length >= JOIN_VIDEOS_MAX} onclick={() => fileInput?.click()}><Icon name={uploading ? "loader" : "upload"} size={13} class={uploading ? "is-spinning" : ""} />{uploading ? "Mengunggah…" : "Unggah video"}</Button>
          <input bind:this={fileInput} type="file" multiple class="sr-only" tabindex="-1" aria-hidden="true" accept="video/mp4,video/quicktime,video/webm" onchange={upload} />
        </div>
      </section>
    </div>
    {#if tooLong}<p role="alert" class="text-destructive text-sm">Total video maksimal {JOIN_VIDEOS_MAX_SECONDS / 60} menit.</p>{/if}
    {#if problem}<p role="alert" class="text-destructive text-sm">{problem}</p>{/if}
    <p class="text-muted-foreground text-xs" role="status">{joining ? "Menggabungkan video. Dialog ini boleh ditutup, hasilnya tetap masuk ke editor." : ""}</p>
    <Dialog.Footer>
      <Button variant="outline" onclick={() => (open = false)}>{joining ? "Tutup" : "Batal"}</Button>
      <Button disabled={!ready} onclick={join}>{#if joining}<Icon name="loader" size={15} class="is-spinning" />Menggabungkan…{:else}Gabungkan{/if}</Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
