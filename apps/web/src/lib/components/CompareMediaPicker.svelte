<script lang="ts">
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { ui } from "$lib/ui-classes";
  import { createEventDispatcher, onDestroy } from "svelte";
  import { COMPARE_MODES, COMPARE_MODE_LABELS, resolveReelsDesign } from "@mokusocial/template-engine";
  import { uploadLimitError } from "$lib/upload-limits";
  import { reelsDesignSelection } from "$lib/reels-design-edit";
  import Icon from "./Icon.svelte";

  /**
   * Reels Compare's media B and the playback mode. B is another media of this content (a video, an
   * image or a video frame), a file uploaded here (videos up to 95 MB, images up to 20 MB), or a
   * second video link imported with the content import (yt-dlp). Emits `change` (config) and `asset`
   * (a new media row, for the editor's list).
   */
  export let value: Record<string, any>;
  export let contentId: string;
  /** The content's media, render files excluded. */
  export let assets: any[] = [];
  /** The main media (A), marked in the list. */
  export let mainAssetId: string | null = null;
  const dispatch = createEventDispatcher<{ change: Record<string, any>; asset: any }>();
  $: c = resolveReelsDesign(value);
  const MODE_HINTS: Record<string, string> = {
    together: "Kedua media diputar bersamaan. Suara dari media A; media B berhenti di frame terakhirnya bila lebih pendek.",
    sequence: "Media A diputar dulu, lalu media B. Media yang menunggu tampil lebih gelap; suara mengikuti media yang diputar.",
  };
  const kindLabel = (asset: any) => asset.role === "frame" ? "Frame video" : asset.type === "video" ? "Video" : "Gambar";
  function choose(asset: any) {
    dispatch("change", { ...value, secondaryAssetId: asset.id });
    reelsDesignSelection.set("frameB");
  }

  let uploading = false;
  let uploadMessage = "";
  async function upload(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    uploadMessage = uploadLimitError([file]) || "";
    if (uploadMessage) { input.value = ""; return; }
    uploading = true;
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("accept", "video");
      const response = await fetch(`/api/content/${contentId}/assets`, { method: "POST", body: form });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.asset) throw new Error(body.message || body.error || "Media B gagal diunggah.");
      dispatch("asset", body.asset);
      choose(body.asset);
      uploadMessage = body.reused ? "File ini sudah ada di konten, dipakai sebagai media B." : "Media B terunggah.";
    } catch (error) {
      uploadMessage = error instanceof Error ? error.message : "Media B gagal diunggah.";
    } finally {
      uploading = false;
      input.value = "";
    }
  }

  let link = "";
  let importing = false;
  let importMessage = "";
  let poll: ReturnType<typeof setTimeout> | undefined;
  onDestroy(() => clearTimeout(poll));
  async function importLink() {
    if (!link.trim() || importing) return;
    importing = true;
    importMessage = "Menjadwalkan impor…";
    try {
      const response = await fetch(`/api/content/${contentId}/assets/import`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: link.trim() }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || body.message || "Link gagal diimpor.");
      if (body.status === "completed" && body.asset) return finish(body.asset);
      importMessage = "Mengunduh video dari link… Ini bisa beberapa menit.";
      const started = Date.now();
      const check = async () => {
        try {
          const res = await fetch(`/api/content/${contentId}/assets/import?jobId=${encodeURIComponent(body.jobId)}`);
          const state = await res.json().catch(() => ({}));
          if (res.ok && state.status === "completed" && state.asset) return finish(state.asset);
          if (!res.ok || state.status === "failed") { importMessage = state.error || state.message || "Video tidak dapat diunduh dari link ini."; importing = false; return; }
        } catch { /* keep polling */ }
        if (Date.now() - started > 25 * 60_000) { importMessage = "Impor terlalu lama. Coba lagi nanti."; importing = false; return; }
        poll = setTimeout(check, 3000);
      };
      poll = setTimeout(check, 2000);
    } catch (error) {
      importMessage = error instanceof Error ? error.message : "Link gagal diimpor.";
      importing = false;
    }
  }
  function finish(asset: any) {
    dispatch("asset", asset);
    choose(asset);
    importMessage = "Video dari link siap dipakai sebagai media B.";
    importing = false;
    link = "";
  }
</script>

<section class="ins-section" aria-labelledby="rc-playback-heading">
  <div class="ins-heading"><h3 id="rc-playback-heading">Cara putar</h3></div>
  <div class="seg rc-seg" role="group" aria-labelledby="rc-playback-heading">
    {#each COMPARE_MODES as mode (mode)}
      <button type="button" aria-pressed={c.playbackMode === mode} on:click={() => dispatch("change", { ...value, playbackMode: mode })}>{COMPARE_MODE_LABELS[mode]}</button>
    {/each}
  </div>
  <p class="text-muted-foreground text-xs mb-0">{MODE_HINTS[c.playbackMode]}</p>
</section>

<section class="ins-section" aria-labelledby="rc-media-b-heading" on:focusin={() => reelsDesignSelection.set("frameB")}>
  <div class="ins-heading"><h3 id="rc-media-b-heading">Media B</h3><span class="text-muted-foreground text-xs">{assets.length} file</span></div>
  {#if assets.length}
    <div class="asset-choices" role="group" aria-labelledby="rc-media-b-heading">
      {#each assets as asset (asset.id)}
        <button type="button" class="choice" aria-pressed={c.secondaryAssetId === asset.id} on:click={() => choose(asset)}>
          <Icon name={asset.type === "video" ? "film" : "image"} size={18} />
          <span class="min-w-0 flex-1"><strong>{asset.originalFilename || asset.id}</strong><small>{kindLabel(asset)}{asset.id === mainAssetId ? " · media A" : ""}{asset.width ? ` · ${asset.width}×${asset.height}` : ""}{asset.duration ? ` · ${Math.round(asset.duration)} dtk` : ""}</small></span>
        </button>
      {/each}
    </div>
  {/if}
  <div class="upload-box">
    <label class={buttonVariants({ variant: "outline", size: "sm", class: "mb-0" })}>
      <Icon name="upload" size={14} />{uploading ? "Mengunggah…" : "Unggah media B"}
      <input type="file" accept="video/mp4,video/quicktime,video/webm,image/png,image/jpeg,image/webp" class="sr-only" disabled={uploading} on:change={upload} />
    </label>
    <span class="text-muted-foreground text-xs">Video sampai 95 MB, gambar sampai 20 MB.</span>
  </div>
  {#if uploadMessage}<p class="text-muted-foreground text-xs" role="status">{uploadMessage}</p>{/if}
  <form class="rc-link" on:submit|preventDefault={importLink}>
    <label class="ins-label" for="rc-link-input">Atau tempel link video kedua</label>
    <div class="rc-link__row">
      <input id="rc-link-input" type="url" class="{ui.input}" placeholder="https://www.youtube.com/watch?v=…" bind:value={link} disabled={importing} />
      <button type="submit" class="{buttonVariants({ variant: "outline" })}" disabled={importing || !link.trim()}><Icon name="download" size={14} />{importing ? "Mengimpor…" : "Impor"}</button>
    </div>
    <span class="text-muted-foreground text-xs">YouTube, TikTok, atau Facebook; batasnya sama dengan impor konten (300 MB, 20 menit).</span>
  </form>
  {#if importMessage}<p class="text-muted-foreground text-xs" role="status">{importMessage}</p>{/if}
</section>

<style>
  .rc-seg button { min-height: 2.75rem; }
  .upload-box { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem .75rem; padding: .75rem; border: 1px dashed color-mix(in oklab, var(--muted-foreground) 45%, var(--border)); border-radius: .75rem; }
  .upload-box label { min-height: 2.75rem; }
  .rc-link { display: grid; gap: .35rem; }
  .rc-link__row { display: flex; gap: .5rem; }
  .rc-link__row input { min-width: 0; min-height: 2.75rem; }
  .rc-link__row button { min-height: 2.75rem; white-space: nowrap; }
</style>
