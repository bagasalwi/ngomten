<script lang="ts">
  import { onMount } from "svelte";
  import { workspaceHeight } from "$lib/workspace-height";
  import Icon from "./Icon.svelte";

  type StudioTab = { id: string; label: string };

  /** Inspector sections. Both editors use the same names: Template, Teks, Media & Gaya. */
  export let tabs: StudioTab[] = [];
  export let activeTab = "";
  /** Accessible name of the studio region, e.g. "Studio reels". */
  export let label = "Studio";
  /** Root element, exposed so editors can request fullscreen on it. */
  export let element: HTMLElement | undefined = undefined;
  /** Extra class for the preview panel (kept for existing selectors). */
  export let previewClass = "";
  /** Desktop width of the preview column: "narrow" for 9:16, "wide" for 4:5. */
  export let stageWidth: "narrow" | "wide" = "narrow";
  /** Tab that holds template choices; it stays a separate view in split mode. */
  export let templateTab = "";
  /** Tab selected when leaving the template view in split mode. */
  export let editTab = "";
  /**
   * True when the desktop inspector is wide enough to show the edit panels
   * side by side. Editors bind it and render their sections in two columns.
   */
  export let split = false;
  /** Easy mode: the preview leads (left from 768px, already first on phones) and gets more room. */
  export let previewFirst = false;

  let inspector: HTMLElement;
  /** Set on mount (browser only); null during SSR, where split stays false. */
  let desktop: MediaQueryList | null = null;
  function update() { split = !!desktop?.matches && !!templateTab && (inspector?.clientWidth || 0) >= 760; }
  onMount(() => {
    desktop = window.matchMedia("(min-width: 1200px) and (min-height: 680px)");
    const media = desktop;
    const observer = new ResizeObserver(update);
    observer.observe(inspector);
    media.addEventListener("change", update);
    update();
    return () => { observer.disconnect(); media.removeEventListener("change", update); };
  });
  // Re-evaluate when the template tab comes or goes (easy mode has none, so it never splits).
  $: templateTab, update();
  // The template view opens from the toolbar's template button, not from a tab: one tab layer less.
  // Split (wide desktop) shows the edit sections side by side, so it needs no tabs at all.
  $: visibleTabs = split ? [] : tabs.filter((tab) => tab.id !== templateTab);
  $: inTemplateView = !!templateTab && activeTab === templateTab;
  /** Where "Kembali ke edit" returns: the last edit section, else editTab. */
  let lastEditTab = "";
  $: if (activeTab && activeTab !== templateTab) lastEditTab = activeTab;
  function leaveTemplateView() { activeTab = lastEditTab || editTab || tabs.find((tab) => tab.id !== templateTab)?.id || ""; }
  // Inline so Svelte tracks split/activeTab as dependencies of the markup.
  $: selectedTabId = split && activeTab !== templateTab ? editTab : activeTab;

  const uid = Math.random().toString(36).slice(2, 8);
  let previewOpen = true;

  function onTabKeydown(event: KeyboardEvent, index: number) {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const next = visibleTabs[(index + (event.key === "ArrowRight" ? 1 : -1) + visibleTabs.length) % visibleTabs.length];
    activeTab = next.id;
    document.getElementById(`studio-tab-${uid}-${next.id}`)?.focus();
  }
</script>

<section class="studio" data-stage={stageWidth} data-preview-first={previewFirst || undefined} aria-label={label} bind:this={element} use:workspaceHeight>
  <header class="studio-toolbar">
    <div class="studio-toolbar__lead"><slot name="template" /></div>
    <div class="studio-toolbar__format"><slot name="format" /></div>
    <div class="studio-toolbar__status"><slot name="status" /></div>
    <div class="studio-toolbar__actions">
      <slot name="menu" />
      <div class="studio-toolbar__primary"><slot name="action" /></div>
    </div>
  </header>

  <div class="studio-notices"><slot name="notices" /></div>

  <div class="studio-body">
    <div class="studio-stage" class:is-collapsed={!previewOpen}>
      <button type="button" class="studio-stage__toggle" aria-expanded={previewOpen} aria-label={previewOpen ? "Sembunyikan preview" : "Tampilkan preview"} on:click={() => (previewOpen = !previewOpen)}>
        <Icon name={previewOpen ? "chevron-up" : "chevron-down"} size={16} />
        <span class:visually-hidden={previewOpen}>{previewOpen ? "Sembunyikan preview" : "Tampilkan preview"}</span>
      </button>
      <div class="studio-preview {previewClass}" data-preview-panel data-fit-container hidden={!previewOpen}>
        <slot name="preview" />
      </div>
      <slot name="filmstrip" />
      <slot name="results" />
    </div>

    <aside class="studio-inspector" class:is-split={split && activeTab !== templateTab} aria-label="Pengaturan desain" bind:this={inspector}>
      {#if inTemplateView}
        <div class="studio-template-head">
          <h3 class="studio-template-head__title">Pilih template</h3>
          <button type="button" class="btn btn-sm btn-ghost-secondary" on:click={leaveTemplateView}><Icon name="arrow-left" size={15} class="me-1" />Kembali ke edit</button>
        </div>
      {:else if visibleTabs.length > 1}
        <div class="nav nav-tabs studio-tabs" role="tablist" aria-label="Bagian pengaturan">
          {#each visibleTabs as tab, index (tab.id)}
            <button
              type="button"
              class="nav-link"
              class:active={selectedTabId === tab.id}
              role="tab"
              id={`studio-tab-${uid}-${tab.id}`}
              aria-selected={selectedTabId === tab.id}
              aria-controls={`studio-panel-${uid}`}
              tabindex={selectedTabId === tab.id ? 0 : -1}
              on:click={() => (activeTab = tab.id)}
              on:keydown={(event) => onTabKeydown(event, index)}
            >{tab.label}</button>
          {/each}
        </div>
      {/if}
      <div class="studio-inspector__body" id={`studio-panel-${uid}`} role={!inTemplateView && visibleTabs.length > 1 ? "tabpanel" : undefined} aria-labelledby={!inTemplateView && visibleTabs.length > 1 ? `studio-tab-${uid}-${selectedTabId}` : undefined} tabindex="-1">
        <slot name="inspector" />
      </div>
    </aside>
  </div>
</section>

<style>
  .studio { display: flex; flex-direction: column; gap: .75rem; min-width: 0; }
  .studio:fullscreen { box-sizing: border-box; height: 100dvh; padding: .75rem; overflow: auto; background: var(--tblr-body-bg); }

  /* Toolbar: template · format/pager · save status · menu + primary action, in that order everywhere. */
  .studio-toolbar {
    display: flex; flex-wrap: wrap; align-items: center; gap: .5rem .75rem;
    padding: .5rem .5rem .5rem .75rem; border: 1px solid var(--tblr-border-color); border-radius: 1rem;
    background: var(--tblr-bg-surface);
  }
  .studio-toolbar__lead { display: flex; min-width: 0; align-items: center; gap: .5rem; }
  .studio-toolbar__format { display: flex; align-items: center; gap: .5rem; }
  .studio-toolbar__status { display: flex; min-width: 0; flex: 1; align-items: center; color: var(--tblr-secondary-color); font-size: .75rem; }
  .studio-toolbar__actions { display: flex; align-items: center; gap: .5rem; margin-left: auto; }
  .studio-toolbar__primary { display: flex; }
  .studio-toolbar__primary:empty { display: none; }
  /* Toolbar controls hug their content instead of stretching. */
  .studio-toolbar :global(.seg) { grid-auto-columns: max-content; }
  .studio-toolbar :global(.seg button) { min-width: 2.75rem; padding-inline: .65rem; }

  .studio-body { display: grid; grid-template-columns: minmax(0, 1fr); gap: .75rem; min-width: 0; }
  .studio-stage { display: flex; min-width: 0; flex-direction: column; gap: .75rem; }
  .studio-stage__toggle { display: none; }
  .studio-preview {
    display: flex; min-width: 0; min-height: 0; flex-direction: column; align-items: stretch; gap: .5rem;
    padding: .75rem; border: 1px solid var(--tblr-border-color); border-radius: 1rem; background: var(--tblr-bg-surface-secondary);
  }
  .studio-preview[hidden] { display: none; }

  .studio-inspector { display: flex; min-width: 0; flex-direction: column; border: 1px solid var(--tblr-border-color); border-radius: 1rem; background: var(--tblr-bg-surface); }
  .studio-template-head { display: flex; min-height: 3rem; align-items: center; justify-content: space-between; gap: .5rem; padding: .25rem .5rem .25rem 1rem; border-bottom: 1px solid var(--tblr-border-color); }
  .studio-template-head__title { margin: 0; font-size: .8125rem; font-weight: 700; }
  /* Same language as the page tabs (Desain · Caption · Sumber): no boxes, an ink underline marks the active tab. */
  .studio-tabs { flex-wrap: nowrap; justify-content: flex-start; gap: 0; padding-inline: .5rem; border-bottom: 1px solid var(--tblr-border-color); }
  .studio-tabs .nav-link { flex: 0 0 auto; }
  /* Phones: tabs share the width like the page tabs above them. */
  @media (max-width: 767.98px) { .studio-tabs .nav-link { flex: 1 1 0; justify-content: center; } }
  .studio-tabs .nav-link {
    min-height: 3rem; margin: 0; padding: .5rem .75rem; border: 0; border-radius: 0; background: transparent;
    color: var(--tblr-secondary-color); font-size: .8125rem; font-weight: 650; white-space: nowrap;
    box-shadow: inset 0 -2px transparent; transition: color 160ms var(--ease-out, ease), box-shadow 160ms var(--ease-out, ease);
  }
  .studio-tabs .nav-link:hover { color: var(--tblr-body-color); }
  .studio-tabs .nav-link.active { background: transparent; color: var(--tblr-body-color); box-shadow: inset 0 -2px var(--tblr-body-color); }
  .studio-tabs .nav-link:focus-visible { outline: 2px solid var(--tblr-primary); outline-offset: -2px; }
  /* Extra room at the end so the last control never sits against the panel edge. */
  .studio-inspector__body { min-width: 0; padding: 1rem 1rem 2.5rem; scroll-padding-bottom: 2.5rem; }
  .studio-inspector__body:focus { outline: none; }

  /* Phones: the preview stays in view while editing, below the app bar. */
  @media (max-width: 767px) {
    .studio-toolbar { padding: .5rem; }
    /* The save state never shrinks below its text; without room it wraps to the next row. */
    .studio-toolbar__status { flex: 1 0 auto; }
    .studio-toolbar__primary { display: none; }
    .studio-stage {
      position: sticky; top: var(--app-topbar-height, 4.25rem); z-index: 20; gap: .5rem;
      /* Bleeds to the screen edge by exactly the container gutter (Tabler: half of --tblr-gutter-x). */
      margin-inline: calc(var(--tblr-gutter-x, 1rem) * -.5); padding: .5rem calc(var(--tblr-gutter-x, 1rem) * .5); background: color-mix(in srgb, var(--tblr-body-bg) 96%, transparent);
      backdrop-filter: blur(12px); border-bottom: 1px solid var(--tblr-border-color);
    }
    .studio-stage__toggle {
      position: absolute; top: 1rem; right: 1.5rem; z-index: 2;
      display: inline-flex; min-width: 2.75rem; min-height: 2.75rem; align-items: center; justify-content: center; gap: .35rem;
      border: 1px solid var(--tblr-border-color); border-radius: .75rem; background: var(--tblr-bg-surface);
      color: var(--tblr-body-color); font-size: .8125rem; font-weight: 650;
    }
    .studio-stage.is-collapsed .studio-stage__toggle { position: static; align-self: stretch; border-style: dashed; }
    /* Half the screen: the design is readable (about 175 px wide for 9:16 on a 375×812 phone) and
       about 260 px stay free for the fields between the sticky preview and the action dock. */
    .studio-preview { --fit-bounded: 1; height: min(50dvh, 28rem); padding: .5rem 3.5rem .5rem .5rem; }
    .studio-stage :global(.studio-results) { display: none; }
    .studio-stage:has(:global(.carousel-filmstrip)) .studio-preview { height: min(42dvh, 24rem); }
    .studio-inspector { border-radius: 1rem; }
    .studio-inspector__body { padding: .875rem .875rem 2rem; }
  }

  /* Tablet: preview beside the inspector, page scrolls naturally. */
  @media (min-width: 768px) {
    .studio-body { grid-template-columns: minmax(19rem, 24rem) minmax(0, 1fr); grid-template-areas: "inspector stage"; align-items: start; }
    .studio-stage { grid-area: stage; position: sticky; top: 5rem; }
    .studio-inspector { grid-area: inspector; }
  }

  @media (min-width: 768px) {
    .studio[data-preview-first] .studio-body { grid-template-columns: minmax(0, 1fr) minmax(19rem, 26rem); grid-template-areas: "stage inspector"; }
  }

  .studio-notices { display: grid; gap: .5rem; min-width: 0; }
  .studio-notices:empty { display: none; }

  /* Desktop workspace: one screen. Editing gets the width; the preview is a
     column sized to its canvas on the right. */
  @media (min-width: 1200px) and (min-height: 680px) {
    .studio {
      --stage-width: clamp(21rem, 24vw, 28rem);
      display: grid; height: var(--workspace-height); min-height: 0; gap: .75rem;
      grid-template-columns: minmax(0, 1fr) var(--stage-width);
      grid-template-rows: auto auto minmax(0, 1fr);
      grid-template-areas: "toolbar stage" "notices stage" "inspector stage";
    }
    .studio[data-stage="wide"] { --stage-width: clamp(24rem, 32vw, 36rem); }
    .studio[data-preview-first] {
      --stage-width: clamp(22rem, 30vw, 32rem);
      grid-template-columns: var(--stage-width) minmax(0, 1fr);
      grid-template-areas: "stage toolbar" "stage notices" "stage inspector";
    }
    .studio-toolbar { grid-area: toolbar; flex-wrap: nowrap; }
    .studio-notices { grid-area: notices; max-height: 9rem; overflow-y: auto; }
    .studio-body { display: contents; }
    .studio-stage { grid-area: stage; position: static; min-height: 0; }
    .studio-preview { --fit-bounded: 1; flex: 1; }
    .studio-inspector { grid-area: inspector; min-height: 0; overflow: hidden; }
    .studio-tabs { flex-shrink: 0; }
    .studio-inspector__body { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; scrollbar-gutter: stable; }
    /* Split: the editor's two columns scroll on their own. */
    .studio-inspector.is-split .studio-inspector__body { display: flex; padding: 0; overflow: hidden; }
  }
</style>
