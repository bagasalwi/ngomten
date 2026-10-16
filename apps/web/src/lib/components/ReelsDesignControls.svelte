<script lang="ts">
  import { createEventDispatcher } from "svelte";
  import { REELS_DESIGN_FIELDS, reelsDesignKind, resolveReelsDesign } from "@mokusocial/template-engine";
  import { reelsDesignPartForGroup, reelsDesignSelection } from "$lib/reels-design-edit";
  import HexColorControl from "./HexColorControl.svelte";
  import Icon from "./Icon.svelte";
  /** Design fields of a reels design. "media": the clip frames and background; "style": everything else. */
  export let value: Record<string, any>;
  export let section: "media" | "style" = "style";
  const dispatch = createEventDispatcher();
  const MEDIA_GROUPS = ["Latar", "Video", "Media A", "Media B", "Bingkai", "Media"];
  const TITLES: Record<string, string> = { Video: "Bingkai video", "Media A": "Bingkai media A", "Media B": "Bingkai media B", Bingkai: "Sudut & giliran", Media: "Foto", "Teks fakta": "Teks fakta" };
  $: config = resolveReelsDesign(value);
  $: kind = reelsDesignKind(config);
  // A field with `when` shows only while the other field has that value (e.g. the background colour).
  $: fields = REELS_DESIGN_FIELDS[kind].filter((f) => (section === "media") === MEDIA_GROUPS.includes(f.group) && (!f.when || config[f.when.key] === f.when.equals));
  $: groups = [...new Set(fields.map((f) => f.group))];
  const FRAME_RESET: Record<string, Record<string, number>> = {
    quote: { boxX: 0, mediaFocusX: 50, mediaFocusY: 50, mediaZoom: 1 },
    facts: { boxX: 0, mediaFocusX: 50, mediaFocusY: 50, mediaZoom: 1 },
    compare: { frameAX: 0, focusAX: 50, focusAY: 50, zoomA: 1, frameBX: 0, focusBX: 50, focusBY: 50, zoomB: 1 },
  };
  $: framingMoved = Object.entries(FRAME_RESET[kind]).some(([key, reset]) => config[key] !== reset);
  function update(key: string, next: unknown) { dispatch("change", { ...value, [key]: next }); }
  function focusGroup(group: string) {
    const part = reelsDesignPartForGroup(kind, group);
    if (part) reelsDesignSelection.set(part);
  }
</script>

<div class="ins-section">
  <div class="ins-heading">
    <h3>{section === "media" ? "Bingkai & latar" : "Gaya tampilan"}</h3>
    {#if section === "media"}
      <button type="button" class="btn btn-sm btn-outline-secondary" title="Kembalikan posisi, fokus, dan zoom media" disabled={!framingMoved} on:click={() => dispatch("change", { ...value, ...FRAME_RESET[kind] })}><Icon name="refresh" size={13} />Reset</button>
    {/if}
  </div>
  {#if section === "media"}<p class="form-hint">Media dipotong mengisi bingkainya. Atur fokus dan zoom untuk memilih bagian yang tampil, atau geser dan tarik sudut bingkai langsung di preview.</p>{/if}
  {#each groups as group (group)}
    <!-- Focusing a field selects the element it edits in the preview. -->
    <details class="ins-details" open={section === "media" ? group !== "Media" : group === groups[0]} on:focusin={() => focusGroup(group)}>
      <summary>{TITLES[group] || group}</summary>
      <div class="row g-2">
        {#each fields.filter((f) => f.group === group) as field (field.key)}
          <div class={field.type === "checkbox" ? "col-12" : field.type === "color" ? "col-12 col-sm-6" : "col-6"}>
            {#if field.type === "checkbox"}
              <label class="ins-check"><input type="checkbox" checked={config[field.key]} on:change={(e) => update(field.key, e.currentTarget.checked)} />{field.label}</label>
            {:else if field.type === "select"}
              <label class="ins-label">{field.label}<select class="form-select" value={config[field.key]} on:change={(e) => update(field.key, e.currentTarget.value)}>{#each field.options || [] as option, i}<option value={option}>{field.optionLabels?.[i] ?? option}</option>{/each}</select></label>
            {:else if field.type === "color"}
              <HexColorControl label={field.label} value={config[field.key]} on:change={(e) => update(field.key, e.detail)} />
            {:else}
              <label class="ins-label">{field.label}<input type="number" class="form-control" min={field.min} max={field.max} step={field.step} value={config[field.key]} on:input={(e) => { if (Number.isFinite(e.currentTarget.valueAsNumber)) update(field.key, e.currentTarget.valueAsNumber); }} /></label>
            {/if}
          </div>
        {/each}
      </div>
    </details>
  {/each}
</div>
