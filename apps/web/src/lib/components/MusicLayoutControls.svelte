<script lang="ts">
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { ui } from "$lib/ui-classes";
  import { createEventDispatcher } from "svelte";
  import { MUSIC_LAYOUT_FIELDS, musicLayoutKind, resolveMusicLayout } from "@mokusocial/template-engine";
  import { musicLayoutPartForGroup, musicLayoutSelection } from "$lib/music-layout-edit";
  import { taskForGroup } from "$lib/editor-tasks";
  import HexColorControl from "./HexColorControl.svelte";
  import LyricsFontPicker from "./LyricsFontPicker.svelte";
  import Icon from "./Icon.svelte";
  /** Design fields of a music layout. "media": the clip's frame and background; "style": everything else. */
  export let value: Record<string, any>;
  export let section: "media" | "style" = "style";
  const dispatch = createEventDispatcher();
  const MEDIA_GROUPS = ["Sampul", "Video", "Piringan", "Latar", "Media"];
  $: config = resolveMusicLayout(value);
  $: kind = musicLayoutKind(config);
  // The anime label is chosen in the text panel (MusicLayoutPanel).
  $: fields = MUSIC_LAYOUT_FIELDS[kind].filter((f) => f.key !== "themeType" && (section === "media") === MEDIA_GROUPS.includes(f.group));
  // Lyrics first in Media & Gaya: it is what editors tune most.
  $: groups = [...new Set(fields.map((f) => f.group))].sort((a, b) => (a === "Lirik" ? -1 : b === "Lirik" ? 1 : 0));
  $: sampleLine = (config.lyrics?.lines || []).find((line: any) => line?.text?.trim()) || { text: "夜に駆ける", romanized: "Yoru ni kakeru" };
  $: frameMoved = config.boxX !== 0 || config.mediaFocusX !== 50 || config.mediaFocusY !== 50;
  function update(key: string, next: unknown) { dispatch("change", { ...value, [key]: next }); }
  function focusGroup(group: string) {
    const part = musicLayoutPartForGroup(kind, group);
    if (part) musicLayoutSelection.set(part);
  }
</script>

<div class="ins-section">
  <div class="ins-heading" data-task={section === "media" ? "media" : undefined} data-task-adv>
    <h3>{section === "media" ? "Bingkai video" : "Gaya lirik & tampilan"}</h3>
    {#if section === "media"}
      <button type="button" class="{buttonVariants({ variant: "outline", size: "sm" })}" title="Kembalikan posisi dan fokus video" disabled={!frameMoved} on:click={() => dispatch("change", { ...value, boxX: 0, mediaFocusX: 50, mediaFocusY: 50 })}><Icon name="refresh" size={13} />Reset</button>
    {/if}
  </div>
  {#if section === "media"}<p class="text-muted-foreground text-xs" data-task="media" data-task-adv>Video dipotong mengisi bingkainya. Atur fokus untuk memilih bagian video yang tampil, atau geser bingkai langsung di preview.</p>{/if}
  {#each groups as group (group)}
    <!-- Focusing a field selects the element it edits in the preview. -->
    <details class="ins-details" open={group === "Lirik" || section === "media"} data-task={taskForGroup(group) ?? (section === "media" ? "media" : undefined)} data-task-adv on:focusin={() => focusGroup(group)}>
      <summary>{group}</summary>
      {#if group === "Lirik"}
        <LyricsFontPicker family={config.lyricsFontFamily} bold={config.lyricsBold} color={config.lyricsTextColor} secondaryColor={config.lyricsSecondaryColor}
          background={kind === "lyric-meaning" ? config.bgColor : "#111111"} sample={sampleLine} on:change={(e) => update("lyricsFontFamily", e.detail)} />
      {/if}
      <div class="grid grid-cols-12 gap-x-2 gap-y-2">
        {#each fields.filter((f) => f.group === group) as field (field.key)}
          <div class={field.type === "checkbox" ? "col-span-12" : field.type === "color" ? "col-span-12 sm:col-span-6" : "col-span-6"}>
            {#if field.type === "checkbox"}
              <label class="ins-check"><input type="checkbox" checked={config[field.key]} on:change={(e) => update(field.key, e.currentTarget.checked)} />{field.label}</label>
            {:else if field.type === "select"}
              <label class="ins-label">{field.label}<select class="{ui.select}" value={config[field.key]} on:change={(e) => update(field.key, e.currentTarget.value)}>{#each field.options || [] as option, i}<option value={option}>{field.optionLabels?.[i] ?? option}</option>{/each}</select></label>
            {:else if field.type === "color"}
              <HexColorControl label={field.label} value={config[field.key]} on:change={(e) => update(field.key, e.detail)} />
            {:else}
              <label class="ins-label">{field.label}<input type="number" class="{ui.input}" min={field.min} max={field.max} step={field.step} value={config[field.key]} on:input={(e) => { if (Number.isFinite(e.currentTarget.valueAsNumber)) update(field.key, e.currentTarget.valueAsNumber); }} /></label>
            {/if}
          </div>
        {/each}
      </div>
    </details>
  {/each}
</div>
