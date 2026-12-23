<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { goto, invalidateAll } from "$app/navigation";
  import { page } from "$app/stores";
  import { DEFAULT_TIME_ZONE } from "@ngomten/shared/src/timezone";
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import SkipLink from "$lib/components/shell/SkipLink.svelte";
  import SearchField from "$lib/components/SearchField.svelte";
  import LinkTabs from "$lib/components/LinkTabs.svelte";
  import ContentFilters from "$lib/components/content/ContentFilters.svelte";
  import ContentMenu from "$lib/components/content/ContentMenu.svelte";
  import StatusBadge from "$lib/components/StatusBadge.svelte";
  import { publicationState } from "$lib/publication-summary";
  import { rowAction, rowStatus, sourceLabel, withoutFiles, type RowStatus } from "$lib/content-row";
  import { IsMobile } from "$lib/hooks/is-mobile.svelte.js";
  import ContentThumb from "$lib/components/ContentThumb.svelte";
  import ContentQuickLook from "$lib/components/ContentQuickLook.svelte";
  import * as Table from "$lib/components/ui/table/index.js";
  import * as DropdownMenu from "$lib/components/ui/dropdown-menu/index.js";
  import * as Empty from "$lib/components/ui/empty/index.js";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import { Button, buttonVariants } from "$lib/components/ui/button/index.js";
  import { Checkbox } from "$lib/components/ui/checkbox/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { cn } from "$lib/utils.js";
  import { confirmAction } from "$lib/confirm.svelte";
  import { ARCHIVED_OPTIONS, DATE_FIELD_LABEL, DATE_FIELD_SHORT, DOWNLOAD_FILTER_LABEL, FILES_OPTIONS, KIND_OPTIONS, POSTED_OPTIONS, dateFilterLabel, dateParams, downloadParam, optionLabel, type DateField, type DateFilter, type DownloadFilterKey } from "$lib/content-filters";
  import { DEFAULT_WORK_KINDS } from "@ngomten/caption-engine/src/work-kinds";

  let { data } = $props();
  // The app's zone (APP_TIMEZONE, default Asia/Jakarta) for dates and times on this page.
  const timeZone = $derived(String($page.data?.timeZone || DEFAULT_TIME_ZONE));

  const stageTabs = [
    { key: "all", label: "Semua" },
    { key: "draft", label: "Draft" },
    { key: "generated", label: "Siap render" },
    { key: "rendered", label: "Dirender" },
  ] as const;
  /** Daur ulang: a new draft from this content (designs, media, identity), then straight to its editor. */
  let recyclingId = $state("");
  async function recycle(content: any) {
    recyclingId = content.id;
    try {
      const response = await fetch(`/api/content/${content.id}/recycle`, { method: "POST" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Konten belum bisa didaur ulang. Coba lagi.");
      toast.success("Draft daur ulang dibuat. Buat caption baru di Caption.");
      await goto(`/content/${result.contentId}${result.outputId ? `?output=${result.outputId}` : ""}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Konten belum bisa didaur ulang. Coba lagi.");
    } finally {
      recyclingId = "";
    }
  }

  let searchTerm = $state(untrack(() => data.q || ""));
  let searchInput = $state<HTMLInputElement | null>(null);
  // Every navigation (filters, search, after delete) replaces the loaded page; "Muat lagi" appends to it.
  let contentItems = $derived<any[]>([...data.contents]);
  let hasMore = $derived(Boolean(data.hasMore));
  let nextOffset = $derived(Number(data.nextOffset || data.contents.length));
  let selectedIds = $state(new Set<string>());
  let isLoadingMore = $state(false);
  let loadMoreSentinel = $state<HTMLDivElement | null>(null);
  /** Table or thumbnail grid; the server reads the same cookie, so the first paint is right. */
  let view = $state<"table" | "grid">(untrack(() => (data.view === "grid" ? "grid" : "table")));
  /** Grid thumbnails that failed to load show the source icon instead. */
  let brokenThumbs = $state(new Set<string>());

  // A navigation keeps only the selected rows that are still listed.
  $effect.pre(() => {
    const listed = new Set(data.contents.map((content: any) => content.id));
    untrack(() => {
      if ([...selectedIds].some((id) => !listed.has(id))) selectedIds = new Set([...selectedIds].filter((id) => listed.has(id)));
    });
  });

  const isFiltered = $derived(data.stage !== "all" || data.kind !== "all" || data.work !== "all" || data.downloaded !== "all" || data.posted !== "all" || data.files !== "all" || data.archived !== "hide" || Boolean(data.date) || Boolean(data.q));
  const visibleItems = $derived(contentItems.filter((content) => !hiddenIds.has(content.id)));
  const allLoadedSelected = $derived(visibleItems.length > 0 && visibleItems.every((content) => selectedIds.has(content.id)));
  const selectedDownloadable = $derived(visibleItems.filter((content) => selectedIds.has(content.id) && content.downloads?.length));
  const bulkDownloadHref = $derived(`/api/content/download?ids=${selectedDownloadable.map((content) => encodeURIComponent(content.id)).join(",")}`);

  type Filters = { stage: string; kind: string; work: string; sort: string; q: string; downloaded: string; posted: string; files: string; archived: string; date: DateFilter | null; dateBy: string };
  /** The list's query string: the page URL, Muat lagi, and Tandai semua use the same filters. */
  function listParams(change: Partial<Filters> = {}) {
    const next: Filters = { stage: data.stage ?? "all", kind: data.kind ?? "all", work: data.work ?? "all", sort: data.sort ?? "newest", q: data.q || "", downloaded: data.downloaded, posted: data.posted, files: data.files ?? "all", archived: data.archived ?? "hide", date: data.date, dateBy: data.dateBy, ...change };
    const params = new URLSearchParams();
    if (next.stage !== "all") params.set("stage", next.stage);
    if (next.kind !== "all") params.set("kind", next.kind);
    if (next.work !== "all") params.set("work", next.work);
    if (next.downloaded !== "all") params.set("downloaded", downloadParam(next.downloaded as DownloadFilterKey));
    if (next.posted !== "all") params.set("posted", next.posted);
    if (next.files !== "all") params.set("files", next.files);
    if (next.archived !== "hide") params.set("archived", next.archived);
    for (const [key, value] of Object.entries(dateParams(next.date))) params.set(key, value);
    // Kept without a date too, so "Hitung dari" can be chosen before the days.
    if (next.dateBy !== "created") params.set("dateBy", next.dateBy);
    if (next.sort !== "newest") params.set("sort", next.sort);
    if (next.q.trim()) params.set("q", next.q.trim());
    if (data.trash) params.set("trash", "1");
    return params;
  }
  function listUrl(change: Partial<Filters> = {}) {
    const query = listParams(change).toString();
    return `/content${query ? `?${query}` : ""}`;
  }
  const filterTo = (change: Partial<Filters>) => goto(listUrl(change), { noScroll: true, keepFocus: true });

  let searchTimer: ReturnType<typeof setTimeout>;
  function onSearchInput() {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      if (searchTerm.trim() === (data.q || "")) return;
      void goto(listUrl({ q: searchTerm }), { keepFocus: true, noScroll: true, replaceState: true });
    }, 300);
  }

  function clearFilters() {
    searchTerm = "";
    void goto(listUrl({ stage: "all", kind: "all", work: "all", downloaded: "all", posted: "all", files: "all", archived: "hide", date: null, dateBy: "created", q: "" }), { noScroll: true });
  }

  // --- Tampilan tersimpan: a named set of filters, kept in this browser per workspace. ---
  type SavedView = { name: string; query: string };
  const savedKey = $derived(`ngomten_content_views_${data.workspaceId}`);
  let savedViews = $state<SavedView[]>([]);
  let saveViewOpen = $state(false);
  let saveViewName = $state("");
  /** The filters of a view without the search-independent bits a view should not pin (none today): the list's own query. */
  const currentQuery = $derived(listParams().toString());
  const activeSaved = $derived(savedViews.find((item) => item.query === currentQuery) ?? null);
  function readSavedViews() {
    try {
      const stored = JSON.parse(localStorage.getItem(savedKey) || "[]");
      savedViews = Array.isArray(stored) ? stored.filter((item) => typeof item?.name === "string" && typeof item?.query === "string").slice(0, 12) : [];
    } catch {
      savedViews = [];
    }
  }
  function writeSavedViews(next: SavedView[]) {
    savedViews = next;
    try { localStorage.setItem(savedKey, JSON.stringify(next)); } catch { /* private mode: the views live until the page closes */ }
  }
  function saveView(event: SubmitEvent) {
    event.preventDefault();
    const name = saveViewName.replace(/\s+/g, " ").trim().slice(0, 40);
    if (!name) return;
    writeSavedViews([...savedViews.filter((item) => item.name.toLowerCase() !== name.toLowerCase() && item.query !== currentQuery), { name, query: currentQuery }].slice(-12));
    saveViewOpen = false;
    saveViewName = "";
    toast.success(`Tampilan “${name}” disimpan di browser ini.`);
  }
  function removeView(item: SavedView) {
    writeSavedViews(savedViews.filter((saved) => saved !== item));
    toast(`Tampilan “${item.name}” dihapus.`);
  }

  // --- Lihat cepat: the renders and the caption without opening the editor. ---
  let quickLookOpen = $state(false);
  let quickLookContent = $state<{ id: string; displayTitle: string } | null>(null);
  function quickLook(content: any) { quickLookContent = { id: content.id, displayTitle: content.displayTitle }; quickLookOpen = true; }

  // --- Tanggal: presets, picked days, and which day counts (made, rendered, downloaded). ---
  const dateLabel = $derived(data.date ? `${dateFilterLabel(data.date, new Date(), timeZone)}${data.dateBy !== "created" ? ` · ${DATE_FIELD_SHORT[data.dateBy as DateField]}` : ""}` : "Tanggal");
  const activeChips = $derived([
    ...(data.kind !== "all" ? [{ key: "kind", label: optionLabel(KIND_OPTIONS, data.kind), clear: { kind: "all" } }] : []),
    ...(data.work !== "all" ? [{ key: "work", label: DEFAULT_WORK_KINDS[data.work as keyof typeof DEFAULT_WORK_KINDS]?.label ?? data.work, clear: { work: "all" } }] : []),
    ...(data.date ? [{ key: "date", label: dateLabel, clear: { date: null, dateBy: "created" } }] : []),
    ...(data.downloaded !== "all" ? [{ key: "downloaded", label: DOWNLOAD_FILTER_LABEL[data.downloaded as DownloadFilterKey], clear: { downloaded: "all" } }] : []),
    ...(data.posted !== "all" ? [{ key: "posted", label: optionLabel(POSTED_OPTIONS, data.posted), clear: { posted: "all" } }] : []),
    ...(data.files !== "all" ? [{ key: "files", label: optionLabel(FILES_OPTIONS, data.files), clear: { files: "all" } }] : []),
    ...(data.archived !== "hide" ? [{ key: "archived", label: optionLabel(ARCHIVED_OPTIONS, data.archived), clear: { archived: "hide" } }] : []),
  ] as Array<{ key: string; label: string; clear: Partial<Filters> }>);
  let dateDialogOpen = $state(false);
  let pickFrom = $state("");
  let pickTo = $state("");
  function openDatePicker() {
    pickFrom = data.date?.from || data.date?.to || data.today;
    pickTo = data.date?.to && data.date.to !== pickFrom ? data.date.to : "";
    dateDialogOpen = true;
  }
  function applyPickedDates(event: SubmitEvent) {
    event.preventDefault();
    if (!pickFrom && !pickTo) return;
    let [from, to] = [pickFrom || pickTo, pickTo || pickFrom];
    if (from > to) [from, to] = [to, from];
    dateDialogOpen = false;
    void filterTo({ date: { key: from === to ? "day" : "range", from, to } });
  }

  // --- Pintasan: ready-made views with workspace-wide counts; a tap again clears. "Hari ini" sits in the filter panel. ---
  const todayFilter = $derived<DateFilter>({ key: "today", from: data.today, to: data.today });
  type View = { key: string; label: string; count: number; change: Partial<Filters>; active: boolean; covers: string[] };
  const todayViews = $derived((data.shortcuts ? [
    { key: "created", label: "Dibuat", count: data.shortcuts.createdToday },
    { key: "rendered", label: "Dirender", count: data.shortcuts.renderedToday },
    { key: "downloaded", label: "Diunduh", count: data.shortcuts.downloadedToday },
  ] : []).map((view) => {
    const active = data.date?.key === "today" && data.dateBy === view.key && data.downloaded === "all";
    return { ...view, active, href: viewUrl({ active, change: { date: todayFilter, dateBy: view.key } }) };
  }));
  // Only what has something in it, or is the view that is open now.
  const shortcuts = $derived((data.shortcuts ? [
    { key: "ready", label: "Belum diunduh", count: data.shortcuts.ready, change: { downloaded: "ready" }, active: !data.date && data.downloaded === "ready", covers: ["downloaded"] },
    { key: "posted", label: "Sudah dipublikasikan", count: data.shortcuts.published, change: { posted: "yes" }, active: !data.date && data.posted === "yes" && data.downloaded === "all" && data.archived === "hide", covers: ["posted"] },
    { key: "archived", label: "Arsip", count: data.shortcuts.archived, change: { archived: "only" }, active: !data.date && data.archived === "only" && data.posted === "all" && data.downloaded === "all", covers: ["archived"] },
  ] as View[] : []).filter((view) => view.count || view.active));
  /** A shortcut is a whole view: it clears the other filters (its count is workspace-wide). */
  const viewUrl = (view: Pick<View, "active" | "change">) =>
    listUrl({ stage: "all", kind: "all", work: "all", downloaded: "all", posted: "all", files: "all", archived: "hide", q: "", date: null, dateBy: "created", ...(view.active ? {} : view.change) });
  const shortcutUrl = (view: View) => viewUrl(view);
  /** The filters that no open shortcut already names, each removable with a tap. */
  const looseChips = $derived.by(() => { const named = shortcuts.filter((view) => view.active).flatMap((view) => view.covers); return activeChips.filter((chip) => !named.includes(chip.key)); });
  const stageItems = $derived(stageTabs.map((tab) => ({ href: listUrl({ stage: tab.key }), label: tab.label, count: data.counts[tab.key], active: data.stage === tab.key })));

  function setView(next: "table" | "grid") {
    view = next;
    document.cookie = `ngomten_content_view=${next}; path=/content; max-age=31536000; samesite=lax`;
  }

  /** "18 Okt" this year, "18 Okt 2025" before: the year only when it says something. */
  const thisYear = $derived(new Date().toLocaleDateString("id-ID", { year: "numeric", timeZone }));
  function formatDate(value: string | Date) {
    const date = new Date(value);
    const sameYear = date.toLocaleDateString("id-ID", { year: "numeric", timeZone }) === thisYear;
    return date.toLocaleDateString("id-ID", { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }), timeZone });
  }

  // --- Hapus → Tempat sampah (0045): confirm first; "Urungkan" in the toast restores. ---
  let hiddenIds = $state(new Set<string>());
  const itemOf = (id: string) => contentItems.find((content) => content.id === id);
  const nameOf = (id: string) => itemOf(id)?.displayTitle || "Konten";
  /** Downloaded or live: the server refuses these without force, so the dialog says it first. */
  const inUse = (content: any) => Boolean(content?.downloaded) || publicationState(content?.publication, new Date(), timeZone)?.label === "Tayang";
  const hide = (ids: string[]) => {
    hiddenIds = new Set([...hiddenIds, ...ids]);
    selectedIds = new Set([...selectedIds].filter((id) => !ids.includes(id)));
    if (!selectedIds.size) picking = false;
  };
  const unhide = (ids: string[]) => { hiddenIds = new Set([...hiddenIds].filter((id) => !ids.includes(id))); };

  async function sendDelete(ids: string[], options: { force: (id: string) => boolean; hard?: boolean }) {
    const results = await Promise.all(ids.map(async (id) => {
      const params = new URLSearchParams();
      if (options.force(id)) params.set("force", "1");
      if (options.hard) params.set("hard", "1");
      const res = await fetch(`/api/content/${id}${params.size ? `?${params}` : ""}`, { method: "DELETE" }).catch(() => null);
      return { id, status: res?.status ?? 0 };
    }));
    return { done: results.filter((row) => row.status === 200).map((row) => row.id), inUse: results.filter((row) => row.status === 409).map((row) => row.id), failed: results.filter((row) => row.status !== 200 && row.status !== 409).map((row) => row.id) };
  }

  async function deleteContents(ids: string[]) {
    if (!ids.length) return;
    const warned = ids.filter((id) => inUse(itemOf(id)));
    const one = ids.length === 1;
    const confirmed = await confirmAction({
      title: one ? `Hapus "${nameOf(ids[0])}"?` : `Hapus ${ids.length} konten?`,
      description: [
        `${one ? "Konten ini" : "Kontennya"} dipindahkan ke Tempat sampah dan bisa dipulihkan selama ${data.trashDays} hari.`,
        warned.length ? (one ? "Konten ini sudah diunduh atau diposting." : `${warned.length} di antaranya sudah diunduh atau diposting.`) : "",
      ].filter(Boolean).join(" "),
      confirmLabel: warned.length ? "Tetap hapus" : "Hapus",
      destructive: true,
    });
    if (!confirmed) return;
    hide(ids);
    let result = await sendDelete(ids, { force: (id) => warned.includes(id) });
    // Downloaded or posted since the list loaded: ask once more for those.
    if (result.inUse.length) {
      const again = await confirmAction({
        title: result.inUse.length === 1 ? `"${nameOf(result.inUse[0])}" sudah diunduh atau diposting` : `${result.inUse.length} konten sudah diunduh atau diposting`,
        description: "Tetap pindahkan ke Tempat sampah? Bisa dipulihkan selama " + data.trashDays + " hari.",
        confirmLabel: "Tetap hapus",
        destructive: true,
      });
      if (again) {
        const forced = await sendDelete(result.inUse, { force: () => true });
        result = { done: [...result.done, ...forced.done], inUse: forced.inUse, failed: [...result.failed, ...forced.failed] };
      }
    }
    const kept = [...result.inUse, ...result.failed];
    unhide(kept);
    if (result.failed.length) toast.error(result.done.length ? `${result.done.length} konten dihapus, ${result.failed.length} gagal. Coba lagi.` : "Konten gagal dihapus. Coba lagi.");
    if (result.done.length) {
      const deleted = result.done;
      toast(deleted.length === 1 ? `"${nameOf(deleted[0])}" dipindahkan ke Tempat sampah` : `${deleted.length} konten dipindahkan ke Tempat sampah`, {
        description: `Bisa dipulihkan selama ${data.trashDays} hari.`,
        duration: 10_000,
        action: { label: "Urungkan", onClick: () => void restoreContents(deleted) },
      });
    }
    await invalidateAll();
    unhide(result.done);
  }

  /** Pulihkan: out of Tempat sampah, back in Konten. */
  async function restoreContents(ids: string[]) {
    if (!ids.length) return;
    if (data.trash) hide(ids);
    const results = await Promise.all(ids.map((id) => fetch(`/api/content/${id}/restore`, { method: "POST" }).then((res) => res.ok, () => false)));
    const restored = ids.filter((_, index) => results[index]);
    if (restored.length < ids.length) toast.error(restored.length ? `${restored.length} konten dipulihkan, ${ids.length - restored.length} gagal.` : "Konten gagal dipulihkan. Coba lagi.");
    if (restored.length) toast.success(restored.length === 1 ? "Konten dipulihkan." : `${restored.length} konten dipulihkan.`);
    await invalidateAll();
    unhide(ids);
  }

  /** Hapus permanen (admins): from Tempat sampah, with outputs and files; cannot be undone. */
  async function purgeContents(ids: string[]) {
    if (!ids.length) return;
    const one = ids.length === 1;
    const confirmed = await confirmAction({
      title: one ? `Hapus permanen "${nameOf(ids[0])}"?` : `Hapus permanen ${ids.length} konten?`,
      description: "Semua output, caption, dan file medianya ikut terhapus. Tidak bisa dikembalikan.",
      confirmLabel: "Hapus permanen",
      destructive: true,
    });
    if (!confirmed) return;
    hide(ids);
    const result = await sendDelete(ids, { force: () => true, hard: true });
    unhide([...result.inUse, ...result.failed]);
    if (result.failed.length || result.inUse.length) toast.error("Sebagian konten gagal dihapus permanen. Coba lagi.");
    if (result.done.length) toast.success(result.done.length === 1 ? "Konten dihapus permanen." : `${result.done.length} konten dihapus permanen.`);
    await invalidateAll();
    unhide(result.done);
  }

  /** "Terhapus permanen 7 Des": the day the worker purges it. */
  const purgeDate = (deletedAt: string | Date) => formatDate(new Date(new Date(deletedAt).getTime() + data.trashDays * 86_400_000));

  // --- Phones: tick boxes only while picking ("Pilih beberapa" in "⋯"); a computer always shows them. ---
  const phone = new IsMobile();
  let picking = $state(false);
  function startPicking(id?: string) { picking = true; if (id && !selectedIds.has(id)) toggleSelected(id); }
  function stopPicking() { picking = false; selectedIds = new Set(); }
  /** While picking, a tap anywhere on a row ticks it instead of opening the editor. */
  function tapRow(event: MouseEvent, id: string) { if (picking && phone.current) { event.preventDefault(); toggleSelected(id); } }

  function toggleSelected(id: string) {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id); else next.add(id);
    selectedIds = next;
  }

  function toggleAllLoaded() {
    selectedIds = allLoadedSelected ? new Set() : new Set(visibleItems.map((content) => content.id));
  }

  async function loadMore() {
    if (!hasMore || isLoadingMore) return;
    isLoadingMore = true;
    try {
      const params = listParams();
      params.set("offset", String(nextOffset));
      params.set("limit", "24");
      const res = await fetch(`/api/content?${params}`);
      if (!res.ok) throw new Error("Gagal memuat konten berikutnya.");
      const payload = await res.json();
      const known = new Set(contentItems.map((content) => content.id));
      contentItems = [...contentItems, ...payload.contents.filter((content: any) => !known.has(content.id))];
      nextOffset = payload.nextOffset;
      hasMore = payload.hasMore;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal memuat konten berikutnya.");
    } finally {
      isLoadingMore = false;
    }
  }

  type Download = { outputId: string; name: string; kind: "video" | "carousel" | "image"; stale: boolean; files: number; href: string };
  /** "Video MP4", "Carousel · 8 PNG (ZIP)", "Gambar PNG". */
  function downloadLabel(download: Download) {
    if (download.kind === "video") return "Video MP4";
    if (download.kind === "carousel") return `Carousel · ${download.files} PNG (ZIP)`;
    return "Gambar PNG";
  }
  const downloadIcon = (download: Download) => (download.kind === "video" ? "video" : download.kind === "carousel" ? "carousel" : "image");
  /** The server records a download when the file is fetched: refresh so "Diunduh" shows. */
  let downloadRefresh: ReturnType<typeof setTimeout> | undefined;
  function afterDownload() {
    clearTimeout(downloadRefresh);
    downloadRefresh = setTimeout(() => void invalidateAll(), 1500);
  }

  // --- Tandai sudah diunduh: files taken before downloads were recorded, or outside Ngomten. ---
  let marking = $state(false);
  async function postJson(url: string, body: unknown) {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const result = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(result.message || result.error || "Gagal. Coba lagi.");
    return result;
  }
  async function unmarkDownloaded(target: { downloadIds?: string[]; ids?: string[] }, undoing = false) {
    try {
      const result = await postJson("/api/content/downloads/unmark", target);
      if (!undoing) toast.success(result.contentIds.length === 1 ? "Tanda diunduh dihapus." : `Tanda diunduh dihapus dari ${result.contentIds.length} konten.`);
      else toast("Tanda diunduh diurungkan.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Tanda gagal dihapus. Coba lagi.");
    }
    await invalidateAll();
  }
  async function markDownloaded(target: { ids: string[] } | { query: string }) {
    if (marking) return;
    marking = true;
    try {
      const result = await postJson("/api/content/downloads/mark", target);
      const count = result.marked.length as number;
      if (!count) {
        toast(result.skipped[0]?.reason ? `Tidak ada yang ditandai: ${String(result.skipped[0].reason).toLowerCase()}` : "Tidak ada yang ditandai.");
      } else {
        toast.success(count === 1 && "ids" in target && target.ids.length === 1 ? "Ditandai sudah diunduh" : `${count} konten ditandai sudah diunduh`, {
          description: result.more ? "Masih ada yang lain di saringan ini; tandai lagi untuk sisanya." : undefined,
          duration: 10_000,
          action: { label: "Urungkan", onClick: () => void unmarkDownloaded({ downloadIds: result.downloadIds }, true) },
        });
        stopPicking();
      }
      await invalidateAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal menandai. Coba lagi.");
    } finally {
      marking = false;
    }
  }
  /** Tandai semua: everything this filter lists (the server reads the same query), after asking. */
  // --- Hapus file / Buat ulang: the files go, the content stays; Buat ulang fetches and renders again. ---
  let purging = $state(false);
  const purgedOf = (content: any) => Boolean(content?.mediaPurgedAt);
  const selectedPurged = $derived(visibleItems.filter((content) => selectedIds.has(content.id) && purgedOf(content)));
  const selectedWithFiles = $derived(visibleItems.filter((content) => selectedIds.has(content.id) && !purgedOf(content)));
  async function filesRequest(path: "purge" | "regenerate", target: { ids: string[] } | { query: string }) {
    const response = await fetch(`/api/content/files/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(target) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.message || result.error || "Belum berhasil. Coba lagi.");
    return result as { ok: number; failed: number; more: boolean; results: Array<{ id: string; ok: boolean; error?: string; lost?: number }> };
  }
  async function purgeFiles(target: { ids: string[] } | { query: string }, count: number | null) {
    if (purging) return;
    const confirmed = await confirmAction({
      title: count === null ? "Hapus file semua konten di daftar ini?" : `Hapus file ${count} konten?`,
      description: "Semua file dihapus dari penyimpanan: video dan gambar sumber, frame, dan hasil render. Kontennya tetap ada (link, caption, desain) dan bisa dibuat ulang dari link-nya. File yang diunggah langsung (tanpa link) tidak bisa dibuat ulang.",
      confirmLabel: "Hapus file",
    });
    if (!confirmed) return;
    purging = true;
    try {
      const result = await filesRequest("purge", target);
      const lost = result.results.reduce((sum, row) => sum + (row.lost || 0), 0);
      const reasons = [...new Set(result.results.filter((row) => !row.ok).map((row) => row.error))].join(" ");
      if (result.ok) toast.success(`File ${result.ok} konten dihapus`, { description: [lost ? `${lost} file unggahan tidak bisa dibuat ulang.` : "Buat ulang dari menu konten atau pintasan File dihapus.", result.failed ? `${result.failed} dilewati: ${reasons}` : "", result.more ? "Masih ada yang lain: jalankan lagi." : ""].filter(Boolean).join(" "), duration: 10_000 });
      else toast.error(reasons || "Tidak ada file yang dihapus.");
      stopPicking();
      await invalidateAll();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      purging = false;
    }
  }
  // --- Arsip: out of the list, nothing deleted; "Urungkan" in the toast. ---
  let archiving = $state(false);
  const archivedOf = (content: any) => Boolean(content?.archivedAt);
  const selectedArchived = $derived(visibleItems.filter((content) => selectedIds.has(content.id) && archivedOf(content)));
  const selectedListed = $derived(visibleItems.filter((content) => selectedIds.has(content.id) && !archivedOf(content)));
  async function setArchived(ids: string[], archived: boolean, undoable = true) {
    if (archiving || !ids.length) return;
    archiving = true;
    try {
      const response = await fetch("/api/content/archive", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids, archived }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || result.error || "Belum berhasil. Coba lagi.");
      const changed = result.ids as string[];
      stopPicking();
      await invalidateAll();
      const what = changed.length === 1 ? "Konten" : `${changed.length} konten`;
      toast.success(archived ? `${what} dipindahkan ke Arsip.` : `${what} dikeluarkan dari Arsip.`, undoable && changed.length ? { action: { label: "Urungkan", onClick: () => void setArchived(changed, !archived, false) } } : undefined);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      archiving = false;
    }
  }
  async function regenerate(ids: string[]) {
    if (purging || !ids.length) return;
    purging = true;
    try {
      const result = await filesRequest("regenerate", { ids });
      if (result.ok) toast.success(`${result.ok} konten dibuat ulang`, { description: "Media diunduh lagi dari link-nya, lalu desain yang tadinya sudah dirender dirender ulang. Butuh beberapa menit per video.", duration: 10_000 });
      if (result.failed) toast.error([...new Set(result.results.filter((row) => !row.ok).map((row) => row.error))].join(" "));
      stopPicking();
      await invalidateAll();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      purging = false;
    }
  }

  async function markAllListed() {
    const confirmed = await confirmAction({
      title: `Tandai ${data.total} konten sudah diunduh?`,
      description: "Untuk hasil render yang sudah Anda unduh sebelum unduhan dicatat, atau di luar Ngomten. Bisa diurungkan dari notifikasinya.",
      confirmLabel: "Tandai sudah diunduh",
    });
    if (confirmed) await markDownloaded({ query: listParams().toString() });
  }
  // --- Render terpilih: the server renders every output of the checked contents that is not rendered yet ---
  let bulkRendering = $state(false);
  /** Contents whose render was started from this list: shown as "Merender…" until the list sees them rendered. */
  let renderingIds = $state(new Set<string>());
  let renderWatch: ReturnType<typeof setInterval> | undefined;
  let renderWatchUntil = 0;
  /** Still being rendered, as far as this list knows: started here and neither rendered nor failed yet. */
  const stillRendering = (content: { id: string; stage: string; pipelineStage?: string }) => renderingIds.has(content.id) && content.stage !== "rendered" && content.pipelineStage !== "failed";
  const statusOf = (content: any): RowStatus => rowStatus(content, { rendering: stillRendering(content), timeZone });
  /** It has a design that is not rendered yet, and its files are here. */
  const canRender = (content: any) => content.stage === "generated" && content.outputCount > 0 && !withoutFiles(content);
  const selectedRenderable = $derived(visibleItems.filter((content) => selectedIds.has(content.id) && canRender(content)));
  /** The day a row shows: made, or changed when the list is in that order. */
  const whenOf = (content: any) => new Date(data.sort === "updated" ? content.updatedAt || content.createdAt : content.createdAt);
  const automatic = (content: any) => (content.createdBy?.startsWith("weekly-releases:") ? "Dibuat otomatis: Rilis minggu ini" : content.createdBy?.startsWith("srcmon:") ? "Dibuat otomatis dari Sumber otomatis" : "");
  function watchRenders() {
    renderWatchUntil = Date.now() + 30 * 60_000;
    if (renderWatch) return;
    renderWatch = setInterval(async () => {
      await invalidateAll();
      const pending = new Set([...renderingIds].filter((id) => { const item = itemOf(id); return item && stillRendering(item); }));
      renderingIds = pending;
      if (!pending.size || Date.now() > renderWatchUntil) { clearInterval(renderWatch); renderWatch = undefined; renderingIds = new Set(); }
    }, 5000);
  }
  /** `ticked`: from the selection bar, which closes once the renders have started. */
  async function renderSelected(wanted: string[], ticked = false) {
    const ids = wanted.slice(0, 100);
    if (!ids.length || bulkRendering) return;
    bulkRendering = true;
    try {
      const response = await fetch("/api/content/bulk", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids, action: "render" }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || result.error || "Render belum bisa dimulai. Coba lagi.");
      const rows = (result.results || []) as Array<{ id: string; ok: boolean; started?: unknown[]; skipped?: Array<{ reason: string }> }>;
      const started = rows.filter((row) => row.started?.length);
      const outputsStarted = started.reduce((sum, row) => sum + (row.started?.length || 0), 0);
      const reasons = new Map<string, number>();
      for (const row of rows) for (const skip of row.skipped || []) reasons.set(skip.reason, (reasons.get(skip.reason) || 0) + 1);
      const noOutput = rows.filter((row) => row.ok && !row.started?.length && !row.skipped?.length).length;
      if (noOutput) reasons.set("belum punya output", noOutput);
      const failed = rows.filter((row) => !row.ok).length;
      if (failed) reasons.set("gagal dimulai", failed);
      const skippedText = [...reasons].map(([reason, count]) => `${count} ${reason}`).join(", ");
      if (!outputsStarted) {
        toast(`Tidak ada yang perlu dirender${skippedText ? `: ${skippedText}` : ""}.`);
      } else {
        toast.success(`${outputsStarted} render dimulai`, { description: [skippedText ? `Dilewati: ${skippedText}.` : "", "Server merender satu per satu; daftar ini memperbarui tahapnya sendiri."].filter(Boolean).join(" "), duration: 10_000 });
        renderingIds = new Set([...renderingIds, ...started.map((row) => row.id)]);
        watchRenders();
        if (ticked) stopPicking();
      }
      await invalidateAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Render belum bisa dimulai. Coba lagi.");
    } finally {
      bulkRendering = false;
    }
  }
  const selectedMarkable = $derived(visibleItems.filter((content) => selectedIds.has(content.id) && content.downloads?.length && !content.downloaded));
  onMount(() => {
    if ($page.url.searchParams.get("focus") === "search") searchInput?.focus();
    readSavedViews();
    const observer = new IntersectionObserver(
      (entries) => { if (entries.some((entry) => entry.isIntersecting)) void loadMore(); },
      { rootMargin: "320px 0px" },
    );
    const watch = () => { observer.disconnect(); if (loadMoreSentinel) observer.observe(loadMoreSentinel); };
    watch();
    const unsubscribe = page.subscribe(() => queueMicrotask(watch));
    return () => { observer.disconnect(); unsubscribe(); clearTimeout(searchTimer); clearInterval(renderWatch); };
  });
</script>

<svelte:head>
  <title>Konten · Ngomten</title>
</svelte:head>

<!-- The one button of a row, only while something is left to do ($lib/content-row); the rest is in "⋯". -->
{#snippet rowButton(content: any, compact = false)}
  {@const downloads = (content.downloads || []) as Download[]}
  {@const action = data.trash ? "restore" : rowAction(content)}
  {@const shape = compact ? "size-8 px-0" : "max-sm:size-9 max-sm:px-0"}
  {#if action === "restore"}
    <Button variant="outline" size="sm" class={shape} data-testid="restore-button" onclick={() => void restoreContents([content.id])} aria-label={`Pulihkan ${content.displayTitle}`}><Icon name="undo" size={15} />{#if !compact}<span class="max-sm:hidden">Pulihkan</span>{/if}</Button>
  {:else if action === "render"}
    <Button variant="outline" size="sm" class={shape} data-testid="row-render" disabled={bulkRendering || stillRendering(content)} onclick={() => void renderSelected([content.id])}
      aria-label={`Render ${content.displayTitle}`} title="Render semua desain konten ini di server">
      <Icon name={stillRendering(content) ? "loader" : "film"} size={15} class={stillRendering(content) ? "animate-spin" : ""} />{#if !compact}<span class="max-sm:hidden">Render</span>{/if}
    </Button>
  {:else if action === "download" && downloads.length === 1}
    <a href={downloads[0].href} download data-testid="download" onclick={afterDownload} class={buttonVariants({ variant: "outline", size: "sm", class: shape })}
      title={`Download ${downloadLabel(downloads[0])}`} aria-label={`Download ${downloadLabel(downloads[0])}: ${content.displayTitle}`}>
      <Icon name="download" size={15} />{#if !compact}<span class="max-sm:hidden">Download</span>{/if}
    </a>
  {:else if action === "download"}
    <DropdownMenu.Root>
      <DropdownMenu.Trigger data-download-menu data-testid="download" class={buttonVariants({ variant: "outline", size: "sm", class: shape })} aria-label={`Download hasil render: ${content.displayTitle}`}>
        <Icon name="download" size={15} />{#if !compact}<span class="max-sm:hidden">Download</span><span class="text-muted-foreground text-xs tabular-nums max-sm:hidden">{downloads.length}</span>{/if}
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end" class="w-72">
        <DropdownMenu.Label>Hasil render</DropdownMenu.Label>
        {@render downloadItems(downloads)}
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  {/if}
{/snippet}

{#snippet downloadItems(downloads: Download[])}
  {#each downloads as download (download.outputId)}
    <DropdownMenu.Item>
      {#snippet child({ props })}
        <a {...props} href={download.href} download onclick={afterDownload} data-testid="menu-download">
          <Icon name={downloadIcon(download)} />
          <span class="grid min-w-0 flex-1"><span class="truncate">{download.name}</span><span class="text-muted-foreground text-xs">{downloadLabel(download)}{#if download.stale}{" · "}<span class="text-amber-700 dark:text-amber-400">render lama</span>{/if}</span></span>
        </a>
      {/snippet}
    </DropdownMenu.Item>
  {/each}
{/snippet}

{#snippet rowMenu(content: any, compact = false)}
  {@const downloads = (content.downloads || []) as Download[]}
  <DropdownMenu.Root>
    <DropdownMenu.Trigger class={buttonVariants({ variant: "ghost", size: "icon", class: cn("text-muted-foreground", compact ? "size-8" : "size-9") })} aria-label={`Opsi ${content.displayTitle}`}>
      <Icon name="more" size={16} />
    </DropdownMenu.Trigger>
    <DropdownMenu.Content align="end" class="w-60">
      <DropdownMenu.Item class="md:hidden" onSelect={() => startPicking(content.id)}><Icon name="check-circle" />Pilih</DropdownMenu.Item>
      {#if data.trash}
        <DropdownMenu.Item data-testid="restore" onSelect={() => void restoreContents([content.id])}><Icon name="undo" />Pulihkan</DropdownMenu.Item>
        {#if content.sourceUrl}
          <DropdownMenu.Item>{#snippet child({ props })}<a {...props} href={content.sourceUrl} target="_blank" rel="noreferrer"><Icon name="external-link" />Buka sumber asli</a>{/snippet}</DropdownMenu.Item>
        {/if}
        {#if data.canPurge}
          <DropdownMenu.Separator />
          <DropdownMenu.Item variant="destructive" data-testid="purge" onSelect={() => void purgeContents([content.id])}><Icon name="trash" />Hapus permanen</DropdownMenu.Item>
        {/if}
      {:else}
        <DropdownMenu.Item>{#snippet child({ props })}<a {...props} href="/content/{content.id}"><Icon name="pen" />Buka editor</a>{/snippet}</DropdownMenu.Item>
        <DropdownMenu.Item data-testid="quick-look-open" onSelect={() => quickLook(content)}><Icon name="eye" />Lihat cepat</DropdownMenu.Item>
        {#if content.sourceUrl}
          <DropdownMenu.Item>{#snippet child({ props })}<a {...props} href={content.sourceUrl} target="_blank" rel="noreferrer"><Icon name="external-link" />Buka sumber asli</a>{/snippet}</DropdownMenu.Item>
        {/if}
        <!-- What the row's button does not offer (a post that is out, a file already taken). -->
        {#if (downloads.length && rowAction(content) !== "download") || (canRender(content) && rowAction(content) !== "render")}
          <DropdownMenu.Separator />
          <DropdownMenu.Label>Hasil render</DropdownMenu.Label>
          {#if rowAction(content) !== "download"}{@render downloadItems(downloads)}{/if}
          {#if canRender(content) && rowAction(content) !== "render"}
            <DropdownMenu.Item data-testid="menu-render" disabled={bulkRendering || stillRendering(content)} onSelect={() => void renderSelected([content.id])}><Icon name="film" />{downloads.length ? "Render ulang" : "Render"}</DropdownMenu.Item>
          {/if}
        {/if}
        <DropdownMenu.Separator />
        {#if content.downloads?.length && !content.downloaded}
          <DropdownMenu.Item data-testid="mark-downloaded" onSelect={() => void markDownloaded({ ids: [content.id] })} disabled={marking}><Icon name="check-circle" />Tandai sudah diunduh</DropdownMenu.Item>
        {:else if content.downloaded?.channel === "manual"}
          <DropdownMenu.Item data-testid="unmark-downloaded" onSelect={() => void unmarkDownloaded({ ids: [content.id] })}><Icon name="x-circle" />Hapus tanda diunduh</DropdownMenu.Item>
        {/if}
        <DropdownMenu.Item onSelect={() => void recycle(content)} disabled={recyclingId === content.id}><Icon name="recycle" />Daur ulang</DropdownMenu.Item>
        {#if archivedOf(content)}
          <DropdownMenu.Item data-testid="unarchive" onSelect={() => void setArchived([content.id], false)} disabled={archiving}><Icon name="unarchive" />Keluarkan dari Arsip</DropdownMenu.Item>
        {:else}
          <DropdownMenu.Item data-testid="archive" onSelect={() => void setArchived([content.id], true)} disabled={archiving}><Icon name="archive" />Arsipkan</DropdownMenu.Item>
        {/if}
        {#if purgedOf(content)}
          <DropdownMenu.Item data-testid="regenerate" onSelect={() => void regenerate([content.id])} disabled={purging}><Icon name="refresh" />Buat ulang</DropdownMenu.Item>
        {/if}
        <DropdownMenu.Separator />
        {#if data.canPurge && !purgedOf(content)}
          <DropdownMenu.Item variant="destructive" data-testid="purge-files" onSelect={() => void purgeFiles({ ids: [content.id] }, 1)} disabled={purging}><Icon name="trash" />Hapus file</DropdownMenu.Item>
        {/if}
        <DropdownMenu.Item variant="destructive" data-testid="delete" onSelect={() => void deleteContents([content.id])}><Icon name="trash" />Hapus</DropdownMenu.Item>
      {/if}
    </DropdownMenu.Content>
  </DropdownMenu.Root>
{/snippet}

{#snippet deletedLine(content: any)}
  {`Dihapus ${formatDate(content.deletedAt)}${content.deletedByName ? ` oleh ${content.deletedByName}` : ""} · terhapus permanen ${purgeDate(content.deletedAt)}`}
{/snippet}

<!-- The one status of a content; Arsip is where it is kept, so it stands beside it. -->
{#snippet statusBadges(content: any, status: RowStatus, extra = "")}
  <StatusBadge tone={status.tone} label={status.label} class={extra} />
  {#if archivedOf(content) && !data.trash}<span title="Di Arsip: tidak ada di daftar Konten biasa." data-testid="archived-badge"><StatusBadge tone="neutral" label="Arsip" class={extra} /></span>{/if}
{/snippet}

<!-- "Dari X · Otomatis · 23 Des": where it came from and when. -->
{#snippet origin(content: any)}{sourceLabel(content.sourceType)}{#if automatic(content)}{" · "}<span title={automatic(content)}>Otomatis</span>{/if}{" · "}<time datetime={whenOf(content).toISOString()}>{formatDate(whenOf(content))}</time>{/snippet}

<!-- In the selection's menu: an action that fits only part of what is ticked says for how many. -->
{#snippet some(count: number)}{#if count < selectedIds.size}<span class="text-muted-foreground ms-auto ps-3 text-xs tabular-nums">{count} konten</span>{/if}{/snippet}

<div data-slot="page" class="grid gap-4">
  <SkipLink to="daftar" label="Lewati ke daftar konten" />
  <PageHeader title={data.trash ? "Tempat sampah" : "Konten"} listFirst={!data.trash}
    description={data.trash ? `Konten yang dihapus. Pulihkan sebelum ${data.trashDays} hari; setelah itu terhapus permanen bersama file medianya.` : "Semua yang Anda buat dari link, unggahan, atau naskah, beserta hasil render-nya."}>
    {#snippet actions()}
      {#if data.trash}
        <Button variant="outline" href="/content"><Icon name="arrow-left" size={16} />Kembali ke Konten</Button>
      {:else if data.counts.all || isFiltered}
        <!-- Phones have "Buat" in the bottom bar; an empty library has the button in the middle. -->
        <Button href="/content/new" class="max-md:hidden" aria-keyshortcuts="N"><Icon name="plus" size={16} />Buat konten</Button>
      {/if}
      <ContentMenu class="md:hidden" sort={data.sort} {view} trash={data.trash} onsort={(sort) => void filterTo({ sort })} onview={setView} onpick={() => startPicking()} />
    {/snippet}
  </PageHeader>

  <!-- Toolbar: search, the stage, every other filter behind one button, and the page's "⋯". It wraps by its own width. -->
  <section class="@container/alat" aria-label="Cari dan saring konten">
    <div class="flex flex-wrap items-center gap-2">
      <SearchField id="content-search" label="Cari konten" placeholder="Cari judul atau konteks…" bind:value={searchTerm} bind:ref={searchInput} slash onsearch={onSearchInput} class="flex-1 basis-36 @2xl/alat:max-w-80" />
      {#if !data.trash}
        <LinkTabs label="Saring tahap" unit="konten" fill items={stageItems} class="order-last basis-full @2xl/alat:order-none @2xl/alat:basis-auto" />
      {/if}
      <span class="ms-auto flex items-center gap-2">
        {#if !data.trash}
          <ContentFilters values={data} today={todayViews} active={activeChips.length} total={data.total} {timeZone} onchange={(change) => void filterTo(change)} onpickdate={openDatePicker} onclear={clearFilters} />
        {/if}
        <ContentMenu class="max-md:hidden" sort={data.sort} {view} trash={data.trash} onsort={(sort) => void filterTo({ sort })} onview={setView} onpick={() => startPicking()} />
      </span>
    </div>
  </section>

  {#if !data.trash && (shortcuts.length || savedViews.length || looseChips.length)}
    <!-- Pintasan: what waits and what is out, with their counts, the views saved in this browser, then what the filters are set to. -->
    <nav aria-label="Pintasan" class="-mx-4 flex min-w-0 gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
      {#each shortcuts as shortcut (shortcut.key)}
        <a href={shortcutUrl(shortcut)} data-sveltekit-noscroll data-sveltekit-keepfocus data-testid={`shortcut-${shortcut.key}`} aria-current={shortcut.active ? "true" : undefined}
          title={shortcut.active ? "Tampilkan semua konten" : undefined}
          class={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-8 shrink-0 gap-2 rounded-full px-3 font-normal no-underline", shortcut.active && "border-foreground/50 bg-accent text-accent-foreground")}>
          {shortcut.label}<span class={cn("text-muted-foreground tabular-nums", shortcut.active && "text-foreground font-medium")}>{shortcut.count}</span>
          {#if shortcut.active}<Icon name="close" size={13} class="text-muted-foreground -me-1" />{/if}
        </a>
      {/each}
      {#each savedViews as saved (saved.name)}
        {@const active = saved === activeSaved}
        <span class={cn("inline-flex h-8 shrink-0 items-center rounded-full border", active && "border-foreground/50 bg-accent text-accent-foreground")} data-testid="saved-view">
          <a href={`/content${saved.query ? `?${saved.query}` : ""}`} data-sveltekit-noscroll aria-current={active ? "true" : undefined} class="text-foreground inline-flex h-full items-center gap-1.5 rounded-full ps-3 pe-2 text-sm no-underline"><Icon name="eye" size={13} class="text-muted-foreground" />{saved.name}</a>
          <button type="button" onclick={() => removeView(saved)} class="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 me-1 grid size-6 place-items-center rounded-full outline-none focus-visible:ring-[3px]" aria-label={`Hapus tampilan ${saved.name}`}><Icon name="close" size={13} /></button>
        </span>
      {/each}
      {#each looseChips as chip (chip.key)}
        <a href={listUrl(chip.clear)} data-sveltekit-noscroll data-testid="active-filter" class={cn(buttonVariants({ variant: "secondary", size: "sm" }), "h-8 shrink-0 gap-1.5 rounded-full px-3 font-normal no-underline")} aria-label={`Hapus filter ${chip.label}`}>{chip.label}<Icon name="close" size={13} class="text-muted-foreground -me-1" /></a>
      {/each}
      {#if isFiltered && !activeSaved && !(shortcuts.some((shortcut) => shortcut.active) && !looseChips.length)}
        <Button variant="ghost" size="sm" class="h-8 shrink-0 rounded-full px-3 font-normal" onclick={() => { saveViewName = ""; saveViewOpen = true; }} data-testid="save-view"><Icon name="plus" size={14} />Simpan tampilan</Button>
      {/if}
    </nav>
  {/if}

  {#if data.downloaded === "ready" && data.total > 0 && !data.trash && selectedIds.size === 0}
    <!-- Downloads are recorded since 7 Nov 2026: older renders that were taken out can be marked. -->
    <div class="bg-muted/40 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border px-3 py-2.5 text-sm" data-testid="ready-notice">
      <Icon name="info" size={16} class="text-muted-foreground shrink-0 max-sm:hidden" />
      <p class="text-muted-foreground min-w-0 flex-1 basis-64">Unduhan dicatat sejak 7 Nov 2026. Hasil render yang sudah Anda unduh sebelum itu, atau di luar Ngomten, bisa ditandai agar tidak tercampur.</p>
      <Button variant="outline" size="sm" data-testid="mark-all-downloaded" disabled={marking} onclick={() => void markAllListed()}><Icon name="check-circle" size={15} />Tandai {data.total} sudah diunduh</Button>
    </div>
  {/if}

  {#if data.downloaded === "yes" && data.files !== "purged" && data.total > 0 && (data.files === "kept" || (data.shortcuts?.purged ?? 0) < data.total) && !data.trash && selectedIds.size === 0 && data.canPurge}
    <!-- Sudah diunduh: their files can go now (the contents stay and can be made again from their links). -->
    <div class="bg-muted/40 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border px-3 py-2.5 text-sm" data-testid="purge-notice">
      <Icon name="info" size={16} class="text-muted-foreground shrink-0 max-sm:hidden" />
      <p class="text-muted-foreground min-w-0 flex-1 basis-64">Sudah diunduh semua? File-nya bisa dihapus untuk mengosongkan penyimpanan. Kontennya tetap ada dan bisa dibuat ulang dari link-nya.</p>
      <Button variant="outline" size="sm" class="hover:text-destructive" data-testid="purge-all-downloaded" disabled={purging} onclick={() => { const query = listParams(); query.set("files", "kept"); void purgeFiles({ query: query.toString() }, data.files === "kept" ? data.total : null); }}><Icon name="trash" size={15} />Hapus file {data.files === "kept" ? `${data.total} konten` : "semuanya"}</Button>
    </div>
  {/if}

  {#if selectedIds.size > 0 || picking}
    <!-- The ticked contents: a line above the list on a computer, a bar in thumb reach (over the bottom nav) on a phone. -->
    <div class="max-md:bg-background md:bg-muted/60 flex items-center gap-2 text-sm max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-40 max-md:min-h-15.5 max-md:border-t max-md:px-3 max-md:pt-2 max-md:pb-[max(0.5rem,env(safe-area-inset-bottom))] md:min-h-11 md:rounded-lg md:border md:px-2 md:py-1.5" role="toolbar" aria-label="Aksi untuk konten terpilih">
      <Button variant="ghost" size="icon-sm" onclick={stopPicking} aria-label="Batalkan pilihan" title="Batalkan pilihan"><Icon name="close" size={16} /></Button>
      <span class="font-medium tabular-nums" aria-live="polite">{selectedIds.size ? `${selectedIds.size} dipilih` : "Pilih konten"}</span>
      {#if selectedIds.size}
        <span class="ms-auto flex items-center gap-2">
          {#if data.trash}
            <Button variant="outline" size="sm" onclick={() => void restoreContents([...selectedIds])}><Icon name="undo" size={15} />Pulihkan</Button>
          {:else}
            {#if selectedDownloadable.length}
              <a href={bulkDownloadHref} download onclick={afterDownload} data-testid="bulk-download" class={buttonVariants({ variant: "outline", size: "sm" })} title="Satu ZIP: folder per konten berisi hasil render-nya">
                <Icon name="download" size={15} />Download{#if selectedDownloadable.length < selectedIds.size}<span class="text-muted-foreground tabular-nums">{selectedDownloadable.length}</span>{/if}
              </a>
            {/if}
            {#if selectedRenderable.length}
              <!-- Phones: Render waits in "⋯" while there is something to download. -->
              <Button variant="outline" size="sm" class={selectedDownloadable.length ? "max-md:hidden" : ""} data-testid="bulk-render" disabled={bulkRendering} onclick={() => void renderSelected(selectedRenderable.map((content) => content.id), true)} title="Merender semua desain yang belum dirender di konten terpilih, di server">
                <Icon name={bulkRendering ? "loader" : "film"} size={15} class={bulkRendering ? "animate-spin" : ""} />Render{#if selectedRenderable.length < selectedIds.size}<span class="text-muted-foreground tabular-nums">{selectedRenderable.length}</span>{/if}
              </Button>
            {/if}
          {/if}
          <DropdownMenu.Root>
            <DropdownMenu.Trigger class={buttonVariants({ variant: "outline", size: "icon-sm" })} aria-label="Aksi lain untuk konten terpilih" data-testid="bulk-menu"><Icon name="more" size={16} /></DropdownMenu.Trigger>
            <DropdownMenu.Content align="end" class="w-64">
              {#if data.trash}
                {#if data.canPurge}<DropdownMenu.Item variant="destructive" onSelect={() => void purgeContents([...selectedIds])}><Icon name="trash" />Hapus permanen</DropdownMenu.Item>{/if}
              {:else}
                {#if selectedRenderable.length && selectedDownloadable.length}<DropdownMenu.Item class="md:hidden" disabled={bulkRendering} onSelect={() => void renderSelected(selectedRenderable.map((content) => content.id), true)}><Icon name="film" />Render{@render some(selectedRenderable.length)}</DropdownMenu.Item>{/if}
                {#if selectedMarkable.length}<DropdownMenu.Item data-testid="bulk-mark-downloaded" disabled={marking} onSelect={() => void markDownloaded({ ids: selectedMarkable.map((content) => content.id) })}><Icon name="check-circle" />Tandai sudah diunduh{@render some(selectedMarkable.length)}</DropdownMenu.Item>{/if}
                {#if selectedListed.length}<DropdownMenu.Item data-testid="bulk-archive" disabled={archiving} onSelect={() => void setArchived(selectedListed.map((content) => content.id), true)}><Icon name="archive" />Arsipkan{@render some(selectedListed.length)}</DropdownMenu.Item>{/if}
                {#if selectedArchived.length}<DropdownMenu.Item data-testid="bulk-unarchive" disabled={archiving} onSelect={() => void setArchived(selectedArchived.map((content) => content.id), false)}><Icon name="unarchive" />Keluarkan dari Arsip{@render some(selectedArchived.length)}</DropdownMenu.Item>{/if}
                {#if selectedPurged.length}<DropdownMenu.Item data-testid="bulk-regenerate" disabled={purging} onSelect={() => void regenerate(selectedPurged.map((content) => content.id))}><Icon name="refresh" />Buat ulang{@render some(selectedPurged.length)}</DropdownMenu.Item>{/if}
                <DropdownMenu.Separator />
                {#if data.canPurge && selectedWithFiles.length}<DropdownMenu.Item variant="destructive" data-testid="bulk-purge-files" disabled={purging} onSelect={() => void purgeFiles({ ids: selectedWithFiles.map((content) => content.id) }, selectedWithFiles.length)}><Icon name="trash" />Hapus file{@render some(selectedWithFiles.length)}</DropdownMenu.Item>{/if}
                <DropdownMenu.Item variant="destructive" data-testid="bulk-delete" onSelect={() => void deleteContents([...selectedIds])}><Icon name="trash" />Hapus</DropdownMenu.Item>
              {/if}
            </DropdownMenu.Content>
          </DropdownMenu.Root>
        </span>
      {/if}
    </div>
  {/if}

  <!-- @container: the columns follow the width the list really has, beside an open or a folded sidebar. -->
  <div id="daftar" tabindex="-1" class={cn("@container/daftar outline-none", view === "table" && "bg-card overflow-hidden rounded-lg border")} role="region" aria-labelledby="results-title">
    <h2 id="results-title" class="sr-only">{#if data.q}Hasil untuk "{data.q}"{:else}{stageTabs.find((tab) => tab.key === data.stage)?.label} konten{/if}, {data.total}</h2>
    {#if visibleItems.length === 0}
      <Empty.Root class={cn(view === "grid" && "bg-card rounded-lg border")}>
        <Empty.Header>
          <Empty.Media variant="icon"><Icon name={data.trash ? "trash" : "content"} /></Empty.Media>
          {#if data.trash && !data.q}
            <Empty.Title>Tempat sampah kosong</Empty.Title>
            <Empty.Description>Konten yang dihapus ada di sini selama {data.trashDays} hari sebelum terhapus permanen.</Empty.Description>
          {:else if data.downloaded === "ready" && !data.q && data.stage === "all" && data.kind === "all"}
            <Empty.Title>Semua sudah diunduh</Empty.Title>
            <Empty.Description>Tidak ada hasil render yang menunggu diunduh{data.date ? ` (${dateLabel})` : ""}.</Empty.Description>
          {:else if data.archived === "only" && !data.q && data.stage === "all" && data.kind === "all"}
            <Empty.Title>Arsip kosong</Empty.Title>
            <Empty.Description>Arsipkan konten dari menunya, atau otomatis setelah tayang lewat setelan di Akun publikasi.</Empty.Description>
          {:else if isFiltered}
            <Empty.Title>{data.q ? "Tidak ada yang cocok" : "Tidak ada konten di saringan ini"}</Empty.Title>
            <Empty.Description>{data.q ? "Coba kata lain, atau ubah tanggal, tahap, dan jenisnya." : "Ubah tanggal, tahap, jenis, atau unduhan untuk melihat konten lain."}</Empty.Description>
          {:else}
            <Empty.Title>Belum ada konten</Empty.Title>
            <Empty.Description>Tempel link, unggah media, atau tulis naskah. Caption dan template disiapkan setelahnya.</Empty.Description>
          {/if}
        </Empty.Header>
        <Empty.Content>
          {#if data.trash}
            <Button variant="outline" href="/content">Kembali ke Konten</Button>
          {:else if isFiltered}
            <Button variant="outline" onclick={clearFilters}>Tampilkan semua konten</Button>
          {:else}
            <Button href="/content/new"><Icon name="plus" size={16} />Buat konten pertama</Button>
          {/if}
        </Empty.Content>
      </Empty.Root>
    {:else if view === "grid"}
      <div class={cn("mb-2 flex items-center gap-2 px-1", !picking && "max-md:hidden")}>
        <Checkbox id="content-select-all" class="after:-inset-[14px]" bind:checked={() => allLoadedSelected, () => toggleAllLoaded()} />
        <Label for="content-select-all" class="text-muted-foreground font-normal">Pilih semua yang tampil</Label>
      </div>
      <ul class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5" aria-label="Konten">
        {#each visibleItems as content (content.id)}
          {@const selected = selectedIds.has(content.id)}
          {@const status = statusOf(content)}
          <li class={cn("bg-card group/card relative flex flex-col overflow-hidden rounded-lg border transition-shadow hover:shadow-sm", selected && "ring-ring ring-2")} data-state={selected ? "selected" : undefined}>
            <a href={data.trash ? undefined : `/content/${content.id}`} onclick={(event) => tapRow(event, content.id)} class="bg-muted relative block aspect-[4/5] overflow-hidden" tabindex="-1" aria-hidden="true">
              {#if content.thumbAssetId && !brokenThumbs.has(content.thumbAssetId)}
                <img class="size-full object-cover transition-transform duration-300 group-hover/card:scale-[1.02]" src="/api/assets/{content.thumbAssetId}/thumbnail" alt="" loading="lazy" decoding="async" onerror={() => (brokenThumbs = new Set([...brokenThumbs, content.thumbAssetId]))} />
              {:else}
                <span class="text-muted-foreground grid size-full place-items-center"><ContentThumb sourceType={content.sourceType || ""} /></span>
              {/if}
              <span class="absolute bottom-2 left-2 flex flex-wrap gap-1" title={status.title ?? status.detail}>{@render statusBadges(content, status, "bg-background/90 backdrop-blur")}</span>
            </a>
            <span class={cn("bg-background ring-border absolute top-2 left-2 grid size-7 place-items-center rounded-md shadow-sm ring-1", !picking && "max-md:hidden")}>
              <Checkbox class="after:-inset-[10px]" bind:checked={() => selected, () => toggleSelected(content.id)} aria-label={`Pilih ${content.displayTitle}`} />
            </span>
            <div class="flex flex-1 flex-col gap-1 p-3">
              <a href={data.trash ? undefined : `/content/${content.id}`} onclick={(event) => tapRow(event, content.id)} class="text-foreground line-clamp-2 text-sm font-medium no-underline hover:underline">{content.displayTitle}</a>
              {#if data.trash && content.deletedAt}<span class="text-muted-foreground text-xs">{@render deletedLine(content)}</span>{/if}
              <span class="text-muted-foreground text-xs">{@render origin(content)}</span>
              <div class="mt-auto flex items-center justify-end gap-1 pt-1">
                {@render rowButton(content, true)}
                {@render rowMenu(content, true)}
              </div>
            </div>
          </li>
        {/each}
      </ul>
    {:else}
      <Table.Root class="table-fixed">
        <!-- Phones: no tick boxes until "Pilih beberapa", and no height for the header (it still sets the columns' widths). -->
        <Table.Header class="bg-muted/40">
          <Table.Row class={cn("hover:bg-transparent", !picking && "max-md:border-0 max-md:[&>th]:h-0 max-md:[&>th]:py-0 max-md:[&>th>span]:sr-only")}>
            <Table.Head class={cn("w-10 ps-3", !picking && "max-md:hidden")}><Checkbox class="after:-inset-[14px]" bind:checked={() => allLoadedSelected, () => toggleAllLoaded()} aria-label="Pilih semua yang tampil" /></Table.Head>
            <Table.Head><span>Konten</span></Table.Head>
            <Table.Head class="w-64 @max-4xl/daftar:hidden">Status</Table.Head>
            <Table.Head class="w-14 pe-3 text-end sm:w-40"><span class="sr-only">Aksi</span></Table.Head>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {#each visibleItems as content (content.id)}
            {@const selected = selectedIds.has(content.id)}
            {@const status = statusOf(content)}
            <Table.Row data-state={selected ? "selected" : undefined}>
              <Table.Cell class={cn("ps-3", !picking && "max-md:hidden")}><Checkbox class="after:-inset-[14px]" bind:checked={() => selected, () => toggleSelected(content.id)} aria-label={`Pilih ${content.displayTitle}`} /></Table.Cell>
              <Table.Cell class="py-2 whitespace-normal max-md:ps-3">
                <div class="flex items-center gap-2">
                  <a href={data.trash ? undefined : `/content/${content.id}`} onclick={(event) => tapRow(event, content.id)} class="group flex min-w-0 flex-1 items-center gap-3 no-underline">
                    <ContentThumb assetId={content.thumbAssetId} sourceType={content.sourceType || ""} size="sm" />
                    <span class="grid min-w-0 gap-0.5">
                      <strong class="text-foreground line-clamp-2 text-sm font-medium group-hover:underline @2xl/daftar:line-clamp-1">{content.displayTitle}</strong>
                      {#if data.trash && content.deletedAt}<span class="text-muted-foreground truncate text-xs" data-testid="deleted-line">{@render deletedLine(content)}</span>{/if}
                      <span class="text-muted-foreground truncate text-xs @max-4xl/daftar:hidden">{@render origin(content)}</span>
                      <!-- No room for the Status column (phones, a tablet): it goes under the title, with the date. -->
                      <span class="text-muted-foreground flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-xs @4xl/daftar:hidden" title={status.title}>
                        {@render statusBadges(content, status)}
                        <span class="min-w-0">
                          {#if status.detail}<span class={cn("@max-2xl/daftar:hidden", status.attention && "text-amber-700 dark:text-amber-400")}>{status.detail}{" · "}</span><span class={cn("@2xl/daftar:hidden", status.attention && "text-amber-700 dark:text-amber-400")}>{status.short ?? status.detail}{" · "}</span>{/if}<time datetime={whenOf(content).toISOString()}>{formatDate(whenOf(content))}</time>
                        </span>
                      </span>
                    </span>
                  </a>
                  <!-- Phones: beside the title, so a row without a button gives it the whole width. -->
                  <span class="sm:hidden">{@render rowButton(content)}</span>
                </div>
              </Table.Cell>
              <Table.Cell class="@max-4xl/daftar:hidden">
                <span class="flex min-w-0 items-center gap-2" title={status.title} data-testid="row-status">
                  {@render statusBadges(content, status)}
                  {#if status.detail}<span class={cn("min-w-0 truncate text-xs", status.attention ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground")}>{status.detail}</span>{/if}
                </span>
              </Table.Cell>
              <Table.Cell class="pe-3">
                <div class="flex items-center justify-end gap-1">
                  <span class="max-sm:hidden">{@render rowButton(content)}</span>
                  {@render rowMenu(content)}
                </div>
              </Table.Cell>
            </Table.Row>
          {/each}
        </Table.Body>
      </Table.Root>
    {/if}
    {#if visibleItems.length}
      <div bind:this={loadMoreSentinel} class={cn("text-muted-foreground flex min-h-12 items-center justify-between gap-3 px-3 py-2 text-sm", view === "table" ? "border-t" : "mt-3")} aria-live="polite">
        <span class="tabular-nums">{visibleItems.length} dari {data.total - (contentItems.length - visibleItems.length)} konten{#if isFiltered}{" · "}<button type="button" class="hover:text-foreground underline underline-offset-4" onclick={clearFilters}>tampilkan semua</button>{/if}</span>
        {#if hasMore}<Button variant="outline" size="sm" onclick={loadMore} disabled={isLoadingMore}>{isLoadingMore ? "Memuat…" : "Muat lagi"}</Button>{/if}
      </div>
    {/if}
  </div>
</div>

<!-- Pilih tanggal: one day, or days from–to (the app's zone, WIB by default), counted by the "Hitung dari" choice. -->
<ContentQuickLook bind:open={quickLookOpen} content={quickLookContent} />

<Dialog.Root bind:open={saveViewOpen}>
  <Dialog.Content class="sm:max-w-sm">
    <form class="grid gap-4" onsubmit={saveView}>
      <Dialog.Header>
        <Dialog.Title>Simpan tampilan</Dialog.Title>
        <Dialog.Description>Filter, urutan, dan pencarian yang sedang aktif disimpan dengan nama ini, di browser ini saja. Tampilannya muncul di baris pintasan.</Dialog.Description>
      </Dialog.Header>
      <div class="grid gap-1.5">
        <Label for="view-name">Nama tampilan</Label>
        <Input id="view-name" bind:value={saveViewName} maxlength={40} required autocomplete="off" placeholder="Misal: Reel belum tayang" class="h-9" />
      </div>
      <Dialog.Footer>
        <Button type="button" variant="ghost" onclick={() => (saveViewOpen = false)}>Batal</Button>
        <Button type="submit">Simpan</Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>

<Dialog.Root bind:open={dateDialogOpen}>
  <Dialog.Content class="sm:max-w-sm">
    <form class="grid gap-4" onsubmit={applyPickedDates}>
      <Dialog.Header>
        <Dialog.Title>Pilih tanggal</Dialog.Title>
        <Dialog.Description>Satu hari, atau isi Sampai untuk beberapa hari. Dihitung dari {DATE_FIELD_LABEL[data.dateBy as DateField].toLowerCase()}.</Dialog.Description>
      </Dialog.Header>
      <div class="grid grid-cols-2 gap-3">
        <div class="grid gap-1.5">
          <Label for="date-from">Dari</Label>
          <Input id="date-from" type="date" bind:value={pickFrom} max={data.today} required class="h-9" />
        </div>
        <div class="grid gap-1.5">
          <Label for="date-to">Sampai <span class="text-muted-foreground font-normal">(opsional)</span></Label>
          <Input id="date-to" type="date" bind:value={pickTo} min={pickFrom || undefined} max={data.today} class="h-9" />
        </div>
      </div>
      <Dialog.Footer>
        <Button variant="ghost" type="button" onclick={() => (dateDialogOpen = false)}>Batal</Button>
        <Button type="submit" data-testid="apply-date">Terapkan</Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
