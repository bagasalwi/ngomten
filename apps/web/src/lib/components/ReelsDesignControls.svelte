<script lang="ts">
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { createEventDispatcher } from "svelte";
  import { REELS_DESIGN_FIELDS, reelsDesignKind, resolveReelsDesign } from "@ngomten/template-engine";
  import { reelsDesignPartForGroup, reelsDesignSelection } from "$lib/reels-design-edit";
  import { taskForGroup } from "$lib/editor-tasks";
  import DesignField from "./DesignField.svelte";
  import DesignBrandFields from "./editor/DesignBrandFields.svelte";
  import { footerIsText, isBrandField } from "$lib/brand-parts";
  import { useWorkspaceBrand } from "$lib/workspace-brand";
  import Icon from "./Icon.svelte";
  /** Design fields of a reels design. "media": the clip frames and background; "style": everything else. */
  export let value: Record<string, any>;
  export let section: "media" | "style" = "style";
  const dispatch = createEventDispatcher();
  const workspaceBrand = useWorkspaceBrand();
  const MEDIA_GROUPS = ["Latar", "Video", "Media A", "Media B", "Bingkai", "Media"];
  const TITLES: Record<string, string> = { Video: "Bingkai video", "Media A": "Bingkai media A", "Media B": "Bingkai media B", Bingkai: "Sudut & giliran", Media: "Foto", "Teks fakta": "Teks fakta" };
  $: config = resolveReelsDesign(value);
  $: kind = reelsDesignKind(config);
  // A field with `when` shows only while the other field has that value (e.g. the background colour).
  $: fields = REELS_DESIGN_FIELDS[kind].filter((f) => !isBrandField(f, footerIsText(config.footerType, $workspaceBrand)) && (section === "media") === MEDIA_GROUPS.includes(f.group) && (!f.when || config[f.when.key] === f.when.equals));
  $: groups = [...new Set(fields.map((f) => f.group))];
  const FRAME_RESET: Record<string, Record<string, number>> = {
    quote: { boxX: 0, mediaFocusX: 50, mediaFocusY: 50, mediaZoom: 1 },
    facts: { boxX: 0, mediaFocusX: 50, mediaFocusY: 50, mediaZoom: 1 },
    compare: { frameAX: 0, focusAX: 50, focusAY: 50, zoomA: 1, frameBX: 0, focusBX: 50, focusBY: 50, zoomB: 1 },
  };
  $: framingMoved = Object.entries(FRAME_RESET[kind]).some(([key, reset]) => config[key] !== reset);
  function update(key: string, next: unknown) { dispatch("change", { ...value, [key]: next }); }
  // Open/closed per group as the user left it: `groups` is rebuilt on every change (the `when`
  // filter reads config), which would otherwise fold the group being edited back to its default.
  let openGroups: Record<string, boolean> = {};
  const isOpen = (open: Record<string, boolean>, group: string, first: string) =>
    open[`${kind}:${group}`] ?? (section === "media" ? group !== "Media" : group === first);
  function focusGroup(group: string) {
    const part = reelsDesignPartForGroup(kind, group);
    if (part) reelsDesignSelection.set(part);
  }
</script>

<div class="ins-section">
  <div class="ins-heading" data-task={section === "media" ? "media" : undefined} data-task-adv>
    <h3>{section === "media" ? "Bingkai & latar" : "Gaya tampilan"}</h3>
    {#if section === "media"}
      <button type="button" class="{buttonVariants({ variant: "outline", size: "sm" })}" title="Kembalikan posisi, fokus, dan zoom media" disabled={!framingMoved} on:click={() => dispatch("change", { ...value, ...FRAME_RESET[kind] })}><Icon name="refresh" size={13} />Reset</button>
    {/if}
  </div>
  {#if section === "media"}<p class="text-muted-foreground text-xs" data-task="media" data-task-adv>Media dipotong mengisi bingkainya. Atur fokus dan zoom untuk memilih bagian yang tampil, atau geser dan tarik sudut bingkai langsung di pratinjau.</p>{/if}
  {#if section === "style"}<DesignBrandFields fields={REELS_DESIGN_FIELDS[kind]} {config} onpatch={(patch) => dispatch("change", { ...value, ...patch })} onpart={focusGroup} />{/if}
  {#each groups as group (group)}
    <!-- Focusing a field selects the element it edits in the preview. -->
    <details class="ins-details" open={isOpen(openGroups, group, groups[0])} data-task={taskForGroup(group) ?? (section === "media" ? "media" : undefined)} data-task-adv on:toggle={(e) => { openGroups[`${kind}:${group}`] = e.currentTarget.open; }} on:focusin={() => focusGroup(group)}>
      <summary>{TITLES[group] || group}</summary>
      <div class="grid grid-cols-12 gap-x-2 gap-y-2">
        {#each fields.filter((f) => f.group === group) as field (field.key)}
          <DesignField {field} value={config[field.key]} onchange={(next) => update(field.key, next)} />
        {/each}
      </div>
    </details>
  {/each}
</div>
