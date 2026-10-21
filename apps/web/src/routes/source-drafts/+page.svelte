<script lang="ts">
  import { untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import * as NativeSelect from "$lib/components/ui/native-select/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Checkbox } from "$lib/components/ui/checkbox/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { cn } from "$lib/utils.js";

  type Draft = { id: string; monitorId: string; url: string | null; title: string | null; summary: string | null; publishedAt: string | null; status: string; contentId: string | null; createdAt: string; source: string; kind: string };
  type Status = "inbox" | "created" | "dismissed";
  let { data }: { data: { drafts: Draft[]; total: number; monitorId: string; monitors: Array<{ id: string; label: string; inbox: number }>; canManageSources: boolean } } = $props();

  let status = $state<Status>("inbox");
  let monitorId = $state(untrack(() => data.monitorId));
  let q = $state("");
  let drafts = $state<Draft[]>(untrack(() => data.drafts));
  let total = $state(untrack(() => data.total));
  let loading = $state(false);
  let busy = $state(false);
  let selected = $state<string[]>([]);
  const inboxTotal = $derived(data.monitors.reduce((sum, monitor) => sum + monitor.inbox, 0));

  const TABS: Array<[Status, string]> = [["inbox", "Baru"], ["created", "Sudah jadi konten"], ["dismissed", "Diabaikan"]];
  const when = (value: string | null) => {
    if (!value) return "";
    const minutes = Math.round((Date.now() - new Date(value).getTime()) / 60_000);
    if (minutes < 60) return `${Math.max(1, minutes)} menit lalu`;
    if (minutes < 24 * 60) return `${Math.round(minutes / 60)} jam lalu`;
    return new Date(value).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });
  };
  // Feed texts can keep HTML entities ("&hellip;", "&#8217;"); show them as characters.
  const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", hellip: "…", mdash: "—", ndash: "–", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“" };
  const decode = (text: string | null) => (text || "").replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, code: string) => {
    if (code[0] === "#") { const n = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : Number(code.slice(1)); return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : entity; }
    return NAMED[code.toLowerCase()] ?? entity;
  });
  const host = (url: string | null) => { try { return url ? new URL(url).hostname.replace(/^www\./, "") : ""; } catch { return ""; } };

  async function load(reset = true) {
    loading = true;
    try {
      const params = new URLSearchParams({ status, offset: String(reset ? 0 : drafts.length), ...(monitorId ? { monitor: monitorId } : {}), ...(q.trim() ? { q: q.trim() } : {}) });
      const response = await fetch(`/api/source-drafts?${params}`);
      const body = await response.json().catch(() => ({ items: [], total: 0 }));
      drafts = reset ? body.items : [...drafts, ...body.items];
      total = body.total;
      if (reset) selected = [];
    } finally { loading = false; }
  }
  let searchTimer: ReturnType<typeof setTimeout> | undefined;
  function search() { clearTimeout(searchTimer); searchTimer = setTimeout(() => load(), 300); }

  async function toContent(ids: string[]) {
    busy = true;
    try {
      const response = await fetch("/api/source-drafts/content", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) { toast.error(body.error || "Konten gagal dibuat."); return; }
      const done = (body.results || []).filter((result: any) => result.contentId);
      const failed = (body.results || []).filter((result: any) => result.error);
      drafts = drafts.filter((draft) => !done.some((result: any) => result.id === draft.id));
      total = Math.max(0, total - done.length);
      selected = selected.filter((id) => !done.some((result: any) => result.id === id));
      if (done.length === 1) toast.success("Konten dibuat. Caption sedang ditulis.", { action: { label: "Buka", onClick: () => (location.href = `/content/${done[0].contentId}`) } });
      else if (done.length) toast.success(`${done.length} konten dibuat. Caption sedang ditulis.`, { action: { label: "Lihat Konten", onClick: () => (location.href = "/content") } });
      if (failed.length) toast.error(`${failed.length} draft gagal: ${failed[0].error}`);
    } finally { busy = false; }
  }

  async function setStatus(ids: string[], next: "dismissed" | "inbox") {
    busy = true;
    try {
      const response = await fetch("/api/source-drafts/status", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids, status: next }) });
      if (!response.ok) { toast.error("Draft gagal diperbarui."); return; }
      drafts = drafts.filter((draft) => !ids.includes(draft.id));
      total = Math.max(0, total - ids.length);
      selected = selected.filter((id) => !ids.includes(id));
      if (next === "dismissed") toast.success(ids.length === 1 ? "Draft diabaikan." : `${ids.length} draft diabaikan.`, { action: { label: "Urungkan", onClick: () => void undoDismiss(ids) } });
      else toast.success("Draft dikembalikan ke Baru.");
    } finally { busy = false; }
  }
  async function undoDismiss(ids: string[]) {
    await fetch("/api/source-drafts/status", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids, status: "inbox" }) });
    await load();
  }

  const allSelected = $derived(status === "inbox" && drafts.length > 0 && drafts.every((draft) => selected.includes(draft.id)));
  function toggleAll(on: boolean) { selected = on ? drafts.slice(0, 10).map((draft) => draft.id) : []; }
  function toggle(id: string, on: boolean) {
    if (on && selected.length >= 10) { toast.info("Pilih maksimal 10 draft sekaligus."); return; }
    selected = on ? [...selected, id] : selected.filter((value) => value !== id);
  }
</script>

<svelte:head><title>Draft sumber · Mokusocial</title></svelte:head>

<div data-slot="page" class="grid gap-4">
  <PageHeader title="Draft sumber" description="Artikel terbaru dari sumber otomatis. Pilih yang menarik untuk dijadikan konten; yang lain abaikan saja. Caption AI baru dibuat setelah dijadikan konten.">
    {#snippet actions()}{#if data.canManageSources}<Button variant="outline" href="/sources"><Icon name="sources" />Kelola sumber</Button>{/if}{/snippet}
  </PageHeader>

  {#if !data.monitors.length}
    <Alert.Root><Icon name="info" /><Alert.Description>Belum ada sumber otomatis di workspace ini. {data.canManageSources ? "Tambahkan di halaman Sumber otomatis." : "Minta admin workspace menambahkannya."}</Alert.Description></Alert.Root>
  {/if}

  <div class="flex flex-wrap items-center gap-2">
    <div class="bg-muted grid h-9 grid-cols-3 rounded-lg p-[3px]" role="tablist" aria-label="Status draft">
      {#each TABS as [id, label] (id)}
        <button type="button" role="tab" aria-selected={status === id} onclick={() => { status = id; void load(); }} class="text-muted-foreground aria-selected:bg-background aria-selected:text-foreground rounded-md px-3 text-sm font-medium whitespace-nowrap aria-selected:shadow-sm">{label}{id === "inbox" && inboxTotal ? ` (${inboxTotal})` : ""}</button>
      {/each}
    </div>
    <NativeSelect.Root class="w-52" aria-label="Sumber" bind:value={monitorId} onchange={() => load()}>
      <NativeSelect.Option value="">Semua sumber</NativeSelect.Option>
      {#each data.monitors as monitor (monitor.id)}<NativeSelect.Option value={monitor.id}>{monitor.label}{monitor.inbox ? ` (${monitor.inbox})` : ""}</NativeSelect.Option>{/each}
    </NativeSelect.Root>
    <Input class="w-56" type="search" placeholder="Cari judul…" bind:value={q} oninput={search} aria-label="Cari judul" />
    <span class="text-muted-foreground ms-auto text-sm tabular-nums">{total} draft</span>
  </div>

  {#if status === "inbox" && drafts.length}
    <div class={cn("bg-background/95 sticky top-0 z-10 flex flex-wrap items-center gap-3 rounded-lg border px-3 py-2", selected.length && "border-foreground/40 shadow-sm")}>
      <label class="flex items-center gap-2 text-sm"><Checkbox checked={allSelected} onCheckedChange={(on) => toggleAll(on === true)} aria-label="Pilih 10 teratas" />{selected.length ? `${selected.length} dipilih` : "Pilih"}</label>
      {#if selected.length}
        <Button size="sm" disabled={busy} onclick={() => toContent(selected)}><Icon name="plus" size={15} />Jadikan konten ({selected.length})</Button>
        <Button size="sm" variant="ghost" disabled={busy} onclick={() => setStatus(selected, "dismissed")}>Abaikan</Button>
      {/if}
    </div>
  {/if}

  {#if drafts.length}
    <ul class="grid gap-2">
      {#each drafts as draft (draft.id)}
        <li class={cn("bg-card flex gap-3 rounded-xl border p-3", selected.includes(draft.id) && "border-foreground/60")}>
          {#if status === "inbox"}<Checkbox class="mt-1" checked={selected.includes(draft.id)} onCheckedChange={(on) => toggle(draft.id, on === true)} aria-label={`Pilih ${decode(draft.title) || "draft"}`} />{/if}
          <div class="grid min-w-0 flex-1 gap-1">
            <div class="text-muted-foreground flex flex-wrap items-center gap-x-2 text-xs"><span class="text-foreground font-medium">{draft.source}</span><span>·</span><span>{when(draft.publishedAt || draft.createdAt)}</span>{#if host(draft.url)}<span>·</span><span class="truncate">{host(draft.url)}</span>{/if}</div>
            {#if draft.url}
              <a href={draft.url} target="_blank" rel="noopener noreferrer" class="text-foreground font-medium leading-snug no-underline hover:underline">{decode(draft.title) || draft.url}<Icon name="external-link" size={12} class="text-muted-foreground ms-1 inline align-baseline" /></a>
            {:else}
              <span class="font-medium leading-snug">{decode(draft.title)}</span>
            {/if}
            {#if draft.summary}<p class="text-muted-foreground line-clamp-2 text-sm">{decode(draft.summary)}</p>{/if}
          </div>
          <div class="flex shrink-0 flex-col items-end gap-1.5 sm:flex-row sm:items-start">
            {#if status === "inbox"}
              <Button size="sm" disabled={busy} onclick={() => toContent([draft.id])}>Jadikan konten</Button>
              <Button size="sm" variant="ghost" disabled={busy} onclick={() => setStatus([draft.id], "dismissed")}>Abaikan</Button>
            {:else if status === "dismissed"}
              <Button size="sm" variant="outline" disabled={busy} onclick={() => setStatus([draft.id], "inbox")}>Kembalikan</Button>
            {:else if draft.contentId}
              <Button size="sm" variant="outline" href={`/content/${draft.contentId}`}>Buka konten</Button>
            {/if}
          </div>
        </li>
      {/each}
    </ul>
    {#if drafts.length < total}
      <Button variant="outline" class="justify-self-center" disabled={loading} onclick={() => load(false)}>{loading ? "Memuat…" : "Muat lagi"}</Button>
    {/if}
  {:else if !loading}
    <p class="text-muted-foreground rounded-xl border border-dashed p-8 text-center text-sm">
      {status === "inbox" ? "Belum ada draft baru. Artikel baru dari sumber otomatis muncul di sini." : status === "created" ? "Belum ada draft yang dijadikan konten." : "Tidak ada draft yang diabaikan."}
    </p>
  {/if}
</div>
