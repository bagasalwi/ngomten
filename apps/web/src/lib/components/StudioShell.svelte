<script lang="ts">
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { getContext, onMount, tick } from "svelte";
  import { readable, type Readable } from "svelte/store";
  import { EDITOR_CHROME_CONTEXT, groupChromeItems, noteChip, type EditorChrome, type EditorChromeItem, type EditorNote } from "$lib/editor-layout";
  import FailureDetail from "./FailureDetail.svelte";
  import MoreMenu from "./MoreMenu.svelte";
  import { workspaceHeight } from "$lib/workspace-height";
  import Icon from "./Icon.svelte";
  import RenderSnippet from "./RenderSnippet.svelte";
  import { EDITOR_TASKS, EDITOR_TASK_GROUPS } from "$lib/editor-tasks";
  import { INLINE_EDIT_EVENT, isInlineTextTask, pickField, type InlineEditTarget, type PanelField } from "$lib/inline-edit";
  import InlineTextEditor from "./InlineTextEditor.svelte";
  import { CANVAS_NOTE_EVENT } from "$lib/canvas-note";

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
  /** Tab that holds template choices (the rail's Template). */
  export let templateTab = "";
  /** The text tab (the tab after leaving the template view when nothing else was open). */
  export let editTab = "";
  /**
   * Phones: the "Gambar" task. Opens the editor's image picker when given, else shows the media
   * section (the tab after Teks).
   */
  export let imageTask: (() => void) | null = null;
  /** This editor's own lines in the header's "⋯", beside the page's (chrome.items). */
  export let menu: EditorChromeItem[] = [];
  /** What this editor has to say (a save that failed, a render that stopped): in the header's chip. */
  export let notes: EditorNote[] = [];
  /** The media task's rail label: "Gambar" for image designs. */
  export let mediaLabel = "Gambar / Video";

  let inspector: HTMLElement;
  // The editor: icon rail · stage · panel from 768 px, bottom bar + sheet on phones.
  // The full-page editor's own header (title, menu of the content page).
  const chromeStore = getContext<Readable<EditorChrome> | undefined>(EDITOR_CHROME_CONTEXT) ?? readable<EditorChrome | null>(null);
  $: chrome = $chromeStore;
  $: inTemplateView = !!templateTab && activeTab === templateTab;
  /** Where leaving the template view returns: the last edit section, else editTab. */
  let lastEditTab = "";
  $: if (activeTab && activeTab !== templateTab) lastEditTab = activeTab;
  function leaveTemplateView() { activeTab = lastEditTab || editTab || tabs.find((tab) => tab.id !== templateTab)?.id || ""; }

  // From 768 px the stage takes the width the rail and the panel leave. The panel's own width is
  // set with the handle on its left edge and remembered on this device.
  const PANEL_KEY = "ngomten:editor-panel";
  const PANEL_MIN = 320;
  const PANEL_MAX = 560;
  /** The panel's width in px; 0 follows the stylesheet (392 px, 348 px on tablets). */
  let panelWidth = 0;
  let resizing = false;
  onMount(() => {
    try {
      const saved = Number(localStorage.getItem(PANEL_KEY));
      if (saved >= PANEL_MIN && saved <= PANEL_MAX) panelWidth = saved;
      // The three column widths of the layout before this one.
      localStorage.removeItem("ngomten_editor_cols");
    } catch { /* storage blocked: keep the default */ }
  });
  function savePanel() {
    try { if (panelWidth) localStorage.setItem(PANEL_KEY, String(panelWidth)); else localStorage.removeItem(PANEL_KEY); } catch { /* not kept */ }
  }
  const shownPanelWidth = () => Math.round(inspector?.getBoundingClientRect().width || 392);
  function setPanel(width: number) { panelWidth = Math.round(Math.min(PANEL_MAX, Math.max(PANEL_MIN, width))); }
  let dragStart = { x: 0, width: 0 };
  function startSplit(event: PointerEvent) {
    if (event.button !== 0) return;
    event.preventDefault();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    resizing = true;
    dragStart = { x: event.clientX, width: shownPanelWidth() };
  }
  function dragSplit(event: PointerEvent) { if (resizing) setPanel(dragStart.width - (event.clientX - dragStart.x)); }
  function endSplit() { if (!resizing) return; resizing = false; savePanel(); }
  function keySplit(event: KeyboardEvent) {
    const step = event.shiftKey ? 48 : 16;
    if (event.key === "ArrowLeft") setPanel(shownPanelWidth() + step);
    else if (event.key === "ArrowRight") setPanel(shownPanelWidth() - step);
    else if (event.key === "Home") panelWidth = 0;
    else return;
    event.preventDefault();
    savePanel();
  }
  function resetPanel() { panelWidth = 0; savePanel(); }

  // The header's chip: every notice and what is left before Publikasikan, opened as a short list.
  // Nothing stands above the design, so the editor never changes height.
  let checksOpen = false;
  let checksEl: HTMLElement | undefined;
  $: checks = chrome?.checks?.items.length ? chrome.checks : null;
  $: allNotes = [...notes, ...(chrome?.notes ?? [])];
  $: chip = noteChip(allNotes, checks);
  $: if (!chip) checksOpen = false;
  $: checksHeading = checks?.blocking ? "Belum siap dipublikasikan" : "Periksa sebelum dipublikasikan";
  /** A notice that has to be seen opens the list by itself, once each. */
  const shownNotes = new Set<string>();
  $: openUrgent(allNotes);
  function openUrgent(list: EditorNote[]) {
    for (const id of shownNotes) if (!list.some((note) => note.id === id)) shownNotes.delete(id);
    const fresh = list.filter((note) => note.urgent && !shownNotes.has(note.id));
    if (!fresh.length) return;
    fresh.forEach((note) => shownNotes.add(note.id));
    checksOpen = true;
  }
  onMount(() => {
    const onPointer = (event: PointerEvent) => { if (checksOpen && !checksEl?.contains(event.target as Node)) checksOpen = false; };
    // A list that opened by itself has no focus in it: Escape closes it from anywhere in the editor.
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape" && checksOpen && !event.defaultPrevented && !checksEl?.contains(event.target as Node)) checksOpen = false; };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onPointer); document.removeEventListener("keydown", onKey); };
  });
  function onChecksKey(event: KeyboardEvent) {
    if (event.key !== "Escape" || !checksOpen) return;
    event.preventDefault();
    checksOpen = false;
    checksEl?.querySelector("button")?.focus();
  }

  const uid = Math.random().toString(36).slice(2, 8);

  $: textTab = editTab || tabs.find((tab) => tab.id !== templateTab)?.id || "";
  $: styleTab = tabs.find((tab) => tab.id !== templateTab && tab.id !== textTab)?.id || textTab;

  // The tasks layout's rail: one row per task the editor marks with data-task (see editor-tasks.ts).
  /** Task ids marked in the inspector, kept while the template view replaces the sections. */
  let present: string[] = [];
  $: knownTasks = EDITOR_TASKS.filter((task) => present.includes(task.id)).map((task) => (task.id === "media" ? { ...task, label: mediaLabel } : task));
  /** The post's caption, a task of its own when the content page gives its panel (chrome.captionPanel). */
  $: hasCaption = !!chrome?.captionPanel;
  /** Caption pertama = "Tampilkan 3 pilihan": options that wait for a choice, counted on the Caption task. */
  $: captionPending = chrome?.caption?.pending || 0;
  $: captionTask = hasCaption ? { id: "caption", label: "Caption", hint: captionPending ? `${captionPending} pilihan caption menunggu dipilih` : "Teks unggahan & identitas karya", icon: "captions", on: !inTemplateView && taskView === "caption", badge: captionPending } : null;
  $: designTasks = [
    // Editors that mark nothing yet keep the old pair: Gambar (the picker) and Judul (the text tab).
    ...(knownTasks.length ? knownTasks.map((task) => ({ ...task, on: !inTemplateView && taskView === task.id }))
      : [...(imageTask ? [{ id: "image", label: "Gambar", hint: "Ganti & atur posisi", icon: "image", on: false }] : []), { id: textTab, label: "Judul", hint: "Teks judul, ukuran, warna", icon: "pen", on: !inTemplateView && taskView === "judul" }]),
    ...(templateTab ? [{ id: templateTab, label: "Template", hint: "Ganti template", icon: "templates", on: inTemplateView }] : []),
    ...(captionTask ? [captionTask] : []),
    // Lainnya is offered only when it holds something: settings no task claims, or the caption
    // where the page gives no Caption task (an empty Lainnya was a dead end in five templates).
    ...(hasOther || (!captionTask && chrome?.onCaption) || taskView === "lainnya"
      ? [{ id: "lainnya", label: "Lainnya", hint: captionTask ? "Pengaturan sisanya" : hasOther ? "Pengaturan sisanya & caption" : "Caption", icon: "sliders", on: !inTemplateView && taskView === "lainnya" }]
      : []),
  ].filter((task) => task.id);
  /** A task of the output's settings (Ekspor): it sits in Pengaturan and takes no slot of the phone bar. */
  const isSettingsTask = (task: { id: string }) => EDITOR_TASKS.find((item) => item.id === task.id)?.group === "Pengaturan";
  /** The rail's groups: the editor's tasks by group, then Pengaturan (Template, Ekspor, Lainnya) at its foot. */
  $: railGroups = [
    ...(knownTasks.length
      // Caption is not a rail task: the panel's Desain | Caption switch opens it (phones: the bottom bar).
      ? EDITOR_TASK_GROUPS.map((group) => ({ label: group as string, end: false, tasks: designTasks.filter((task) => EDITOR_TASKS.find((item) => item.id === task.id)?.group === group) }))
      : [{ label: "Edit", end: false, tasks: designTasks.filter((task) => task.id !== templateTab && task.id !== "lainnya" && task.id !== "caption") }]),
    { label: "Pengaturan", end: true, tasks: [...designTasks.filter((task) => task.id === templateTab), ...designTasks.filter(isSettingsTask), ...designTasks.filter((task) => task.id === "lainnya")] },
  ].filter((group) => group.tasks.length);
  /** What a rail or bar button shows of a task's name: "Gambar / Video" is "Gambar" there (the full name stays its accessible name). */
  const shortLabel = (label: string) => label.split(" / ")[0];
  /**
   * Phones: five fixed slots, nothing scrolls out of sight. The first two tasks, the media task,
   * Caption, and Semua (every task as tiles, Template and Lainnya included).
   */
  $: barTasks = (() => {
    const design = designTasks.filter((task) => task.id !== "caption" && task.id !== "lainnya" && task.id !== templateTab && !isSettingsTask(task));
    const slots = captionTask ? 3 : 4;
    const media = design.find((task) => task.id === "media" || task.id === "image");
    const picks = design.filter((task, index) => index < 2 || task === media);
    for (const task of design) { if (picks.length >= slots) break; if (!picks.includes(task)) picks.push(task); }
    return [...design.filter((task) => picks.includes(task)).slice(0, slots), ...(captionTask ? [captionTask] : [])];
  })();
  let sheetOpen = false;
  /** Phones: the sheet lists every task (Semua) instead of one task's fields. */
  let allOpen = false;
  $: if (!sheetOpen) allOpen = false;
  /** Semua is pressed while its list is open, or while a task that has no slot of its own is. */
  $: allOn = sheetOpen && (allOpen || !barTasks.some((task) => task.on));
  async function toggleAll() {
    if (sheetOpen && allOpen) { sheetOpen = false; return; }
    allOpen = true;
    sheetOpen = true;
    await tick();
    stageEl?.scrollIntoView({ block: "start", behavior: "smooth" });
  }
  onMount(() => {
    const root = element;
    root?.addEventListener("studio-task", onTaskRequest);
    root?.addEventListener(INLINE_EDIT_EVENT, onInlineEdit);
    root?.addEventListener(CANVAS_NOTE_EVENT, onCanvasNote);
    return () => { root?.removeEventListener("studio-task", onTaskRequest); root?.removeEventListener(INLINE_EDIT_EVENT, onInlineEdit); root?.removeEventListener(CANVAS_NOTE_EVENT, onCanvasNote); clearTimeout(noteTimer); sheetObserver?.disconnect(); bodyObserver?.disconnect(); cancelAnimationFrame(scanFrame); };
  });
  /** Phones: the open sheet's height, so the preview fills exactly the space above it. */
  let sheetHeight = 0;
  let sheetObserver: ResizeObserver | undefined;
  $: if (typeof window !== "undefined" && inspector) {
    sheetObserver?.disconnect();
    if (sheetOpen) {
      sheetObserver = new ResizeObserver(() => { sheetHeight = Math.round(inspector.getBoundingClientRect().height); });
      sheetObserver.observe(inspector);
    } else sheetHeight = 0;
  }
  /** What the panel shows in the tasks layout: one task's blocks, or "lainnya" (everything unmarked). */
  let taskView = "judul";
  $: if (knownTasks.length && taskView !== "lainnya" && !(taskView === "caption" && hasCaption) && !present.includes(taskView)) taskView = present.includes("judul") ? "judul" : knownTasks[0].id;
  /** The panel holds the post's caption, not a task of the design. */
  $: captionMode = !inTemplateView && taskView === "caption" && hasCaption;
  /** The design task to come back to from Caption. */
  let lastDesignTask = "judul";
  $: if (taskView !== "caption") lastDesignTask = taskView;
  async function showDesign() {
    if (!captionMode) return;
    taskView = lastDesignTask;
    await tick();
    inspectorBody?.scrollTo({ top: 0 });
  }
  $: sheetTitle = allOpen ? "Semua tugas" : inTemplateView ? "Template" : taskView === "lainnya" ? "Lainnya" : taskView === "caption" ? "Caption" : (knownTasks.find((task) => task.id === taskView)?.label ?? "Judul");
  /** "Opsi lanjutan" per task, open or closed for this visit. */
  let advOpen: Record<string, boolean> = {};
  // Remembered on this device: someone who works with a task's advanced settings finds them open.
  const ADV_KEY = "ngomten:studio-adv";
  onMount(() => {
    try { advOpen = { ...JSON.parse(localStorage.getItem(ADV_KEY) || "{}"), ...advOpen }; } catch { /* private mode or a broken value: start closed */ }
  });
  /** What the current task shows: plain blocks, "Opsi lanjutan" blocks, and whether Lainnya has anything. */
  let shown = { basic: 0, adv: 0 };
  let hasOther = false;
  $: filterKey = !inTemplateView && (knownTasks.length || (taskView === "caption" && hasCaption)) ? taskView : "";
  $: showAdv = !!advOpen[filterKey] || shown.basic === 0;

  const MARKS = ["data-task-hide", "data-task-flat", "data-task-match"];
  /**
   * Wrappers shown as contents. Inline and important: a tab's [hidden] is display: none !important
   * in Tailwind's base layer, which no unlayered rule can override.
   */
  const flattened = new Set<HTMLElement>();
  function flatten(el: HTMLElement) {
    el.setAttribute("data-task-flat", "");
    el.style.setProperty("display", "contents", "important");
    flattened.add(el);
  }
  /** Outermost blocks carrying `key` (a block inside another of the same task comes along with it). */
  const outermost = (els: Element[]) => els.filter((el) => !els.some((other) => other !== el && other.contains(el)));
  /**
   * Shows only the current task's blocks: they become the body's flex items (the wrappers around
   * them display as contents, so "Opsi lanjutan" can be ordered after the plain blocks) and every
   * other block is hidden. Lainnya hides the marked blocks and the containers left empty.
   */
  function applyFilter() {
    const body = inspectorBody;
    if (!body) return;
    for (const mark of MARKS) body.querySelectorAll(`[${mark}]`).forEach((el) => el.removeAttribute(mark));
    for (const el of flattened) el.style.removeProperty("display");
    flattened.clear();
    const tagged = [...body.querySelectorAll<HTMLElement>("[data-task]")];
    const found = new Set(tagged.flatMap((el) => (el.dataset.task || "").split(/\s+/).filter(Boolean)));
    if (!inTemplateView) {
      const next = EDITOR_TASKS.map((task) => task.id).filter((id) => found.has(id));
      if (next.join() !== present.join()) present = next;
    }
    // The template view replaces the sections: what Lainnya holds is kept from the design view.
    if (!inTemplateView) hasOther = hasLooseBlocks(body, outermost(tagged));
    if (!filterKey) { shown = { basic: 0, adv: 0 }; return; }
    if (filterKey === "lainnya") {
      const hidden = new Set<Element>(outermost(tagged));
      hidden.forEach((el) => el.setAttribute("data-task-hide", ""));
      hideEmpty(body, hidden);
      body.querySelectorAll<HTMLElement>(".ins-stack[hidden], .inspector-panels[hidden]").forEach((el) => { if (!hidden.has(el)) flatten(el); });
      shown = { basic: 1, adv: 0 };
      return;
    }
    const matches = outermost(tagged.filter((el) => (el.dataset.task || "").split(/\s+/).includes(filterKey)));
    const keep = new Set<Element>();
    for (const el of matches) for (let up = el.parentElement; up && up !== body; up = up.parentElement) keep.add(up);
    for (const wrapper of keep) {
      flatten(wrapper as HTMLElement);
      for (const child of wrapper.children) if (!keep.has(child) && !matches.includes(child as HTMLElement)) child.setAttribute("data-task-hide", "");
    }
    for (const child of body.children) if (!keep.has(child) && !matches.includes(child as HTMLElement) && !child.hasAttribute("data-task-ui")) child.setAttribute("data-task-hide", "");
    const adv = matches.filter((el) => el.hasAttribute("data-task-adv")).length;
    shown = { basic: matches.length - adv, adv };
    const open = !!advOpen[filterKey] || shown.basic === 0;
    for (const el of matches) {
      el.setAttribute("data-task-match", "");
      // A group folded in its own <details> opens with "Opsi lanjutan".
      if (open && el.hasAttribute("data-task-adv") && el instanceof HTMLDetailsElement && !el.open) el.open = true;
    }
  }
  /** True when some block, or a lone control, is outside every marked one (what Lainnya would show). */
  function hasLooseBlocks(body: HTMLElement, marked: Element[]) {
    const blocks = body.querySelectorAll(".ins-section, .ins-details, .esc-section, .esc-group");
    if ([...blocks].some((el) => !marked.some((m) => m.contains(el) || el.contains(m)) && !el.closest("[data-task-ui]"))) return true;
    // A control no block and no task claims (a button under a section) still needs its place.
    const controls = body.querySelectorAll("button, select, textarea, input:not([type=file]):not([type=hidden])");
    // One in a heading does not count: Lainnya hides headings left without content (hideEmpty).
    return [...controls].some((el) => !marked.some((m) => m.contains(el)) && !el.closest("[data-task-ui], .ins-heading"));
  }
  /** Hides containers whose element children are all hidden (headings alone do not count). */
  function hideEmpty(root: Element, hidden: Set<Element>) {
    const visit = (el: Element): boolean => {
      if (hidden.has(el) || el.hasAttribute("data-task-skip")) return false;
      const kids = [...el.children];
      if (!kids.length) return true;
      const visible = kids.map(visit);
      const content = kids.some((kid, i) => visible[i] && !kid.matches(".ins-heading, h2, h3"));
      const container = kids.some((kid, i) => !visible[i]);
      if (container && !content && el !== root) { el.setAttribute("data-task-hide", ""); hidden.add(el); return false; }
      return true;
    };
    visit(root);
  }
  let bodyObserver: MutationObserver | undefined;
  let scanFrame = 0;
  const scheduleFilter = () => { cancelAnimationFrame(scanFrame); scanFrame = requestAnimationFrame(applyFilter); };
  $: if (typeof window !== "undefined" && inspectorBody && !bodyObserver) {
    bodyObserver = new MutationObserver(scheduleFilter);
    bodyObserver.observe(inspectorBody, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-task", "data-task-adv", "hidden"] });
  }
  $: if (typeof window !== "undefined" && inspectorBody) filterKey, advOpen, inTemplateView, scheduleFilter();
  function toggleAdv() {
    advOpen = { ...advOpen, [filterKey]: !advOpen[filterKey] };
    try { localStorage.setItem(ADV_KEY, JSON.stringify(advOpen)); } catch { /* not kept */ }
    if (advOpen[filterKey]) inspectorBody?.querySelectorAll<HTMLDetailsElement>("details[data-task-adv][data-task-match]").forEach((el) => (el.open = true));
  }
  let inspectorBody: HTMLElement;
  const isPhone = () => typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches;
  async function runDesignTask(id: string) {
    allOpen = false;
    if (id === "image") { if (imageTask) { sheetOpen = false; imageTask(); return; } }
    else if (templateTab && id === templateTab) { activeTab = templateTab; }
    else {
      taskView = id === textTab && !knownTasks.length ? "judul" : id;
      if (inTemplateView) leaveTemplateView();
      // An editor without task marks shows its text tab.
      if (!knownTasks.length && id !== "lainnya") activeTab = id;
      await tick();
      inspectorBody?.scrollTo({ top: 0 });
    }
    if (!isPhone()) return;
    sheetOpen = true;
    // The preview goes to the top (under the app bar) and stays visible above the sheet.
    await tick();
    stageEl?.scrollIntoView({ block: "start", behavior: "smooth" });
  }
  /** An editor asks for the task of a block (e.g. a click on the logo in the preview). */
  async function onTaskRequest(event: Event) {
    const target = event.target as Element | null;
    const requested = (event as CustomEvent<string | undefined>).detail;
    const marked = requested ? null : (target?.closest("[data-task]") ?? target?.querySelector("[data-task]")) as HTMLElement | null | undefined;
    const id = requested || marked?.dataset.task?.split(/\s+/)[0];
    // The content page asks for the caption (its Konten menu): open it like a click on the rail.
    if (id === "caption" && captionTask) { await runDesignTask("caption"); return; }
    if (!id || !present.includes(id)) return;
    const changed = inTemplateView || taskView !== id;
    taskView = id;
    if (inTemplateView) leaveTemplateView();
    // A click in the preview (detail = the task): the panel starts at the task's first field and
    // flashes once, so the switch is seen. A control that asked to be shown scrolls itself.
    if (!requested || !changed) return;
    await tick();
    inspectorBody?.scrollTo({ top: 0 });
    panelFlash = false;
    await tick();
    panelFlash = true;
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => (panelFlash = false), 700);
    // The text clicked in the preview is ready to type in (not on phones: the keyboard would
    // cover the sheet before the person has seen it). Only for a text: a card, a logo or the video
    // keeps the focus on the preview, where the arrow keys move it and + / − change its size.
    if (!isPhone() && isInlineTextTask(id)) requestAnimationFrame(() => requestAnimationFrame(() => {
      const field = inspectorBody?.querySelector<HTMLElement>("[data-task-match] [data-bold-field], [data-task-match] textarea, [data-task-match] input[type=text]:not([data-setting]), [data-task-match] input:not([type])");
      if (field && field.getClientRects().length) field.focus({ preventScroll: true });
    }));
  }
  // Typing in place (inline-edit.ts): a double click on a text of the design opens a field on it,
  // bound to the panel's own field for that text. The field is found by its text, in the open
  // task first, so every template works without naming its fields.
  let inline: { target: InlineEditTarget; field: PanelField } | null = null;
  async function onInlineEdit(event: Event) {
    const target = (event as CustomEvent<InlineEditTarget>).detail;
    if (!target?.task || !inspectorBody) return;
    // The clicks before the double click opened the task; make sure of it (a tap on a phone may not have).
    if (present.includes(target.task) && (inTemplateView || taskView !== target.task)) { taskView = target.task; if (inTemplateView) leaveTemplateView(); }
    await tick();
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const all = [...inspectorBody.querySelectorAll<PanelField>("[data-bold-field], textarea, input[type=text]:not([data-setting]), input:not([type])")].filter((item) => (item.matches("[data-bold-field]") ? item.isContentEditable : !item.disabled && !item.readOnly));
    const inTask = all.filter((item) => item.closest("[data-task-match]") && item.getClientRects().length > 0);
    const choice = pickField(target, inTask.map((item) => item.value), all.map((item) => item.value));
    const field = choice ? (choice.scope === "task" ? inTask : all)[choice.index] : null;
    inline = field ? { target, field } : null;
  }
  // A drag the design does not allow (canvas-note.ts): a short note over the preview, gone after a few seconds.
  let canvasNote = "";
  let noteTimer: ReturnType<typeof setTimeout>;
  function onCanvasNote(event: Event) {
    const text = String((event as CustomEvent).detail || "");
    if (!text) return;
    canvasNote = text;
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => (canvasNote = ""), 4000);
  }
  let panelFlash = false;
  let flashTimer: ReturnType<typeof setTimeout>;
  let stageEl: HTMLElement;

  // Phones: while typing in the panel the preview shrinks, so the field stays above the keyboard.
  let typing = false;
  let typingTimer: ReturnType<typeof setTimeout>;
  const isTextField = (node: EventTarget | null) => node instanceof HTMLTextAreaElement || (node instanceof HTMLElement && node.isContentEditable) || (node instanceof HTMLInputElement && ["text", "search", "url", "number", ""].includes(node.type));
  function onFocusIn(event: FocusEvent) { if (isTextField(event.target)) { clearTimeout(typingTimer); typing = true; } }
  function onFocusOut() { clearTimeout(typingTimer); typingTimer = setTimeout(() => (typing = isTextField(document.activeElement)), 120); }

</script>

<section class="studio is-tasks" data-task-view={!inTemplateView ? taskView : undefined} data-task-filter={filterKey || undefined} data-task-adv-open={filterKey && showAdv ? "" : undefined} class:is-sheet={sheetOpen} class:is-typing={typing} data-stage={stageWidth} on:focusin={onFocusIn} on:focusout={onFocusOut} aria-label={label} bind:this={element} use:workspaceHeight style:--sheet-h={sheetHeight ? `${sheetHeight}px` : undefined} style:--panel-w={panelWidth ? `${panelWidth}px` : undefined}>
  {#if chrome}
    <header class="studio-header">
      <a href={chrome.backHref} class="{buttonVariants({ variant: "outline", size: "icon" })} studio-header__back" aria-label="Kembali ke daftar konten" title="Kembali ke daftar konten"><Icon name="arrow-left" size={18} /></a>
      <div class="studio-header__title">
        <h1 title={chrome.title}>{chrome.title}</h1>
        <p><span class="studio-header__status"><slot name="status" /></span>{#if chrome.subtitle}<span aria-hidden="true">·</span><span class="truncate">{chrome.subtitle}</span>{/if}{#if chrome.badge}<span class="studio-header__badge-line"><RenderSnippet snippet={chrome.badge} /></span>{/if}</p>
      </div>
      {#if chip}
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div class="studio-checks" bind:this={checksEl} on:keydown={onChecksKey} data-testid="output-readiness">
          <button type="button" class="studio-checks__chip" data-tone={chip.tone} aria-haspopup="dialog" aria-expanded={checksOpen} aria-controls={`studio-checks-${uid}`} title={[...allNotes.map((note) => note.title), ...(checks?.items ?? []).map((item) => item.message)].join(" · ")} on:click={() => (checksOpen = !checksOpen)}>
            {#if chip.tone === "busy"}<Icon name="loader" size={14} class="animate-spin" />{:else if chip.tone === "info"}<Icon name="info" size={14} />{:else}<span class="studio-checks__dot" aria-hidden="true"></span><span class="studio-checks__count">{chip.count}</span>{/if}<span class="studio-checks__word">{chip.label}</span>
          </button>
          {#if checksOpen}
            <div id={`studio-checks-${uid}`} class="studio-checks__panel" role="dialog" aria-label={chip.count ? "Perlu dicek" : chip.label}>
              {#if allNotes.length}
                <ul>
                  {#each allNotes as note (note.id)}
                    <li data-testid={note.testid} data-tone={note.tone}>
                      <strong>{note.title}</strong>
                      {#if note.text}<span>{note.text}</span>{/if}
                      {#if note.detail}<FailureDetail detail={note.detail} />{/if}
                      {#if note.action}<button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} disabled={note.action.disabled} data-testid={note.action.testid} on:click={() => { checksOpen = false; note.action?.onSelect(); }}>{note.action.label}</button>{/if}
                    </li>
                  {/each}
                </ul>
              {/if}
              {#if checks}
                <section class="studio-checks__publish">
                  <p class="studio-checks__title">{checksHeading}</p>
                  <ul>
                    {#each checks.items as item (item.message)}
                      <li><span>{item.message}</span><button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} on:click={() => { checksOpen = false; item.onOpen(); }}>{item.action}</button></li>
                    {/each}
                  </ul>
                  {#if checks.blocking}<p class="studio-checks__hint">Render tetap bisa dijalankan; Publikasikan menunggu sampai ini beres.</p>{/if}
                </section>
              {/if}
            </div>
          {/if}
        </div>
      {/if}
      <!-- Always there, so a screen reader hears a notice when it appears, whether the list is open or not. -->
      <span class="sr-only" role="status" data-testid="notes-said">{allNotes.filter((note) => note.tone !== "info").map((note) => note.title).join(". ")}</span>
      <div class="studio-header__actions">
        {#if chrome.onCaption && !captionTask}<button type="button" class="{buttonVariants({ variant: "outline" })} studio-header__caption" on:click={chrome.onCaption}><Icon name="captions" size={16} />Caption</button>{/if}
        <slot name="history" />
        <!-- The one menu for the content and its design; what is done with the finished file is under Download ▾. -->
        <MoreMenu label="Opsi lain">
          {#each groupChromeItems([...chrome.items, ...menu]) as group, index (group.label)}
            {#if index}<hr class:studio-phone={group.items.every((item) => item.phone)} />{/if}
            <div role="group" aria-label={group.label || undefined} class:studio-phone={group.items.every((item) => item.phone)}>
              {#if group.label}<p class="more-menu__label" aria-hidden="true">{group.label}</p>{/if}
              {#each group.items as item (item.label)}
                {#if item.href}
                  <a role="menuitem" href={item.href} data-testid={item.testid} title={item.title}><Icon name={item.icon} size={16} />{item.label}</a>
                {:else}
                  <button type="button" role="menuitem" class:studio-phone={item.phone} data-testid={item.testid} title={item.title} disabled={item.disabled} on:click={item.onSelect}><Icon name={item.icon} size={16} />{item.label}</button>
                {/if}
              {/each}
            </div>
          {/each}
        </MoreMenu>
        <div class="studio-header__primary"><slot name="action" /></div>
      </div>
    </header>
  {/if}

  <!-- Dialogs an editor brings along (the brand kit picker); they take no room here. -->
  <slot name="dialogs" />

  <div class="studio-body">
    <nav class="studio-rail" aria-label="Tugas editor">
      {#each railGroups as group (group.label)}
        <div class="studio-rail__group" class:studio-rail__group--end={group.end} role="group" aria-label={group.label}>
          {#each group.tasks as task (task.label)}
            <button type="button" class="studio-rail__task" data-task-id={task.id} data-active={task.on || undefined} aria-pressed={task.on} aria-label={shortLabel(task.label) === task.label ? undefined : task.label} title={task.hint} on:click={() => runDesignTask(task.id)}>
              <span class="studio-rail__icon"><Icon name={task.icon} size={20} />{#if "badge" in task && task.badge}<span class="studio-rail__badge" aria-hidden="true">{task.badge}</span>{/if}</span>
              <span class="studio-rail__text">{shortLabel(task.label)}</span>
            </button>
          {/each}
        </div>
      {/each}
    </nav>
    <div class="studio-stage" bind:this={stageEl}>
      <div class="studio-preview {previewClass}" data-preview-panel data-fit-container>
        <slot name="preview" />
        <p class="studio-canvas-note" class:is-on={!!canvasNote} role="status" data-testid="canvas-note">{canvasNote}</p>
      </div>
      <slot name="filmstrip" />
      <slot name="results" />
    </div>
    <!-- A focusable separator is a widget (arrow keys resize the panel). -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
    <div class="studio-split" class:is-active={resizing} role="separator" aria-orientation="vertical" aria-label="Ubah lebar panel" aria-valuemin={PANEL_MIN} aria-valuemax={PANEL_MAX} aria-valuenow={panelWidth || 392} tabindex="0" title="Geser untuk mengubah lebar panel · klik dua kali untuk reset"
        on:pointerdown={startSplit} on:pointermove={dragSplit} on:pointerup={endSplit} on:pointercancel={endSplit} on:keydown={keySplit} on:dblclick={resetPanel}></div>

    <section class="studio-inspector" class:is-sheet-open={sheetOpen} class:is-all={allOpen} class:is-flash={panelFlash} aria-label="Pengaturan desain" bind:this={inspector}>
      <div class="studio-sheet-head">
          <h2 class="studio-sheet-head__title">{sheetTitle}</h2>
          <div class="studio-sheet-head__actions">
            <!-- Phones: Salin caption beside Selesai (the Caption task has its own). -->
            {#if chrome?.caption?.text && filterKey !== "caption"}
              <button type="button" class="{buttonVariants({ variant: "ghost", size: "sm" })}" data-testid="sheet-copy-caption" on:click={chrome.caption.onCopy}><Icon name={chrome.caption.copied ? "check" : "copy"} size={16} />{chrome.caption.copied ? "Tersalin" : "Salin caption"}</button>
            {/if}
            <button type="button" class="{buttonVariants({ variant: "outline", size: "sm" })}" on:click={() => (sheetOpen = false)}>Selesai</button>
          </div>
        </div>
      {#if allOpen}
        <!-- Phones, Semua: every task as a tile, by group. -->
        <div class="studio-all">
          {#each railGroups as group (group.label)}
            <div class="studio-all__group" role="group" aria-label={group.label}>
              <span class="studio-all__label" aria-hidden="true">{group.label}</span>
              <div class="studio-all__tiles">
                {#each group.tasks as task (task.label)}
                  <button type="button" class="studio-all__tile" data-task-id={task.id} aria-pressed={task.on} aria-label={shortLabel(task.label) === task.label ? undefined : task.label} on:click={() => runDesignTask(task.id)}><Icon name={task.icon} size={20} /><span>{shortLabel(task.label)}</span></button>
                {/each}
              </div>
            </div>
          {/each}
        </div>
      {/if}
      {#if captionTask}
        <div class="studio-mode">
          <div class="studio-mode__tabs" role="group" aria-label="Isi panel">
            <button type="button" aria-pressed={!captionMode} on:click={showDesign}>Desain</button>
            <button type="button" data-task-id="caption" aria-pressed={captionMode} title={captionTask.hint} on:click={() => runDesignTask("caption")}>Caption{#if captionPending}<span class="studio-rail__badge studio-mode__badge" aria-hidden="true">{captionPending}</span>{/if}</button>
          </div>
          {#if chrome?.caption}
            <button type="button" class={buttonVariants({ variant: "outline", size: "icon" })} data-testid="caption-copy" disabled={!chrome.caption.text} aria-label={chrome.caption.copied ? "Caption tersalin" : "Salin caption"} title={chrome.caption.text ? "Salin caption" : "Belum ada caption untuk disalin"} on:click={chrome.caption.onCopy}><Icon name={chrome.caption.copied ? "check" : "copy"} size={16} /></button>
            <span class="sr-only" role="status">{chrome.caption.copied ? "Caption tersalin" : ""}</span>
          {/if}
        </div>
      {/if}
      {#if inTemplateView}
        <div class="studio-template-tools"><slot name="format" /></div>
      {/if}
      {#if filterKey === "lainnya" && chrome?.onCaption && !captionTask}
        <div class="studio-other">
          <button type="button" class="studio-other__row" on:click={chrome.onCaption}><span><strong>Caption</strong><small>Teks unggahan, dibuat atau diubah di sini</small></span><Icon name="chevron-right" size={18} /></button>
        </div>
      {/if}
      <div class="studio-inspector__body" bind:this={inspectorBody} id={`studio-panel-${uid}`}  tabindex="-1">
        {#if filterKey === "caption" && chrome?.captionPanel}<div class="studio-caption" data-task-ui><RenderSnippet snippet={chrome.captionPanel} /></div>{/if}
        <slot name="inspector" />
        {#if filterKey && filterKey !== "lainnya" && shown.basic && shown.adv}
          <button type="button" class="studio-adv-toggle" data-task-ui aria-expanded={showAdv} on:click={toggleAdv}>Opsi lanjutan</button>
        {/if}
        {#if filterKey === "lainnya" && !hasOther}
          <p class="studio-task-empty" data-task-ui>Semua pengaturan sudah ada di daftar kiri.</p>
        {/if}
      </div>
    </section>
  </div>
  <nav class="studio-bottombar" aria-label="Tugas editor">
      {#each barTasks as task (task.label)}
        <button type="button" class="studio-bottombar__task" data-task-id={task.id} aria-pressed={task.on && sheetOpen && !allOpen} title={"badge" in task && task.badge ? task.hint : undefined} on:click={() => (task.on && sheetOpen && !allOpen ? (sheetOpen = false) : runDesignTask(task.id))}><span class="studio-bottombar__icon"><Icon name={task.icon} size={20} />{#if "badge" in task && task.badge}<span class="studio-bottombar__badge" aria-hidden="true">{task.badge}</span>{/if}</span><span>{shortLabel(task.label)}</span></button>
      {/each}
      <button type="button" class="studio-bottombar__task" data-task-id="semua" aria-pressed={allOn} aria-label="Semua tugas" on:click={toggleAll}><span class="studio-bottombar__icon"><Icon name="grid" size={20} /></span><span>Semua</span></button>
    </nav>
</section>
{#if inline}
  {#key inline}
    <InlineTextEditor target={inline.target} field={inline.field} onclose={() => (inline = null)} />
  {/key}
{/if}

<style>
  .studio { display: flex; flex-direction: column; gap: .75rem; min-width: 0; }
  .studio:fullscreen { box-sizing: border-box; height: 100dvh; padding: .75rem; overflow: auto; background: var(--background); }


  .studio-body { display: grid; grid-template-columns: minmax(0, 1fr); gap: .75rem; min-width: 0; }
  .studio-stage { display: flex; min-width: 0; flex-direction: column; gap: .75rem; }
  .studio-preview {
    --preview-pad: .75rem;
    display: flex; min-width: 0; min-height: 0; flex-direction: column; align-items: stretch; gap: .5rem;
    padding: var(--preview-pad); border: 1px solid var(--border); border-radius: 1rem; background: var(--canvas);
    position: relative;
  }
  /* Room beside the canvas (ScaledPreview decides, and marks the panel): the tools leave their row
     and sit in the top corners, so the canvas gets the row's height. "wide" keeps them as rows,
     "narrow" stacks them as a column of icons. Only what is in a group takes the pointer. */
  .studio-preview:global([data-tools-float]) > :global([data-preview-float]) { position: absolute; z-index: 5; top: var(--preview-pad); right: var(--preview-pad); left: var(--preview-pad); display: flex; align-items: flex-start; justify-content: space-between; gap: 0; margin: 0; pointer-events: none; }
  .studio-preview:global([data-tools-float]) > :global([data-preview-float] > *) { max-width: var(--float-side); pointer-events: auto; }
  .studio-preview:global([data-tools-float]) > :global([data-preview-float] > :last-child) { margin-left: auto; }
  /* The note for a drag the design does not allow: over the top of the preview, never in the way of the pointer. */
  .studio-canvas-note {
    position: absolute; z-index: 40; top: .75rem; left: 50%; width: max-content; max-width: calc(100% - 1.5rem); margin: 0; padding: .5rem .75rem;
    transform: translate(-50%, -.25rem); border-radius: calc(var(--radius) * .8); background: var(--foreground); color: var(--background);
    font-size: .8125rem; line-height: 1.35; text-align: center; text-wrap: balance; box-shadow: 0 6px 20px rgb(0 0 0 / .22);
    opacity: 0; visibility: hidden; pointer-events: none; transition: opacity .15s ease, transform .15s ease, visibility 0s linear .15s;
  }
  .studio-canvas-note.is-on { opacity: 1; visibility: visible; transform: translate(-50%, 0); transition-delay: 0s; }
  @media (prefers-reduced-motion: reduce) { .studio-canvas-note { transition: none; } }

  .studio-inspector { display: flex; min-width: 0; flex-direction: column; border: 1px solid var(--border); border-radius: calc(var(--radius) * 1.4); background: var(--card); }
  /* Phones: tabs share the width like the page tabs above them. */
  /* Extra room at the end so the last control never sits against the panel edge. */
  .studio-inspector__body { min-width: 0; padding: 1rem 1rem 2.5rem; scroll-padding-bottom: 2.5rem; }
  .studio-inspector__body:focus { outline: none; }
  /* Caption task: the content page's caption cards sit flat in the panel (one frame, not two). */
  .studio-caption :global(.editor-stack) { gap: 1.25rem; }
  .studio-caption :global(.editor-stack > .editor-card) { padding: 0; border: 0; border-radius: 0; background: none; box-shadow: none; }
  .studio-caption :global(.editor-stack > .editor-card + .editor-card) { padding-top: 1.25rem; border-top: 1px solid var(--border); }

  /*
   * Desain | Caption: what the panel holds, with Salin caption beside it in every task (the muted
   * tray of a view switch). Phones have Caption in the bottom bar and Salin caption in the sheet's head.
   */
  .studio-mode { display: none; }
  @media (min-width: 768px) {
    .studio-mode { display: flex; flex-shrink: 0; align-items: center; gap: .5rem; padding: .75rem 1rem 0; }
    .studio-mode__tabs { display: grid; min-width: 0; flex: 1; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); height: 2.25rem; padding: 3px; border-radius: var(--radius); background: var(--muted); }
    .studio-mode__tabs button { display: inline-flex; min-width: 0; align-items: center; justify-content: center; gap: .375rem; border: 0; border-radius: calc(var(--radius) * .6); background: transparent; color: var(--muted-foreground); font-size: .8125rem; font-weight: 500; cursor: pointer; }
    .studio-mode__tabs button:hover { color: var(--foreground); }
    .studio-mode__tabs button[aria-pressed="true"] { background: var(--background); color: var(--foreground); box-shadow: 0 1px 3px rgb(0 0 0 / .1), 0 1px 2px -1px rgb(0 0 0 / .1); }
    .studio-mode__tabs button:focus-visible { outline: 2px solid var(--ring); outline-offset: -2px; }
    .studio-mode__tabs .studio-mode__badge { position: static; }
  }
  /* Options wait for a choice (Caption pertama = "Tampilkan 3 pilihan"): their count on the Caption task. */
  .studio-rail__badge, .studio-bottombar__badge { display: inline-grid; min-width: 1.125rem; height: 1.125rem; place-items: center; padding: 0 .3rem; border-radius: 999px; background: var(--foreground); color: var(--background); font-size: .6875rem; font-weight: 700; line-height: 1; font-variant-numeric: tabular-nums; }
  .studio-rail__icon, .studio-bottombar__icon { position: relative; display: inline-flex; }
  .studio-rail__badge, .studio-bottombar__badge { position: absolute; top: -.4rem; left: calc(100% - .4rem); }

  /* Phones: the preview stays in view while editing, below the app bar. */
  @media (max-width: 767px) {
    .studio-stage {
      position: sticky; top: var(--app-topbar-height, 4.25rem); z-index: 20; gap: .5rem;
      /* Bleeds to the screen edge by exactly the container gutter (half of --page-gutter-x). */
      margin-inline: calc(var(--page-gutter-x) * -.5); padding: .5rem calc(var(--page-gutter-x) * .5); background: color-mix(in srgb, var(--background) 96%, transparent);
      backdrop-filter: blur(12px); border-bottom: 1px solid var(--border);
    }
    /* Half the screen: the design is readable (about 175 px wide for 9:16 on a 375×812 phone) and
       about 260 px stay free for the fields between the sticky preview and the action dock. */
    .studio-preview { --fit-bounded: 1; height: min(50dvh, 28rem); padding: .5rem 3.5rem .5rem .5rem; }
    .studio-stage :global(.studio-results) { display: none; }
    .studio-stage:has(:global(.carousel-filmstrip)) .studio-preview { height: min(42dvh, 24rem); }
    .studio-inspector { border-radius: 1rem; }
    .studio-inspector__body { padding: .875rem .875rem 2rem; }
  }

  @media (max-width: 767px) {
    .studio.is-typing .studio-preview { height: min(24dvh, 12rem); }
    .studio-preview { transition: height .2s var(--ease-out, ease); }
  }
  @media (max-width: 767px) and (prefers-reduced-motion: reduce) { .studio-preview { transition: none; } }


  /* --- Redesign layout ("tasks") --------------------------------------------------------- */
  .studio-rail, .studio-bottombar, .studio-sheet-head, .studio-all { display: none; }
  /*
   * From 768 px the editor is one screen, edge to edge: header, then icon rail · stage · panel.
   * The stage takes the width the rail and the panel leave, so the design is the largest thing on
   * screen; the rail and the panel scroll inside themselves.
   */
  @media (min-width: 768px) {
    .studio {
      --rail-w: 4.5rem; --panel-default: 24.5rem;
      display: grid; gap: 0; min-height: 0;
      /* Out to the window's edges and down to its bottom: the page's own gutters step aside. */
      height: calc(var(--workspace-height, 100dvh) + var(--page-padding-y, 0px) * 2);
      margin: 0 calc(var(--page-gutter-x, 0px) * -.5) calc(var(--page-padding-y, 0px) * -1);
      grid-template-columns: var(--rail-w) minmax(0, 1fr) clamp(20rem, var(--panel-w, var(--panel-default)), calc(100% - var(--rail-w) - 20rem));
      grid-template-rows: auto minmax(0, 1fr);
      grid-template-areas: "header header header" "rail stage inspector";
      border-top: 1px solid var(--border);
    }
    /* Nothing above it (no page notice): the header starts at the window's top. */
    .studio:first-child { margin-top: calc(var(--page-padding-y, 0px) * -1); border-top: 0; }
    .studio:fullscreen { height: 100dvh; margin: 0; padding: 0; overflow: hidden; border-top: 0; }
    .studio-body { display: contents; }

    .studio-rail { grid-area: rail; display: flex; min-height: 0; flex-direction: column; padding: .5rem .1875rem; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: none; border-right: 1px solid var(--border); background: var(--background); }
    .studio-rail::-webkit-scrollbar { display: none; }

    /* The stage: one neutral ground (--canvas) for the design and what plays or pages it (playback, timeline, filmstrip). */
    .studio-stage { grid-area: stage; min-height: 0; gap: 0; background: var(--canvas); }
    .studio-preview { --fit-bounded: 1; --tools-float: 1; flex: 1; min-height: 0; gap: 0; border: 0; border-radius: 0; background: transparent; }
    /* The canvas sits in the middle of the room between the tools and the dock. */
    .studio-preview > :global(.scaled-outer) { margin-block: auto; }
    .studio-preview > :global(:not(.scaled-outer, .scaled-outer ~ *)) { margin-bottom: .5rem; }
    /* The dock: what plays or pages the design (playback, timeline, notes, the page strip) is one
       band on the page ground under the stage. ScaledPreview marks its rows and gives its height. */
    .studio-preview > :global([data-dock]) { z-index: 1; margin-top: .5rem; }
    .studio-preview > :global([data-dock="first"]) { margin-top: 1.375rem; }
    .studio-preview:global([data-has-dock])::after { content: ""; position: absolute; z-index: 0; right: 0; bottom: 0; left: 0; height: calc(var(--dock-h, 0px) + .625rem); border-top: 1px solid var(--border); background: var(--background); }
    .studio-stage > :global(:not(.studio-preview)) { margin: 0; padding: .625rem .75rem .75rem; background: var(--background); }
    .studio-preview:not([data-has-dock]) + :global(*) { border-top: 1px solid var(--border); }
    .studio-preview:global([data-has-dock]) + :global(*) { padding-top: 0; }
    /* With the page strip under it, the dock's own rows end closer to it. */
    .studio-preview:global([data-has-dock]):not(:last-child) { padding-bottom: .25rem; }
    /* Beside the canvas, the selected element's size bar floats over the dock's edge instead of taking a row. */
    .studio-preview:global([data-tools-float="wide"]) > :global([data-preview-aside]) { position: absolute; z-index: 5; bottom: calc(var(--dock-h, 0px) + 1.375rem); left: var(--preview-pad); width: max-content; max-width: var(--float-side); margin: 0; box-shadow: 0 6px 20px rgb(0 0 0 / .12); }

    .studio-inspector { grid-area: inspector; min-height: 0; overflow: hidden; border: 0; border-left: 1px solid var(--border); border-radius: 0; }
    .studio-inspector__body { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; scrollbar-gutter: stable; }

    /* The panel's width handle: a strip over its left border, a line on hover, focus and drag. */
    .studio-split { grid-area: inspector; display: block; position: relative; z-index: 2; justify-self: start; width: .625rem; min-height: 0; margin-left: -.3125rem; cursor: col-resize; touch-action: none; }
    .studio-split::after { content: ""; position: absolute; top: 0; bottom: 0; left: 50%; width: 3px; background: var(--foreground); opacity: 0; transform: translateX(-50%); transition: opacity .15s; }
    .studio-split:hover::after, .studio-split.is-active::after, .studio-split:focus-visible::after { opacity: 1; }
    .studio-split:focus-visible { outline: none; }
  }
  /* Tablets: a slimmer rail and panel, so a 9:16 design keeps about 320 px. */
  @media (min-width: 768px) and (max-width: 1099px) { .studio { --rail-w: 4.25rem; --panel-default: 21.75rem; } }
  @media (max-width: 767px) { .studio-split { display: none; } }

  /* The rail: one button per task (icon over its name), groups parted by a short line, Template and Lainnya at the foot. */
  .studio-rail__group { display: grid; gap: .125rem; }
  .studio-rail__group + .studio-rail__group::before { content: ""; width: 1.75rem; height: 1px; margin: .375rem auto; background: var(--border); }
  .studio-rail__group--end { margin-top: auto; }
  .studio-rail__task { display: grid; width: 100%; min-height: 3.25rem; align-content: center; justify-items: center; gap: .1875rem; padding: .4375rem 0 .375rem; border: 0; border-radius: .625rem; background: transparent; color: var(--muted-foreground); font-size: .6875rem; font-weight: 500; line-height: 1.15; text-align: center; cursor: pointer; transition: background-color .15s, color .15s; }
  .studio-rail__task:hover { background: var(--accent); color: var(--foreground); }
  .studio-rail__task[data-active] { background: var(--accent); color: var(--foreground); font-weight: 650; }
  .studio-rail__task:focus-visible { outline: 2px solid var(--ring); outline-offset: -2px; }
  .studio-rail__text { max-width: 100%; text-wrap: balance; }
  @media (prefers-reduced-motion: reduce) { .studio-rail__task, .studio-split::after { transition: none; } }
  @media (max-width: 767px) {
    .studio.is-tasks { padding-bottom: 5rem; }
    .studio.is-tasks .studio-stage { scroll-margin-top: var(--app-topbar-height, 3.5rem); }
    /* Room below the stage so it can reach the top while a sheet is open. */
    .studio.is-tasks.is-sheet { padding-bottom: 60dvh; }
    /* The preview fills the screen between the header and the task bar. */
    .studio.is-tasks { gap: .5rem; }
    .studio.is-tasks .studio-stage { padding-block: .25rem; border-bottom: 0; }
    .studio.is-tasks .studio-preview { --tools-float: 1; --preview-pad: .5rem; padding: var(--preview-pad); height: calc(100dvh - var(--app-topbar-height) - 4.25rem - env(safe-area-inset-bottom) - 1.5rem); }
    .studio.is-tasks .studio-stage:has(:global(.carousel-filmstrip)) .studio-preview { height: calc(100dvh - var(--app-topbar-height) - 4.25rem - env(safe-area-inset-bottom) - 7.5rem); }
    .studio.is-tasks .studio-inspector { display: none; }
    .studio.is-tasks .studio-inspector.is-sheet-open {
      /* Half the screen at most: the design being edited stays readable above the sheet. */
      display: flex; position: fixed; right: 0; bottom: calc(4.25rem + env(safe-area-inset-bottom)); left: 0; z-index: 44; max-height: 50dvh;
      border-radius: 1.25rem 1.25rem 0 0; box-shadow: 0 -12px 32px rgb(0 0 0 / .14);
    }
    .studio.is-tasks .studio-inspector.is-sheet-open .studio-inspector__body { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
    .studio.is-tasks .studio-sheet-head { display: flex; align-items: center; justify-content: space-between; gap: .5rem; padding: .25rem .5rem .25rem 1rem; border-bottom: 1px solid var(--border); }
    .studio-sheet-head__title { min-width: 0; margin: 0; overflow: hidden; font-size: 1rem; font-weight: 700; text-overflow: ellipsis; white-space: nowrap; }
    .studio-sheet-head__actions { display: flex; flex-shrink: 0; align-items: center; gap: .25rem; }
    /* Thumb-sized: Selesai and Salin caption are pressed with the phone in one hand. */
    .studio-sheet-head__actions button { height: 2.75rem; min-width: 2.75rem; }
    /* With a sheet open the preview shrinks into the space above it. */
    .studio.is-tasks.is-sheet .studio-preview, .studio.is-tasks.is-sheet .studio-stage:has(:global(.carousel-filmstrip)) .studio-preview { height: max(8rem, calc(100dvh - var(--app-topbar-height, 3.5rem) - 4.25rem - env(safe-area-inset-bottom) - var(--sheet-h, 44dvh) - 1rem)); }
    /* With a sheet open the preview's own header (render state, ratio, page name) gives its room to the design. */
    .studio.is-tasks.is-sheet .studio-preview :global(:is(.reels-preview-heading, .carousel-preview-heading)) { display: none; }
    /* The timeline too: above a sheet there is room for the design and its playback row, not for three things. */
    .studio.is-tasks.is-sheet .studio-stage :global(.rc-tl) { display: none; }
    /* Semua: the sheet holds every task as a tile instead of one task's fields. */
    .studio-inspector.is-all :global(:is(.studio-inspector__body, .studio-template-tools, .studio-other)) { display: none !important; }
    .studio-inspector.is-all .studio-all { display: grid; min-height: 0; flex: 1; align-content: start; gap: 1rem; padding: .75rem .875rem 1.5rem; overflow-y: auto; overscroll-behavior: contain; }
    .studio-all__group { display: grid; gap: .5rem; }
    .studio-all__label { color: var(--muted-foreground); font-size: .75rem; font-weight: 500; }
    .studio-all__tiles { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: .5rem; }
    .studio-all__tile { display: grid; min-width: 0; min-height: 4rem; align-content: center; justify-items: center; gap: .3rem; padding: .375rem .125rem; border: 1px solid var(--border); border-radius: .625rem; background: var(--card); color: var(--foreground); font-size: .75rem; font-weight: 500; line-height: 1.15; text-align: center; text-wrap: balance; cursor: pointer; }
    .studio-all__tile[aria-pressed="true"] { border-color: var(--foreground); box-shadow: inset 0 0 0 1px var(--foreground); font-weight: 650; }
    /* The filmstrip would sit under the sheet anyway; the preview takes its room. */
    .studio.is-tasks.is-sheet .studio-stage :global(.carousel-filmstrip) { display: none; }
    .studio.is-tasks .studio-bottombar {
      display: grid; position: fixed; right: 0; bottom: 0; left: 0; z-index: 45; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr);
      height: calc(4.25rem + env(safe-area-inset-bottom)); padding-bottom: env(safe-area-inset-bottom); border-top: 1px solid var(--border); background: var(--card);
    }
    .studio-bottombar__task { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: .2rem; min-width: 0; padding-inline: .125rem; border: 0; white-space: nowrap; background: transparent; color: var(--muted-foreground); font-size: .75rem; font-weight: 650; cursor: pointer; }
    .studio-bottombar__task[aria-pressed="true"] { color: var(--foreground); box-shadow: inset 0 3px 0 var(--foreground); }
  }
  /* Full-page editor header (tasks layout with the page's chrome). */
  .studio-header { display: flex; min-width: 0; align-items: center; gap: .75rem; padding: .25rem 0 .75rem; border-bottom: 1px solid var(--border); }
  /* Back: a solid icon button (primary), the only way out of the full-page editor. */
  .studio-header__back { flex-shrink: 0; width: var(--header-button); }
  .studio-header__title { display: grid; min-width: 0; flex: 1; }
  .studio-header__title h1 { margin: 0; overflow: hidden; font-size: 1.125rem; font-weight: 700; line-height: 1.3; text-overflow: ellipsis; white-space: nowrap; }
  .studio-header__title p { display: flex; min-width: 0; align-items: center; gap: .35rem; margin: 0; color: var(--muted-foreground); font-size: .75rem; }
  .studio-header__status { flex-shrink: 0; }
  /* A menu line only phones need: a computer has it beside the pages. */
  @media (min-width: 768px) { .studio-phone { display: none !important; } }
  .studio-header__actions { display: flex; flex-shrink: 0; align-items: center; gap: .5rem; }
  .studio-header__primary { display: flex; }
  /* Every header button the same size: one height, one radius, square when icon-only. */
  .studio-header { --header-button: 2.25rem; }
  .studio-header :global(:is(button, a[data-slot="button"], a.studio-header__back)) { height: var(--header-button); min-height: var(--header-button); border-radius: .625rem; }
  .studio-header__actions :global(:is(button, a[data-slot="button"])) { padding-inline: .875rem; font-size: .875rem; }
  .studio-header__actions :global(.more-menu__trigger) { min-width: var(--header-button); padding-inline: .75rem; }
  .studio-header__actions :global(:is(button, a)[data-size="icon"]) { width: var(--header-button); min-width: var(--header-button); padding: 0; }
  /* Undo / redo are plain icon buttons: square too (this also keeps app.css's 44px off the narrowest phones' 40px row). */
  .studio-header__actions :global(.group\/button.size-9) { width: var(--header-button); min-width: var(--header-button); }
  /* What became of it (Tayang, Di-download): in the title line, at every width. */
  .studio-header__badge-line { display: inline-flex; flex-shrink: 0; margin-left: .15rem; }
  .studio-header .studio-header__badge-line :global(button) { height: auto; min-height: 0; padding: 0; border-radius: 999px; }
  /* A mouse needs less height per row: the Konten menu's three groups fit a laptop screen. */
  @media (min-width: 768px) and (pointer: fine) {
    .studio-header :global(.more-menu__panel [role="menuitem"]) { min-height: 2.25rem; padding-block: .375rem; }
  }
  .studio-template-tools { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; padding: .75rem 1rem 0; }
  .studio-template-tools:empty { display: none; }
  @media (min-width: 768px) {
    .studio-header { grid-area: header; position: relative; z-index: 30; padding: .5rem .75rem .5rem 1rem; background: var(--background); }
    /* The title never gives all its room to the buttons. */
    .studio-header__title { min-width: 7rem; }
    .studio-header__title p { overflow: hidden; }
  }
  /* The chip beside the title: every notice and what is left before publishing, each with its own button. A header button: their height and radius. */
  .studio-checks { position: relative; display: flex; flex-shrink: 0; }
  .studio-checks__chip { display: inline-flex; align-items: center; gap: .3rem; padding: 0 .75rem 0 .625rem; border: 1px solid var(--border); background: var(--background); color: var(--foreground); font-size: .8125rem; font-weight: 500; white-space: nowrap; cursor: pointer; }
  .studio-checks__chip:hover, .studio-checks__chip[aria-expanded="true"] { background: var(--accent); }
  .studio-checks__dot { width: .5rem; height: .5rem; flex-shrink: 0; margin-right: .1rem; border-radius: 999px; background: var(--color-amber-500); }
  .studio-checks__chip[data-tone="blocking"] .studio-checks__dot { background: var(--color-red-500); }
  .studio-checks__count { font-variant-numeric: tabular-nums; font-weight: 650; }
  .studio-checks__panel { position: absolute; z-index: 50; top: calc(100% + .35rem); right: 0; display: grid; width: min(24rem, calc(100vw - 1.5rem)); max-height: min(34rem, calc(100dvh - 8rem)); gap: .75rem; padding: .75rem; overflow-y: auto; border: 1px solid var(--border); border-radius: calc(var(--radius) * .8); background: var(--popover); color: var(--popover-foreground); box-shadow: 0 4px 16px rgb(0 0 0 / .1); }
  .studio-checks__title { margin: 0; font-size: .8125rem; font-weight: 650; }
  .studio-checks__panel ul { display: grid; gap: .625rem; margin: 0; padding: 0; list-style: none; }
  .studio-checks__panel li { display: grid; justify-items: start; gap: .375rem; color: var(--muted-foreground); font-size: .8125rem; line-height: 1.45; }
  .studio-checks__panel li + li { padding-top: .625rem; border-top: 1px solid var(--border); }
  .studio-checks__panel li strong { color: var(--foreground); font-weight: 600; }
  .studio-checks__panel li[data-tone="error"] strong { color: var(--destructive); }
  .studio-checks__publish { display: grid; gap: .625rem; }
  .studio-checks__panel > ul + .studio-checks__publish { padding-top: .75rem; border-top: 1px solid var(--border); }
  .studio-checks__hint { margin: 0; color: var(--muted-foreground); font-size: .75rem; line-height: 1.4; }
  /* Tablets and phones: the chip is its dot and count (its words stay its name). */
  @media (max-width: 1023px) {
    .studio-checks__word { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    .studio-checks__chip { min-width: var(--header-button); justify-content: center; padding-inline: .5rem; }
  }
  /* Tablets: the list hangs from the header's right end, where it always fits the window. */
  @media (min-width: 768px) and (max-width: 1023px) {
    .studio-checks { position: static; }
    .studio-checks__panel { top: calc(100% - .25rem); right: .75rem; }
  }
  /* Tablet: six buttons share the row with the title, so the Konten menu is its icon (as on phones). */
  @media (max-width: 767px) {
    .studio.is-tasks { --app-topbar-height: 6.5rem; }
    /* Above the task sheet (44) and bar (45), so its menus open over them. */
    .studio-header { --header-button: 2.75rem; position: sticky; top: 0; z-index: 46; gap: .35rem; margin-inline: calc(var(--page-gutter-x) * -.5); padding: .25rem calc(var(--page-gutter-x) * .5) .35rem; background: color-mix(in srgb, var(--background) 96%, transparent); backdrop-filter: blur(12px); }
    .studio-header__back { padding: 0; min-width: 2.75rem; justify-content: center; }
    .studio-header__caption { display: none; }
    .studio-header__title h1 { font-size: 1rem; }
    /*
     * Phones: back and the title on the first row, every button on the second with the main action at
     * the right, so the header is two rows at any width (it used to wrap to three on narrow phones).
     */
    .studio-header { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; grid-template-areas: "back title checks" "actions actions actions"; column-gap: .625rem; row-gap: .375rem; }
    .studio-checks { grid-area: checks; }
    .studio-header__back { grid-area: back; }
    .studio-header__title { grid-area: title; }
    .studio-header__actions { grid-area: actions; min-width: 0; gap: .375rem; }
    .studio-header__primary { min-width: 0; margin-left: auto; }
    /* The save state lives in the editor on phones: no leftover separator before the output name. */
    .studio-header__status, .studio-header__title p > span[aria-hidden="true"] { display: none; }
    /* Phone menus span the width under the header instead of hanging off one edge, and scroll above the task bar. */
    .studio-header :global(.more-menu__panel) { position: fixed; top: 6.6rem; right: .5rem; left: .5rem; max-width: none; max-height: calc(100dvh - 6.6rem - 4.75rem - env(safe-area-inset-bottom)); }
  }
  /* Phones up to 389 px: a rendered output's Download and its menu fit the row beside the four icon buttons. */
  @media (max-width: 389px) { .studio-header__actions { gap: .25rem; } }
  /* The narrowest phones: slightly smaller header buttons so the main action keeps its words. */
  @media (max-width: 359px) {
    .studio-header { --header-button: 2.25rem; }
    .studio-header__actions { gap: .25rem; }
    .studio-header__actions :global(:is(button, a[data-slot="button"])) { padding-inline: .625rem; }
  }
  /* Lainnya: the caption row above the settings no task claims. */
  .studio-other { display: grid; padding: .5rem; }
  .studio-other__row { display: flex; min-height: 3.5rem; align-items: center; justify-content: space-between; gap: .75rem; padding: .5rem .75rem; border: 0; border-bottom: 1px solid var(--border); background: transparent; color: var(--foreground); text-align: left; cursor: pointer; }
  .studio-other__row:last-child { border-bottom: 0; }
  .studio-other__row:hover { background: var(--muted); }
  .studio-other__row span { display: grid; gap: .1rem; }
  .studio-other__row strong { font-size: .875rem; }
  .studio-other__row small { color: var(--muted-foreground); font-size: .75rem; }
  /*
   * One task at a time (applyFilter marks the blocks): its blocks stack in the body, the wrappers
   * around them step aside (display: contents, set inline), the rest is hidden.
   * "Opsi lanjutan" sits after the plain blocks and opens the [data-task-adv] ones below it.
   */
  .studio[data-task-filter] .studio-inspector__body { display: flex; flex-direction: column; gap: 1rem; }
  :global(.studio[data-task-filter] .studio-inspector__body :is([data-task-hide], [data-task-skip])) { display: none !important; }
  :global(.studio[data-task-filter] .studio-inspector__body .ins-section + .ins-section) { padding-top: 0; border-top: 0; }
  :global(.studio[data-task-filter] .studio-inspector__body [data-task-match][data-task-adv]) { order: 2; }
  :global(.studio[data-task-filter]:not([data-task-adv-open]) .studio-inspector__body [data-task-match][data-task-adv]) { display: none !important; }
  .studio-adv-toggle { order: 1; display: flex; min-height: 2.75rem; align-items: center; justify-content: space-between; padding: .5rem .85rem; border: 1px solid var(--border); border-radius: var(--radius); background: var(--muted); color: var(--foreground); font-size: .8125rem; font-weight: 700; cursor: pointer; }
  .studio-adv-toggle::after { content: ""; width: .5rem; height: .5rem; border-right: 2px solid currentColor; border-bottom: 2px solid currentColor; transform: rotate(45deg); transition: transform 160ms ease; }
  .studio-adv-toggle[aria-expanded="true"]::after { transform: rotate(-135deg); }
  .studio-adv-toggle:focus-visible { outline: 2px solid var(--ring); outline-offset: 2px; }
  .studio-task-empty { margin: 0; color: var(--muted-foreground); font-size: .8125rem; }
  /* Framing and corners stay with the design controls (the media task's "Opsi lanjutan"). */
  :global(.studio [data-task-image] .media-advanced) { display: none; }
  /* A click in the preview opened this task: one soft ring, so the eye follows the switch. */
  .studio-inspector.is-flash { animation: studio-flash .7s var(--ease-out, ease); }
  @keyframes studio-flash { from { box-shadow: 0 0 0 3px color-mix(in oklab, var(--ring) 55%, transparent); } to { box-shadow: 0 0 0 3px transparent; } }
  @media (prefers-reduced-motion: reduce) { .studio-inspector.is-flash { animation: none; } }
</style>
