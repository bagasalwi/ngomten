<script lang="ts">
  import { createEventDispatcher, onDestroy, onMount } from "svelte";
  import { resolveMusicLyrics, composeMusicCredit, mergeIncomingLyrics, activeLyricLine, type MusicLyricsState } from "@mokusocial/template-engine";
  import type { TimedLine } from "@mokusocial/shared";
  import { musicPlayhead, musicSeek } from "$lib/music-playhead";
  import { musicSelection } from "$lib/card-reels-edit";
  import Icon from "./Icon.svelte";
  /** Output config (Music template). */
  export let value: Record<string, any>;
  export let outputId: string | undefined;
  /** Saves pending editor changes (template switch included) before the server reads the output. */
  export let save: () => Promise<void>;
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

  let requestError = "";
  let busy = false;
  let romajiBusy = false;
  let romajiNote = "";
  $: hasJapanese = lines.some((line) => /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff]/.test(line.text));
  $: missingRomaji = lines.filter((line) => /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff]/.test(line.text) && !line.romanized).length;

  /** Fills romaji for Japanese lines that have none (made on the server without AI). */
  async function fillRomaji() {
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
      let filled = 0;
      // Match by text so edits made while waiting are kept; never overwrite typed romaji.
      const next = lines.map((line) => {
        const at = snapshot.findIndex((old) => old.text === line.text);
        const value = at >= 0 ? romanized[at] : "";
        if (!value || line.romanized) return line;
        filled++;
        return { ...line, romanized: value };
      });
      if (filled) {
        emit({ ...value, lyricsShowRomanized: true, lyrics: { ...lyrics, lines: next, edited: true } });
        romajiNote = `Romaji diisi untuk ${filled} baris. Periksa bacaan yang khas lagu, lalu ubah bila perlu.`;
      } else {
        romajiNote = "Tidak ada baris Jepang yang perlu romaji.";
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
  function set(key: string, next: unknown) { emit({ ...value, [key]: next }); }
  function setLines(next: TimedLine[]) { emit({ ...value, lyrics: { ...lyrics, lines: next, edited: true } }); }
  function updateLine(index: number, patch: Partial<TimedLine>) {
    setLines(lines.map((line, i) => {
      if (i !== index) return line;
      const next = { ...line, ...patch };
      // Hand-typed text no longer matches the word timings.
      if (patch.text !== undefined && patch.text !== line.text) delete next.words;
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
  const fmt = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(1)}`;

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
      if (!res.ok) throw new Error(body.error || body.message || "Pencarian lirik belum bisa dimulai.");
      emit({ ...value, lyrics: body.lyrics });
      startPolling();
    } catch (error) {
      requestError = error instanceof Error ? error.message : "Pencarian lirik belum bisa dimulai.";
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

<section class="ins-section" aria-labelledby="music-song-heading" on:focusin={() => musicSelection.set("card")}>
  <div class="ins-heading">
    <h3 id="music-song-heading">Lagu</h3>
    {#if pending}<span class="status status-blue"><span class="status-dot status-dot-animated"></span>Mencari lirik…</span>
    {:else if lyrics.status === "failed"}<span class="status status-red">Gagal</span>
    {:else if lines.length}<span class="status status-green">{lines.length} baris</span>{/if}
  </div>
  <p class="form-hint">Tampilkan lirik sesuai durasi klip dan cantumkan sumber.</p>
  <label class="ins-label">Judul lagu
    <input type="text" class="form-control" maxlength="200" value={c.songTitle} placeholder="Contoh: 夜に駆ける" on:input={e => set("songTitle", e.currentTarget.value)} />
  </label>
  <div class="row g-2">
    <div class="col-12 col-sm-6"><label class="ins-label">Artis
      <input type="text" class="form-control" maxlength="200" value={c.songArtist} placeholder="Contoh: YOASOBI" on:input={e => set("songArtist", e.currentTarget.value)} />
    </label></div>
    <div class="col-12 col-sm-6"><label class="ins-label">Album (opsional)
      <input type="text" class="form-control" maxlength="200" value={c.songAlbum} on:input={e => set("songAlbum", e.currentTarget.value)} />
    </label></div>
  </div>
  <button type="button" class="btn btn-outline-secondary w-100" disabled={!outputId || busy || pending} on:click={() => request()}>
    <Icon name="search" size={16} />{pending ? "Mencari lirik…" : "Cari lirik"}
  </button>
  <p class="form-hint mb-0">Kosongkan judul agar lagu dikenali otomatis dari sumber. Lirik diambil dari LRCLIB.</p>
  {#if requestError}<p role="alert" class="studio-notice" data-tone="error">{requestError}</p>{/if}
  {#if lyrics.status === "failed" && lyrics.error}<p role="alert" class="studio-notice" data-tone="error">{lyrics.error}</p>{/if}
  {#if !pending && lyrics.alignment === "low_confidence"}
    <p role="status" class="studio-notice music-warning">Sinkron lirik kurang yakin{confidencePct !== null ? ` (${confidencePct}%)` : ""}. Putar preview, lalu geser waktu lirik atau atur posisi klip di lagu.</p>
  {:else if !pending && lyrics.notice}
    <p role="status" class="studio-notice">{lyrics.notice}</p>
  {/if}
</section>

<section class="ins-section" aria-labelledby="music-credit-heading" on:focusin={() => musicSelection.set("card")}>
  <div class="ins-heading"><h3 id="music-credit-heading">Sumber &amp; kredit</h3></div>
  <label class="ins-label">Baris kredit (wajib)
    <input type="text" class="form-control" class:is-invalid={creditMissing} aria-invalid={creditMissing} maxlength="240" value={c.creditLine} placeholder="Contoh: © Sony Music Japan · Lirik: LRCLIB" on:input={e => set("creditLine", e.currentTarget.value)} />
    {#if creditMissing}<span class="invalid-feedback d-block">Isi pemegang hak lagu dan sumber lirik. Video tidak bisa dirender tanpa kredit.</span>{/if}
  </label>
  {#if suggestedCredit && suggestedCredit !== c.creditLine}
    <button type="button" class="btn btn-outline-secondary w-100 justify-content-between text-start ins-suggestion" on:click={() => set("creditLine", suggestedCredit)}>
      <span>Saran: {suggestedCredit}</span><strong>Pakai</strong>
    </button>
  {/if}
  <label class="ins-label">Badge
    <input type="text" class="form-control" maxlength="40" value={c.badge} on:input={e => set("badge", e.currentTarget.value)} />
  </label>
</section>

<section class="ins-section" aria-labelledby="music-sync-heading" on:focusin={() => musicSelection.set("lyrics")}>
  <div class="ins-heading">
    <h3 id="music-sync-heading">Sinkronisasi</h3>
    {#if confidencePct !== null && lyrics.alignment !== "manual"}<span class="badge bg-secondary-lt tabular-nums" title="Keyakinan penyelarasan klip dengan lagu">Yakin {confidencePct}%</span>{/if}
  </div>
  <div class="ins-label">
    <span class="ins-label-row"><span id="music-offset-label">Geser waktu lirik</span><span class="badge bg-secondary-lt tabular-nums">{fmt(c.lyricsOffsetSeconds || 0)} dtk</span></span>
    <div class="seg music-nudge" role="group" aria-labelledby="music-offset-label">
      <button type="button" aria-label="Lirik 0,5 detik lebih awal" on:click={() => nudge(-0.5)}>−0,5</button>
      <button type="button" aria-label="Lirik 0,1 detik lebih awal" on:click={() => nudge(-0.1)}>−0,1</button>
      <button type="button" aria-label="Lirik 0,1 detik lebih lambat" on:click={() => nudge(0.1)}>+0,1</button>
      <button type="button" aria-label="Lirik 0,5 detik lebih lambat" on:click={() => nudge(0.5)}>+0,5</button>
      <button type="button" aria-label="Kembalikan waktu lirik" disabled={!c.lyricsOffsetSeconds} on:click={() => set("lyricsOffsetSeconds", 0)}><Icon name="refresh" size={14} /></button>
    </div>
    <span class="form-hint">Minus: lirik muncul lebih awal. Plus: lebih lambat.</span>
  </div>
  {#if canReslice}
    <div class="ins-label">
      <label for="music-song-offset">Posisi klip di lagu (detik)</label>
      <div class="input-group">
        <input id="music-song-offset" type="number" class="form-control tabular-nums" min="-60" max="3600" step="0.1" value={manualOffset ?? ""} on:input={e => manualOffset = Number.isFinite(e.currentTarget.valueAsNumber) ? e.currentTarget.valueAsNumber : null} />
        <button type="button" class="btn btn-outline-secondary" disabled={busy || pending || manualOffset === null || manualOffset === songOffset} on:click={() => manualOffset !== null && request({ clipOffsetSeconds: manualOffset })}>Terapkan</button>
      </div>
      <span class="form-hint">Detik lagu saat klip dimulai{typeof songOffset === "number" ? ` (sekarang ${songOffset.toFixed(1)})` : ""}. Lirik diambil ulang untuk durasi klip saja.</span>
    </div>
  {/if}
</section>

<section class="ins-section" aria-labelledby="music-show-heading" on:focusin={() => musicSelection.set("lyrics")}>
  <div class="ins-heading"><h3 id="music-show-heading">Tampilan lirik</h3></div>
  <div class="d-flex flex-wrap column-gap-3">
    <label class="ins-check"><input type="checkbox" checked={c.lyricsVisible} on:change={e => set("lyricsVisible", e.currentTarget.checked)} />Tampilkan lirik</label>
    <label class="ins-check"><input type="checkbox" checked={c.lyricsKaraoke} on:change={e => set("lyricsKaraoke", e.currentTarget.checked)} />Karaoke</label>
    <label class="ins-check"><input type="checkbox" checked={c.lyricsShowRomanized} on:change={e => set("lyricsShowRomanized", e.currentTarget.checked)} />Romaji</label>
    <label class="ins-check"><input type="checkbox" checked={c.lyricsShowTranslation} on:change={e => set("lyricsShowTranslation", e.currentTarget.checked)} />Terjemahan</label>
  </div>
  {#if hasJapanese}
    <div class="d-flex flex-wrap align-items-center gap-2 mt-2">
      <button type="button" class="btn btn-outline-secondary" disabled={romajiBusy || !missingRomaji} on:click={fillRomaji}>
        {romajiBusy ? "Membuat romaji…" : missingRomaji ? `Isi romaji otomatis (${missingRomaji} baris)` : "Romaji sudah lengkap"}
      </button>
    </div>
    {#if romajiNote}<p class="form-hint mb-0 mt-1" role="status">{romajiNote}</p>{/if}
  {/if}
  <p class="form-hint mb-0">Ukuran, warna, dan posisi lirik ada di Media &amp; Gaya.</p>
</section>

<section class="ins-section" aria-labelledby="music-lines-heading" on:focusin={() => musicSelection.set("lyrics")}>
  <div class="ins-heading">
    <h3 id="music-lines-heading">Baris lirik</h3>
    <button type="button" class="btn btn-sm btn-outline-secondary" on:click={addLine}><Icon name="plus" size={14} />Tambah baris</button>
  </div>
  {#if !lines.length}
    <p class="form-hint mb-0">{pending ? "Lirik sedang dicari…" : "Belum ada lirik. Tekan Cari lirik atau tambah baris manual."}</p>
  {:else}
    <p class="form-hint">Waktu dihitung dari awal video, sebelum geser waktu.</p>
    <ol class="music-lines">
      {#each lines as line, index (index)}
        <li class="music-line" aria-current={activeLine === line ? "true" : undefined}>
          <div class="music-line__times">
            <label class="visually-hidden" for="music-line-start-{index}">Mulai baris {index + 1}</label>
            <input id="music-line-start-{index}" type="number" class="form-control form-control-sm tabular-nums" min="0" max="3600" step="0.1" value={line.start} on:change={e => Number.isFinite(e.currentTarget.valueAsNumber) && updateLine(index, { start: Math.max(0, e.currentTarget.valueAsNumber), end: Math.max(line.end, e.currentTarget.valueAsNumber + 0.1) })} />
            <span aria-hidden="true">–</span>
            <label class="visually-hidden" for="music-line-end-{index}">Selesai baris {index + 1}</label>
            <input id="music-line-end-{index}" type="number" class="form-control form-control-sm tabular-nums" min="0" max="3600" step="0.1" value={line.end} on:change={e => Number.isFinite(e.currentTarget.valueAsNumber) && updateLine(index, { end: Math.max(line.start + 0.1, e.currentTarget.valueAsNumber) })} />
            <button type="button" class="btn btn-sm btn-ghost-secondary btn-icon" aria-label="Putar dari baris {index + 1}" title="Putar dari sini" on:click={() => musicSeek.set(Math.max(0, line.start + (c.lyricsOffsetSeconds || 0)))}><Icon name="play" size={14} /></button>
            <button type="button" class="btn btn-sm btn-ghost-secondary btn-icon music-line__delete" aria-label="Hapus baris {index + 1}" title="Hapus baris" on:click={() => setLines(lines.filter((_, i) => i !== index))}><Icon name="trash" size={14} /></button>
          </div>
          <label class="visually-hidden" for="music-line-text-{index}">Teks baris {index + 1}</label>
          <input id="music-line-text-{index}" type="text" class="form-control" maxlength="300" value={line.text} on:change={e => updateLine(index, { text: e.currentTarget.value })} />
          {#if c.lyricsShowRomanized || c.lyricsShowTranslation || line.romanized || line.translation}
            <div class="row g-2">
              <div class="col-12 col-sm-6"><input type="text" class="form-control form-control-sm" maxlength="300" aria-label="Romaji baris {index + 1}" placeholder="Romaji" value={line.romanized || ""} on:change={e => updateLine(index, { romanized: e.currentTarget.value.trim() })} /></div>
              <div class="col-12 col-sm-6"><input type="text" class="form-control form-control-sm" maxlength="300" aria-label="Terjemahan baris {index + 1}" placeholder="Terjemahan" value={line.translation || ""} on:change={e => updateLine(index, { translation: e.currentTarget.value.trim() })} /></div>
            </div>
          {/if}
        </li>
      {/each}
    </ol>
  {/if}
</section>

<style>
  .music-warning { border-color: var(--tblr-yellow); background: color-mix(in srgb, var(--tblr-yellow) 10%, var(--tblr-bg-surface)); }
  .music-nudge button { font-variant-numeric: tabular-nums; }
  .music-lines { display: grid; gap: .5rem; margin: 0; padding: 0; list-style: none; }
  .music-line { display: grid; gap: .4rem; padding: .5rem; border: 1px solid var(--tblr-border-color); border-radius: var(--tblr-border-radius-lg, .5rem); background: var(--tblr-bg-surface); }
  .music-line[aria-current="true"] { border-color: var(--tblr-body-color); box-shadow: inset 3px 0 0 var(--tblr-body-color); }
  .music-line__times { display: flex; align-items: center; gap: .35rem; }
  .music-line__times input { width: 5.5rem; }
  .music-line__times button:first-of-type { margin-left: auto; }
  .music-line__delete:hover, .music-line__delete:focus-visible { color: var(--tblr-danger); }
  @media (max-width: 767.98px) {
    .music-line__times input { width: 5rem; }
    .music-line__times .btn-icon { min-width: 2.75rem; min-height: 2.75rem; }
    .music-nudge button { min-height: 2.75rem; }
  }
</style>
