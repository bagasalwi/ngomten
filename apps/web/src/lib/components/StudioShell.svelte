<script lang="ts">
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { getContext, onMount, tick } from "svelte";
  import { readable, type Readable } from "svelte/store";
  import { EDITOR_CHROME_CONTEXT, EDITOR_LAYOUT_CONTEXT, type EditorChrome, type EditorLayout } from "$lib/editor-layout";
  import MoreMenu from "./MoreMenu.svelte";
  import { workspaceHeight } from "$lib/workspace-height";
  import Icon from "./Icon.svelte";
  import { ui } from "$lib/ui-classes";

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
  /**
   * Phones: the "Gambar" task. Opens the editor's image picker when given, else shows the media
   * section (the tab after Teks).
   */
  export let imageTask: (() => void) | null = null;
  /**
   * Tasks layout: the rail's "Gambar" shows the editor's image panel (sections marked
   * [data-task-image], in the style tab) instead of opening the picker straight away.
   */
  export let imagePanel = false;

  let inspector: HTMLElement;
  /** Set on mount (browser only); null during SSR, where split stays false. */
  let desktop: MediaQueryList | null = null;
  // The redesign layout ("tasks"): rail + preview + one panel on desktop, bottom bar + sheet on phones.
  const layoutStore = getContext<Readable<EditorLayout> | undefined>(EDITOR_LAYOUT_CONTEXT) ?? readable<EditorLayout>("classic");
  $: tasksLayout = $layoutStore === "tasks";
  // The full-page editor's own header (title, menu of the content page) when the page gives one.
  const chromeStore = getContext<Readable<EditorChrome> | undefined>(EDITOR_CHROME_CONTEXT) ?? readable<EditorChrome | null>(null);
  $: chrome = tasksLayout ? $chromeStore : null;
  function update() { split = !tasksLayout && !!desktop?.matches && !!templateTab && (inspector?.clientWidth || 0) >= 760; }
  $: tasksLayout, update();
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

  // Desktop (tasks): rail · preview · panel widths in percent, resizable by the two handles.
  const COLS_KEY = "mokusocial_editor_cols";
  const DEFAULT_COLS = [25, 35, 40];
  /** Smallest widths in px: rail, preview, panel. */
  const MIN_COLS = [160, 288, 320];
  let cols = [...DEFAULT_COLS];
  let resizing = -1;
  onMount(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(COLS_KEY) || "null");
      if (Array.isArray(saved) && saved.length === 3 && saved.every((n) => typeof n === "number" && n > 0)) cols = saved;
    } catch { /* storage blocked: keep the defaults */ }
  });
  function saveCols() { try { localStorage.setItem(COLS_KEY, JSON.stringify(cols)); } catch { /* not kept */ } }
  /** Width of the three columns together, without the handles. */
  function columnsWidth() {
    const parts = [".studio-rail", ".studio-stage", ".studio-inspector"].map((sel) => element?.querySelector<HTMLElement>(sel)?.getBoundingClientRect().width || 0);
    return parts.reduce((a, b) => a + b, 0) || 1;
  }
  /** Moves the border after column `index` by `delta` percent, keeping both neighbours above their minimum. */
  function moveSplit(index: number, delta: number, from = cols) {
    const total = columnsWidth();
    const min = MIN_COLS.map((px) => (px / total) * 100);
    const next = [...from];
    const pair = from[index] + from[index + 1];
    next[index] = Math.min(Math.max(from[index] + delta, min[index]), pair - min[index + 1]);
    next[index + 1] = pair - next[index];
    cols = next.map((n) => Math.round(n * 10) / 10);
  }
  let dragStart = { x: 0, cols: [...DEFAULT_COLS], total: 1 };
  function startSplit(event: PointerEvent, index: number) {
    if (event.button !== 0) return;
    event.preventDefault();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    resizing = index;
    dragStart = { x: event.clientX, cols: [...cols], total: columnsWidth() };
  }
  function dragSplit(event: PointerEvent, index: number) {
    if (resizing !== index) return;
    moveSplit(index, ((event.clientX - dragStart.x) / dragStart.total) * 100, dragStart.cols);
  }
  function endSplit() { if (resizing < 0) return; resizing = -1; saveCols(); }
  function keySplit(event: KeyboardEvent, index: number) {
    const step = event.shiftKey ? 5 : 2;
    if (event.key === "ArrowLeft") moveSplit(index, -step);
    else if (event.key === "ArrowRight") moveSplit(index, step);
    else if (event.key === "Home") cols = [...DEFAULT_COLS];
    else return;
    event.preventDefault();
    saveCols();
  }
  function resetCols() { cols = [...DEFAULT_COLS]; saveCols(); }

  const uid = Math.random().toString(36).slice(2, 8);
  let previewOpen = true;

  // Phones: four tasks under the preview instead of the tab row (Gambar · Teks · Template · Gaya).
  $: textTab = editTab || tabs.find((tab) => tab.id !== templateTab)?.id || "";
  $: styleTab = tabs.find((tab) => tab.id !== templateTab && tab.id !== textTab)?.id || textTab;
  $: tasks = [
    { id: "image", label: "Gambar", icon: "image", on: false },
    { id: textTab, label: "Teks", icon: "pen", on: activeTab === textTab },
    ...(templateTab ? [{ id: templateTab, label: "Template", icon: "templates", on: inTemplateView }] : []),
    { id: styleTab, label: "Gaya", icon: "palette", on: activeTab === styleTab && styleTab !== textTab },
  ].filter((task) => task.id);
  async function runTask(id: string) {
    if (id === "image") {
      if (imageTask) { imageTask(); return; }
      activeTab = styleTab;
      await tick();
      inspector?.querySelector<HTMLElement>("[data-task-image]")?.scrollIntoView({ block: "start", behavior: "smooth" });
      return;
    }
    activeTab = id;
    await tick();
    if (id === textTab) inspector?.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  // The redesign layout's four tasks. Gambar opens the editor's image picker when it has one.
  $: designTasks = [
    { id: "image", label: "Gambar", hint: "Ganti & atur posisi", icon: "image", on: !inTemplateView && taskView === "gambar" },
    { id: textTab, label: "Judul", hint: "Teks judul, ukuran, warna", icon: "pen", on: !inTemplateView && taskView === "judul" },
    ...(templateTab ? [{ id: templateTab, label: "Template", hint: "Desain & ukuran", icon: "templates", on: inTemplateView }] : []),
    { id: "lainnya", label: "Lainnya", hint: "Kategori, sumber, gaya", icon: "sliders", on: !inTemplateView && otherView },
  ].filter((task) => task.id);
  let sheetOpen = false;
  /** "Gaya lanjutan": the px sliders and number fields of Media & gaya (remembered per browser). */
  let advancedStyle = false;
  onMount(() => {
    try { advancedStyle = localStorage.getItem("mokusocial_style_advanced") === "1"; } catch { /* default off */ }
    return () => sheetObserver?.disconnect();
  });
  function setAdvancedStyle(on: boolean) {
    advancedStyle = on;
    try { localStorage.setItem("mokusocial_style_advanced", on ? "1" : "0"); } catch { /* not kept */ }
  }
  /** Phones: the open sheet's height, so the preview fills exactly the space above it. */
  let sheetHeight = 0;
  let sheetObserver: ResizeObserver | undefined;
  $: if (typeof window !== "undefined" && inspector) {
    sheetObserver?.disconnect();
    if (sheetOpen && tasksLayout) {
      sheetObserver = new ResizeObserver(() => { sheetHeight = Math.round(inspector.getBoundingClientRect().height); });
      sheetObserver.observe(inspector);
    } else sheetHeight = 0;
  }
  /**
   * What the panel shows in the tasks layout: "judul" (only the headline card when the editor has
   * one), "lainnya" (a list), "teks" (the other text fields), "gaya" (media and style).
   */
  let taskView: "judul" | "gambar" | "lainnya" | "teks" | "gaya" = "judul";
  // A tab chosen by the editor itself (e.g. a click in the preview) brings its view along.
  $: if (tasksLayout && !inTemplateView && activeTab === styleTab && styleTab !== textTab && (taskView === "judul" || taskView === "teks")) taskView = "gaya";
  $: if (tasksLayout && !inTemplateView && activeTab === textTab && (taskView === "gaya" || taskView === "gambar")) taskView = "judul";
  $: otherView = taskView === "lainnya" || taskView === "teks" || taskView === "gaya";
  $: sheetTitle = inTemplateView ? "Template" : taskView === "judul" ? "Judul" : taskView === "gambar" ? "Gambar" : taskView === "lainnya" ? "Lainnya" : taskView === "teks" ? "Teks lain" : "Media & gaya";
  async function openOther(view: "teks" | "gaya") {
    taskView = view;
    activeTab = view === "teks" ? textTab : styleTab;
    await tick();
    inspectorBody?.scrollTo({ top: 0 });
  }
  let inspectorBody: HTMLElement;
  const isPhone = () => typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches;
  async function runDesignTask(id: string) {
    if (id === "image" && imagePanel && tasksLayout) {
      taskView = "gambar";
      if (inTemplateView || activeTab !== styleTab) activeTab = styleTab;
      await tick();
      inspectorBody?.scrollTo({ top: 0 });
    } else if (id === "image" && imageTask) { sheetOpen = false; imageTask(); return; }
    else if (id === "lainnya") { taskView = "lainnya"; if (inTemplateView) activeTab = textTab; }
    else if (id === textTab) taskView = "judul";
    if (!(id === "image" && imagePanel && tasksLayout)) await runTask(id === "lainnya" ? activeTab : id);
    if (!isPhone()) return;
    sheetOpen = true;
    // The preview goes to the top (under the app bar) and stays visible above the sheet.
    await tick();
    stageEl?.scrollIntoView({ block: "start", behavior: "smooth" });
  }
  let stageEl: HTMLElement;

  // Phones: while typing in the panel the preview shrinks, so the field stays above the keyboard.
  let typing = false;
  let typingTimer: ReturnType<typeof setTimeout>;
  const isTextField = (node: EventTarget | null) => node instanceof HTMLTextAreaElement || (node instanceof HTMLInputElement && ["text", "search", "url", "number", ""].includes(node.type));
  function onFocusIn(event: FocusEvent) { if (isTextField(event.target)) { clearTimeout(typingTimer); typing = true; } }
  function onFocusOut() { clearTimeout(typingTimer); typingTimer = setTimeout(() => (typing = isTextField(document.activeElement)), 120); }

  function onTabKeydown(event: KeyboardEvent, index: number) {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const next = visibleTabs[(index + (event.key === "ArrowRight" ? 1 : -1) + visibleTabs.length) % visibleTabs.length];
    activeTab = next.id;
    document.getElementById(`studio-tab-${uid}-${next.id}`)?.focus();
  }
</script>

<section class="studio" data-task-view={tasksLayout && !inTemplateView ? taskView : undefined} class:is-tasks={tasksLayout} class:is-sheet={tasksLayout && sheetOpen} class:is-typing={typing} class:show-advanced={advancedStyle} data-stage={stageWidth} data-preview-first={previewFirst || undefined} on:focusin={onFocusIn} on:focusout={onFocusOut} aria-label={label} bind:this={element} use:workspaceHeight style:--sheet-h={sheetHeight ? `${sheetHeight}px` : undefined} style:--col-rail={tasksLayout ? `${cols[0]}fr` : undefined} style:--col-stage={tasksLayout ? `${cols[1]}fr` : undefined} style:--col-inspector={tasksLayout ? `${cols[2]}fr` : undefined}>
  {#if chrome}
    <header class="studio-header">
      <a href={chrome.backHref} class="studio-header__back" aria-label="Kembali ke daftar konten"><Icon name="arrow-left" size={18} /><span class="studio-header__back-label">Konten</span></a>
      <div class="studio-header__title">
        <h1 title={chrome.title}>{chrome.title}</h1>
        <p><span class="studio-header__status"><slot name="status" /></span>{#if chrome.subtitle}<span aria-hidden="true">·</span><span class="truncate">{chrome.subtitle}</span>{/if}</p>
      </div>
      <div class="studio-header__actions">
        {#if chrome.onCaption}<button type="button" class="{buttonVariants({ variant: "outline" })} studio-header__caption" on:click={chrome.onCaption}><Icon name="captions" size={16} />Caption</button>{/if}
        <MoreMenu label="Opsi konten">
          <svelte:fragment slot="trigger"><Icon name="folder" size={18} /><span class="studio-header__menu-label">Konten</span></svelte:fragment>
          {#each chrome.items as item (item.label)}
            <button type="button" role="menuitem" on:click={item.onSelect}><Icon name={item.icon} size={16} />{item.label}</button>
          {/each}
        </MoreMenu>
        <slot name="menu" />
        <div class="studio-header__primary"><slot name="action" /></div>
      </div>
    </header>
  {:else}
  <header class="studio-toolbar">
    <div class="studio-toolbar__lead"><slot name="template" /></div>
    <div class="studio-toolbar__format"><slot name="format" /></div>
    <div class="studio-toolbar__status"><slot name="status" /></div>
    <div class="studio-toolbar__actions">
      <slot name="menu" />
      <div class="studio-toolbar__primary"><slot name="action" /></div>
    </div>
  </header>
  {/if}

  <div class="studio-notices"><slot name="notices" /></div>

  <div class="studio-body">
    {#if tasksLayout}
      <nav class="studio-rail" aria-label="Tugas editor">
        {#each designTasks as task (task.label)}
          <button type="button" class="studio-rail__task" aria-pressed={task.on} on:click={() => runDesignTask(task.id)}>
            <Icon name={task.icon} size={18} />
            <span class="studio-rail__text"><span class="studio-rail__label">{task.label}</span><span class="studio-rail__hint">{task.hint}</span></span>
          </button>
        {/each}
        <p class="studio-rail__note">Klik gambar atau judul di preview untuk langsung mengubahnya.</p>
      </nav>
      <!-- A focusable separator is a widget (arrow keys resize the columns). -->
      <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
      <div class="studio-split studio-split--0" class:is-active={resizing === 0} role="separator" aria-orientation="vertical" aria-label="Ubah lebar daftar tugas dan preview" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(cols[0])} tabindex="0" title="Geser untuk mengubah lebar · klik dua kali untuk reset"
        on:pointerdown={(e) => startSplit(e, 0)} on:pointermove={(e) => dragSplit(e, 0)} on:pointerup={endSplit} on:pointercancel={endSplit} on:keydown={(e) => keySplit(e, 0)} on:dblclick={resetCols}></div>
    {/if}
    <div class="studio-stage" class:is-collapsed={!previewOpen} bind:this={stageEl}>
      <button type="button" class="studio-stage__toggle" aria-expanded={previewOpen} aria-label={previewOpen ? "Sembunyikan preview" : "Tampilkan preview"} on:click={() => (previewOpen = !previewOpen)}>
        <Icon name={previewOpen ? "chevron-up" : "chevron-down"} size={16} />
        <span class:sr-only={previewOpen}>{previewOpen ? "Sembunyikan preview" : "Tampilkan preview"}</span>
      </button>
      <div class="studio-preview {previewClass}" data-preview-panel data-fit-container hidden={!previewOpen}>
        <slot name="preview" />
      </div>
      <slot name="filmstrip" />
      <slot name="results" />
      {#if tasks.length > 1}
        <!-- Phones: the tasks are the inspector's tabs (plus "Gambar", which opens the image picker). -->
        <div class="studio-tasks">
          <button type="button" class="studio-task" on:click={() => runTask("image")}><Icon name="image" size={18} /><span>Gambar</span></button>
          <div class="studio-tasks__tabs" role="tablist" aria-label="Bagian pengaturan">
            {#each tasks.filter((task) => task.id !== "image") as task (task.label)}
              <button type="button" class="studio-task" role="tab" aria-selected={task.on} aria-controls={`studio-panel-${uid}`} aria-label={task.id === styleTab ? tabs.find((tab) => tab.id === styleTab)?.label : task.label} on:click={() => runTask(task.id)}><Icon name={task.icon} size={18} /><span>{task.label}</span></button>
            {/each}
          </div>
        </div>
      {/if}
    </div>
    {#if tasksLayout}
      <!-- A focusable separator is a widget (arrow keys resize the columns). -->
      <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
      <div class="studio-split studio-split--1" class:is-active={resizing === 1} role="separator" aria-orientation="vertical" aria-label="Ubah lebar preview dan panel" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(cols[1])} tabindex="0" title="Geser untuk mengubah lebar · klik dua kali untuk reset"
        on:pointerdown={(e) => startSplit(e, 1)} on:pointermove={(e) => dragSplit(e, 1)} on:pointerup={endSplit} on:pointercancel={endSplit} on:keydown={(e) => keySplit(e, 1)} on:dblclick={resetCols}></div>
    {/if}

    <section class="studio-inspector" class:is-split={split && activeTab !== templateTab} class:is-sheet-open={sheetOpen} aria-label="Pengaturan desain" bind:this={inspector}>
      {#if tasksLayout}
        <div class="studio-sheet-head">
          <h2 class="studio-sheet-head__title">{sheetTitle}</h2>
          <button type="button" class="{buttonVariants({ variant: "outline", size: "sm" })}" on:click={() => (sheetOpen = false)}>Selesai</button>
        </div>
      {/if}
      {#if inTemplateView}
        <div class="studio-template-head">
          <h3 class="studio-template-head__title">Pilih template</h3>
          <button type="button" class="{buttonVariants({ variant: "ghost", size: "sm" })}" on:click={leaveTemplateView}><Icon name="arrow-left" size={15} class="me-1" />Kembali ke edit</button>
        </div>
      {:else if visibleTabs.length > 1}
        <div class="studio-tabs" role="tablist" aria-label="Bagian pengaturan">
          {#each visibleTabs as tab, index (tab.id)}
            <button
              type="button"
              class="studio-tab"
              data-state={selectedTabId === tab.id ? "active" : "inactive"}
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
      {#if chrome && inTemplateView}
        <div class="studio-template-tools"><slot name="format" /></div>
      {/if}
      {#if tasksLayout && !inTemplateView && taskView === "lainnya"}
        <div class="studio-other">
          <button type="button" class="studio-other__row" on:click={() => openOther("teks")}><span><strong>Teks lain</strong><small>Kategori, subjudul, sumber / hak cipta</small></span><Icon name="chevron-right" size={18} /></button>
          {#if styleTab !== textTab}<button type="button" class="studio-other__row" on:click={() => openOther("gaya")}><span><strong>Media &amp; gaya</strong><small>Media, warna, logo &amp; footer, gaya lanjutan</small></span><Icon name="chevron-right" size={18} /></button>{/if}
          {#if chrome?.onCaption}<button type="button" class="studio-other__row" on:click={chrome.onCaption}><span><strong>Caption</strong><small>Teks unggahan, dibuat atau diubah di sini</small></span><Icon name="chevron-right" size={18} /></button>{/if}
        </div>
      {:else if tasksLayout && !inTemplateView && (taskView === "teks" || taskView === "gaya")}
        <div class="studio-other-back"><button type="button" class="{buttonVariants({ variant: "ghost", size: "sm" })}" on:click={() => (taskView = "lainnya")}><Icon name="chevron-left" size={16} />Lainnya</button></div>
        {#if taskView === "gaya"}
          <!-- Sizes, positions and spacing in px stay folded until asked for. -->
          <label class="studio-advanced-toggle">
            <span><strong>Gaya lanjutan</strong><small>Ukuran, posisi, dan jarak dalam px</small></span>
            <input type="checkbox" role="switch" class={ui.switch} checked={advancedStyle} on:change={(event) => setAdvancedStyle(event.currentTarget.checked)} />
          </label>
        {/if}
      {/if}
      <div class="studio-inspector__body" bind:this={inspectorBody} id={`studio-panel-${uid}`} role={!inTemplateView && visibleTabs.length > 1 ? "tabpanel" : undefined} aria-labelledby={!inTemplateView && visibleTabs.length > 1 ? `studio-tab-${uid}-${selectedTabId}` : undefined} tabindex="-1">
        <slot name="inspector" />
      </div>
    </section>
  </div>
  {#if tasksLayout}
    <nav class="studio-bottombar" aria-label="Tugas editor">
      {#each designTasks as task (task.label)}
        <button type="button" class="studio-bottombar__task" aria-pressed={task.on && sheetOpen} on:click={() => (task.on && sheetOpen ? (sheetOpen = false) : runDesignTask(task.id))}><Icon name={task.icon} size={20} /><span>{task.label}</span></button>
      {/each}
    </nav>
  {/if}
</section>

<style>
  .studio { display: flex; flex-direction: column; gap: .75rem; min-width: 0; }
  .studio:fullscreen { box-sizing: border-box; height: 100dvh; padding: .75rem; overflow: auto; background: var(--background); }

  /* Toolbar: template · format/pager · save status · menu + primary action, in that order everywhere. */
  .studio-toolbar {
    display: flex; flex-wrap: wrap; align-items: center; gap: .5rem .75rem;
    padding: .5rem .5rem .5rem .75rem; border: 1px solid var(--border); border-radius: 1rem;
    background: var(--card);
  }
  .studio-toolbar__lead { display: flex; min-width: 0; align-items: center; gap: .5rem; }
  .studio-toolbar__format { display: flex; align-items: center; gap: .5rem; }
  .studio-toolbar__status { display: flex; min-width: 0; flex: 1; align-items: center; color: var(--muted-foreground); font-size: .75rem; }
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
    padding: .75rem; border: 1px solid var(--border); border-radius: 1rem; background: var(--muted);
  }
  .studio-preview[hidden] { display: none; }

  .studio-inspector { display: flex; min-width: 0; flex-direction: column; border: 1px solid var(--border); border-radius: 1rem; background: var(--card); }
  .studio-template-head { display: flex; min-height: 3rem; align-items: center; justify-content: space-between; gap: .5rem; padding: .25rem .5rem .25rem 1rem; border-bottom: 1px solid var(--border); }
  .studio-template-head__title { margin: 0; font-size: .8125rem; font-weight: 700; }
  /* Same language as the page tabs (Desain · Caption · Sumber): no boxes, an ink underline marks the active tab. */
  .studio-tabs { display: flex; flex-wrap: nowrap; justify-content: flex-start; gap: 0; padding-inline: .5rem; border-bottom: 1px solid var(--border); }
  .studio-tab { flex: 0 0 auto; }
  /* Phones: tabs share the width like the page tabs above them. */
  @media (max-width: 767.98px) { .studio-tab { flex: 1 1 0; justify-content: center; } }
  .studio-tab {
    display: inline-flex; align-items: center; min-height: 3rem; cursor: pointer; margin: 0; padding: .5rem .75rem; border: 0; border-radius: 0; background: transparent;
    color: var(--muted-foreground); font-size: .8125rem; font-weight: 650; white-space: nowrap;
    box-shadow: inset 0 -2px transparent; transition: color 160ms var(--ease-out, ease), box-shadow 160ms var(--ease-out, ease);
  }
  .studio-tab:hover { color: var(--foreground); }
  .studio-tab[data-state="active"] { background: transparent; color: var(--foreground); box-shadow: inset 0 -2px var(--foreground); }
  .studio-tab:focus-visible { outline: 2px solid var(--primary); outline-offset: -2px; }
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
      /* Bleeds to the screen edge by exactly the container gutter (half of --page-gutter-x). */
      margin-inline: calc(var(--page-gutter-x) * -.5); padding: .5rem calc(var(--page-gutter-x) * .5); background: color-mix(in srgb, var(--background) 96%, transparent);
      backdrop-filter: blur(12px); border-bottom: 1px solid var(--border);
    }
    .studio-stage__toggle {
      position: absolute; top: 1rem; right: 1.5rem; z-index: 2;
      display: inline-flex; min-width: 2.75rem; min-height: 2.75rem; align-items: center; justify-content: center; gap: .35rem;
      border: 1px solid var(--border); border-radius: .75rem; background: var(--card);
      color: var(--foreground); font-size: .8125rem; font-weight: 650;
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

  .studio-tasks { display: none; }
  @media (max-width: 767px) {
    /* First in the sticky stage, so the tasks stay in reach above the preview. */
    .studio-tasks { order: -1; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 3fr); gap: .25rem; padding-right: 3.25rem; }
    .studio-tasks__tabs { display: grid; grid-auto-columns: minmax(0, 1fr); grid-auto-flow: column; gap: .25rem; }
    .studio-task { display: flex; min-height: 2.75rem; flex-direction: column; align-items: center; justify-content: center; gap: .1rem; padding: .25rem; border: 0; border-radius: .6rem; background: transparent; color: var(--muted-foreground); font-size: .6875rem; font-weight: 650; cursor: pointer; }
    .studio-task[aria-selected="true"] { background: var(--muted); color: var(--foreground); box-shadow: inset 0 -2px var(--foreground); }
    /* The tasks replace the tab row and the template view's header on phones. */
    .studio-tabs, .studio-template-head { display: none; }
    .studio.is-typing .studio-preview { height: min(24dvh, 12rem); }
    .studio-preview { transition: height .2s var(--ease-out, ease); }
  }
  @media (max-width: 767px) and (prefers-reduced-motion: reduce) { .studio-preview { transition: none; } }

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
  /* --- Redesign layout ("tasks") --------------------------------------------------------- */
  .studio-rail, .studio-bottombar, .studio-sheet-head { display: none; }
  .studio.is-tasks { --studio-cols: minmax(10rem, var(--col-rail, 25fr)) .75rem minmax(18rem, var(--col-stage, 35fr)) .75rem minmax(20rem, var(--col-inspector, 40fr)); }
  /* Column handles: an invisible .75rem gutter with a line that shows on hover, focus and drag. */
  .studio-split { display: none; position: relative; min-height: 0; cursor: col-resize; touch-action: none; }
  .studio-split--0 { grid-area: split0; }
  .studio-split--1 { grid-area: split1; }
  .studio-split::after { content: ""; position: absolute; top: 15%; bottom: 15%; left: 50%; width: 4px; border-radius: 999px; background: var(--border); transform: translateX(-50%); transition: background-color .15s, top .15s, bottom .15s; }
  .studio-split:hover::after, .studio-split.is-active::after, .studio-split:focus-visible::after { top: 0; bottom: 0; background: var(--foreground); }
  .studio-split:focus-visible { outline: none; }
  .studio.is-tasks .studio-tabs, .studio.is-tasks .studio-template-head { display: none; }
  .studio-rail__task { display: flex; min-height: 3.25rem; align-items: center; gap: .65rem; padding: .5rem .75rem; border: 0; border-radius: .75rem; background: transparent; color: var(--foreground); text-align: left; cursor: pointer; }
  .studio-rail__task:hover { background: var(--muted); }
  .studio-rail__task[aria-pressed="true"] { background: var(--muted); box-shadow: inset 3px 0 0 var(--foreground); }
  .studio-rail__text { display: grid; min-width: 0; }
  .studio-rail__label { font-size: .875rem; font-weight: 650; }
  .studio-rail__hint { color: var(--muted-foreground); font-size: .75rem; }
  .studio-rail__note { margin: auto 0 0; padding: .75rem; border-radius: .75rem; background: var(--muted); color: var(--muted-foreground); font-size: .75rem; line-height: 1.45; }
  @media (min-width: 768px) {
    .studio.is-tasks .studio-body { column-gap: 0; grid-template-columns: var(--studio-cols); grid-template-areas: "rail split0 stage split1 inspector"; }
    .studio.is-tasks .studio-split { display: block; }
    .studio.is-tasks .studio-rail { grid-area: rail; display: flex; flex-direction: column; gap: .25rem; position: sticky; top: 5rem; align-self: start; padding: .5rem; border: 1px solid var(--border); border-radius: 1rem; background: var(--card); }
    .studio.is-tasks .studio-preview { --fit-bounded: 1; }
  }
  @media (min-width: 768px) and (max-width: 1199px) {
    /* Tablets: smaller minimums so the three columns still fit. */
    .studio.is-tasks { --studio-cols: minmax(8rem, var(--col-rail, 25fr)) .75rem minmax(14rem, var(--col-stage, 35fr)) .75rem minmax(16rem, var(--col-inspector, 40fr)); }
  }
  @media (min-width: 1200px) and (min-height: 680px) {
    .studio.is-tasks {
      column-gap: 0;
      grid-template-columns: var(--studio-cols);
      grid-template-areas: "toolbar toolbar toolbar toolbar toolbar" "notices notices notices notices notices" "rail split0 stage split1 inspector";
    }
    .studio.is-tasks .studio-rail { position: static; min-height: 0; overflow-y: auto; }
    .studio.is-tasks .studio-preview { min-height: 0; }
  }
  @media (max-width: 767px) {
    .studio.is-tasks { padding-bottom: 5rem; }
    .studio.is-tasks .studio-stage { scroll-margin-top: var(--app-topbar-height, 3.5rem); }
    /* Room below the stage so it can reach the top while a sheet is open. */
    .studio.is-tasks.is-sheet { padding-bottom: 60dvh; }
    .studio.is-tasks .studio-tasks { display: none; }
    .studio.is-tasks .studio-toolbar__primary { display: flex; }
    /* The preview fills the screen between the header and the task bar. */
    .studio.is-tasks { gap: .5rem; }
    .studio.is-tasks .studio-stage { padding-block: .25rem; border-bottom: 0; }
    .studio.is-tasks .studio-stage__toggle { display: none; }
    .studio.is-tasks .studio-preview { height: calc(100dvh - var(--app-topbar-height) - 4.25rem - env(safe-area-inset-bottom) - 1.5rem); padding: .5rem; }
    .studio.is-tasks .studio-stage:has(:global(.carousel-filmstrip)) .studio-preview { height: calc(100dvh - var(--app-topbar-height) - 4.25rem - env(safe-area-inset-bottom) - 7.5rem); }
    .studio.is-tasks .studio-inspector { display: none; }
    .studio.is-tasks .studio-inspector.is-sheet-open {
      display: flex; position: fixed; right: 0; bottom: calc(4.25rem + env(safe-area-inset-bottom)); left: 0; z-index: 44; max-height: 56dvh;
      border-radius: 1.25rem 1.25rem 0 0; box-shadow: 0 -12px 32px rgb(0 0 0 / .14);
    }
    .studio.is-tasks .studio-inspector.is-sheet-open .studio-inspector__body { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
    .studio.is-tasks .studio-sheet-head { display: flex; align-items: center; justify-content: space-between; gap: .5rem; padding: .5rem .75rem .5rem 1rem; border-bottom: 1px solid var(--border); }
    .studio-sheet-head__title { margin: 0; font-size: 1rem; font-weight: 700; }
    /* With a sheet open the preview shrinks into the space above it. */
    .studio.is-tasks.is-sheet .studio-preview, .studio.is-tasks.is-sheet .studio-stage:has(:global(.carousel-filmstrip)) .studio-preview { height: max(8rem, calc(100dvh - var(--app-topbar-height, 3.5rem) - 4.25rem - env(safe-area-inset-bottom) - var(--sheet-h, 44dvh) - 1rem)); }
    /* The filmstrip would sit under the sheet anyway; the preview takes its room. */
    .studio.is-tasks.is-sheet .studio-stage :global(.carousel-filmstrip) { display: none; }
    .studio.is-tasks .studio-bottombar {
      display: grid; position: fixed; right: 0; bottom: 0; left: 0; z-index: 45; grid-template-columns: repeat(auto-fit, minmax(0, 1fr));
      height: calc(4.25rem + env(safe-area-inset-bottom)); padding-bottom: env(safe-area-inset-bottom); border-top: 1px solid var(--border); background: var(--card);
    }
    .studio-bottombar__task { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: .2rem; border: 0; background: transparent; color: var(--muted-foreground); font-size: .75rem; font-weight: 650; cursor: pointer; }
    .studio-bottombar__task[aria-pressed="true"] { color: var(--foreground); box-shadow: inset 0 3px 0 var(--foreground); }
  }
  /* Full-page editor header (tasks layout with the page's chrome). */
  .studio-header { display: flex; min-width: 0; align-items: center; gap: .75rem; padding: .25rem 0 .75rem; border-bottom: 1px solid var(--border); }
  .studio-header__back { display: inline-flex; min-height: 2.75rem; flex-shrink: 0; align-items: center; gap: .35rem; padding: 0 .5rem; border-radius: .6rem; color: var(--muted-foreground); font-size: .875rem; font-weight: 600; text-decoration: none; }
  .studio-header__back:hover { background: var(--muted); color: var(--foreground); }
  .studio-header__title { display: grid; min-width: 0; flex: 1; }
  .studio-header__title h1 { margin: 0; overflow: hidden; font-size: 1.125rem; font-weight: 700; line-height: 1.3; text-overflow: ellipsis; white-space: nowrap; }
  .studio-header__title p { display: flex; min-width: 0; align-items: center; gap: .35rem; margin: 0; color: var(--muted-foreground); font-size: .75rem; }
  .studio-header__status { flex-shrink: 0; }
  .studio-header__actions { display: flex; flex-shrink: 0; align-items: center; gap: .5rem; }
  .studio-header__primary { display: flex; }
  /* Every header button the same size: one height, one radius, square when icon-only. */
  .studio-header { --header-button: 2.5rem; }
  .studio-header :global(:is(button, a[data-slot="button"], a.studio-header__back)) { height: var(--header-button); min-height: var(--header-button); border-radius: .625rem; }
  .studio-header__actions :global(:is(button, a[data-slot="button"])) { padding-inline: .875rem; font-size: .875rem; }
  .studio-header__actions :global(.more-menu__trigger) { min-width: var(--header-button); padding-inline: .75rem; }
  .studio-header__actions :global(:is(button, a)[data-size="icon"]) { width: var(--header-button); min-width: var(--header-button); padding: 0; }
  .studio-template-tools { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; padding: .75rem 1rem 0; }
  .studio-template-tools:empty { display: none; }
  @media (min-width: 1200px) and (min-height: 680px) { .studio-header { grid-area: toolbar; } }
  @media (max-width: 767px) {
    .studio.is-tasks { --app-topbar-height: 5.75rem; }
    /* Above the task sheet (44) and bar (45), so its menus open over them. */
    .studio-header { --header-button: 2.75rem; position: sticky; top: 0; z-index: 46; gap: .35rem; margin-inline: calc(var(--page-gutter-x) * -.5); padding: .25rem calc(var(--page-gutter-x) * .5) .35rem; background: color-mix(in srgb, var(--background) 96%, transparent); backdrop-filter: blur(12px); }
    .studio-header__back { padding: 0; min-width: 2.75rem; justify-content: center; }
    .studio-header__back-label, .studio-header__caption, .studio-header__menu-label { display: none; }
    .studio-header__title h1 { font-size: 1rem; }
    /* Phones: buttons on the first row, the title gets the whole second row. */
    .studio-header { flex-wrap: wrap; row-gap: .15rem; }
    .studio-header__actions { margin-left: auto; }
    .studio-header__title { order: 3; flex: 1 0 100%; padding: 0 .25rem .15rem; }
    /* The save state lives in the editor on phones: no leftover separator before the output name. */
    .studio-header__status, .studio-header__title p > span[aria-hidden="true"] { display: none; }
    /* Phones: only the main action fits next to the title (Render ulang is in the Konten menu). */
    .studio-header__primary :global([data-state] > :not(:first-child)) { display: none; }
    /* Phone menus span the width under the header instead of hanging off one edge. */
    .studio-header :global(.more-menu__panel) { position: fixed; top: 5.6rem; right: .5rem; left: .5rem; max-width: none; }
  }
  /* Tasks layout panels: Judul shows only the headline card (when the editor has one), Lainnya a list. */
  .studio-other { display: grid; padding: .5rem; }
  .studio-other__row { display: flex; min-height: 3.5rem; align-items: center; justify-content: space-between; gap: .75rem; padding: .5rem .75rem; border: 0; border-bottom: 1px solid var(--border); background: transparent; color: var(--foreground); text-align: left; cursor: pointer; }
  .studio-other__row:last-child { border-bottom: 0; }
  .studio-other__row:hover { background: var(--muted); }
  .studio-other__row span { display: grid; gap: .1rem; }
  .studio-other__row strong { font-size: .875rem; }
  .studio-other__row small { color: var(--muted-foreground); font-size: .75rem; }
  .studio-other-back { padding: .5rem .5rem 0; }
  .studio[data-task-view="lainnya"] .studio-inspector__body { display: none; }
  :global(.studio[data-task-view="judul"] .studio-inspector__body:has([data-task-title]) .ins-section:not(:has([data-task-title]))) { display: none; }
  :global(.studio[data-task-view="judul"] .studio-inspector__body:has([data-task-title]) .ins-section:has([data-task-title]) > :not([data-task-title], .ins-details)) { display: none; }
  :global(.studio[data-task-view="teks"] [data-task-title]) { display: none; }
  /* Media & gaya in the new layout: px sliders and number fields only with "Gaya lanjutan" on. */
  :global(.studio.is-tasks[data-task-view="gaya"]:not(.show-advanced) .studio-inspector__body label:has(input[type="range"], input[type="number"]):not([data-task-image] *, [data-task-title] *)) { display: none; }
  .studio-advanced-toggle { display: flex; align-items: center; justify-content: space-between; gap: .75rem; margin: 0 1rem .25rem; padding: .65rem .75rem; border: 1px solid var(--border); border-radius: .75rem; background: var(--muted); cursor: pointer; }
  .studio-advanced-toggle span { display: grid; gap: .1rem; }
  .studio-advanced-toggle strong { font-size: .875rem; font-weight: 650; }
  .studio-advanced-toggle small { color: var(--muted-foreground); font-size: .75rem; }
  /* Gambar: only the image panel (the sections around it stay in "Media & gaya"). */
  :global(.studio[data-task-view="gambar"] .studio-inspector__body:has([data-task-image]) .ins-section:not(:has([data-task-image]))) { display: none; }
  /* Framing and corners sit with the other look controls outside "Gambar"; the panel repeats them only there. */
  :global(.studio:not([data-task-view="gambar"]) [data-task-image] .media-advanced) { display: none; }
</style>
