<script lang="ts">
  import { ui } from "$lib/ui-classes";
  import HexColorControl from "./HexColorControl.svelte";
  import { createEventDispatcher } from "svelte";
  import { REELS_CAPTION_ZONE, REELS_CARD_FIELDS, REELS_SAFE_CARD_BOTTOM, resolveReelsCard } from "@mokusocial/template-engine";
  import { reelsCardPartForGroup, reelsCardSelection } from "$lib/card-reels-edit";
  import { taskForGroup } from "$lib/editor-tasks";
  export let value: Record<string, any>;
  export let section: "style" | "media" | "timing" | "logo-timing" = "style";
  const dispatch = createEventDispatcher();
  $: config = resolveReelsCard(value);
  // Horizontal media offset lives with size and position in the editor's "Bingkai video" section.
  $: fields = REELS_CARD_FIELDS.filter(f => f.key !== "mediaOffsetX" && (section === "media" ? f.group === "Media" : f.group !== "Media"));
  $: groups = [...new Set(fields.map(f => f.group))];
  function update(key: string, next: unknown) { dispatch("change", { ...value, [key]: next }); }
  // The stored values stay left/center/right (the renderer reads them); people read Indonesian.
  const OPTION_LABELS: Record<string, string> = { left: "Kiri", center: "Tengah", right: "Kanan" };
</script>

<!-- Focusing a field selects the element it sizes in the preview (the card for timing and text groups). -->
<!-- Number fields ignore an emptied value (NaN): it would fail validation, drop the card from the preview and stop autosave. -->
<div class="ins-section" data-task={section === "timing" ? "kartu" : section === "logo-timing" ? "logo" : undefined} on:focusin={() => { if (section === "timing") reelsCardSelection.set("card"); if (section === "logo-timing") reelsCardSelection.set("logo"); }}>
  {#if section === "logo-timing"}
    {@const whole = config.logoStartSeconds === 0 && config.logoDurationSeconds === null}
    <div class="ins-heading"><h3>Waktu logo</h3></div>
    <label class="ins-check"><input type="checkbox" checked={whole} data-testid="logo-whole" disabled={config.logoType === "none"} on:change={e => dispatch("change", { ...value, logoStartSeconds: 0, logoDurationSeconds: e.currentTarget.checked ? null : 3 })} />Logo tampil sepanjang video</label>
    {#if !whole}
      <div class="grid grid-cols-12 gap-x-2 gap-y-2">
        <div class="col-span-6"><label class="ins-label">Mulai (detik)<input type="number" class="{ui.input}" min="0" max="180" step="0.1" value={config.logoStartSeconds} data-testid="logo-start" on:input={e => { if (Number.isFinite(e.currentTarget.valueAsNumber)) update('logoStartSeconds', e.currentTarget.valueAsNumber); }} /></label></div>
        <div class="col-span-6"><label class="ins-label">Durasi (detik)<input type="number" class="{ui.input}" min="0.1" max="180" step="0.1" disabled={config.logoDurationSeconds === null} value={config.logoDurationSeconds ?? 3} on:input={e => { if (Number.isFinite(e.currentTarget.valueAsNumber)) update('logoDurationSeconds', e.currentTarget.valueAsNumber); }} /></label></div>
      </div>
      <label class="ins-check"><input type="checkbox" checked={config.logoDurationSeconds === null} on:change={e => update('logoDurationSeconds', e.currentTarget.checked ? null : 3)} />Sampai akhir video</label>
      <label class="ins-check"><input type="checkbox" checked={config.logoFade} on:change={e => update('logoFade', e.currentTarget.checked)} />Muncul dan hilang memudar</label>
    {/if}
    <p class="text-muted-foreground text-xs">{config.logoType === "none" ? "Pilih logo dulu di atas." : "Waktunya juga bisa digeser di timeline, baris Logo."}</p>
  {:else if section === "timing"}
    <div class="ins-heading"><h3>Waktu kartu</h3></div>
    <label class="ins-check"><input type="checkbox" checked={config.cardVisible} on:change={e => update('cardVisible', e.currentTarget.checked)} />Tampilkan kartu</label>
    <div class="grid grid-cols-12 gap-x-2 gap-y-2">
      <div class="col-span-6"><label class="ins-label">Mulai (detik)<input type="number" class="{ui.input}" min="0" max="180" step="0.1" value={config.cardStartSeconds} on:input={e => { if (Number.isFinite(e.currentTarget.valueAsNumber)) update('cardStartSeconds', e.currentTarget.valueAsNumber); }} /></label></div>
      <div class="col-span-6"><label class="ins-label">Durasi (detik)<input type="number" class="{ui.input}" min="0.1" max="180" step="0.1" disabled={config.cardDurationSeconds === null} value={config.cardDurationSeconds ?? 5} on:input={e => { if (Number.isFinite(e.currentTarget.valueAsNumber)) update('cardDurationSeconds', e.currentTarget.valueAsNumber); }} /></label></div>
    </div>
    <label class="ins-check"><input type="checkbox" checked={config.cardDurationSeconds === null} on:change={e => update('cardDurationSeconds', e.currentTarget.checked ? null : 5)} />Sampai akhir video</label>
    <p class="text-muted-foreground text-xs">Logo tetap terlihat setelah kartu selesai. Badge, judul, kredit, dan footer mengikuti waktu kartu.</p>
    {#if config.cardVisible && config.cardBottom < REELS_CAPTION_ZONE}
      <!-- The apps cover the bottom 420 px with the caption, account and buttons. -->
      <div class="grid gap-2 rounded-lg border border-amber-500/50 bg-amber-500/10 p-3 text-xs" role="note">
        <p><strong>Bagian bawah kartu tertutup di Instagram/TikTok.</strong> Kartu turun {REELS_CAPTION_ZONE - config.cardBottom} px ke area caption (420 px terbawah layar), jadi baris bawah kartu tidak terlihat di aplikasi. Nyalakan "Ruler caption" untuk melihatnya.</p>
        <button type="button" class="justify-self-start rounded-md border bg-background px-3 py-1.5 font-medium" on:click={() => update("cardBottom", REELS_SAFE_CARD_BOTTOM)}>Naikkan ke area aman</button>
      </div>
    {/if}
  {:else}
    {#each groups as group}
      <details class="ins-details" open={group === 'Kartu' || group === 'Media'} data-task={taskForGroup(group)} data-task-adv on:focusin={() => reelsCardSelection.set(reelsCardPartForGroup(group))}>
        <summary>{group}</summary>
        <div class="grid grid-cols-12 gap-x-2 gap-y-2">
          {#each fields.filter(f => f.group === group) as field}
            <div class={field.type === 'checkbox' ? 'col-span-12' : 'col-span-6'}>
              {#if field.type === 'checkbox'}
                <label class="ins-check"><input type="checkbox" checked={config[field.key]} on:change={e => update(field.key, e.currentTarget.checked)} />{field.label}</label>
              {:else if field.type === 'select'}
                <label class="ins-label">{field.label}<select class="{ui.select}" value={config[field.key]} on:change={e => update(field.key, e.currentTarget.value)}>{#each field.options || [] as option}<option value={option}>{OPTION_LABELS[option] ?? option}</option>{/each}</select></label>
              {:else if field.type === 'color'}
                <HexColorControl label={field.label} value={config[field.key]} on:change={e => update(field.key, e.detail)} />
              {:else}
                <label class="ins-label">{field.label}<input type="number" class="{ui.input}" min={field.min} max={field.max} step={field.step} value={config[field.key]} on:input={e => { if (Number.isFinite(e.currentTarget.valueAsNumber)) update(field.key, e.currentTarget.valueAsNumber); }} /></label>
              {/if}
            </div>
          {/each}
        </div>
      </details>
    {/each}
  {/if}
</div>
