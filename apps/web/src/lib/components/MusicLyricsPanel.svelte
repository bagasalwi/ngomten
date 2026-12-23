<script lang="ts">
  import TitleField from "./editor/TitleField.svelte";
  import TimeField from "./editor/TimeField.svelte";
  import { numberText } from "$lib/number-text";
  import { secondsLabel } from "$lib/playback-time";
  import { confirmAction } from "$lib/confirm.svelte";
  import StatusBadge from "$lib/components/StatusBadge.svelte";
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { badgeVariants } from "$lib/components/ui/badge/index.js";
  import { ui } from "$lib/ui-classes";
  import { createEventDispatcher, onDestroy, onMount } from "svelte";
  import { resolveMusicLyrics, composeMusicCredit, mergeIncomingLyrics, activeLyricLine, type MusicLyricsState } from "@ngomten/template-engine";
  import type { TimedLine } from "@ngomten/shared";
  import { musicPlayhead, musicSeek } from "$lib/music-playhead";
  import { musicSelection } from "$lib/card-reels-edit";
  import Icon from "./Icon.svelte";
  /** Output config (Music template). */
  export let value: Record<string, any>;
  export let outputId: string | undefined;
  /** Saves pending editor changes (template switch included) before the server reads the output. */
  export let save: () => Promise<void>;
  /**
   * The music layouts (MusicLayoutPanel) reuse this panel: their own preview selection, their own
   * label for the card title (hidden when the design has none), no badge, and their texts in the
   * "extra" slot after the song.
   */
  export let focusPart: (part: "card" | "lyrics") => void = (part) => musicSelection.set(part);
  export let cardTitleLabel = "Judul di kartu (opsional)";
  /** The design has a look for bold words in it (Vinyl, Arti lirik). */
  export let cardTitleBold = false;
  export let cardTitleHint = "Teks besar di kartu lagu, misalnya judul berita. Kosongkan untuk memakai judul lagu.";
  export let showCardTitle = true;
  export let showBadge = true;
  const dispatch = createEventDispatcher();

  $: c = resolveMusicLyrics(value);
  $: lyrics = (c.lyrics || { status: "ready", lines: [] }) as MusicLyricsState;
  $: lines = (lyrics.lines || []) as TimedLine[];
  $: pending = lyrics.status === "pending";
  $: waiting = !pending && (lyrics.alignment === "pending_transcript" || lyrics.alignment === "unsynced");
  $: creditMissing = !String(c.creditLine || "").trim();
  $: suggestedCredit = composeMusicCredit(lyrics.song);
  $: shiftedTime = $musicPlayhead - (c.lyricsOffsetSeconds || 0);
  $: activeLine = activeLyricLine(lines, shiftedTime);
  $: confidencePct = typeof lyrics.confidence === "number" ? Math.round(lyrics.confidence * 100) : null;
  $: songOffset = lyrics.song?.clipOffsetSeconds;
  $: canReslice = lyrics.song?.lyricsSource === "LRCLIB" && lyrics.alignment !== "transcript_only";
  // Timing the editor should check by ear: an unsure alignment, or lyrics heard by the transcriber.
  $: checkTiming = !pending && (lyrics.alignment === "low_confidence" || lyrics.alignment === "transcript_only");

  let requestError = "";
  let busy = false;
  let romajiBusy = false;
  let romajiNote = "";
  $: hasJapanese = lines.some((line) => /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff]/.test(line.text));
  $: missingRomaji = lines.filter((line) => /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff]/.test(line.text) && !line.romanized).length;
  // Romaji made before karaoke romaji has no word parts yet; the romanizer adds them when the romaji is its own.
  $: missingParts = lines.filter((line) => /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff]/.test(line.text) && line.romanized && !line.romanizedParts?.length).length;
  $: karaokeRomaji = c.lyricsKaraokeRomanized === true;

  /**
   * Fills romaji for Japanese lines that have none (made on the server without AI), with the word
   * parts karaoke romaji uses. Lines whose romaji is exactly the romanizer's get the parts too;
   * romaji typed by hand is never replaced. `extra` is saved with the result (a toggle).
   */
  async function fillRomaji(extra: Record<string, any> = {}, fill = true) {
    if (!outputId || romajiBusy || !lines.length) return;
    romajiBusy = true;
    romajiNote = "";
    try {
      const snapshot = lines;
      const res = await fetch(`/api/outputs/${outputId}/lyrics/romaji`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lines: snapshot.map((line) => line.text) }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Romaji belum bisa dibuat.");
      const romanized: string[] = Array.isArray(body.romanized) ? body.romanized : [];
      const parts: TimedLine["romanizedParts"][] = Array.isArray(body.parts) ? body.parts : [];
      let filled = 0, attached = 0;
      // Match by text so edits made while waiting are kept; never overwrite typed romaji.
      const next = lines.map((line) => {
        const at = snapshot.findIndex((old) => old.text === line.text);
        const value = at >= 0 ? romanized[at] : "";
        const made = at >= 0 && parts[at]?.length ? { romanizedParts: parts[at] } : {};
        if (!value) return line;
        if (!line.romanized) { if (!fill) return line; filled++; return { ...line, romanized: value, ...made }; }
        if (line.romanized === value && !line.romanizedParts?.length && made.romanizedParts) { attached++; return { ...line, ...made }; }
        return line;
      });
      if (filled || attached) {
        emit({ ...value, lyricsShowRomanized: true, ...extra, lyrics: { ...lyrics, lines: next, edited: true } });
        romajiNote = filled ? `Romaji diisi untuk ${filled} baris. Periksa bacaan yang khas lagu, lalu ubah bila perlu.` : `Karaoke romaji siap untuk ${attached} baris.`;
      } else {
        if (Object.keys(extra).length) emit({ ...value, ...extra });
        romajiNote = extra.lyricsKaraokeRomanized || karaokeRomaji ? "Romaji yang diketik sendiri menyala per kata, dibagi rata sepanjang baris." : "Tidak ada baris Jepang yang perlu romaji.";
      }
    } catch (error) {
      romajiNote = error instanceof Error ? error.message : "Romaji belum bisa dibuat.";
    } finally {
      romajiBusy = false;
    }
  }
  let manualOffset: number | null = null;
  $: if (manualOffset === null && typeof songOffset === "number") manualOffset = songOffset;

  function emit(next: Record<string, any>) { dispatch("change", next); }
  /** Karaoke romaji on: romaji made before it first gets its word parts, so it fills word by word. */
  function toggleKaraokeRomaji(on: boolean) {
    if (on && missingParts && outputId) void fillRomaji({ lyricsKaraokeRomanized: true }, false);
    else set("lyricsKaraokeRomanized", on);
  }
  /** Brings the sync controls into view (low-confidence or transcript-only timing). */
  function showSync() {
    const heading = document.getElementById("music-sync-heading");
    heading?.scrollIntoView({ behavior: "smooth", block: "start" });
    heading?.focus({ preventScroll: true });
  }
  function set(key: string, next: unknown) { emit({ ...value, [key]: next }); }
  function setLines(next: TimedLine[]) { emit({ ...value, lyrics: { ...lyrics, lines: next, edited: true } }); }
  function updateLine(index: number, patch: Partial<TimedLine>) {
    setLines(lines.map((line, i) => {
      if (i !== index) return line;
      const next = { ...line, ...patch };
      // Hand-typed text no longer matches the word timings or the romaji parts; typed romaji its parts.
      if (patch.text !== undefined && patch.text !== line.text) { delete next.words; delete next.romanizedParts; }
      if (patch.romanized !== undefined && patch.romanized !== line.romanized) delete next.romanizedParts;
      for (const key of ["romanized", "translation"] as const) if (next[key] === "") delete next[key];
      return next;
    }));
  }
  function addLine() {
    const start = Math.max(0, Math.round(shiftedTime * 10) / 10);
    const next = [...lines, { start, end: start + 3, text: "Baris baru" }].sort((a, b) => a.start - b.start);
    setLines(next);
  }
  const round1 = (v: number) => Math.round(v * 10) / 10;
  function nudge(delta: number) { set("lyricsOffsetSeconds", Math.max(-60, Math.min(60, round1((c.lyricsOffsetSeconds || 0) + delta)))); }

  /** The Generate lirik button: lines already here (typed or corrected by hand) are replaced, so it asks first. */
  async function generate() {
    if (lines.length && !(await confirmAction({ title: "Buat ulang lirik?", description: `${lines.length} baris lirik yang ada sekarang diganti, termasuk teks dan waktu yang sudah Anda perbaiki.`, confirmLabel: "Buat ulang" }))) return;
    await request();
  }
  async function request(extra: { clipOffsetSeconds?: number } = {}) {
    if (!outputId || busy) return;
    busy = true;
    requestError = "";
    try {
      await save();
      const res = await fetch(`/api/outputs/${outputId}/lyrics`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: c.songTitle || undefined, artist: c.songArtist || undefined, ...extra }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || body.message || "Lirik belum bisa dibuat.");
      emit({ ...value, lyrics: body.lyrics });
      startPolling();
    } catch (error) {
      requestError = error instanceof Error ? error.message : "Lirik belum bisa dibuat.";
    } finally {
      busy = false;
    }
  }

  // Poll while the job runs (and slowly while it waits for the clip transcript).
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pollStarted = 0;
  function startPolling() {
    if (timer) return;
    pollStarted = Date.now();
    schedule();
  }
  function schedule() {
    timer = setTimeout(poll, pending ? 3000 : 10000);
  }
  async function poll() {
    timer = null;
    if (!outputId || (!pending && !waiting) || Date.now() - pollStarted > 12 * 60_000) return;
    try {
      const res = await fetch(`/api/outputs/${outputId}/lyrics`);
      if (res.ok) {
        const body = await res.json();
        const server = { lyrics: body.lyrics };
        const merged = body.lyrics ? mergeIncomingLyrics(server, value) : value;
        if (merged !== value) emit(merged);
      }
    } catch { /* keep polling; a later attempt may succeed */ }
    schedule();
  }
  $: if ((pending || waiting) && outputId && !timer) startPolling();

  onMount(() => {
    // First use of the template on this output: find the song and lyrics automatically.
    if (outputId && !lyrics.requestId && !lines.length && lyrics.status !== "failed") void request();
  });
  onDestroy(() => { if (timer) clearTimeout(timer); });
</script>

<section class="ins-section" data-task="judul" aria-labelledby="music-song-heading" on:focusin={() => focusPart("card")}>
  <div class="ins-heading">
    <h3 id="music-song-heading">Lagu</h3>
    {#if pending}<StatusBadge tone="info" label="Membuat lirik…" />
    {:else if lyrics.status === "failed"}<StatusBadge tone="danger" label="Gagal" />
    {:else if lines.length}<StatusBadge tone="success" label={`${lines.length} baris`} />{/if}
  </div>
  <p class="text-muted-foreground text-xs">Tampilkan lirik sesuai durasi klip dan cantumkan sumber.</p>
  <div class="ins-label">
    <label for="music-song-title">Judul lagu</label>
    <input id="music-song-title" type="text" class="{ui.input}" maxlength="200" value={c.songTitle} placeholder="Contoh: 夜に駆ける" aria-describedby="music-song-title-hint" on:input={e => set("songTitle", e.currentTarget.value)} />
    <span class="text-muted-foreground text-xs" id="music-song-title-hint">Dipakai saat lirik dibuat. Isi judul resmi lagu saja, bukan judul berita.</span>
  </div>
  <div class="grid grid-cols-12 gap-x-2 gap-y-2">
    <div class="col-span-12 sm:col-span-6"><label class="ins-label">Artis
      <input type="text" class="{ui.input}" maxlength="200" value={c.songArtist} placeholder="Contoh: YOASOBI" on:input={e => set("songArtist", e.currentTarget.value)} />
    </label></div>
    <div class="col-span-12 sm:col-span-6"><label class="ins-label">Album (opsional)
      <input type="text" class="{ui.input}" maxlength="200" value={c.songAlbum} on:input={e => set("songAlbum", e.currentTarget.value)} />
    </label></div>
  </div>
  {#if showCardTitle}
    {#if cardTitleBold}
      <TitleField id="music-card-title" label={cardTitleLabel} rows={1} task="" maxLength={200} value={c.cardTitle || ""} onChange={(next) => set("cardTitle", next)} placeholder={c.songTitle || "Sama dengan judul lagu"} emphasis="huruf sorotan" hint={cardTitleHint} />
    {:else}
      <div class="ins-label">
        <label for="music-card-title">{cardTitleLabel}</label>
        <input id="music-card-title" type="text" class="{ui.input}" maxlength="200" value={c.cardTitle || ""} placeholder={c.songTitle || "Sama dengan judul lagu"} aria-describedby="music-card-title-hint" on:input={e => set("cardTitle", e.currentTarget.value)} />
        <span class="text-muted-foreground text-xs" id="music-card-title-hint">{cardTitleHint}</span>
      </div>
    {/if}
  {/if}
  <button type="button" class={buttonVariants({ variant: "outline", class: "w-full" })} disabled={!outputId || busy || pending} on:click={generate}>
    <Icon name="sparkles" size={16} />{pending ? "Membuat lirik…" : "Buat lirik"}
  </button>
  <p class="text-muted-foreground text-xs mb-0">Kosongkan judul lagu agar lagu dikenali otomatis dari sumber. Lirik diambil dari LRCLIB; bila tidak ada, dari transkripsi otomatis.</p>
  {#if requestError}<p role="alert" class="studio-notice" data-tone="error">{requestError}</p>{/if}
  {#if lyrics.status === "failed" && lyrics.error}<p role="alert" class="studio-notice" data-tone="error">{lyrics.error}</p>{/if}
  {#if !pending && lyrics.alignment === "low_confidence"}
    <div role="status" class="studio-notice music-warning">
      <span>Sinkron lirik kurang yakin{confidencePct !== null ? ` (${confidencePct}%)` : ""}. Putar pratinjau, lalu geser waktu lirik atau atur posisi klip di lagu.</span>
      <button type="button" class="{buttonVariants({ variant: "outline", size: "sm" })}" on:click={showSync}>Periksa waktu</button>
    </div>
  {:else if !pending && lyrics.alignment === "transcript_only"}
    <div role="status" class="studio-notice music-warning">
      <span>Lirik resmi tidak ditemukan, jadi lirik diambil dari transkripsi otomatis{confidencePct !== null ? ` (yakin ${confidencePct}%)` : ""}. Teks dan waktunya bisa meleset: putar pratinjau, periksa tiap baris, lalu geser waktu lirik. Atau isi judul resmi lagu dan artis, lalu Buat lirik lagi.</span>
      <button type="button" class="{buttonVariants({ variant: "outline", size: "sm" })}" on:click={showSync}>Periksa waktu</button>
    </div>
  {:else if !pending && lyrics.notice}
    <p role="status" class="studio-notice">{lyrics.notice}</p>
  {/if}
</section>

<slot name="extra" />

<section class="ins-section" data-task="sumber" aria-labelledby="music-credit-heading" on:focusin={() => focusPart("card")}>
  <div class="ins-heading"><h3 id="music-credit-heading">Sumber &amp; kredit</h3></div>
  <label class="ins-label">Sumber / kredit (wajib)
    <input type="text" class="{ui.input}" aria-invalid={creditMissing} maxlength="240" value={c.creditLine} placeholder="Contoh: © Sony Music Japan · Lirik: LRCLIB" on:input={e => set("creditLine", e.currentTarget.value)} />
    {#if creditMissing}<span class="text-destructive block text-xs mt-1">Isi pemegang hak lagu dan sumber lirik. Video tidak bisa dirender tanpa kredit.</span>{/if}
  </label>
  {#if suggestedCredit && suggestedCredit !== c.creditLine}
    <button type="button" class={buttonVariants({ variant: "outline", class: "h-auto min-h-11 w-full justify-between py-2 text-start whitespace-normal ins-suggestion" })} on:click={() => set("creditLine", suggestedCredit)}>
      <span>Saran: {suggestedCredit}</span><strong>Pakai</strong>
    </button>
  {/if}
  {#if showBadge}
    <label class="ins-label">Kategori
      <input type="text" class="{ui.input}" maxlength="40" value={c.badge} on:input={e => set("badge", e.currentTarget.value)} />
    </label>
  {/if}
</section>

<section class="ins-section" data-task="lirik" aria-labelledby="music-sync-heading" on:focusin={() => focusPart("lyrics")}>
  <div class="ins-heading">
    <h3 id="music-sync-heading" tabindex="-1">Sinkronisasi</h3>
    {#if checkTiming}<span class={badgeVariants({ variant: "outline", class: "text-amber-700 dark:text-amber-400 border-amber-500/40 tabular-nums" })} title="Keyakinan penyelarasan klip dengan lagu">Periksa waktu{confidencePct !== null ? ` · ${confidencePct}%` : ""}</span>
    {:else if confidencePct !== null && lyrics.alignment !== "manual"}<span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })} title="Keyakinan penyelarasan klip dengan lagu">Yakin {confidencePct}%</span>{/if}
  </div>
  <div class="ins-label">
    <span class="ins-label-row"><span id="music-offset-label">Geser waktu lirik</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{secondsLabel(c.lyricsOffsetSeconds || 0, true)}</span></span>
    <div class="seg music-nudge" role="group" aria-labelledby="music-offset-label">
      <button type="button" aria-label="Lirik 0,5 detik lebih awal" on:click={() => nudge(-0.5)}>−0,5</button>
      <button type="button" aria-label="Lirik 0,1 detik lebih awal" on:click={() => nudge(-0.1)}>−0,1</button>
      <button type="button" aria-label="Lirik 0,1 detik lebih lambat" on:click={() => nudge(0.1)}>+0,1</button>
      <button type="button" aria-label="Lirik 0,5 detik lebih lambat" on:click={() => nudge(0.5)}>+0,5</button>
      <button type="button" aria-label="Kembalikan waktu lirik" disabled={!c.lyricsOffsetSeconds} on:click={() => set("lyricsOffsetSeconds", 0)}><Icon name="refresh" size={14} /></button>
    </div>
    <span class="text-muted-foreground text-xs">Minus: lirik muncul lebih awal. Plus: lebih lambat.</span>
  </div>
  {#if canReslice}
    <div class="ins-label">
      <label for="music-song-offset">Posisi klip di lagu (detik)</label>
      <div class="flex gap-2">
        <input id="music-song-offset" type="number" class="{ui.input} tabular-nums" min="-60" max="3600" step="0.1" value={manualOffset ?? ""} on:input={e => manualOffset = Number.isFinite(e.currentTarget.valueAsNumber) ? e.currentTarget.valueAsNumber : null} />
        <button type="button" class="{buttonVariants({ variant: "outline" })}" disabled={busy || pending || manualOffset === null || manualOffset === songOffset} on:click={() => manualOffset !== null && request({ clipOffsetSeconds: manualOffset })}>Terapkan</button>
      </div>
      <span class="text-muted-foreground text-xs">Detik lagu saat klip dimulai{typeof songOffset === "number" ? ` (sekarang ${numberText(songOffset, 1)})` : ""}. Lirik diambil ulang untuk durasi klip saja.</span>
    </div>
  {/if}
</section>

<section class="ins-section" data-task="lirik" aria-labelledby="music-show-heading" on:focusin={() => focusPart("lyrics")}>
  <div class="ins-heading"><h3 id="music-show-heading">Tampilan lirik</h3></div>
  <div class="flex flex-wrap gap-x-4">
    <label class="ins-check"><input type="checkbox" checked={c.lyricsVisible} on:change={e => set("lyricsVisible", e.currentTarget.checked)} />Tampilkan lirik</label>
    <label class="ins-check"><input type="checkbox" checked={c.lyricsKaraoke} on:change={e => set("lyricsKaraoke", e.currentTarget.checked)} />Karaoke</label>
    <label class="ins-check"><input type="checkbox" checked={c.lyricsShowRomanized} on:change={e => set("lyricsShowRomanized", e.currentTarget.checked)} />Romaji</label>
    <label class="ins-check"><input type="checkbox" checked={c.lyricsShowTranslation} on:change={e => set("lyricsShowTranslation", e.currentTarget.checked)} />Terjemahan</label>
    <label class="ins-check" title={c.lyricsKaraoke && c.lyricsShowRomanized ? "Romaji ikut menyala bersama lirik" : "Nyalakan Karaoke dan Romaji dulu"}><input type="checkbox" checked={karaokeRomaji} disabled={!c.lyricsKaraoke || !c.lyricsShowRomanized || romajiBusy} on:change={e => toggleKaraokeRomaji(e.currentTarget.checked)} />Karaoke romaji</label>
  </div>
  {#if karaokeRomaji && c.lyricsKaraoke && c.lyricsShowRomanized}<p class="text-muted-foreground text-xs mb-0">Romaji menyala per kata bersama liriknya; terjemahan tetap diam.</p>{/if}
  {#if hasJapanese}
    <div class="flex flex-wrap items-center gap-2 mt-2">
      <button type="button" class="{buttonVariants({ variant: "outline" })}" disabled={romajiBusy || (!missingRomaji && !(karaokeRomaji && missingParts))} on:click={() => fillRomaji()}>
        {romajiBusy ? "Membuat romaji…" : missingRomaji ? `Isi romaji otomatis (${missingRomaji} baris)` : karaokeRomaji && missingParts ? `Siapkan karaoke romaji (${missingParts} baris)` : "Romaji sudah lengkap"}
      </button>
    </div>
    {#if romajiNote}<p class="text-muted-foreground text-xs mb-0 mt-1" role="status">{romajiNote}</p>{/if}
  {/if}
  <p class="text-muted-foreground text-xs mb-0">Ukuran, warna, dan posisi lirik ada di Media &amp; Gaya.</p>
</section>

<section class="ins-section" data-task="lirik" aria-labelledby="music-lines-heading" on:focusin={() => focusPart("lyrics")}>
  <div class="ins-heading">
    <h3 id="music-lines-heading">Baris lirik</h3>
    <button type="button" class="{buttonVariants({ variant: "outline", size: "sm" })}" on:click={addLine}><Icon name="plus" size={14} />Tambah baris</button>
  </div>
  {#if !lines.length}
    <p class="text-muted-foreground text-xs mb-0">{pending ? "Lirik sedang dibuat…" : "Belum ada lirik. Tekan Buat lirik atau tambah baris manual."}</p>
  {:else}
    <p class="text-muted-foreground text-xs">Waktu dihitung dari awal video, sebelum geser waktu.</p>
    <ol class="music-lines">
      {#each lines as line, index (index)}
        <li class="music-line" aria-current={activeLine === line ? "true" : undefined}>
          <div class="music-line__times">
            <TimeField small name="Mulai baris {index + 1}" value={line.start} max={3600} onchange={(start) => updateLine(index, { start, end: Math.max(line.end, start + 0.1) })} />
            <span aria-hidden="true">–</span>
            <TimeField small name="Selesai baris {index + 1}" value={line.end} min={line.start + 0.1} max={3600} onchange={(end) => updateLine(index, { end })} />
            <button type="button" class="{buttonVariants({ variant: "ghost", size: "icon-sm" })}" aria-label="Putar dari baris {index + 1}" title="Putar dari sini" on:click={() => musicSeek.set(Math.max(0, line.start + (c.lyricsOffsetSeconds || 0)))}><Icon name="play" size={14} /></button>
            <button type="button" class={buttonVariants({ variant: "ghost", size: "icon-sm", class: "music-line__delete" })} aria-label="Hapus baris {index + 1}" title="Hapus baris" on:click={() => setLines(lines.filter((_, i) => i !== index))}><Icon name="trash" size={14} /></button>
          </div>
          <label class="sr-only" for="music-line-text-{index}">Teks baris {index + 1}</label>
          <input id="music-line-text-{index}" type="text" class="{ui.input}" maxlength="300" value={line.text} on:change={e => updateLine(index, { text: e.currentTarget.value })} />
          {#if c.lyricsShowRomanized || c.lyricsShowTranslation || line.romanized || line.translation}
            <div class="grid grid-cols-12 gap-x-2 gap-y-2">
              <div class="col-span-12 sm:col-span-6"><input type="text" class="{ui.inputSm}" maxlength="300" aria-label="Romaji baris {index + 1}" placeholder="Romaji" value={line.romanized || ""} on:change={e => updateLine(index, { romanized: e.currentTarget.value.trim() })} /></div>
              <div class="col-span-12 sm:col-span-6"><input type="text" class="{ui.inputSm}" maxlength="300" aria-label="Terjemahan baris {index + 1}" placeholder="Terjemahan" value={line.translation || ""} on:change={e => updateLine(index, { translation: e.currentTarget.value.trim() })} /></div>
            </div>
          {/if}
        </li>
      {/each}
    </ol>
  {/if}
</section>

<style>
  .music-warning { flex-wrap: wrap; border-color: light-dark(#b45309, #fbbf24); background: color-mix(in srgb, light-dark(#b45309, #fbbf24) 10%, var(--card)); }
  .music-warning span { flex: 1 1 14rem; }
  .music-warning button { flex: 0 0 auto; min-height: 2.75rem; }
  .music-nudge button { font-variant-numeric: tabular-nums; }
  .music-lines { display: grid; gap: .5rem; margin: 0; padding: 0; list-style: none; }
  .music-line { display: grid; gap: .4rem; padding: .5rem; border: 1px solid var(--border); border-radius: calc(var(--radius) * 1.4); background: var(--card); }
  .music-line[aria-current="true"] { border-color: var(--foreground); box-shadow: inset 3px 0 0 var(--foreground); }
  .music-line__times { display: flex; align-items: center; gap: .35rem; }
  .music-line__times :global(input) { width: 5.5rem; }
  .music-line__times button:first-of-type { margin-left: auto; }
  .music-line__delete:hover, .music-line__delete:focus-visible { color: var(--destructive); }
  @media (max-width: 767.98px) {
    .music-line__times :global(input) { width: 5rem; }
    .music-line__times button { min-width: 2.75rem; min-height: 2.75rem; }
  }
</style>
