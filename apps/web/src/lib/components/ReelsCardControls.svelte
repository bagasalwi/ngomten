<script lang="ts">
  import { ui } from "$lib/ui-classes";
  import { createEventDispatcher } from "svelte";
  import { REELS_CARD_FIELDS, resolveReelsCard } from "@mokusocial/template-engine";
  import { reelsCardPartForGroup, reelsCardSelection } from "$lib/card-reels-edit";
  import { taskForGroup } from "$lib/editor-tasks";
  export let value: Record<string, any>;
  export let section: "style" | "media" | "timing" = "style";
  const dispatch = createEventDispatcher();
  $: config = resolveReelsCard(value);
  // Horizontal media offset lives with size and position in the editor's "Bingkai video" section.
  $: fields = REELS_CARD_FIELDS.filter(f => f.key !== "mediaOffsetX" && (section === "media" ? f.group === "Media" : f.group !== "Media"));
  $: groups = [...new Set(fields.map(f => f.group))];
  function update(key: string, next: unknown) { dispatch("change", { ...value, [key]: next }); }
</script>

<!-- Focusing a field selects the element it sizes in the preview (the card for timing and text groups). -->
<div class="ins-section" data-task={section === "timing" ? "kartu" : undefined} on:focusin={() => { if (section === "timing") reelsCardSelection.set("card"); }}>
  {#if section === "timing"}
    <div class="ins-heading"><h3>Waktu kartu</h3></div>
    <label class="flex items-center gap-2 mb-0"><input type="checkbox" class="{ui.checkbox}" checked={config.cardVisible} on:change={e => update('cardVisible', e.currentTarget.checked)} /><span class="text-sm">Tampilkan kartu</span></label>
    <div class="grid grid-cols-12 gap-x-2 gap-y-2">
      <div class="col-span-6"><label class="ins-label">Mulai (detik)<input type="number" class="{ui.input}" min="0" max="180" step="0.1" value={config.cardStartSeconds} on:input={e => update('cardStartSeconds', e.currentTarget.valueAsNumber)} /></label></div>
      <div class="col-span-6"><label class="ins-label">Durasi (detik)<input type="number" class="{ui.input}" min="0.1" max="180" step="0.1" disabled={config.cardDurationSeconds === null} value={config.cardDurationSeconds ?? 5} on:input={e => update('cardDurationSeconds', e.currentTarget.valueAsNumber)} /></label></div>
    </div>
    <label class="flex items-center gap-2 mb-0"><input type="checkbox" class="{ui.checkbox}" checked={config.cardDurationSeconds === null} on:change={e => update('cardDurationSeconds', e.currentTarget.checked ? null : 5)} /><span class="text-sm">Sampai akhir video</span></label>
    <p class="text-muted-foreground text-xs">Logo tetap terlihat setelah kartu selesai. Badge, judul, kredit, dan footer mengikuti waktu kartu.</p>
  {:else}
    {#each groups as group}
      <details class="ins-details" open={group === 'Kartu' || group === 'Media'} data-task={taskForGroup(group)} data-task-adv on:focusin={() => reelsCardSelection.set(reelsCardPartForGroup(group))}>
        <summary>{group}</summary>
        <div class="grid grid-cols-12 gap-x-2 gap-y-2">
          {#each fields.filter(f => f.group === group) as field}
            <div class={field.type === 'checkbox' ? 'col-span-12' : 'col-span-6'}>
              {#if field.type === 'checkbox'}
                <label class="flex items-center gap-2 mb-0"><input type="checkbox" class="{ui.checkbox}" checked={config[field.key]} on:change={e => update(field.key, e.currentTarget.checked)} /><span class="text-sm">{field.label}</span></label>
              {:else if field.type === 'select'}
                <label class="ins-label">{field.label}<select class="{ui.select}" value={config[field.key]} on:change={e => update(field.key, e.currentTarget.value)}>{#each field.options || [] as option}<option value={option}>{option}</option>{/each}</select></label>
              {:else if field.type === 'color'}
                <label class="ins-label">{field.label}<input type="color" class="{ui.color} w-full" value={config[field.key]} on:input={e => update(field.key, e.currentTarget.value)} /></label>
              {:else}
                <label class="ins-label">{field.label}<input type="number" class="{ui.input}" min={field.min} max={field.max} step={field.step} value={config[field.key]} on:input={e => update(field.key, e.currentTarget.valueAsNumber)} /></label>
              {/if}
            </div>
          {/each}
        </div>
      </details>
    {/each}
  {/if}
</div>
