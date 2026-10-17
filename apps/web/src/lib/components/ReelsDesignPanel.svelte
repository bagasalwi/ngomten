<script lang="ts">
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { badgeVariants } from "$lib/components/ui/badge/index.js";
  import { ui } from "$lib/ui-classes";
  import { createEventDispatcher } from "svelte";
  import { FACTS_MAX, REELS_TEXT_LIMITS, emptyFact, quoteRevealTimes, reelsDesignKind, resolveReelsDesign, type QuoteTiming, type ReelsFact } from "@mokusocial/template-engine";
  import { reelsDesignSelection } from "$lib/reels-design-edit";
  import { capitalizeWords } from "$lib/text";
  import FactsListEditor from "./FactsListEditor.svelte";
  import Icon from "./Icon.svelte";

  /**
   * Teks tab of the reels designs.
   *  - Quote: the quote, "Ambil dari subtitle" (a line of the clip's speech transcript with its
   *    timing), the original line with "Saran terjemahan", the character, series and episode;
   *  - Compare: the headline (**bold** is highlighted), the two labels and the caption;
   *  - Facts: the badge label, "Saran AI" drafts and the 2–5 facts.
   */
  export let value: Record<string, any>;
  export let outputId: string | undefined = undefined;
  export let contentId: string | undefined = undefined;
  /** The main media (A): its speech transcript gives the quote's lines. */
  export let assetId: string | null = null;
  const dispatch = createEventDispatcher();
  $: c = resolveReelsDesign(value);
  $: kind = reelsDesignKind(c);
  function set(next: Record<string, unknown>) { dispatch("change", { ...value, ...next }); }
  const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, "0")}`;

  // ---------------------------------------------------------------- Quote: subtitle lines
  type Line = { start: number; end: number; text: string; translation?: string; words?: Array<{ start: number; end: number; text: string }> };
  let lines: Line[] | null = null;
  let lineLanguage = "";
  let linesMessage = "";
  let loadingLines = false;
  let requestingTranscript = false;
  async function loadLines() {
    if (!contentId || loadingLines) return;
    loadingLines = true;
    linesMessage = "";
    try {
      // An edited copy of the auto subtitles wins over the raw transcript.
      const edited = Array.isArray(value.subtitles?.lines) ? (value.subtitles.lines as Line[]) : [];
      const response = await fetch(`/api/content/${contentId}/transcripts?kind=speech${assetId ? `&assetId=${encodeURIComponent(assetId)}` : ""}`);
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.message || "Transkrip gagal dimuat.");
      const ready = (body.transcripts || []).find((row: any) => row.status === "ready");
      const pending = (body.transcripts || []).find((row: any) => row.status === "pending");
      lineLanguage = ready?.language || "";
      const fromTranscript = ready ? (ready.lines as Line[]) : [];
      // Edited lines keep their own text; word timings come from the transcript line they overlap.
      lines = (edited.length ? edited.map((line) => ({ ...line, words: line.words ?? fromTranscript.find((t) => t.start < line.end && t.end > line.start && t.text === line.text)?.words })) : fromTranscript)
        .filter((line) => line && typeof line.text === "string" && line.text.trim());
      if (!lines.length) linesMessage = pending ? "Transkrip ucapan masih dibuat. Coba lagi sebentar lagi." : "Belum ada transkrip ucapan untuk video ini. Buat dulu, lalu pilih barisnya.";
    } catch (error) {
      linesMessage = error instanceof Error ? error.message : "Transkrip gagal dimuat.";
    } finally {
      loadingLines = false;
    }
  }
  async function requestTranscript() {
    if (!contentId || requestingTranscript) return;
    requestingTranscript = true;
    try {
      const response = await fetch(`/api/content/${contentId}/transcripts`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(assetId ? { assetId } : {}) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.message || body.error || "Transkrip gagal dijadwalkan.");
      linesMessage = body.transcript?.status === "ready" ? "Transkrip sudah siap." : "Transkrip sedang dibuat. Pilih baris lagi dalam beberapa menit.";
      if (body.transcript?.status === "ready") await loadLines();
    } catch (error) {
      linesMessage = error instanceof Error ? error.message : "Transkrip gagal dijadwalkan.";
    } finally {
      requestingTranscript = false;
    }
  }
  function pickLine(line: Line) {
    const words = (line.words || []).filter((word) => word && String(word.text ?? "").trim()).map((word) => ({ start: word.start, end: word.end, text: String(word.text).trim().slice(0, 100) }));
    const timing: QuoteTiming = { start: line.start, end: line.end, text: line.text.slice(0, 400), ...(lineLanguage ? { language: lineLanguage } : {}), ...(words.length ? { words } : {}) };
    const indonesian = lineLanguage === "id";
    set({
      quoteTiming: timing,
      quoteOriginal: indonesian ? "" : line.text.slice(0, REELS_TEXT_LIMITS.quoteOriginal),
      quoteText: (indonesian ? line.text : line.translation || c.quoteText || "").slice(0, REELS_TEXT_LIMITS.quoteText),
    });
    lines = null;
    suggestion = "";
    translateMessage = indonesian || line.translation ? "" : "Ketik terjemahan kutipannya, atau pakai Saran terjemahan.";
  }
  $: timing = c.quoteTiming as QuoteTiming | null;
  $: wordCount = timing?.words?.length ?? 0;
  $: revealSteps = quoteRevealTimes(c);

  // ---------------------------------------------------------------- Quote: translation
  let translating = false;
  let suggestion = "";
  let translateMessage = "";
  async function suggestTranslation() {
    if (!outputId || translating || !String(c.quoteOriginal || "").trim()) return;
    translating = true;
    suggestion = "";
    translateMessage = "";
    try {
      const response = await fetch(`/api/outputs/${outputId}/quote-translate`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: c.quoteOriginal, language: timing?.language }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || body.message || "Saran terjemahan gagal.");
      if (body.translation) suggestion = body.translation;
      else translateMessage = body.message || "AI tidak memberi terjemahan. Ketik terjemahannya sendiri.";
    } catch (error) {
      translateMessage = error instanceof Error ? error.message : "Saran terjemahan gagal.";
    } finally {
      translating = false;
    }
  }

  // ---------------------------------------------------------------- Compare: headline bold
  let headlineInput: HTMLTextAreaElement;
  function toggleBold() {
    const text = String(value.headline || "");
    const start = headlineInput?.selectionStart ?? text.length, end = headlineInput?.selectionEnd ?? text.length;
    set({ headline: start !== end ? `${text.slice(0, start)}**${text.slice(start, end)}**${text.slice(end)}` : `${text} **teks sorot**`.trim() });
  }

  // ---------------------------------------------------------------- Facts: AI drafts
  let drafting = false;
  let draftMessage = "";
  async function suggestFacts() {
    if (!outputId || drafting) return;
    drafting = true;
    draftMessage = "";
    try {
      const response = await fetch(`/api/outputs/${outputId}/facts-suggest`, { method: "POST" });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || body.message || "Saran fakta gagal.");
      const drafts = (body.drafts || []) as ReelsFact[];
      if (!drafts.length) { draftMessage = body.message || "AI tidak memberi draf fakta. Tulis faktanya sendiri."; return; }
      // Drafts fill the empty facts first, then are added up to the limit.
      const current = (c.facts as ReelsFact[]).map((fact) => ({ ...emptyFact(), ...fact }));
      const next = [...current];
      let used = 0;
      for (let i = 0; i < next.length && used < drafts.length; i++) {
        if (!next[i].title.trim() && !next[i].body.trim() && !next[i].source.trim()) next[i] = { ...drafts[used++], seconds: next[i].seconds };
      }
      while (used < drafts.length && next.length < FACTS_MAX) next.push(drafts[used++]);
      set({ facts: next });
      draftMessage = used ? `${used} draf AI ditambahkan. Periksa isinya, isi sumbernya, lalu tandai "Sudah saya periksa".` : `Sudah ${FACTS_MAX} fakta. Kosongkan atau hapus satu fakta untuk memakai draf AI.`;
    } catch (error) {
      draftMessage = error instanceof Error ? error.message : "Saran fakta gagal.";
    } finally {
      drafting = false;
    }
  }
</script>

{#if kind === "quote"}
  <section class="ins-section" aria-labelledby="rq-quote-heading" on:focusin={() => reelsDesignSelection.set("text")}>
    <div class="ins-heading">
      <h3 id="rq-quote-heading">Kutipan</h3>
      <button type="button" class="{buttonVariants({ variant: "outline", size: "sm" })}" disabled={!contentId || loadingLines} on:click={loadLines} title="Pilih satu baris dialog dari transkrip ucapan video ini">
        <Icon name="message" size={14} />{loadingLines ? "Memuat…" : "Ambil dari subtitle"}
      </button>
    </div>
    {#if lines && lines.length}
      <div class="rq-lines" role="listbox" aria-label="Baris dialog">
        {#each lines as line, index (index)}
          <button type="button" role="option" aria-selected={timing?.start === line.start && timing?.text === line.text} class="rq-line" on:click={() => pickLine(line)}>
            <span class="rq-line__time tabular-nums">{clock(line.start)}</span>
            <span class="rq-line__text">{line.text}{#if line.translation}<small>{line.translation}</small>{/if}</span>
            {#if line.words?.length}<span class="{badgeVariants({ variant: "secondary" })}">kata</span>{/if}
          </button>
        {/each}
      </div>
      <button type="button" class="{buttonVariants({ variant: "ghost", size: "sm" })}" on:click={() => (lines = null)}>Tutup daftar</button>
    {/if}
    {#if linesMessage}
      <p class="text-muted-foreground text-xs" role="status">{linesMessage}</p>
      {#if lines && !lines.length}
        <button type="button" class="{buttonVariants({ variant: "outline", size: "sm" })}" disabled={requestingTranscript} on:click={requestTranscript}>{requestingTranscript ? "Menjadwalkan…" : "Buat transkrip ucapan"}</button>
      {/if}
    {/if}
    <label class="ins-label" for="rq-quote-text">Teks kutipan</label>
    <textarea id="rq-quote-text" rows="3" class="{ui.textarea} font-semibold" maxlength={REELS_TEXT_LIMITS.quoteText} value={c.quoteText} placeholder="Contoh: Kalau besok kota ini hilang, aku mau mengingat senjanya." on:input={(e) => set({ quoteText: e.currentTarget.value })}></textarea>
    <p class="text-muted-foreground text-xs">Tulis <code>**kata**</code> untuk warna sorotan (atur di Media &amp; Gaya → Kutipan).</p>
    <label class="ins-label" for="rq-subtext">Teks tambahan (opsional)</label>
    <input id="rq-subtext" type="text" class="{ui.input}" maxlength={REELS_TEXT_LIMITS.quoteSubtext} value={c.quoteSubtext} placeholder="Contoh: Frieren: Beyond Journey's End · Sumber: Crunchyroll" on:input={(e) => set({ quoteSubtext: e.currentTarget.value })} />
    <p class="text-muted-foreground text-xs">Tampil tepat di bawah kutipan, mis. sumber atau judul anime.</p>
    <div class="ins-label">
      <label for="rq-original">Baris asli (opsional)</label>
      <textarea id="rq-original" rows="2" class="{ui.textarea}" maxlength={REELS_TEXT_LIMITS.quoteOriginal} value={c.quoteOriginal} placeholder="Contoh: 明日この街が消えても、夕焼けだけは覚えていたい。" on:input={(e) => set({ quoteOriginal: e.currentTarget.value })}></textarea>
      <span class="text-muted-foreground text-xs">Tampil kecil di bawah kutipan, biasanya dialog bahasa aslinya.</span>
    </div>
    <button type="button" class="{buttonVariants({ variant: "outline", size: "sm" })}" disabled={!outputId || translating || !String(c.quoteOriginal || "").trim()} on:click={suggestTranslation} title="Terjemahkan baris asli ke Bahasa Indonesia dengan AI">
      <Icon name="sparkles" size={14} />{translating ? "Menerjemahkan…" : "Saran terjemahan"}
    </button>
    {#if suggestion && suggestion !== c.quoteText}
      <button type="button" class={buttonVariants({ variant: "outline", class: "h-auto min-h-11 w-full justify-between py-2 text-start whitespace-normal ins-suggestion" })} on:click={() => { set({ quoteText: suggestion }); suggestion = ""; }}>
        <span>Saran AI: {suggestion}</span><strong>Pakai</strong>
      </button>
    {/if}
    {#if translateMessage}<p class="text-muted-foreground text-xs" role="status">{translateMessage}</p>{/if}
  </section>

  <section class="ins-section" aria-labelledby="rq-timing-heading" on:focusin={() => reelsDesignSelection.set("text")}>
    <div class="ins-heading"><h3 id="rq-timing-heading">Muncul bersama dialog</h3></div>
    <label class="ins-check"><input type="checkbox" checked={c.quoteReveal} on:change={(e) => set({ quoteReveal: e.currentTarget.checked })} />Muncul kata demi kata</label>
    {#if timing}
      <p class="text-muted-foreground text-xs mb-0">Dialog {clock(timing.start)}–{clock(timing.end)}{wordCount ? ` · ${wordCount} kata bertiming` : ""}.
        {#if c.quoteReveal && !revealSteps}Baris ini tidak punya waktu per kata, jadi kutipan tampil utuh.{/if}</p>
      <div class="grid grid-cols-12 gap-x-2 gap-y-2 items-end">
        <label class="col-span-6 ins-label">Geser waktu (detik)
          <input type="number" class="{ui.input}" min="-10" max="10" step="0.1" value={c.quoteOffset} on:input={(e) => { if (Number.isFinite(e.currentTarget.valueAsNumber)) set({ quoteOffset: Math.max(-10, Math.min(10, e.currentTarget.valueAsNumber)) }); }} />
        </label>
        <div class="col-span-6"><button type="button" class={buttonVariants({ variant: "outline", class: "w-full" })} on:click={() => set({ quoteTiming: null, quoteOffset: 0 })}>Lepas waktu dialog</button></div>
      </div>
    {:else}
      <p class="text-muted-foreground text-xs mb-0">Tanpa baris dari subtitle, kutipan tampil utuh sepanjang video.</p>
    {/if}
  </section>

  <section class="ins-section" aria-labelledby="rq-credit-heading" on:focusin={() => reelsDesignSelection.set("text")}>
    <div class="ins-heading"><h3 id="rq-credit-heading">Karakter</h3></div>
    <label class="ins-label">Nama karakter
      <input type="text" class="{ui.input}" maxlength={REELS_TEXT_LIMITS.quoteCharacter} value={c.quoteCharacter} placeholder="Contoh: Aoi" on:input={(e) => set({ quoteCharacter: e.currentTarget.value })} />
    </label>
    <div class="grid grid-cols-12 gap-x-2 gap-y-2">
      <label class="col-span-8 ins-label">Seri
        <input type="text" class="{ui.input}" maxlength={REELS_TEXT_LIMITS.quoteSeries} value={c.quoteSeries} placeholder="Contoh: Kota Senja" on:input={(e) => set({ quoteSeries: e.currentTarget.value })} />
      </label>
      <label class="col-span-4 ins-label">Episode
        <input type="text" class="{ui.input}" maxlength={REELS_TEXT_LIMITS.quoteEpisode} value={c.quoteEpisode} placeholder="7" on:input={(e) => set({ quoteEpisode: e.currentTarget.value })} />
      </label>
    </div>
    <p class="text-muted-foreground text-xs mb-0">Tampil sebagai "Karakter · Seri, Episode N" dengan warna aksen.</p>
  </section>
{:else if kind === "compare"}
  <section class="ins-section" aria-labelledby="rc-headline-heading" on:focusin={() => reelsDesignSelection.set("headline")}>
    <div class="ins-heading">
      <h3 id="rc-headline-heading">Judul</h3>
      <span class="flex gap-2">
        <button type="button" class="{buttonVariants({ variant: "outline", size: "sm" })}" title="Besarkan huruf awal setiap kata" on:click={() => set({ headline: capitalizeWords(value.headline || "") })}>Aa Kapital</button>
        <button type="button" class="{buttonVariants({ variant: "outline", size: "sm" })}" title="Sorot kata yang dipilih dengan **kata**" on:click={toggleBold}><strong>B</strong> Sorot</button>
      </span>
    </div>
    <textarea bind:this={headlineInput} rows="2" aria-labelledby="rc-headline-heading" class="{ui.textarea} font-semibold" maxlength={REELS_TEXT_LIMITS.headline} value={c.headline}
      placeholder="Contoh: Trailer 1 vs Trailer 2: **apa yang berubah?**" on:input={(e) => set({ headline: e.currentTarget.value })}></textarea>
    <p class="text-muted-foreground text-xs">Tulis **kata** untuk menyorotnya dengan kotak warna.</p>
  </section>
  <section class="ins-section" aria-labelledby="rc-labels-heading" on:focusin={() => reelsDesignSelection.set("labelA")}>
    <div class="ins-heading"><h3 id="rc-labels-heading">Label media</h3></div>
    <div class="grid grid-cols-12 gap-x-2 gap-y-2">
      <label class="col-span-6 ins-label">Label A
        <input type="text" class="{ui.input} font-semibold" maxlength={REELS_TEXT_LIMITS.labelA} value={c.labelA} placeholder="TRAILER 1" on:input={(e) => set({ labelA: e.currentTarget.value })} />
      </label>
      <label class="col-span-6 ins-label" on:focusin|stopPropagation={() => reelsDesignSelection.set("labelB")}>Label B
        <input type="text" class="{ui.input} font-semibold" maxlength={REELS_TEXT_LIMITS.labelB} value={c.labelB} placeholder="TRAILER 2" on:input={(e) => set({ labelB: e.currentTarget.value })} />
      </label>
    </div>
    <p class="text-muted-foreground text-xs mb-0">Kosongkan label untuk menyembunyikannya. Media B dipilih di Media &amp; Gaya.</p>
  </section>
  <section class="ins-section" aria-labelledby="rc-caption-heading" on:focusin={() => reelsDesignSelection.set("caption")}>
    <div class="ins-heading"><h3 id="rc-caption-heading">Keterangan</h3></div>
    <input type="text" aria-labelledby="rc-caption-heading" class="{ui.input}" maxlength={REELS_TEXT_LIMITS.caption} value={c.caption} placeholder="Contoh: Palet warna lebih gelap, suasana kota jadi malam hari." on:input={(e) => set({ caption: e.currentTarget.value })} />
  </section>
{:else}
  <section class="ins-section" aria-labelledby="rf-facts-heading" on:focusin={() => reelsDesignSelection.set("card")}>
    <div class="ins-heading">
      <h3 id="rf-facts-heading">Fakta</h3>
      <button type="button" class="{buttonVariants({ variant: "outline", size: "sm" })}" disabled={!outputId || drafting} on:click={suggestFacts} title="Draf fakta dari teks sumber, caption, metadata, dan transkrip konten ini">
        <Icon name="sparkles" size={14} />{drafting ? "Mencari…" : "Saran AI"}
      </button>
    </div>
    {#if draftMessage}<p class="text-muted-foreground text-xs" role="status">{draftMessage}</p>{/if}
    <label class="ins-label">Label badge
      <input type="text" class="{ui.input}" maxlength={REELS_TEXT_LIMITS.factLabel} value={c.factLabel} placeholder="FAKTA" on:input={(e) => set({ factLabel: e.currentTarget.value })} />
    </label>
    <FactsListEditor facts={c.facts} idPrefix="rf-fact" on:change={(e) => set({ facts: e.detail })} />
  </section>
{/if}

<style>
  .rq-lines { display: grid; gap: .25rem; max-height: 16rem; overflow-y: auto; padding: .25rem; border: 1px solid var(--border); border-radius: .75rem; }
  .rq-line { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: .5rem; min-height: 2.75rem; padding: .375rem .5rem; border: 0; border-radius: .5rem; background: transparent; color: inherit; text-align: left; font-size: .8125rem; }
  .rq-line:hover, .rq-line:focus-visible { background: var(--muted); }
  .rq-line[aria-selected="true"] { background: var(--muted); font-weight: 600; }
  .rq-line__time { color: var(--muted-foreground); font-size: .75rem; }
  .rq-line__text { min-width: 0; overflow-wrap: anywhere; }
  .rq-line__text small { display: block; color: var(--muted-foreground); }
</style>
