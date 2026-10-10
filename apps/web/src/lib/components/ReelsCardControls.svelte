<script lang="ts">
  import { createEventDispatcher } from "svelte";
  import { REELS_CARD_FIELDS, resolveReelsCard } from "@mokusocial/template-engine";
  export let value: Record<string, any>;
  export let section: "style" | "media" | "timing" = "style";
  const dispatch = createEventDispatcher();
  $: config = resolveReelsCard(value);
  // Horizontal media offset lives with size and position in the editor's "Bingkai video" section.
  $: fields = REELS_CARD_FIELDS.filter(f => f.key !== "mediaOffsetX" && (section === "media" ? f.group === "Media" : f.group !== "Media"));
  $: groups = [...new Set(fields.map(f => f.group))];
  function update(key: string, next: unknown) { dispatch("change", { ...value, [key]: next }); }
</script>

<div class="reels-controls">
  {#if section === "timing"}
    <h3>Waktu kartu</h3>
    <label class="toggle"><input type="checkbox" checked={config.cardVisible} on:change={e => update('cardVisible', e.currentTarget.checked)} /> Tampilkan kartu</label>
    <div class="fields">
      <label>Mulai (detik)<input type="number" min="0" max="180" step="0.1" value={config.cardStartSeconds} on:input={e => update('cardStartSeconds', e.currentTarget.valueAsNumber)} /></label>
      <label>Durasi (detik)<input type="number" min="0.1" max="180" step="0.1" disabled={config.cardDurationSeconds === null} value={config.cardDurationSeconds ?? 5} on:input={e => update('cardDurationSeconds', e.currentTarget.valueAsNumber)} /></label>
    </div>
    <label class="toggle"><input type="checkbox" checked={config.cardDurationSeconds === null} on:change={e => update('cardDurationSeconds', e.currentTarget.checked ? null : 5)} /> Sampai akhir video</label>
    <p>Logo tetap terlihat setelah kartu selesai. Badge, judul, kredit, dan footer mengikuti waktu kartu.</p>
  {:else}
    {#each groups as group}
      <details open={group === 'Kartu' || group === 'Media'}>
        <summary>{group}</summary>
        <div class="fields">
          {#each fields.filter(f => f.group === group) as field}
            <label class:toggle={field.type === 'checkbox'}>
              {#if field.type !== 'checkbox'}{field.label}{/if}
              {#if field.type === 'select'}
                <select value={config[field.key]} on:change={e => update(field.key, e.currentTarget.value)}>{#each field.options || [] as option}<option value={option}>{option}</option>{/each}</select>
              {:else if field.type === 'checkbox'}
                <input type="checkbox" checked={config[field.key]} on:change={e => update(field.key, e.currentTarget.checked)} />{field.label}
              {:else if field.type === 'color'}
                <input type="color" value={config[field.key]} on:input={e => update(field.key, e.currentTarget.value)} />
              {:else}
                <input type="number" min={field.min} max={field.max} step={field.step} value={config[field.key]} on:input={e => update(field.key, e.currentTarget.valueAsNumber)} />
              {/if}
            </label>
          {/each}
        </div>
      </details>
    {/each}
  {/if}
</div>

<style>
  .reels-controls { padding: 1rem; border: 1px solid #73737355; border-radius: 12px; color: inherit; background: inherit; }
  h3, summary { font-size: .875rem; font-weight: 650; }
  summary { cursor: pointer; min-height: 44px; display: flex; align-items: center; }
  details + details { border-top: 1px solid #73737344; margin-top: .75rem; }
  .fields { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: .875rem; margin: .75rem 0; }
  label { font-size: .75rem; display: flex; flex-direction: column; gap: .4rem; }
  input:not([type=checkbox]), select { width: 100%; min-width: 0; min-height: 44px; border: 1px solid #73737388; border-radius: 6px; padding: .5rem; background: transparent; color: inherit; }
  select option { color: #111; background: #fff; }
  input[type=color] { padding: .25rem; }
  .toggle { flex-direction: row; align-items: center; min-height: 44px; }
  input[type=checkbox] { width: 20px; height: 20px; accent-color: currentColor; }
  p { font-size: .75rem; line-height: 1.5; margin-top: .5rem; }
  :is(input,select,summary):focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }
</style>
