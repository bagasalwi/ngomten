<script lang="ts">
  import { resolveReelAudio, REEL_AUDIO_DEFAULTS, REEL_FADE_MAX, REEL_MUSIC_DEFAULTS, REEL_VOLUME_MAX, reelAudioUntouched, type ReelAudio, type ReelMusic } from "@ngomten/template-engine/src/reel-audio";
  import { badgeVariants } from "$lib/components/ui/badge/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { clockLabel } from "$lib/playback-time";
  import { ui } from "$lib/ui-classes";
  import { uploadContentAsset } from "$lib/upload";
  import { uploadLimitError } from "$lib/upload-limits";
  import { volumeIsFixed } from "$lib/preview-sound";
  import { onMount } from "svelte";
  import Icon from "./Icon.svelte";

  /**
   * Audio (Media tasks of the Reels editor, config.audio): the video's volume, mute and fades, and
   * one music track from an uploaded file. The preview plays it (PlaybackBar) and the render mixes it.
   */
  let { value, contentId, songs, hasVideo, onchange, onasset }: {
    value: unknown;
    contentId: string;
    /** The content's uploaded sound files (role "music"). */
    songs: any[];
    /** The main media is a video (a still has no sound of its own). */
    hasVideo: boolean;
    onchange: (audio: ReelAudio | null) => void;
    /** A sound file uploaded here (for the editor's list). */
    onasset: (asset: any) => void;
  } = $props();

  const audio = $derived(resolveReelAudio(value));
  const music = $derived(audio.music);
  const song = $derived(music ? songs.find((item) => item.id === music.assetId) : null);
  const songSeconds = $derived(Number(song?.duration) || 0);
  /** Untouched settings are not saved at all, so the reel renders as it always did. */
  function set(patch: Partial<ReelAudio>) {
    const next = { ...audio, ...patch };
    onchange(reelAudioUntouched(next) ? null : next);
  }
  const setMusic = (patch: Partial<ReelMusic>) => { if (music) set({ music: { ...music, ...patch } }); };
  const use = (assetId: string) => set({ music: { ...REEL_MUSIC_DEFAULTS, ...(music ?? {}), assetId, start: 0 } });
  const num = (event: Event) => (event.currentTarget as HTMLInputElement).valueAsNumber;
  const bounded = (amount: number, max: number) => (Number.isFinite(amount) ? Math.round(Math.max(0, Math.min(max, amount)) * 10) / 10 : 0);

  let fixedVolume = $state(false);
  onMount(() => { fixedVolume = volumeIsFixed(); });
  let fileInput: HTMLInputElement | undefined = $state();
  let uploading = $state(false), problem = $state("");
  async function upload(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    problem = "";
    uploading = true;
    try {
      const { asset } = await uploadContentAsset(contentId, file, { accept: "audio", failure: "Musik gagal diunggah.", limits: (item) => uploadLimitError([item]) });
      onasset(asset);
      use(asset.id);
    } catch (error) {
      problem = error instanceof Error ? error.message : "Musik gagal diunggah.";
    } finally {
      uploading = false;
    }
  }
</script>

{#snippet slider(label: string, amount: number, max: number, testid: string, write: (next: number) => void, disabled = false)}
  <label class="ins-label">
    <span class="ins-label-row"><span>{label}</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{amount}%</span></span>
    <input type="range" class={ui.range} min="0" {max} step="5" value={amount} {disabled} data-testid={testid} oninput={(event) => write(num(event))} />
  </label>
{/snippet}
{#snippet fades(source: { fadeIn: number; fadeOut: number }, name: string, write: (patch: { fadeIn?: number; fadeOut?: number }) => void, disabled = false)}
  <div class="grid grid-cols-2 gap-2">
    <label class="ins-label">Fade masuk (detik)<input type="number" class={ui.input} min="0" max={REEL_FADE_MAX} step="0.1" value={source.fadeIn} {disabled} aria-label="Fade masuk {name} (detik)" onchange={(event) => write({ fadeIn: bounded(num(event), REEL_FADE_MAX) })} /></label>
    <label class="ins-label">Fade keluar (detik)<input type="number" class={ui.input} min="0" max={REEL_FADE_MAX} step="0.1" value={source.fadeOut} {disabled} aria-label="Fade keluar {name} (detik)" onchange={(event) => write({ fadeOut: bounded(num(event), REEL_FADE_MAX) })} /></label>
  </div>
{/snippet}

{#if hasVideo}
  <section class="ins-section" data-task="audio" aria-labelledby="audio-video-heading">
    <div class="ins-heading"><h3 id="audio-video-heading">Suara video</h3></div>
    <label class="ins-check"><input type="checkbox" checked={audio.muted} data-testid="audio-muted" onchange={(event) => set({ muted: event.currentTarget.checked })} />Bisukan suara video</label>
    {@render slider("Volume video", audio.volume, REEL_VOLUME_MAX, "audio-volume", (volume) => set({ volume }), audio.muted)}
    {@render fades(audio, "video", (patch) => set(patch), audio.muted)}
    {#if audio.volume > 100 && !audio.muted}<p class={ui.hint}>Di atas 100% suara lebih keras di hasil render; preview tetap memutarnya di 100%.</p>{/if}
  </section>
{/if}
<section class="ins-section" data-task="audio" aria-labelledby="audio-music-heading">
  <div class="ins-heading"><h3 id="audio-music-heading">Musik latar</h3>{#if music}<Button variant="ghost" size="sm" onclick={() => set({ music: null })}><Icon name="trash" size={13} />Lepas musik</Button>{/if}</div>
  {#if songs.length}
    <div class="grid gap-1.5" role="group" aria-label="Pilih musik">
      {#each songs as item (item.id)}
        <button type="button" class="choice" aria-pressed={music?.assetId === item.id} onclick={() => { if (music?.assetId !== item.id) use(item.id); }}>
          <Icon name="music" size={16} /><span class="min-w-0 flex-1 truncate text-start">{item.originalFilename || "Musik"}</span>{#if item.duration}<span class="text-muted-foreground text-xs tabular-nums">{clockLabel(item.duration)}</span>{/if}
        </button>
      {/each}
    </div>
  {/if}
  <Button variant="outline" class="justify-self-start" disabled={uploading} onclick={() => fileInput?.click()}><Icon name={uploading ? "loader" : "upload"} size={15} class={uploading ? "is-spinning" : ""} />{uploading ? "Mengunggah…" : "Unggah musik"}</Button>
  <input bind:this={fileInput} type="file" class="sr-only" tabindex="-1" aria-hidden="true" accept="audio/*,.mp3,.m4a,.aac,.wav,.ogg,.flac" onchange={upload} />
  {#if problem}<p role="alert" class="text-destructive text-sm">{problem}</p>{/if}
  {#if music}
    {#if !song}<p role="alert" class="text-destructive text-sm">File musiknya sudah tidak ada di konten ini. Pilih atau unggah lagi.</p>{/if}
    {@render slider("Volume musik", music.volume, REEL_VOLUME_MAX, "music-volume", (volume) => setMusic({ volume }))}
    {#if hasVideo && !audio.muted}
      <label class="ins-check"><input type="checkbox" checked={music.duck} data-testid="music-duck" onchange={(event) => setMusic({ duck: event.currentTarget.checked })} />Kecilkan musik saat video bersuara</label>
    {/if}
    <label class="ins-label">Mulai dari detik lagu ke-<input type="number" class={ui.input} min="0" max={songSeconds ? Math.max(0, Math.floor(songSeconds - 1)) : undefined} step="0.5" value={music.start} data-testid="music-start" onchange={(event) => setMusic({ start: bounded(num(event), songSeconds ? Math.max(0, songSeconds - 1) : 3600) })} /></label>
    <label class="ins-check"><input type="checkbox" checked={music.loop} onchange={(event) => setMusic({ loop: event.currentTarget.checked })} />Ulangi lagu kalau lebih pendek dari video</label>
    {@render fades(music, "musik", (patch) => setMusic(patch))}
  {/if}
  {#if fixedVolume}<p class={ui.hint}>Di iPhone dan iPad, preview memutar semua suara dengan volume perangkat. Volume, fade, dan musik yang mengecil terdengar di hasil render.</p>{/if}
  <p class={ui.hint}>MP3, M4A, WAV, OGG, atau FLAC sampai 40 MB. Musik ikut masuk ke file video, jadi pakai yang boleh kamu pakai. Musik dari Instagram dipilih saat membuat post.</p>
</section>
