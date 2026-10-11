<script lang="ts">
  import { createEventDispatcher, onDestroy } from "svelte";
  import type { TimedLine } from "@mokusocial/shared";
  import Icon from "$lib/components/Icon.svelte";
  import HexColorControl from "./HexColorControl.svelte";
  import { editLineText, roundTime, subtitleBlock, subtitleStyle, type SubtitleBlock } from "$lib/subtitles";

  /** Raw `config.subtitles` of the output (may be undefined). */
  export let value: any;
  export let contentId: string;
  /** Source video the subtitles belong to (the output's media asset). */
  export let assetId: string | null = null;
  export let isVideo = true;
  /** Resolved lines (edited copy, else the ready transcript); bind it to drive the preview overlay. */
  export let lines: TimedLine[] = [];

  const dispatch = createEventDispatcher<{ change: SubtitleBlock; focusline: TimedLine | null }>();
  const LANGUAGES = [
    { value: "", label: "Bahasa: otomatis" },
    { value: "id", label: "Indonesia" },
    { value: "en", label: "Inggris" },
    { value: "ja", label: "Jepang" },
    { value: "ko", label: "Korea" },
    { value: "zh", label: "Mandarin" },
  ];
  const POSITIONS = [
    { value: "top", label: "Atas" },
    { value: "middle", label: "Tengah" },
    { value: "bottom", label: "Bawah" },
  ] as const;

  type TranscriptState = { status: string; lines: TimedLine[]; language: string | null; model: string | null; provider: string | null; error: string | null; details?: any } | null;
  let transcript: TranscriptState = null;
  let language = "";
  let requesting = false;
  let requestError = "";
  /** Set when the editor asked for a new transcript; its result replaces the edited lines. */
  let awaitingResult = false;
  let pollTimer: ReturnType<typeof setTimeout> | undefined;
  let loadedFor = "";

  $: block = subtitleBlock(value);
  $: style = subtitleStyle(block);
  $: lines = block.lines?.length ? block.lines : (transcript?.status === "ready" ? transcript.lines : []);
  $: hasWords = lines.some(line => line.words?.length);
  $: pending = transcript?.status === "pending";
  $: if (assetId && isVideo && `${contentId}:${assetId}` !== loadedFor) {
    loadedFor = `${contentId}:${assetId}`;
    transcript = null;
    loadTranscript();
  }

  function emit(next: Partial<SubtitleBlock>) {
    dispatch("change", { ...block, ...next });
  }
  function setStyle(key: string, next: unknown) {
    emit({ style: { ...block.style, [key]: next } });
  }

  async function loadTranscript() {
    clearTimeout(pollTimer);
    if (!assetId) return;
    try {
      const res = await fetch(`/api/content/${contentId}/transcripts?kind=speech&assetId=${encodeURIComponent(assetId)}`);
      if (!res.ok) return;
      const json = await res.json();
      transcript = json.transcripts?.[0] ?? null;
      if (transcript?.status === "pending") pollTimer = setTimeout(loadTranscript, 4000);
      else if (awaitingResult && transcript) {
        awaitingResult = false;
        // A video with only music or silence comes back ready but empty: keep subtitles off.
        if (transcript.status === "ready" && transcript.lines?.length) emit({ enabled: true, lines: transcript.lines, offsetSeconds: 0 });
      }
    } catch {
      pollTimer = setTimeout(loadTranscript, 8000);
    }
  }

  async function generate() {
    requesting = true;
    requestError = "";
    try {
      const res = await fetch(`/api/content/${contentId}/transcripts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assetId, language: language || undefined, force: transcript?.status === "ready" || transcript?.status === "failed" }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok && res.status !== 202) throw new Error(json.message || json.error || "Gagal memulai transkripsi.");
      transcript = json.transcript ?? transcript;
      awaitingResult = true;
      if (transcript?.status === "ready") {
        awaitingResult = false;
        emit({ enabled: true, lines: transcript.lines, offsetSeconds: 0 });
      } else pollTimer = setTimeout(loadTranscript, 3000);
    } catch (error) {
      requestError = error instanceof Error ? error.message : "Gagal memulai transkripsi.";
    } finally {
      requesting = false;
    }
  }

  function updateLine(index: number, patch: Partial<TimedLine>) {
    const next = lines.map((line, i) => (i === index ? { ...line, ...patch } : line));
    emit({ lines: next });
  }
  function setText(index: number, text: string) {
    emit({ lines: lines.map((line, i) => (i === index ? editLineText(line, text) : line)) });
  }
  function setTime(index: number, key: "start" | "end", raw: number) {
    if (!Number.isFinite(raw)) return;
    updateLine(index, { [key]: roundTime(raw) });
  }
  function removeLine(index: number) {
    emit({ lines: lines.filter((_, i) => i !== index) });
    dispatch("focusline", null);
  }
  function addLine() {
    const last = lines[lines.length - 1];
    const start = last ? roundTime(last.end) : 0;
    emit({ lines: [...lines, { start, end: roundTime(start + 2), text: "Teks subtitle" }] });
  }
  function nudge(delta: number) {
    emit({ offsetSeconds: Math.round((block.offsetSeconds + delta) * 10) / 10 });
  }

  onDestroy(() => clearTimeout(pollTimer));
</script>

<section class="ins-section subtitle-controls" aria-labelledby="subtitle-heading">
  <div class="ins-heading">
    <h3 id="subtitle-heading">Subtitle</h3>
    {#if pending}
      <span class="status status-blue"><span class="status-dot status-dot-animated"></span>Mentranskripsi</span>
    {:else if transcript?.status === "failed"}
      <span class="status status-red"><span class="status-dot"></span>Gagal</span>
    {:else if lines.length}
      <span class="badge bg-secondary-lt tabular-nums">{lines.length} baris</span>
    {/if}
  </div>

  {#if !isVideo || !assetId}
    <p class="form-hint mb-0">Pilih video sebagai media sumber untuk membuat subtitle dari ucapannya.</p>
  {:else}
    <label class="form-check mb-0">
      <input type="checkbox" class="form-check-input" checked={block.enabled} disabled={!lines.length} on:change={e => emit({ enabled: e.currentTarget.checked })} />
      <span class="form-check-label">Tampilkan subtitle di video</span>
    </label>

    <div class="subtitle-generate">
      <select class="form-select" bind:value={language} aria-label="Bahasa ucapan" disabled={pending || requesting}>
        {#each LANGUAGES as option}<option value={option.value}>{option.label}</option>{/each}
      </select>
      <button type="button" class="btn btn-outline-secondary" on:click={generate} disabled={pending || requesting}>
        {#if pending || requesting}<span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Memproses…{:else}<Icon name={lines.length ? "refresh" : "sparkles"} size={14} class="me-1" />{lines.length ? "Transkrip ulang" : "Buat subtitle otomatis"}{/if}
      </button>
    </div>
    {#if pending}
      <p class="form-hint mb-0" role="status">Audio sedang ditranskripsi di server. Biasanya selesai dalam 1–2 menit per menit video; halaman ini diperbarui otomatis.</p>
    {:else if requestError || transcript?.status === "failed"}
      <p class="form-hint text-danger mb-0" role="alert">{requestError || transcript?.error || "Transkripsi gagal."}</p>
    {:else if transcript?.status === "ready" && !transcript.lines?.length}
      <p class="form-hint mb-0" role="status">Tidak ada ucapan yang terdeteksi di video ini (hanya musik atau suara latar), jadi subtitle tidak dibuat.</p>
    {:else if transcript?.status === "ready"}
      <p class="form-hint mb-0">Transkrip {transcript.language ? transcript.language.toUpperCase() : ""} · {transcript.provider === "whisper-local" ? "whisper.cpp" : "API"} {transcript.model || ""}. Periksa ejaan sebelum render.</p>
    {/if}

    {#if lines.length}
      <div class="ins-label">
        <span class="ins-label-row"><span>Geser semua waktu</span><span class="badge bg-secondary-lt tabular-nums">{block.offsetSeconds > 0 ? "+" : ""}{block.offsetSeconds.toFixed(1)} dtk</span></span>
        <div class="seg" role="group" aria-label="Geser waktu subtitle">
          <button type="button" on:click={() => nudge(-0.5)}>−0,5 dtk</button>
          <button type="button" aria-pressed={block.offsetSeconds === 0} on:click={() => emit({ offsetSeconds: 0 })}>Reset</button>
          <button type="button" on:click={() => nudge(0.5)}>+0,5 dtk</button>
        </div>
      </div>

      <ol class="subtitle-lines" aria-label="Baris subtitle">
        {#each lines as line, index (index)}
          <li class="subtitle-line" on:focusin={() => dispatch("focusline", line)}>
            <div class="subtitle-line__times">
              <label><span class="visually-hidden">Mulai baris {index + 1} (detik)</span><input type="number" class="form-control tabular-nums" min="0" step="0.1" value={line.start} on:change={e => setTime(index, "start", e.currentTarget.valueAsNumber)} /></label>
              <span aria-hidden="true">–</span>
              <label><span class="visually-hidden">Selesai baris {index + 1} (detik)</span><input type="number" class="form-control tabular-nums" min="0" step="0.1" value={line.end} on:change={e => setTime(index, "end", e.currentTarget.valueAsNumber)} /></label>
              <button type="button" class="btn btn-ghost-secondary btn-icon subtitle-line__remove" aria-label="Hapus baris {index + 1}" title="Hapus baris" on:click={() => removeLine(index)}><Icon name="trash" size={14} /></button>
            </div>
            <textarea class="form-control" rows="2" aria-label="Teks baris {index + 1}" value={line.text} on:change={e => setText(index, e.currentTarget.value)}></textarea>
          </li>
        {/each}
      </ol>
      <button type="button" class="btn btn-ghost-secondary btn-sm align-self-start" on:click={addLine}><Icon name="plus" size={14} class="me-1" />Tambah baris</button>

      <details class="ins-details" open>
        <summary>Gaya subtitle</summary>
        <div class="vstack gap-3">
          <label class="ins-label">
            <span class="ins-label-row"><span>Ukuran</span><span class="badge bg-secondary-lt tabular-nums">{style.fontSize}px</span></span>
            <input type="range" class="form-range" min="32" max="96" step="2" value={style.fontSize} on:input={e => setStyle("fontSize", e.currentTarget.valueAsNumber)} />
          </label>
          <div class="ins-label">
            <span id="subtitle-position">Posisi</span>
            <div class="seg" role="group" aria-labelledby="subtitle-position">
              {#each POSITIONS as option}<button type="button" aria-pressed={style.position === option.value} on:click={() => setStyle("position", option.value)}>{option.label}</button>{/each}
            </div>
          </div>
          {#if style.position !== "middle"}
            <label class="ins-label">
              <span class="ins-label-row"><span>Jarak dari tepi</span><span class="badge bg-secondary-lt tabular-nums">{style.marginV}px</span></span>
              <input type="range" class="form-range" min="40" max="800" step="10" value={style.marginV} on:input={e => setStyle("marginV", e.currentTarget.valueAsNumber)} />
            </label>
          {/if}
          <HexColorControl label="Warna teks" value={style.textColor} on:change={e => setStyle("textColor", e.detail)} />
          <div class="ins-label">
            <span id="subtitle-background">Latar teks</span>
            <div class="seg" role="group" aria-labelledby="subtitle-background">
              <button type="button" aria-pressed={!style.box} on:click={() => setStyle("box", false)}>Garis tepi</button>
              <button type="button" aria-pressed={style.box} on:click={() => setStyle("box", true)}>Kotak</button>
            </div>
          </div>
          {#if style.box}
            <HexColorControl label="Warna kotak" value={style.boxColor} on:change={e => setStyle("boxColor", e.detail)} />
            <label class="ins-label">
              <span class="ins-label-row"><span>Kepekatan kotak</span><span class="badge bg-secondary-lt tabular-nums">{Math.round(style.boxOpacity * 100)}%</span></span>
              <input type="range" class="form-range" min="0.2" max="1" step="0.05" value={style.boxOpacity} on:input={e => setStyle("boxOpacity", e.currentTarget.valueAsNumber)} />
            </label>
          {:else}
            <HexColorControl label="Warna garis tepi" value={style.outlineColor} on:change={e => setStyle("outlineColor", e.detail)} />
            <label class="ins-label">
              <span class="ins-label-row"><span>Tebal garis tepi</span><span class="badge bg-secondary-lt tabular-nums">{style.outlineWidth}px</span></span>
              <input type="range" class="form-range" min="0" max="10" step="1" value={style.outlineWidth} on:input={e => setStyle("outlineWidth", e.currentTarget.valueAsNumber)} />
            </label>
          {/if}
          <label class="form-check mb-0">
            <input type="checkbox" class="form-check-input" checked={block.karaoke} disabled={!hasWords} on:change={e => emit({ karaoke: e.currentTarget.checked })} />
            <span class="form-check-label">Sorot kata yang sedang diucapkan{#if !hasWords}<span class="form-hint d-block">Butuh waktu per kata dari transkripsi otomatis.</span>{/if}</span>
          </label>
          {#if block.karaoke}
            <HexColorControl label="Warna sorotan" value={style.highlightColor} on:change={e => setStyle("highlightColor", e.detail)} />
          {/if}
          <label class="form-check mb-0">
            <input type="checkbox" class="form-check-input" checked={style.uppercase} on:change={e => setStyle("uppercase", e.currentTarget.checked)} />
            <span class="form-check-label">Huruf kapital semua</span>
          </label>
        </div>
      </details>
    {/if}
  {/if}
</section>

<style>
  .subtitle-controls { display: flex; flex-direction: column; gap: .75rem; }
  .subtitle-generate { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: .5rem; }
  .subtitle-lines { display: flex; flex-direction: column; gap: .5rem; max-height: 24rem; margin: 0; padding: 0; overflow-y: auto; list-style: none; }
  .subtitle-line { display: flex; flex-direction: column; gap: .35rem; padding: .5rem; border: 1px solid var(--tblr-border-color); border-radius: var(--tblr-border-radius-lg, .5rem); background: var(--tblr-bg-surface); }
  .subtitle-line:focus-within { border-color: var(--tblr-body-color); }
  .subtitle-line__times { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr) auto; align-items: center; gap: .35rem; color: var(--tblr-secondary-color); }
  .subtitle-line__times input { font-variant-numeric: tabular-nums; }
  .subtitle-line textarea { resize: vertical; }
  .subtitle-line__remove:hover, .subtitle-line__remove:focus-visible { color: var(--tblr-danger); }
  @media (max-width: 575px) { .subtitle-generate { grid-template-columns: minmax(0, 1fr); } }
</style>
