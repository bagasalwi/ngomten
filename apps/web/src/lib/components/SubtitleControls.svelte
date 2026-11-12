<script lang="ts">
  import StatusBadge from "$lib/components/StatusBadge.svelte";
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { badgeVariants } from "$lib/components/ui/badge/index.js";
  import { ui } from "$lib/ui-classes";
  import { createEventDispatcher, onDestroy } from "svelte";
  import type { TimedLine } from "@mokusocial/shared";
  import { needsTidy, tidyTimedLines } from "@mokusocial/shared/src/timed-tidy";
  import Icon from "$lib/components/Icon.svelte";
  import HexColorControl from "./HexColorControl.svelte";
  import { editLineText, roundTime, subtitleBlock, subtitleStyle, type SubtitleBlock , insertSubtitleLine , activeSubtitleLine } from "$lib/subtitles";

  /** Raw `config.subtitles` of the output (may be undefined). */
  export let value: any;
  export let contentId: string;
  /** Source video the subtitles belong to (the output's media asset). */
  export let assetId: string | null = null;
  export let isVideo = true;
  /** Resolved lines (edited copy, else the ready transcript); bind it to drive the preview overlay. */
  export let lines: TimedLine[] = [];
  /** The preview's playhead in the video's seconds (null where the preview does not report it): the row being shown is marked and followed, and a new row starts there. */
  export let time: number | null = null;
  /** Moves the preview's playhead ("Putar dari sini"); null hides the button. */
  export let onSeek: ((seconds: number) => void) | null = null;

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
  /** "Buat CC Indonesia": the lines translated by AI (timings kept); on by default after a transcript in another language. */
  let translating = false;
  let translateError = "";
  let autoTranslate = true;
  $: translated = lines.some((line: any) => line.original);
  $: foreign = transcript?.status === "ready" && !!transcript.lines?.length && !!transcript.language && transcript.language !== "id";
  async function translate(source: TimedLine[] = lines) {
    if (!source.length || translating) return;
    translating = true;
    translateError = "";
    try {
      const res = await fetch(`/api/content/${contentId}/transcripts/translate`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assetId, lines: source.map((line: any) => ({ start: line.start, end: line.end, text: line.original ?? line.text, words: line.words })) }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || json.message || "Terjemahan gagal.");
      emit({ enabled: true, lines: json.lines });
    } catch (error) {
      translateError = error instanceof Error ? error.message : "Terjemahan gagal.";
    } finally {
      translating = false;
    }
  }
  /** Back to what was said: the transcript's own lines (tidied). */
  function useOriginal() {
    if (transcript?.status === "ready" && transcript.lines?.length) emit({ lines: tidied(transcript.lines) });
  }
  /** Transcripts made before the timing clean-up (raw whisper segments) are rebuilt from their word timings. */
  const tidied = (source: TimedLine[]) => (needsTidy(source) ? tidyTimedLines(source) : source);
  $: canTidy = transcript?.status === "ready" && !!transcript.lines?.length && needsTidy(transcript.lines) && lines.length > 0;
  /** "Rapikan waktu": lines rebuilt from the transcript's words; a translated CC is translated again on the new lines. */
  async function tidyNow() {
    if (!transcript?.lines?.length) return;
    const next = tidyTimedLines(transcript.lines);
    if (translated) await translate(next); else emit({ lines: next });
  }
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
        if (transcript.status === "ready" && transcript.lines?.length) {
          const fresh = tidied(transcript.lines);
          emit({ enabled: true, lines: fresh, offsetSeconds: 0 });
          // Speech in another language: the CC is wanted in Indonesian.
          if (autoTranslate && transcript.language && transcript.language !== "id") void translate(fresh);
        }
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
        const fresh = tidied(transcript.lines);
        emit({ enabled: true, lines: fresh, offsetSeconds: 0 });
        if (autoTranslate && transcript.language && transcript.language !== "id" && fresh.length) void translate(fresh);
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
    // At the playhead when the preview reports one (as lyric rows do), else after the last row.
    emit({ lines: insertSubtitleLine(lines, time, block.offsetSeconds).lines });
  }
  // The row on screen now: marked, and kept in view while the person is not editing in the list.
  let list: HTMLOListElement;
  $: activeIndex = time === null ? -1 : lines.indexOf(activeSubtitleLine(lines, time, block.offsetSeconds) as TimedLine);
  $: if (list && activeIndex >= 0 && !list.contains(document.activeElement)) {
    const row = list.children[activeIndex] as HTMLElement | undefined;
    if (row) list.scrollTo({ top: Math.max(0, row.offsetTop - list.offsetTop - list.clientHeight / 2 + row.clientHeight / 2), behavior: "smooth" });
  }
  function nudge(delta: number) {
    emit({ offsetSeconds: Math.round((block.offsetSeconds + delta) * 10) / 10 });
  }

  onDestroy(() => clearTimeout(pollTimer));
</script>

<section class="ins-section subtitle-controls" data-task="subtitle" aria-labelledby="subtitle-heading">
  <div class="ins-heading">
    <h3 id="subtitle-heading">Subtitle</h3>
    {#if pending}
      <StatusBadge tone="info" label="Mentranskripsi" />
    {:else if transcript?.status === "failed"}
      <StatusBadge tone="danger" label="Gagal" />
    {:else if lines.length}
      <span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{lines.length} baris</span>
    {/if}
  </div>

  {#if !isVideo || !assetId}
    <p class="text-muted-foreground text-xs mb-0">Pilih video sebagai media sumber untuk membuat subtitle dari ucapannya.</p>
  {:else}
    <label class="ins-check">
      <input type="checkbox" checked={block.enabled} disabled={!lines.length} on:change={e => emit({ enabled: e.currentTarget.checked })} />
      <span>Tampilkan subtitle di video</span>
    </label>

    <div class="subtitle-generate">
      <select class="{ui.select}" bind:value={language} aria-label="Bahasa ucapan" disabled={pending || requesting}>
        {#each LANGUAGES as option}<option value={option.value}>{option.label}</option>{/each}
      </select>
      <button type="button" class="{buttonVariants({ variant: "outline" })}" on:click={generate} disabled={pending || requesting}>
        {#if pending || requesting}<span class="{ui.spinnerSm} me-2" aria-hidden="true"></span>Memproses…{:else}<Icon name={lines.length ? "refresh" : "sparkles"} size={14} class="me-1" />{lines.length ? "Transkrip ulang" : "Buat subtitle otomatis"}{/if}
      </button>
    </div>
    <label class="ins-check"><input type="checkbox" bind:checked={autoTranslate} />Langsung buat CC Indonesia dari ucapan asing</label>
    {#if foreign || translated}
      <div class="flex flex-wrap items-center gap-2" data-testid="subtitle-cc">
        <button type="button" class="{buttonVariants({ variant: "outline", size: "sm" })}" on:click={() => translate()} disabled={translating || pending || !lines.length}>
          {#if translating}<span class="{ui.spinnerSm} me-2" aria-hidden="true"></span>Menerjemahkan…{:else}<Icon name="sparkles" size={14} class="me-1" />{translated ? "Terjemahkan ulang" : "Buat CC Indonesia"}{/if}
        </button>
        {#if translated}<button type="button" class="{buttonVariants({ variant: "ghost", size: "sm" })}" on:click={useOriginal} disabled={translating}>Pakai ucapan asli</button>{/if}
        {#if canTidy}<button type="button" class="{buttonVariants({ variant: "outline", size: "sm" })}" on:click={tidyNow} disabled={translating} title="Susun ulang baris dari timing tiap kata: kata yang direntang whisper dipotong, baris dipecah di jeda">Rapikan waktu</button>{/if}
        {#if translated}<span class="text-muted-foreground text-xs">CC Indonesia dari transkrip {transcript?.language?.toUpperCase() || ""}; tiap baris bisa diubah di bawah.</span>{/if}
      </div>
      {#if translateError}<p class="text-destructive text-xs" role="alert">{translateError}</p>{/if}
    {/if}
    {#if pending}
      <p class="text-muted-foreground text-xs mb-0" role="status">Audio sedang ditranskripsi di server. Biasanya selesai dalam 1–2 menit per menit video; halaman ini diperbarui otomatis.</p>
    {:else if requestError || transcript?.status === "failed"}
      <p class="text-destructive text-xs" role="alert">{requestError || transcript?.error || "Transkripsi gagal."}</p>
    {:else if transcript?.status === "ready" && !transcript.lines?.length}
      <p class="text-muted-foreground text-xs mb-0" role="status">Tidak ada ucapan yang terdeteksi di video ini (hanya musik atau suara latar), jadi subtitle tidak dibuat.</p>
    {:else if transcript?.status === "ready"}
      <p class="text-muted-foreground text-xs mb-0">Transkrip {transcript.language ? transcript.language.toUpperCase() : ""} · {transcript.provider === "whisper-local" ? "whisper.cpp" : "API"} {transcript.model || ""}. Periksa ejaan sebelum render.</p>
    {/if}

    {#if lines.length}
      <div class="ins-label">
        <span class="ins-label-row"><span>Geser semua waktu</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{block.offsetSeconds > 0 ? "+" : ""}{block.offsetSeconds.toFixed(1)} dtk</span></span>
        <div class="seg" role="group" aria-label="Geser waktu subtitle">
          <button type="button" on:click={() => nudge(-0.5)}>−0,5 dtk</button>
          <button type="button" aria-pressed={block.offsetSeconds === 0} on:click={() => emit({ offsetSeconds: 0 })}>Reset</button>
          <button type="button" on:click={() => nudge(0.5)}>+0,5 dtk</button>
        </div>
      </div>

      <ol class="subtitle-lines" aria-label="Baris subtitle" bind:this={list}>
        {#each lines as line, index (index)}
          <li class="subtitle-line" aria-current={index === activeIndex ? "true" : undefined} on:focusin={() => dispatch("focusline", line)}>
            <div class="subtitle-line__times">
              <label><span class="sr-only">Mulai baris {index + 1} (detik)</span><input type="number" class="{ui.input} tabular-nums" min="0" step="0.1" value={line.start} on:change={e => setTime(index, "start", e.currentTarget.valueAsNumber)} /></label>
              <span aria-hidden="true">–</span>
              <label><span class="sr-only">Selesai baris {index + 1} (detik)</span><input type="number" class="{ui.input} tabular-nums" min="0" step="0.1" value={line.end} on:change={e => setTime(index, "end", e.currentTarget.valueAsNumber)} /></label>
              {#if onSeek}<button type="button" class={buttonVariants({ variant: "ghost", size: "icon" })} aria-label="Putar dari baris {index + 1}" title="Putar dari sini" on:click={() => onSeek?.(Math.max(0, line.start + block.offsetSeconds))}><Icon name="play" size={14} /></button>{/if}
              <button type="button" class={buttonVariants({ variant: "ghost", size: "icon", class: "subtitle-line__remove" })} aria-label="Hapus baris {index + 1}" title="Hapus baris" on:click={() => removeLine(index)}><Icon name="trash" size={14} /></button>
            </div>
            <textarea class="{ui.textarea}" rows="2" aria-label="Teks baris {index + 1}" value={line.text} on:change={e => setText(index, e.currentTarget.value)}></textarea>
          </li>
        {/each}
      </ol>
      <button type="button" class={buttonVariants({ variant: "ghost", size: "sm", class: "self-start" })} on:click={addLine} title={time === null ? "Baris baru setelah baris terakhir" : "Baris baru di posisi putar"}><Icon name="plus" size={14} class="me-1" />{time === null ? "Tambah baris" : "Tambah baris di posisi putar"}</button>

      <details class="ins-details" open>
        <summary>Gaya subtitle</summary>
        <div class="flex flex-col gap-4">
          <label class="ins-label">
            <span class="ins-label-row"><span>Ukuran</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{style.fontSize}px</span></span>
            <input type="range" class="{ui.range}" min="32" max="96" step="2" value={style.fontSize} on:input={e => setStyle("fontSize", e.currentTarget.valueAsNumber)} />
          </label>
          <div class="ins-label">
            <span id="subtitle-position">Posisi</span>
            <div class="seg" role="group" aria-labelledby="subtitle-position">
              {#each POSITIONS as option}<button type="button" aria-pressed={style.position === option.value} on:click={() => setStyle("position", option.value)}>{option.label}</button>{/each}
            </div>
          </div>
          {#if style.position !== "middle"}
            <label class="ins-label">
              <span class="ins-label-row"><span>Jarak dari tepi</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{style.marginV}px</span></span>
              <input type="range" class="{ui.range}" min="40" max="800" step="10" value={style.marginV} on:input={e => setStyle("marginV", e.currentTarget.valueAsNumber)} />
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
              <span class="ins-label-row"><span>Kepekatan kotak</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Math.round(style.boxOpacity * 100)}%</span></span>
              <input type="range" class="{ui.range}" min="0.2" max="1" step="0.05" value={style.boxOpacity} on:input={e => setStyle("boxOpacity", e.currentTarget.valueAsNumber)} />
            </label>
          {:else}
            <HexColorControl label="Warna garis tepi" value={style.outlineColor} on:change={e => setStyle("outlineColor", e.detail)} />
            <label class="ins-label">
              <span class="ins-label-row"><span>Tebal garis tepi</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{style.outlineWidth}px</span></span>
              <input type="range" class="{ui.range}" min="0" max="10" step="1" value={style.outlineWidth} on:input={e => setStyle("outlineWidth", e.currentTarget.valueAsNumber)} />
            </label>
          {/if}
          <label class="ins-check">
            <input type="checkbox" checked={block.karaoke} disabled={!hasWords} on:change={e => emit({ karaoke: e.currentTarget.checked })} />
            <span>Sorot kata yang sedang diucapkan{#if !hasWords}<span class="text-muted-foreground text-xs block">Butuh waktu per kata dari transkripsi otomatis.</span>{/if}</span>
          </label>
          {#if block.karaoke}
            <HexColorControl label="Warna sorotan" value={style.highlightColor} on:change={e => setStyle("highlightColor", e.detail)} />
          {/if}
          <label class="ins-check">
            <input type="checkbox" checked={style.uppercase} on:change={e => setStyle("uppercase", e.currentTarget.checked)} />
            <span>Huruf kapital semua</span>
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
  .subtitle-line { display: flex; flex-direction: column; gap: .35rem; padding: .5rem; border: 1px solid var(--border); border-radius: var(--radius); background: var(--card); }
  .subtitle-line:focus-within { border-color: var(--foreground); }
  .subtitle-line__times { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr) auto; align-items: center; gap: .35rem; color: var(--muted-foreground); }
  .subtitle-line__times input { font-variant-numeric: tabular-nums; }
  .subtitle-line textarea { resize: vertical; }
  .subtitle-line__remove:hover, .subtitle-line__remove:focus-visible { color: var(--destructive); }
  @media (max-width: 575px) { .subtitle-generate { grid-template-columns: minmax(0, 1fr); } }
  /* The row on screen now (the preview's playhead is inside it). */
  .subtitle-line[aria-current="true"] { box-shadow: inset 3px 0 0 var(--foreground); padding-left: .5rem; }
</style>
