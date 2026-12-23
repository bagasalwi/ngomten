<script lang="ts">
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { badgeVariants } from "$lib/components/ui/badge/index.js";
  import { ui } from "$lib/ui-classes";
  import { createEventDispatcher } from "svelte";
  import { FACTS_MAX, FACTS_MIN, FACT_SECONDS, REELS_TEXT_LIMITS, emptyFact, type ReelsFact } from "@ngomten/template-engine";
  import Icon from "./Icon.svelte";
  /**
   * The 2–5 facts of Reels Facts: title, body, source (required before render) and an optional
   * duration each. AI drafts are marked until the editor checks them ("Sudah saya periksa").
   * Emits `change` with the whole list.
   */
  export let facts: ReelsFact[] = [];
  export let idPrefix = "facts";
  export let disabled = false;
  const dispatch = createEventDispatcher<{ change: ReelsFact[]; focus: number }>();

  $: list = (Array.isArray(facts) ? facts : []).map((fact) => ({ ...emptyFact(), ...fact }));
  function patch(index: number, next: Partial<ReelsFact>) {
    dispatch("change", list.map((fact, i) => (i === index ? { ...fact, ...next } : fact)));
  }
  function remove(index: number) {
    if (list.length <= FACTS_MIN) return;
    dispatch("change", list.filter((_, i) => i !== index));
  }
  function add() {
    if (list.length >= FACTS_MAX) return;
    dispatch("change", [...list, emptyFact()]);
  }
  function move(index: number, by: -1 | 1) {
    const target = index + by;
    if (target < 0 || target >= list.length) return;
    const next = [...list];
    [next[index], next[target]] = [next[target], next[index]];
    dispatch("change", next);
  }
  function setSeconds(index: number, raw: string) {
    const value = Number(raw);
    patch(index, { seconds: raw.trim() === "" || !Number.isFinite(value) ? null : Math.min(FACT_SECONDS.max, Math.max(FACT_SECONDS.min, value)) });
  }
</script>

<ol class="facts-list">
  {#each list as fact, index (index)}
    <li class="facts-item" class:is-draft={fact.draft} on:focusin={() => dispatch("focus", index)}>
      <div class="facts-item__head">
        <strong id={`${idPrefix}-${index}-heading`}>Fakta #{index + 1}</strong>
        {#if fact.draft}<span class={badgeVariants({ variant: "outline", class: "text-amber-700 dark:text-amber-400 border-amber-500/40 facts-item__draft" })}>Draf AI · periksa dulu</span>{/if}
        <span class="facts-item__tools">
          <button type="button" class="{buttonVariants({ variant: "ghost", size: "sm" })}" aria-label={`Naikkan fakta #${index + 1}`} title="Naikkan" disabled={disabled || index === 0} on:click={() => move(index, -1)}><Icon name="chevron-up" size={14} /></button>
          <button type="button" class="{buttonVariants({ variant: "ghost", size: "sm" })}" aria-label={`Turunkan fakta #${index + 1}`} title="Turunkan" disabled={disabled || index === list.length - 1} on:click={() => move(index, 1)}><Icon name="chevron-down" size={14} /></button>
          <button type="button" class="{buttonVariants({ variant: "ghost", size: "sm" })}" aria-label={`Hapus fakta #${index + 1}`} title={list.length <= FACTS_MIN ? `Minimal ${FACTS_MIN} fakta` : "Hapus fakta"} disabled={disabled || list.length <= FACTS_MIN} on:click={() => remove(index)}><Icon name="trash" size={14} /></button>
        </span>
      </div>
      <label class="ins-label" for={`${idPrefix}-${index}-title`}>Judul fakta #{index + 1}</label>
      <input id={`${idPrefix}-${index}-title`} type="text" class="{ui.input} font-semibold" maxlength={REELS_TEXT_LIMITS.factTitle} {disabled} value={fact.title} placeholder="Contoh: Semua latar kota digambar dari foto senja asli" on:input={(e) => patch(index, { title: e.currentTarget.value })} />
      <label class="ins-label" for={`${idPrefix}-${index}-body`}>Isi fakta #{index + 1}</label>
      <textarea id={`${idPrefix}-${index}-body`} class="{ui.textarea}" rows="3" maxlength={REELS_TEXT_LIMITS.factBody} {disabled} value={fact.body} placeholder="Satu atau dua kalimat penjelas" on:input={(e) => patch(index, { body: e.currentTarget.value })}></textarea>
      <label class="ins-label" for={`${idPrefix}-${index}-source`}>Sumber fakta #{index + 1} (wajib)</label>
      <input id={`${idPrefix}-${index}-source`} type="text" class="{ui.input}" aria-invalid={fact.draft && !fact.source.trim()} maxlength={REELS_TEXT_LIMITS.factSource} {disabled} value={fact.source} placeholder="Contoh: Wawancara staf di Animage, Juni 2026" aria-describedby={`${idPrefix}-${index}-source-hint`} on:input={(e) => patch(index, { source: e.currentTarget.value })} />
      <span class="text-muted-foreground text-xs" id={`${idPrefix}-${index}-source-hint`}>Tampil sebagai "Sumber: …". Tulis sumber yang bisa diperiksa; AI tidak mengisinya.</span>
      <div class="facts-item__row">
        <label class="ins-label facts-item__seconds" for={`${idPrefix}-${index}-seconds`}>Durasi (detik)</label>
        <input id={`${idPrefix}-${index}-seconds`} type="number" class="{ui.input}" min={FACT_SECONDS.min} max={FACT_SECONDS.max} step="0.5" {disabled} value={fact.seconds ?? ""} placeholder="Otomatis" on:change={(e) => setSeconds(index, e.currentTarget.value)} />
      </div>
      {#if fact.draft}
        <button type="button" class={buttonVariants({ variant: "outline", class: "w-full" })} {disabled} on:click={() => patch(index, { draft: false })}><Icon name="check" size={14} />Sudah saya periksa</button>
      {/if}
    </li>
  {/each}
</ol>
<button type="button" class={buttonVariants({ variant: "outline", class: "w-full" })} disabled={disabled || list.length >= FACTS_MAX} on:click={add}><Icon name="plus" size={14} />Tambah fakta {list.length >= FACTS_MAX ? `(maksimal ${FACTS_MAX})` : ""}</button>
<p class="text-muted-foreground text-xs mb-0">Fakta berganti di atas klip. Durasi kosong dibagi rata dari sisa waktu video.</p>

<style>
  .facts-list { display: grid; gap: .75rem; margin: 0; padding: 0; list-style: none; }
  .facts-item { display: grid; gap: .35rem; padding: .75rem; border: 1px solid var(--border); border-radius: calc(var(--radius) * 1.4); background: var(--card); }
  .facts-item.is-draft { border-color: light-dark(#b45309, #fbbf24); }
  .facts-item__head { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; min-height: 2.75rem; }
  .facts-item__tools { display: inline-flex; gap: .125rem; margin-left: auto; }
  .facts-item__tools button { min-width: 2.75rem; min-height: 2.75rem; justify-content: center; }
  .facts-item__draft { white-space: nowrap; }
  .facts-item__row { display: grid; grid-template-columns: auto minmax(0, 8rem); align-items: center; gap: .5rem; }
  .facts-item__seconds { margin: 0; }
  .facts-item button, .facts-item input, .facts-item textarea { min-height: 2.75rem; }
</style>
