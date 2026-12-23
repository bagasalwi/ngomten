<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { goto, invalidateAll } from "$app/navigation";
  import { page } from "$app/stores";
  import { DEFAULT_TIME_ZONE } from "@ngomten/shared/src/timezone";
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import SkipLink from "$lib/components/shell/SkipLink.svelte";
  import StatusBadge, { TONE_FROM_COLOR } from "$lib/components/StatusBadge.svelte";
  // Publikasi column ("Tayang · Instagram (manual)"); the editor's badge uses the same summary.
  import { publicationState } from "$lib/publication-summary";
  import ContentThumb from "$lib/components/ContentThumb.svelte";
  import ContentQuickLook from "$lib/components/ContentQuickLook.svelte";
  import * as Table from "$lib/components/ui/table/index.js";
  import * as DropdownMenu from "$lib/components/ui/dropdown-menu/index.js";
  import * as Empty from "$lib/components/ui/empty/index.js";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import { Button, buttonVariants } from "$lib/components/ui/button/index.js";
  import { Checkbox } from "$lib/components/ui/checkbox/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Kbd } from "$lib/components/ui/kbd/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { cn } from "$lib/utils.js";
  import { confirmAction } from "$lib/confirm.svelte";
  import { workflowStageLabel } from "$lib/workflow";
  import { freshnessMessage, type DownloadFreshness } from "$lib/downloads";
  import { DATE_FIELDS, DATE_FIELD_LABEL, DATE_FIELD_SHORT, DATE_PRESETS, DATE_PRESET_LABEL, DOWNLOAD_FILTERS, DOWNLOAD_FILTER_HINT, DOWNLOAD_FILTER_LABEL, dateFilterLabel, dateParams, downloadParam, isDatePreset, type DateField, type DateFilter, type DownloadFilterKey } from "$lib/content-filters";
  import { DEFAULT_WORK_KINDS, WORK_KIND_IDS } from "@ngomten/caption-engine/src/work-kinds";

  let { data } = $props();
  // The app's zone (APP_TIMEZONE, default Asia/Jakarta) for dates and times on this page.
  const timeZone = $derived(String($page.data?.timeZone || DEFAULT_TIME_ZONE));

  const stageTabs = [
    { key: "all", label: "Semua", short: "Semua" },
    { key: "draft", label: "Draft", short: "Draft" },
    { key: "generated", label: "Siap render", short: "Siap" },
    { key: "rendered", label: "Dirender", short: "Selesai" },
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

  const kindOptions = [
    { key: "all", label: "Semua jenis", icon: "content" },
    { key: "reel", label: "Reel", icon: "video" },
    { key: "carousel", label: "Carousel", icon: "carousel" },
    { key: "image", label: "Gambar", icon: "image" },
    { key: "recycle", label: "Siap daur ulang", icon: "recycle" },
    // Sample text left as if final, no headline, or no caption yet (Render waits for these).
    { key: "incomplete", label: "Perlu dilengkapi", icon: "alert-triangle" },
    { key: "failed", label: "Render gagal", icon: "x-circle" },
  ] as const;
  const sortOptions = [
    { key: "newest", label: "Terbaru dibuat" },
    { key: "oldest", label: "Terlama dibuat" },
    { key: "updated", label: "Baru diperbarui" },
  ] as const;
  const stageLabel: Record<string, string> = workflowStageLabel;
  const stageColor: Record<string, string> = { draft: "secondary", generated: "blue", rendered: "green" };
  const stageTone = (stage: string) => TONE_FROM_COLOR[stageColor[stage] || "secondary"];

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
  /** File (Hapus file / Buat ulang): in the Unduhan menu, combined with the download filter. */
  const FILES_FILTER_LABEL = { kept: "File masih ada", purged: "File dihapus" } as const;
  const FILES_FILTER_HINT = { kept: "Media dan hasil render masih tersimpan.", purged: "File sudah dihapus; bisa dibuat ulang dari link-nya." } as const;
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

  // --- Publikasi: went live, has a post waiting, or neither. ---
  const postedOptions = [
    { key: "yes", label: "Sudah dipublikasikan", hint: "Tayang lewat Ngomten atau ditandai sudah diposting, termasuk yang di Arsip" },
    { key: "scheduled", label: "Terjadwal", hint: "Ada post yang menunggu jadwal atau sedang dikirim" },
    { key: "no", label: "Belum dipublikasikan", hint: "Belum tayang dan belum dijadwalkan" },
  ] as const;
  const postedLabel = (key: string) => postedOptions.find((option) => option.key === key)?.label ?? "Publikasi";
  /** Arsip: finished contents, out of the list by themselves; in the Publikasi menu. */
  const archivedOptions = [
    { key: "hide", label: "Tanpa arsip", hint: "Kecuali saat mencari atau menyaring yang sudah dipublikasikan" },
    { key: "all", label: "Dengan arsip", hint: "Semua konten, yang di Arsip juga" },
    { key: "only", label: "Arsip saja", hint: "Yang sudah selesai dan dikeluarkan dari daftar" },
  ] as const;
  const archivedLabel = (key: string) => archivedOptions.find((option) => option.key === key)?.label ?? "Arsip";
  const publicationFilterLabel = $derived([data.posted === "all" ? "" : postedLabel(data.posted), data.archived === "hide" ? "" : archivedLabel(data.archived)].filter(Boolean).join(" · ") || "Publikasi");

  // --- Phones: the five filter menus fold behind one "Filter" button; what is set shows as chips. ---
  let filtersOpen = $state(false);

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
  const dateValue = $derived(!data.date ? "all" : isDatePreset(data.date.key) ? data.date.key : "custom");
  const activeChips = $derived([
    ...(data.kind !== "all" ? [{ key: "kind", label: kindOptions.find((option) => option.key === data.kind)?.label ?? data.kind, clear: { kind: "all" } }] : []),
    ...(data.work !== "all" ? [{ key: "work", label: DEFAULT_WORK_KINDS[data.work as keyof typeof DEFAULT_WORK_KINDS]?.label ?? data.work, clear: { work: "all" } }] : []),
    ...(data.date ? [{ key: "date", label: dateLabel, clear: { date: null, dateBy: "created" } }] : []),
    ...(data.downloaded !== "all" ? [{ key: "downloaded", label: DOWNLOAD_FILTER_LABEL[data.downloaded as DownloadFilterKey], clear: { downloaded: "all" } }] : []),
    ...(data.posted !== "all" ? [{ key: "posted", label: postedLabel(data.posted), clear: { posted: "all" } }] : []),
    ...(data.files !== "all" ? [{ key: "files", label: FILES_FILTER_LABEL[data.files as "kept" | "purged"], clear: { files: "all" } }] : []),
    ...(data.archived !== "hide" ? [{ key: "archived", label: archivedLabel(data.archived), clear: { archived: "hide" } }] : []),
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

  // --- Pintasan: today's work and what is still to download, workspace-wide; a tap again clears. ---
  const todayFilter = $derived<DateFilter>({ key: "today", from: data.today, to: data.today });
  const shortcuts = $derived(data.shortcuts ? [
    { key: "created", label: "Dibuat hari ini", count: data.shortcuts.createdToday, change: { date: todayFilter, dateBy: "created", downloaded: "all" }, active: data.date?.key === "today" && data.dateBy === "created" && data.downloaded === "all" },
    { key: "rendered", label: "Dirender hari ini", count: data.shortcuts.renderedToday, change: { date: todayFilter, dateBy: "rendered", downloaded: "all" }, active: data.date?.key === "today" && data.dateBy === "rendered" && data.downloaded === "all" },
    { key: "downloaded", label: "Diunduh hari ini", count: data.shortcuts.downloadedToday, change: { date: todayFilter, dateBy: "downloaded", downloaded: "all" }, active: data.date?.key === "today" && data.dateBy === "downloaded" && data.downloaded === "all" },
    { key: "ready", label: "Dirender, belum diunduh", count: data.shortcuts.ready, change: { date: null, dateBy: "created", downloaded: "ready", files: "all" }, active: !data.date && data.downloaded === "ready" },
    { key: "posted", label: "Sudah dipublikasikan", count: data.shortcuts.published, change: { date: null, dateBy: "created", downloaded: "all", posted: "yes" }, active: !data.date && data.posted === "yes" && data.downloaded === "all" && data.archived === "hide" },
    ...(data.shortcuts.archived ? [{ key: "archived", label: "Arsip", count: data.shortcuts.archived, change: { date: null, dateBy: "created", downloaded: "all", archived: "only" }, active: !data.date && data.archived === "only" && data.posted === "all" && data.downloaded === "all" }] : []),
    // Only once something had its files removed: the way back to Buat ulang.
    ...(data.shortcuts.purged ? [{ key: "purged", label: "File dihapus", count: data.shortcuts.purged, change: { date: null, dateBy: "created", downloaded: "all", files: "purged" }, active: !data.date && data.files === "purged" && data.downloaded === "all" }] : []),
  ] : []);
  /** A shortcut is a whole view: it clears the other filters (its count is workspace-wide). */
  const shortcutUrl = (shortcut: (typeof shortcuts)[number]) =>
    listUrl({ stage: "all", kind: "all", work: "all", posted: "all", files: "all", archived: "hide", q: "", ...(shortcut.active ? { date: null, dateBy: "created", downloaded: "all" } : shortcut.change) });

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
  type Downloaded = { count: number; at: string; label: string; channel: string; freshness: DownloadFreshness; note: string | null } | null;
  /** Rendered (something to download), never downloaded, and not posted: "Belum diunduh". */
  const waitingDownload = (content: any) => Boolean(content.downloads?.length) && !content.downloaded && !publicationState(content.publication, new Date(), timeZone);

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
        selectedIds = new Set();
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
  /** Its files are gone and nothing rendered is left: not "Siap render", it has to be made again first. */
  const withoutFiles = (content: any) => Boolean(purgedOf(content)) && content.stage === "generated";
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
      selectedIds = new Set();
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
      selectedIds = new Set();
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
      selectedIds = new Set();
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
  const stageLabelOf = (content: any) => (stillRendering(content) ? "Merender…" : stageLabel[content.stage] || content.stage);
  const stageToneOf = (content: any) => (stillRendering(content) ? "info" : stageTone(content.stage));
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
  async function renderSelected(only?: string[]) {
    const ids = (only ?? [...selectedIds]).slice(0, 100);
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
        if (!only) selectedIds = new Set();
      }
      await invalidateAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Render belum bisa dimulai. Coba lagi.");
    } finally {
      bulkRendering = false;
    }
  }
  const selectedMarkable = $derived(visibleItems.filter((content) => selectedIds.has(content.id) && content.downloads?.length && !content.downloaded));
  /** "Diunduh", amber when the file is no longer what the output renders now. */
  const downloadedTone = (downloaded: NonNullable<Downloaded>) => (downloaded.freshness === "current" || downloaded.freshness === "unknown" ? "success" : "warning");
  const downloadedTitle = (downloaded: NonNullable<Downloaded>) => [downloaded.label, downloaded.count > 1 ? `${downloaded.count}× diunduh` : "", freshnessMessage(downloaded.freshness), downloaded.note ? `Catatan: ${downloaded.note}` : ""].filter(Boolean).join(" · ");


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

{#snippet downloadButton(content: any, compact = false)}
  {@const downloads = (content.downloads || []) as Download[]}
  {#if data.trash}
    <Button variant="outline" size="sm" class={compact ? "h-8 px-2" : ""} data-testid="restore-button" onclick={() => void restoreContents([content.id])} aria-label={`Pulihkan ${content.displayTitle}`}><Icon name="undo" size={15} />{#if !compact}<span class="max-sm:hidden">Pulihkan</span>{/if}</Button>
  {:else if downloads.length === 1}
    <a href={downloads[0].href} download data-testid="download" onclick={afterDownload} class={buttonVariants({ variant: "outline", size: "sm", class: cn("relative", compact ? "size-8 px-0" : "max-sm:size-9 max-sm:px-0") })}
      title={downloads[0].stale ? `Download ${downloadLabel(downloads[0])} · render lama: desainnya sudah diubah sejak dirender` : `Download ${downloadLabel(downloads[0])}`}
      aria-label={`Download ${downloadLabel(downloads[0])}${downloads[0].stale ? " (render lama)" : ""}: ${content.displayTitle}`}>
      <Icon name="download" size={15} />{#if !compact}<span class="max-sm:hidden">Download</span>{/if}
      {#if downloads[0].stale}<span class="absolute top-1 right-1 size-1.5 rounded-full bg-amber-500" aria-hidden="true"></span>{/if}
    </a>
  {:else if downloads.length > 1}
    <DropdownMenu.Root>
      <DropdownMenu.Trigger data-download-menu data-testid="download" class={buttonVariants({ variant: "outline", size: "sm", class: compact ? "size-8 px-0" : "max-sm:size-9 max-sm:px-0" })} aria-label={`Download hasil render: ${content.displayTitle}`}>
        <Icon name="download" size={15} />{#if !compact}<span class="max-sm:hidden">Download</span><span class="text-muted-foreground text-xs tabular-nums max-sm:hidden">{downloads.length}</span>{/if}
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end" class="w-72">
        <DropdownMenu.Label>Hasil render</DropdownMenu.Label>
        {#each downloads as download (download.outputId)}
          <DropdownMenu.Item>
            {#snippet child({ props })}
              <a {...props} href={download.href} download onclick={afterDownload}>
                <Icon name={downloadIcon(download)} />
                <span class="grid min-w-0 flex-1"><span class="truncate">{download.name}</span><span class="text-muted-foreground text-xs">{downloadLabel(download)}{#if download.stale}{" · "}<span class="text-amber-600 dark:text-amber-400">render lama</span>{/if}</span></span>
              </a>
            {/snippet}
          </DropdownMenu.Item>
        {/each}
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  {:else if content.stage === "generated" && content.outputCount > 0 && !withoutFiles(content)}
    <!-- Nothing rendered yet: the row's main action is to render it (as the bulk bar's Render does). -->
    <Button variant="outline" size="sm" class={compact ? "size-8 px-0" : "max-sm:size-9 max-sm:px-0"} data-testid="row-render" disabled={bulkRendering || stillRendering(content)} onclick={() => void renderSelected([content.id])}
      aria-label={`Render ${content.displayTitle}`} title="Render semua desain konten ini di server">
      <Icon name={stillRendering(content) ? "loader" : "film"} size={15} class={stillRendering(content) ? "animate-spin" : ""} />{#if !compact}<span class="max-sm:hidden">Render</span>{/if}
    </Button>
  {/if}
{/snippet}

{#snippet rowMenu(content: any, compact = false)}
  <DropdownMenu.Root>
    <DropdownMenu.Trigger class={buttonVariants({ variant: "ghost", size: "icon", class: cn("text-muted-foreground", compact ? "size-8" : "size-9") })} aria-label={`Opsi ${content.displayTitle}`}>
      <Icon name="more" size={16} />
    </DropdownMenu.Trigger>
    <DropdownMenu.Content align="end" class="w-52">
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

<!-- "X", "X · Otomatis". -->
{#snippet origin(content: any)}<span class="capitalize">{content.sourceType}</span>{#if content.createdBy?.startsWith("srcmon:") || content.createdBy?.startsWith("weekly-releases:")}{" · "}<span title={content.createdBy?.startsWith("weekly-releases:") ? "Dibuat otomatis: Rilis minggu ini" : "Dibuat otomatis dari Sumber otomatis"}>Otomatis</span>{/if}{/snippet}

{#snippet deletedLine(content: any)}
  {`Dihapus ${formatDate(content.deletedAt)}${content.deletedByName ? ` oleh ${content.deletedByName}` : ""} · terhapus permanen ${purgeDate(content.deletedAt)}`}
{/snippet}

{#snippet downloadedBadge(downloaded: NonNullable<Downloaded>, extra = "")}
  <span title={downloadedTitle(downloaded)} data-testid="downloaded-badge"><StatusBadge tone={downloadedTone(downloaded)} label={downloaded.freshness === "current" || downloaded.freshness === "unknown" ? (downloaded.channel === "manual" ? "Ditandai diunduh" : "Diunduh") : "Diunduh · versi lama"} class={extra} /></span>
{/snippet}

<!-- The stage, or what is in its way: a design whose files are gone cannot be rendered before Buat ulang. -->
{#snippet stageBadge(content: any, extra = "")}
  {#if withoutFiles(content)}<span title="File-nya sudah dihapus. Buat ulang dari menu konten." data-testid="purged-badge"><StatusBadge tone="warning" label="File dihapus" class={extra} /></span>
  {:else}<StatusBadge tone={stageToneOf(content)} label={stageLabelOf(content)} class={extra} />{/if}
{/snippet}

{#snippet purgedBadge(content: any, extra = "")}
  {#if archivedOf(content) && !data.trash}<span title="Di Arsip: tidak ada di daftar Konten biasa." data-testid="archived-badge"><StatusBadge tone="neutral" label="Arsip" class={extra} /></span>{/if}
  {#if purgedOf(content) && !withoutFiles(content)}<span title="File-nya sudah dihapus. Buat ulang dari menu konten." data-testid="purged-badge"><StatusBadge tone="warning" label="File dihapus" class={extra} /></span>{/if}
{/snippet}

{#snippet downloadState(content: any, extra = "")}
  {@render purgedBadge(content, extra)}
  {#if content.downloaded}{@render downloadedBadge(content.downloaded, extra)}
  {:else if waitingDownload(content)}<span title="Sudah dirender, belum diunduh" data-testid="not-downloaded-badge"><StatusBadge tone="neutral" label="Belum diunduh" class={extra} /></span>{/if}
{/snippet}

{#snippet publicationCell(content: any)}
  {@const state = publicationState(content.publication, new Date(), timeZone)}
  {@const downloaded = content.downloaded as Downloaded}
  {#if state || downloaded || waitingDownload(content) || archivedOf(content) || (purgedOf(content) && !withoutFiles(content))}
    <span class="grid justify-items-start gap-0.5">
      {@render downloadState(content)}
      {#if downloaded}<span class="text-muted-foreground max-w-full truncate text-xs tabular-nums" title={downloadedTitle(downloaded)}>{downloaded.label.replace(/^(Ditandai d|D)iunduh /, "")}</span>{/if}
      {#if state}
        <span class="grid max-w-full justify-items-start gap-0.5" title={state.detail}>
          <StatusBadge tone={state.tone} label={state.label} />
          {#if state.detail}<span class="text-muted-foreground max-w-full truncate text-xs">{state.detail}</span>{/if}
        </span>
      {/if}
    </span>
  {:else}
    <span class="text-muted-foreground" aria-label="Belum dirender, dipublikasikan, atau diunduh">—</span>
  {/if}
{/snippet}

<div data-slot="page" class="grid gap-4">
  <SkipLink to="daftar" label="Lewati ke daftar konten" />
  <PageHeader title={data.trash ? "Tempat sampah" : "Konten"} description={data.trash ? `Konten yang dihapus. Pulihkan sebelum ${data.trashDays} hari; setelah itu terhapus permanen bersama file medianya.` : "Semua yang Anda buat dari link, unggahan, atau naskah, beserta hasil render-nya."}>
    {#snippet actions()}
      {#if data.trash}
        <Button variant="outline" href="/content"><Icon name="arrow-left" size={16} />Kembali ke Konten</Button>
      {:else}
        <Button variant="outline" href="/content?trash=1" data-testid="open-trash" aria-label="Tempat sampah"><Icon name="trash" size={16} /><span class="max-sm:hidden">Tempat sampah</span></Button>
        <!-- Phones have "Buat" in the bottom bar; an empty library has the button in the middle. -->
        {#if data.counts.all || isFiltered}<Button href="/content/new" class="max-md:hidden" aria-keyshortcuts="N"><Icon name="plus" size={16} />Buat konten</Button>{/if}
      {/if}
    {/snippet}
  </PageHeader>

  <!-- Toolbar: search, kind, sort and view on one side, the stage filter on the other. -->
  <section class="flex flex-wrap items-center gap-2" aria-label="Cari dan saring konten">
    <div class="relative min-w-0 basis-full md:basis-72 lg:basis-80">
      <Label class="sr-only" for="content-search">Cari konten</Label>
      <Icon name="search" size={16} class="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2" />
      <Input id="content-search" bind:ref={searchInput} type="search" bind:value={searchTerm} oninput={onSearchInput} placeholder="Cari judul atau konteks…" aria-keyshortcuts="/" autocomplete="off" class="bg-background h-9 pr-10 pl-8 [&::-webkit-search-cancel-button]:hidden" />
      {#if searchTerm}
        <Button variant="ghost" size="icon-sm" class="text-muted-foreground absolute top-1/2 right-1 -translate-y-1/2" onclick={() => { searchTerm = ""; onSearchInput(); searchInput?.focus(); }} aria-label="Hapus pencarian"><Icon name="close" size={14} /></Button>
      {:else}
        <Kbd class="absolute top-1/2 right-2.5 -translate-y-1/2 max-md:hidden" aria-hidden="true">/</Kbd>
      {/if}
    </div>

    {#if !data.trash}
    <Button variant="outline" size="sm" class={cn("h-9 md:hidden", activeChips.length ? "border-solid" : "border-dashed")} aria-expanded={filtersOpen} aria-controls="content-filters" onclick={() => (filtersOpen = !filtersOpen)} data-testid="filters-toggle">
      <Icon name="sliders" size={15} />Filter{#if activeChips.length}<span class="bg-foreground text-background grid size-5 place-items-center rounded-full text-xs tabular-nums">{activeChips.length}</span>{/if}
    </Button>
    <div id="content-filters" class={cn("contents", !filtersOpen && "max-md:hidden")}>
    <DropdownMenu.Root>
      <DropdownMenu.Trigger class={buttonVariants({ variant: "outline", size: "sm", class: cn("h-9 border-dashed", data.kind !== "all" && "border-solid") })}>
        <Icon name={kindOptions.find((option) => option.key === data.kind)?.icon || "content"} size={15} />
        {data.kind === "all" ? "Jenis" : kindOptions.find((option) => option.key === data.kind)?.label}
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="start" class="w-48">
        <DropdownMenu.Label>Jenis output</DropdownMenu.Label>
        <DropdownMenu.RadioGroup value={data.kind} onValueChange={(value) => filterTo({ kind: value })}>
          {#each kindOptions as option (option.key)}<DropdownMenu.RadioItem value={option.key}>{option.label}</DropdownMenu.RadioItem>{/each}
        </DropdownMenu.RadioGroup>
      </DropdownMenu.Content>
    </DropdownMenu.Root>

    <!-- Jenis karya: Identitas, or the kind the captions were written as (anime, film, musik, game…). -->
    <DropdownMenu.Root>
      <DropdownMenu.Trigger data-testid="filter-work" class={buttonVariants({ variant: "outline", size: "sm", class: cn("h-9 border-dashed", data.work !== "all" && "border-solid") })}>
        <Icon name="tag" size={15} />{data.work === "all" ? "Karya" : DEFAULT_WORK_KINDS[data.work as keyof typeof DEFAULT_WORK_KINDS]?.label ?? data.work}
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="start" class="w-52">
        <DropdownMenu.Label>Jenis karya</DropdownMenu.Label>
        <DropdownMenu.RadioGroup value={data.work} onValueChange={(value) => filterTo({ work: value })}>
          <DropdownMenu.RadioItem value="all">Semua karya</DropdownMenu.RadioItem>
          {#each WORK_KIND_IDS as id (id)}<DropdownMenu.RadioItem value={id}>{DEFAULT_WORK_KINDS[id].label}</DropdownMenu.RadioItem>{/each}
        </DropdownMenu.RadioGroup>
      </DropdownMenu.Content>
    </DropdownMenu.Root>

    <DropdownMenu.Root>
      <DropdownMenu.Trigger data-testid="filter-date" class={buttonVariants({ variant: "outline", size: "sm", class: cn("h-9 border-dashed", data.date && "border-solid") })}>
        <Icon name="calendar" size={15} />{dateLabel}
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="start" class="w-56">
        <DropdownMenu.Label>Tanggal</DropdownMenu.Label>
        <DropdownMenu.RadioGroup value={dateValue} onValueChange={(value) => { if (value === "all") void filterTo({ date: null }); else if (isDatePreset(value)) void filterTo({ date: { key: value, from: null, to: null } }); }}>
          <DropdownMenu.RadioItem value="all">Semua waktu</DropdownMenu.RadioItem>
          {#each DATE_PRESETS as preset (preset)}<DropdownMenu.RadioItem value={preset}>{DATE_PRESET_LABEL[preset]}</DropdownMenu.RadioItem>{/each}
          {#if data.date && !isDatePreset(data.date.key)}<DropdownMenu.RadioItem value="custom">{dateFilterLabel(data.date, new Date(), timeZone)}</DropdownMenu.RadioItem>{/if}
        </DropdownMenu.RadioGroup>
        <DropdownMenu.Item data-testid="pick-date" onSelect={openDatePicker}><Icon name="calendar" />Pilih tanggal…</DropdownMenu.Item>
        <DropdownMenu.Separator />
        <DropdownMenu.Label>Hitung dari</DropdownMenu.Label>
        <DropdownMenu.RadioGroup value={data.dateBy} onValueChange={(value) => filterTo({ dateBy: value })}>
          {#each DATE_FIELDS as field (field)}<DropdownMenu.RadioItem value={field}>{DATE_FIELD_LABEL[field]}</DropdownMenu.RadioItem>{/each}
        </DropdownMenu.RadioGroup>
      </DropdownMenu.Content>
    </DropdownMenu.Root>

    <DropdownMenu.Root>
      <DropdownMenu.Trigger data-testid="filter-downloaded" class={buttonVariants({ variant: "outline", size: "sm", class: cn("h-9 border-dashed", (data.downloaded !== "all" || data.files !== "all") && "border-solid") })}>
        <Icon name="download" size={15} />
        {[data.downloaded === "all" ? (data.files === "all" ? "Unduhan" : "") : DOWNLOAD_FILTER_LABEL[data.downloaded as DownloadFilterKey], data.files === "all" ? "" : FILES_FILTER_LABEL[data.files as "kept" | "purged"]].filter(Boolean).join(" · ")}
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="start" class="w-72">
        <DropdownMenu.Label>Unduhan</DropdownMenu.Label>
        <DropdownMenu.RadioGroup value={data.downloaded} onValueChange={(value) => filterTo({ downloaded: value })}>
          <DropdownMenu.RadioItem value="all">Semua</DropdownMenu.RadioItem>
          {#each DOWNLOAD_FILTERS as key (key)}
            <DropdownMenu.RadioItem value={key}><span class="grid gap-0.5"><span>{DOWNLOAD_FILTER_LABEL[key]}</span><span class="text-muted-foreground text-xs">{DOWNLOAD_FILTER_HINT[key]}</span></span></DropdownMenu.RadioItem>
          {/each}
        </DropdownMenu.RadioGroup>
        <DropdownMenu.Separator />
        <!-- File: combines with the download filter (Sudah diunduh + File masih ada = what Hapus file can still empty). -->
        <DropdownMenu.Label>File</DropdownMenu.Label>
        <DropdownMenu.RadioGroup value={data.files ?? "all"} onValueChange={(value) => filterTo({ files: value })}>
          <DropdownMenu.RadioItem value="all" data-testid="filter-files-all">Semua</DropdownMenu.RadioItem>
          {#each ["kept", "purged"] as const as key (key)}
            <DropdownMenu.RadioItem value={key} data-testid="filter-files-{key}"><span class="grid gap-0.5"><span>{FILES_FILTER_LABEL[key]}</span><span class="text-muted-foreground text-xs">{FILES_FILTER_HINT[key]}</span></span></DropdownMenu.RadioItem>
          {/each}
        </DropdownMenu.RadioGroup>
      </DropdownMenu.Content>
    </DropdownMenu.Root>

    <DropdownMenu.Root>
      <DropdownMenu.Trigger data-testid="filter-posted" class={buttonVariants({ variant: "outline", size: "sm", class: cn("h-9 border-dashed", (data.posted !== "all" || data.archived !== "hide") && "border-solid") })}>
        <Icon name="send" size={15} />{publicationFilterLabel}
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="start" class="w-72">
        <DropdownMenu.Label>Publikasi</DropdownMenu.Label>
        <DropdownMenu.RadioGroup value={data.posted} onValueChange={(value) => filterTo({ posted: value })}>
          <DropdownMenu.RadioItem value="all">Semua</DropdownMenu.RadioItem>
          {#each postedOptions as option (option.key)}
            <DropdownMenu.RadioItem value={option.key} data-testid="filter-posted-{option.key}"><span class="grid gap-0.5"><span>{option.label}</span><span class="text-muted-foreground text-xs">{option.hint}</span></span></DropdownMenu.RadioItem>
          {/each}
        </DropdownMenu.RadioGroup>
        <DropdownMenu.Separator />
        <DropdownMenu.Label>Arsip</DropdownMenu.Label>
        <DropdownMenu.RadioGroup value={data.archived} onValueChange={(value) => filterTo({ archived: value })}>
          {#each archivedOptions as option (option.key)}
            <DropdownMenu.RadioItem value={option.key} data-testid="filter-archived-{option.key}"><span class="grid gap-0.5"><span>{option.label}</span><span class="text-muted-foreground text-xs">{option.hint}</span></span></DropdownMenu.RadioItem>
          {/each}
        </DropdownMenu.RadioGroup>
      </DropdownMenu.Content>
    </DropdownMenu.Root>
    </div>
    {/if}

    <DropdownMenu.Root>
      <DropdownMenu.Trigger class={buttonVariants({ variant: "outline", size: "sm", class: "h-9" })} aria-label={`Urutkan: ${sortOptions.find((option) => option.key === data.sort)?.label}`}>
        <Icon name="arrow-down" size={15} /><span class="max-sm:hidden">{sortOptions.find((option) => option.key === data.sort)?.label}</span>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="start" class="w-48">
        <DropdownMenu.Label>Urutkan</DropdownMenu.Label>
        <DropdownMenu.RadioGroup value={data.sort} onValueChange={(value) => filterTo({ sort: value })}>
          {#each sortOptions as option (option.key)}<DropdownMenu.RadioItem value={option.key}>{option.label}</DropdownMenu.RadioItem>{/each}
        </DropdownMenu.RadioGroup>
      </DropdownMenu.Content>
    </DropdownMenu.Root>

    <div class="bg-muted inline-flex h-9 items-center rounded-lg p-[3px]" role="group" aria-label="Tampilan">
      {#each [["table", "Tabel", "menu"], ["grid", "Grid", "dashboard"]] as const as [key, label, icon] (key)}
        <button type="button" onclick={() => setView(key)} aria-pressed={view === key} title={`Tampilan ${label.toLowerCase()}`} aria-label={`Tampilan ${label.toLowerCase()}`}
          class="text-muted-foreground hover:text-foreground aria-pressed:bg-background aria-pressed:text-foreground focus-visible:ring-ring/50 inline-flex h-full w-8 items-center justify-center rounded-md outline-none focus-visible:ring-[3px] aria-pressed:shadow-sm">
          <Icon name={icon} size={15} />
        </button>
      {/each}
    </div>

    {#if !data.trash}
    <nav class="bg-muted text-muted-foreground grid h-9 basis-full grid-cols-4 items-center rounded-lg p-[3px] md:ms-auto md:inline-flex md:basis-auto" aria-label="Saring tahap">
      {#each stageTabs as tab (tab.key)}
        {@const active = data.stage === tab.key}
        <a href={listUrl({ stage: tab.key })} data-sveltekit-noscroll data-sveltekit-keepfocus aria-current={active ? "page" : undefined} data-active={active || undefined}
          aria-label={`${tab.label}, ${data.counts[tab.key]} konten`}
          class="data-active:bg-background data-active:text-foreground focus-visible:ring-ring/50 hover:text-foreground inline-flex h-full min-w-0 items-center justify-center gap-1.5 rounded-md px-2.5 text-sm font-medium whitespace-nowrap no-underline outline-none focus-visible:ring-[3px] data-active:shadow-sm">
          <span class="truncate"><span class="sm:hidden">{tab.short}</span><span class="max-sm:hidden">{tab.label}</span></span>
          <span class="text-xs tabular-nums max-sm:hidden">{data.counts[tab.key]}</span>
        </a>
      {/each}
    </nav>
    {/if}
  </section>

  {#if activeChips.length && !data.trash}
    <!-- Phones: what the folded filter menus are set to, each removable with a tap. -->
    <ul class="flex flex-wrap gap-2 md:hidden" aria-label="Filter aktif" data-testid="active-filters">
      {#each activeChips as chip (chip.key)}
        <li><a href={listUrl(chip.clear)} data-sveltekit-noscroll class={cn(buttonVariants({ variant: "secondary", size: "sm" }), "h-8 gap-1.5 rounded-full px-3 font-normal no-underline")} aria-label={`Hapus filter ${chip.label}`}>{chip.label}<Icon name="close" size={13} class="text-muted-foreground -me-1" /></a></li>
      {/each}
    </ul>
  {/if}

  {#if shortcuts.length}
    <!-- Pintasan: today's work and the download queue, with workspace-wide counts; then the views saved in this browser. -->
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
      {#if isFiltered && !activeSaved && !shortcuts.some((shortcut) => shortcut.active)}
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

  {#if selectedIds.size > 0}
    <!-- Bulk actions for the checked rows. -->
    <div class="bg-muted/60 flex min-h-11 flex-wrap items-center gap-2 rounded-lg border px-3 py-1.5 text-sm" role="toolbar" aria-label="Aksi untuk konten terpilih">
      <span class="font-medium tabular-nums">{selectedIds.size} dipilih</span>
      <Button variant="ghost" size="sm" onclick={() => (selectedIds = new Set())}>Batal</Button>
      <span class="ms-auto flex flex-wrap items-center gap-2">
        {#if data.trash}
          <Button variant="outline" size="sm" onclick={() => void restoreContents([...selectedIds])}><Icon name="undo" size={15} />Pulihkan</Button>
          {#if data.canPurge}<Button variant="outline" size="sm" class="hover:text-destructive" onclick={() => void purgeContents([...selectedIds])}><Icon name="trash" size={15} />Hapus permanen</Button>{/if}
        {:else if selectedDownloadable.length}
          {#if selectedMarkable.length}
            <Button variant="outline" size="sm" data-testid="bulk-mark-downloaded" disabled={marking} onclick={() => void markDownloaded({ ids: selectedMarkable.map((content) => content.id) })} title="Untuk yang sudah diunduh sebelumnya atau di luar Ngomten">
              <Icon name="check-circle" size={15} />Tandai diunduh{#if selectedMarkable.length < selectedIds.size}<span class="text-muted-foreground tabular-nums">{selectedMarkable.length}</span>{/if}
            </Button>
          {/if}
          <a href={bulkDownloadHref} download onclick={afterDownload} class={buttonVariants({ variant: "outline", size: "sm" })} title="Satu ZIP: folder per konten berisi hasil render-nya">
            <Icon name="download" size={15} />Download{#if selectedDownloadable.length < selectedIds.size}<span class="text-muted-foreground tabular-nums">{selectedDownloadable.length} dari {selectedIds.size}</span>{:else}{" ZIP"}{/if}
          </a>
        {:else}
          <Button variant="outline" size="sm" disabled title="Belum ada yang dirender di pilihan ini"><Icon name="download" size={15} />Download</Button>
        {/if}
        {#if !data.trash}
          <Button variant="outline" size="sm" data-testid="bulk-render" disabled={bulkRendering} onclick={() => void renderSelected()} title="Merender semua output yang belum dirender di konten terpilih, di server">
            <Icon name={bulkRendering ? "loader" : "film"} size={15} class={bulkRendering ? "animate-spin" : ""} />Render
          </Button>
          {#if selectedListed.length}
            <Button variant="outline" size="sm" data-testid="bulk-archive" disabled={archiving} onclick={() => void setArchived(selectedListed.map((content) => content.id), true)} title="Keluarkan dari daftar Konten, tidak dihapus">
              <Icon name="archive" size={15} />Arsipkan{#if selectedListed.length < selectedIds.size}<span class="text-muted-foreground tabular-nums">{selectedListed.length}</span>{/if}
            </Button>
          {/if}
          {#if selectedArchived.length}
            <Button variant="outline" size="sm" data-testid="bulk-unarchive" disabled={archiving} onclick={() => void setArchived(selectedArchived.map((content) => content.id), false)}>
              <Icon name="unarchive" size={15} />Keluarkan dari Arsip{#if selectedArchived.length < selectedIds.size}<span class="text-muted-foreground tabular-nums">{selectedArchived.length}</span>{/if}
            </Button>
          {/if}
          {#if selectedPurged.length}
            <Button variant="outline" size="sm" data-testid="bulk-regenerate" disabled={purging} onclick={() => void regenerate(selectedPurged.map((content) => content.id))} title="Unduh lagi media dari link-nya, lalu render ulang">
              <Icon name="refresh" size={15} />Buat ulang{#if selectedPurged.length < selectedIds.size}<span class="text-muted-foreground tabular-nums">{selectedPurged.length}</span>{/if}
            </Button>
          {/if}
          {#if data.canPurge && selectedWithFiles.length}
            <Button variant="outline" size="sm" class="hover:text-destructive" data-testid="bulk-purge-files" disabled={purging} onclick={() => void purgeFiles({ ids: selectedWithFiles.map((content) => content.id) }, selectedWithFiles.length)} title="Hapus semua file-nya, kontennya tetap ada">
              <Icon name="trash" size={15} />Hapus file{#if selectedWithFiles.length < selectedIds.size}<span class="tabular-nums">{selectedWithFiles.length}</span>{/if}
            </Button>
          {/if}
          <Button variant="outline" size="sm" class="hover:text-destructive" onclick={() => void deleteContents([...selectedIds])}>
            <Icon name="trash" size={15} />Hapus
          </Button>
        {/if}
      </span>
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
      <div class="mb-2 flex items-center gap-2 px-1">
        <Checkbox id="content-select-all" class="after:-inset-[14px]" bind:checked={() => allLoadedSelected, () => toggleAllLoaded()} />
        <Label for="content-select-all" class="text-muted-foreground font-normal">Pilih semua yang tampil</Label>
      </div>
      <ul class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5" aria-label="Konten">
        {#each visibleItems as content (content.id)}
          {@const selected = selectedIds.has(content.id)}
          {@const updated = new Date(content.updatedAt || content.createdAt)}
          {@const live = publicationState(content.publication, new Date(), timeZone)}
          <li class={cn("bg-card group/card relative flex flex-col overflow-hidden rounded-lg border transition-shadow hover:shadow-sm", selected && "ring-ring ring-2")} data-state={selected ? "selected" : undefined}>
            <a href={data.trash ? undefined : `/content/${content.id}`} class="bg-muted relative block aspect-[4/5] overflow-hidden" tabindex="-1" aria-hidden="true">
              {#if content.thumbAssetId && !brokenThumbs.has(content.thumbAssetId)}
                <img class="size-full object-cover transition-transform duration-300 group-hover/card:scale-[1.02]" src="/api/assets/{content.thumbAssetId}/thumbnail" alt="" loading="lazy" decoding="async" onerror={() => (brokenThumbs = new Set([...brokenThumbs, content.thumbAssetId]))} />
              {:else}
                <span class="text-muted-foreground grid size-full place-items-center"><ContentThumb sourceType={content.sourceType || ""} /></span>
              {/if}
              <span class="absolute bottom-2 left-2 flex flex-wrap gap-1">
                {@render stageBadge(content, "bg-background/90 backdrop-blur")}
                {#if live}<StatusBadge tone={live.tone} label={live.label} class="bg-background/90 backdrop-blur" />{/if}
                {@render purgedBadge(content, "bg-background/90 backdrop-blur")}
                {#if content.downloaded}{@render downloadedBadge(content.downloaded, "bg-background/90 backdrop-blur")}{/if}
              </span>
            </a>
            <span class="bg-background ring-border absolute top-2 left-2 grid size-7 place-items-center rounded-md shadow-sm ring-1">
              <Checkbox class="after:-inset-[10px]" bind:checked={() => selected, () => toggleSelected(content.id)} aria-label={`Pilih ${content.displayTitle}`} />
            </span>
            <div class="flex flex-1 flex-col gap-1 p-3">
              <a href={data.trash ? undefined : `/content/${content.id}`} class="text-foreground line-clamp-2 text-sm font-medium no-underline hover:underline">{content.displayTitle}</a>
              {#if data.trash && content.deletedAt}<span class="text-muted-foreground text-xs">{@render deletedLine(content)}</span>{/if}
              <span class="text-muted-foreground text-xs">
                <span class="capitalize">{content.sourceType}</span> · <time datetime={updated.toISOString()}>{formatDate(updated)}</time>
                {#if content.outputCount} · {content.renderedCount}/{content.outputCount}{/if}
              </span>
              <div class="mt-auto flex items-center justify-end gap-1 pt-1">
                {@render downloadButton(content, true)}
                {@render rowMenu(content, true)}
              </div>
            </div>
          </li>
        {/each}
      </ul>
    {:else}
      <Table.Root class="table-fixed">
        <Table.Header class="bg-muted/40">
          <Table.Row class="hover:bg-transparent">
            <Table.Head class="w-10 ps-3"><Checkbox class="after:-inset-[14px]" bind:checked={() => allLoadedSelected, () => toggleAllLoaded()} aria-label="Pilih semua yang tampil" /></Table.Head>
            <Table.Head>Konten</Table.Head>
            <Table.Head class="w-44 @max-4xl/daftar:hidden @5xl/daftar:w-32">Tahap</Table.Head>
            <Table.Head class="w-28 @max-4xl/daftar:hidden">Output</Table.Head>
            <Table.Head class="w-40 @max-5xl/daftar:hidden">Unduhan / publikasi</Table.Head>
            <Table.Head class="w-24 @max-4xl/daftar:hidden">{data.sort === "updated" ? "Diperbarui" : "Dibuat"}</Table.Head>
            <Table.Head class="w-[5.5rem] pe-3 text-end sm:w-44"><span class="sr-only">Aksi</span></Table.Head>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {#each visibleItems as content (content.id)}
            {@const selected = selectedIds.has(content.id)}
            {@const when = new Date(data.sort === "updated" ? content.updatedAt || content.createdAt : content.createdAt)}
            <Table.Row data-state={selected ? "selected" : undefined}>
              <Table.Cell class="ps-3"><Checkbox class="after:-inset-[14px]" bind:checked={() => selected, () => toggleSelected(content.id)} aria-label={`Pilih ${content.displayTitle}`} /></Table.Cell>
              <Table.Cell class="py-2.5 whitespace-normal">
                <a href={data.trash ? undefined : `/content/${content.id}`} class="group flex min-w-0 items-center gap-3 no-underline">
                  <ContentThumb assetId={content.thumbAssetId} sourceType={content.sourceType || ""} />
                  <span class="grid min-w-0 gap-0.5">
                    <strong class="text-foreground line-clamp-2 text-sm font-medium group-hover:underline @2xl/daftar:line-clamp-1">{content.displayTitle}</strong>
                    {#if data.trash && content.deletedAt}<span class="text-muted-foreground truncate text-xs" data-testid="deleted-line">{@render deletedLine(content)}</span>{/if}
                    <span class="text-muted-foreground truncate text-[13px] @max-4xl/daftar:hidden">{@render origin(content)}{#if content.context}{" · "}{content.context}{/if}</span>
                    <!-- No room for the columns (phones, a tablet): what they say goes under the title. -->
                    <span class="text-muted-foreground flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs @4xl/daftar:hidden">
                      {@render stageBadge(content)}
                      {@render downloadState(content)}
                      <span>{@render origin(content)}{" · "}<time datetime={when.toISOString()}>{formatDate(when)}</time></span>
                    </span>
                  </span>
                </a>
              </Table.Cell>
              <Table.Cell class="@max-4xl/daftar:hidden">
                <span class="grid justify-items-start gap-1">
                  {@render stageBadge(content)}
                  <!-- While the Unduhan / publikasi column does not fit, the download state shows here. -->
                  {#if content.downloaded || waitingDownload(content)}<span class="@5xl/daftar:hidden">{@render downloadState(content)}</span>{/if}
                </span>
              </Table.Cell>
              <Table.Cell class="text-muted-foreground tabular-nums @max-4xl/daftar:hidden">
                {#if content.outputCount}<span class="text-foreground">{content.renderedCount}</span>/{content.outputCount} dirender{:else}Belum ada{/if}
              </Table.Cell>
              <Table.Cell class="@max-5xl/daftar:hidden">{@render publicationCell(content)}</Table.Cell>
              <Table.Cell class="text-muted-foreground @max-4xl/daftar:hidden"><time datetime={when.toISOString()}>{formatDate(when)}</time></Table.Cell>
              <Table.Cell class="pe-3">
                <div class="flex items-center justify-end gap-1">
                  {@render downloadButton(content)}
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
