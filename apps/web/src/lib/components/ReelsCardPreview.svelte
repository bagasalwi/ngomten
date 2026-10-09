<script lang="ts">
  import { onMount, createEventDispatcher } from "svelte";
  import { renderReelsCardHtml, resolveReelsCard, reelsCardShown, reelsCardOverflow, validateReelsCard } from "@mokusocial/template-engine";
  import ScaledPreview from "./ScaledPreview.svelte";
  import Icon from "./Icon.svelte";
  export let config: Record<string, any>;
  export let asset: any = null;
  export let showSafeZone = false;
  const dispatch = createEventDispatcher();
  let iframe: HTMLIFrameElement;
  let video: HTMLVideoElement;
  let mirror: HTMLVideoElement;
  let time = 0, playing = false, measuredDuration = 0;
  let layoutIssue = "", mediaIssue = "";
  let previousAsset = "";
  $: c = resolveReelsCard(config);
  $: isVideo = asset?.type === 'video' || asset?.mimeType?.startsWith('video/');
  $: duration = isVideo ? Math.min(measuredDuration || asset?.duration || 180, 180) : c.mediaDuration;
  $: validationIssue = validateReelsCard(c, duration);
  $: html = validationIssue ? "" : renderReelsCardHtml(c);
  $: issue = validationIssue || layoutIssue || mediaIssue || (!asset ? 'Pilih media utama sebelum render.' : '');
  $: dispatch('validation', issue);
  $: visible = reelsCardShown(c, time, duration);
  $: if (iframe && visible !== undefined) setCardVisibility(visible);
  $: if ((asset?.id || '') !== previousAsset) { previousAsset = asset?.id || ''; time = 0; playing = false; measuredDuration = 0; mediaIssue = ''; }
  $: mediaStyle = `width:100%;height:100%;object-fit:${c.mediaFit === 'cover' ? 'cover' : 'contain'};transform:translate(${c.mediaOffsetX}px,${c.mediaOffsetY}px) scale(${c.mediaScale});`;
  function setCardVisibility(show: boolean) {
    const card = iframe?.contentDocument?.getElementById('reels-card');
    if (card) card.style.visibility = show ? 'visible' : 'hidden';
  }
  async function loaded() {
    const doc = iframe.contentDocument;
    if (!doc) return;
    try {
      await doc.fonts.load('400 64px Inter');
      await doc.fonts.load('700 64px Inter');
      await doc.fonts.ready;
      await Promise.all(Array.from(doc.images).map(img => img.decode()));
      if (doc !== iframe.contentDocument) return;
      layoutIssue = reelsCardOverflow(doc) || '';
      setCardVisibility(reelsCardShown(c, time, duration));
    } catch { layoutIssue = 'Logo, footer, atau font gagal dimuat. Periksa gambar branding.'; }
  }
  function seek(next: number) {
    time = Math.max(0, Math.min(next, duration));
    if (video) video.currentTime = time;
    if (mirror) mirror.currentTime = time;
  }
  async function toggle() {
    if (!asset) return;
    try {
      if (isVideo && video) {
        if (playing) { video.pause(); mirror?.pause(); playing = false; }
        else { await video.play(); await mirror?.play(); playing = true; }
      } else playing = !playing;
    } catch { mediaIssue = 'Video tidak dapat diputar. Periksa format media.'; }
  }
  onMount(() => {
    let frame = 0, last = performance.now();
    const tick = (now: number) => {
      if (playing) {
        if (isVideo && video) {
          time = video.currentTime;
          if (time >= duration) seek(0);
          if (mirror && Math.abs(mirror.currentTime - time) > .1) mirror.currentTime = time;
        } else time = (time + (now - last) / 1000) % duration;
      }
      last = now; frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); video?.pause(); mirror?.pause(); };
  });
</script>

  <ScaledPreview baseWidth={360} ratio="9 / 16" fitPanel={true} class="canva-preview-canvas overflow-hidden rounded-2xl shadow-xl border border-neutral-300 dark:border-white/20 bg-black select-none">
    <!-- Keep export coordinates intact inside Classic White's 360px preview shell. -->
    <div style="position:absolute;left:0;top:0;width:1080px;height:1920px;transform:scale(0.3333333333);transform-origin:top left">
    <div style="position:absolute;inset:0;background:{c.mediaBg};overflow:hidden">
      {#if asset}
        {#if c.mediaFit === 'blur-backdrop'}
          {#if isVideo}
            <video bind:this={mirror} src="/api/storage/{asset.storageKey}" muted playsinline loop aria-hidden="true" style="position:absolute;width:100%;height:100%;object-fit:cover;filter:blur({c.blurIntensity}px)"></video>
          {:else}<img src="/api/storage/{asset.storageKey}" alt="" style="position:absolute;width:100%;height:100%;object-fit:cover;filter:blur({c.blurIntensity}px)" />{/if}
        {/if}
        {#if isVideo}
          <video bind:this={video} src="/api/storage/{asset.storageKey}" muted playsinline loop style={mediaStyle}
            on:loadedmetadata={() => { measuredDuration = video.duration; seek(0); }} on:timeupdate={() => time = video.currentTime} on:seeked={() => time = video.currentTime}
            on:play={() => playing = true} on:pause={() => playing = false} on:error={() => mediaIssue = 'Media gagal dimuat.'}></video>
        {:else}<img src="/api/storage/{asset.storageKey}" alt="Media Reels" style={mediaStyle} on:error={() => mediaIssue = 'Media gagal dimuat.'} />{/if}
      {:else}<div style="position:absolute;inset:400px 50px auto;color:white;font:40px Inter;text-align:center">Pilih video atau foto untuk Reels</div>{/if}
    </div>
    <iframe bind:this={iframe} title="Preview Mokultur Reels Card" sandbox="allow-same-origin" srcdoc={html} on:load={loaded} style="position:absolute;inset:0;width:1080px;height:1920px;border:0;pointer-events:none"></iframe>
    {#if showSafeZone}<div aria-hidden="true" style="position:absolute;inset:100px 90px 240px 28px;border:3px dashed #F1FF32;pointer-events:none"></div>{/if}
    </div>
  </ScaledPreview>
  <div class="w-full space-y-2">
    <div class="flex flex-wrap justify-center gap-2 items-center text-xs text-neutral-600 dark:text-slate-300">
    <button type="button" aria-label={playing ? "Pause" : "Putar Video"} class="reels-play-toggle min-h-11 px-4 py-1.5 rounded-full text-xs font-extrabold bg-black text-white hover:bg-neutral-800 dark:bg-white dark:text-black dark:hover:bg-neutral-200 flex items-center gap-1.5 shadow-sm transition-colors disabled:opacity-50" on:click={toggle} disabled={!asset}>
      <Icon name={playing ? 'pause' : 'play'} size={13} class="text-white dark:text-black" />
      <span class="reels-play-label">{playing ? 'Pause' : 'Putar Video'}</span>
    </button>
    <span class="reels-playback-meta text-xs text-neutral-500 dark:text-slate-400 font-mono">{Number(duration).toFixed(1)}s{asset ? ` • ${asset.width}x${asset.height}` : ''}</span>

      <button type="button" class="min-h-11 px-3 rounded-lg border border-neutral-300 dark:border-white/20 hover:bg-neutral-100 dark:hover:bg-white/10 disabled:opacity-50" on:click={() => seek(c.cardStartSeconds)} disabled={!c.cardVisible || !!validationIssue}>Lihat kartu</button>
      <output class="tabular-nums">{time.toFixed(1)} / {Number(duration).toFixed(1)} dtk · {visible ? 'Kartu terlihat' : 'Kartu tersembunyi'}</output>
    </div>
    <label class="block text-xs text-neutral-600 dark:text-slate-300">Posisi playback<input aria-label="Posisi playback" class="w-full min-h-11 accent-black dark:accent-white" type="range" min="0" max={duration} step={1 / 30} value={time} on:input={e => seek(e.currentTarget.valueAsNumber)} /></label>
    {#if issue}<p role="alert" class="text-sm text-red-700 dark:text-red-300">{issue}</p>{/if}
  </div>

<style>
  @media (min-width: 1200px) and (min-height: 680px) {
    .reels-play-toggle { width: 2rem; padding-inline: 0; justify-content: center; }
    .reels-play-label { display: none; }
  }
</style>
