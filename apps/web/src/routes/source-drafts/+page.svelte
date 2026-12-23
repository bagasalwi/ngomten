<script lang="ts">
  import { invalidateAll } from "$app/navigation";
  import { page } from "$app/stores";
  import { DEFAULT_TIME_ZONE } from "@ngomten/shared/src/timezone";
  import { onMount, untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import * as NativeSelect from "$lib/components/ui/native-select/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Checkbox } from "$lib/components/ui/checkbox/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { cn } from "$lib/utils.js";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import ScaledPreview from "$lib/components/ScaledPreview.svelte";
  import EditorialPreview from "$lib/components/EditorialPreview.svelte";
  import { templatesForFormat } from "$lib/output-formats";
  import { imageDesignForTemplate, resolveTemplateConfig, templatePreviewSample } from "@ngomten/template-engine";

  type Draft = { id: string; monitorId: string; url: string | null; title: string | null; summary: string | null; publishedAt: string | null; status: string; contentId: string | null; createdAt: string; source: string; kind: string; others?: Array<{ id: string; url: string | null; title: string | null; source: string }> };
  type Status = "inbox" | "created" | "dismissed";
  type TemplateRow = { id: string; name: string; isActive: boolean; defaultConfig: Record<string, any> };
  type Topic = { label: string; sources: number; articles: number; latestAt: string; leadId: string; drafts: Array<{ id: string; title: string | null; url: string | null; source: string; status: string; at: string; duplicateOf: string | null }> };
  let { data }: { data: { drafts: Draft[]; total: number; monitorId: string; monitors: Array<{ id: string; label: string; inbox: number }>; canManageSources: boolean; paused?: boolean; templates: TemplateRow[]; topics: Topic[] } } = $props();

  let status = $state<Status>("inbox");
  let monitorId = $state(untrack(() => data.monitorId));
  let q = $state("");
  let drafts = $state<Draft[]>(untrack(() => data.drafts));
  let total = $state(untrack(() => data.total));
  let loading = $state(false);
  let busy = $state(false);
  let selected = $state<string[]>([]);
  const inboxTotal = $derived(data.monitors.reduce((sum, monitor) => sum + monitor.inbox, 0));

  /** The "Sumber otomatis" switch is off: nothing new can come in, so the page says so and offers it. */
  let paused = $state(untrack(() => Boolean(data.paused)));
  let switching = $state(false);
  async function turnOn() {
    switching = true;
    try {
      const response = await fetch("/api/source-monitors/pause", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ paused: false }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Belum bisa dinyalakan. Coba lagi.");
      paused = Boolean(payload.paused);
      // The menu shows this page only while the sources run.
      void invalidateAll();
      toast.success("Sumber otomatis dinyalakan. Artikel baru masuk sesuai jadwal tiap sumber.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Belum bisa dinyalakan. Coba lagi.");
    } finally {
      switching = false;
    }
  }

  // --- "Topik ramai": subjects three or more sources wrote about in the last 48 hours ---
  let topics = $state<Topic[]>(untrack(() => data.topics));
  let allTopics = $state(false);
  const shownTopics = $derived(allTopics ? topics : topics.slice(0, 3));
  /** The 🔥 on a row: the topic a draft belongs to. */
  const topicOf = $derived(new Map(topics.flatMap((topic) => topic.drafts.map((draft) => [draft.id, topic] as const))));
  /** The topic's rows still in Baru (a story's other sites follow their first draft). */
  const inboxIds = (topic: Topic) => topic.drafts.filter((draft) => draft.status === "inbox" && !draft.duplicateOf).map((draft) => draft.id);
  function dropTopics(ids: string[]) { topics = topics.filter((topic) => !ids.includes(topic.leadId)); }
  function bedahTopic(topic: Topic) {
    pickTitle = `Bedah: ${topic.label}`;
    pickRelated = topic.drafts.filter((draft) => draft.id !== topic.leadId).map((draft) => draft.id).slice(0, 8);
    pickBedah = true;
    pickIds = [topic.leadId];
    pickOpen = true;
  }

  // From the dashboard's "Topik hari ini": ?topic=<lead draft> opens Bedah for that topic once.
  onMount(() => {
    const lead = new URL(location.href).searchParams.get("topic");
    if (!lead) return;
    const topic = topics.find((item) => item.leadId === lead || item.drafts.some((draft) => draft.id === lead));
    const url = new URL(location.href); url.searchParams.delete("topic");
    history.replaceState(history.state, "", url);
    if (topic) { bedahTopic(topic); return; }
    // A topic of two sources (the dashboard counts those) is not one of Topik ramai: Bedah its lead draft.
    pickTitle = "Bedah"; pickRelated = []; pickBedah = true; pickIds = [lead]; pickOpen = true;
  });

  const TABS: Array<[Status, string]> = [["inbox", "Baru"], ["created", "Sudah jadi konten"], ["dismissed", "Diabaikan"]];
  const timeZone = $derived(String($page.data?.timeZone || DEFAULT_TIME_ZONE));
  const when = (value: string | null) => {
    if (!value) return "";
    const minutes = Math.round((Date.now() - new Date(value).getTime()) / 60_000);
    if (minutes < 60) return `${Math.max(1, minutes)} menit lalu`;
    if (minutes < 24 * 60) return `${Math.round(minutes / 60)} jam lalu`;
    return new Date(value).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone });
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

  // --- "Jadikan konten": pick the template first, then Bedah (or skip and pick it in the editor) ---
  let pickIds = $state<string[]>([]);
  let pickOpen = $state(false);
  let pickFormat = $state<"carousel" | "single">("carousel");
  let pickTemplate = $state("");
  let pickBedah = $state(true);
  let pickTitle = $state("");
  let pickRelated = $state<string[]>([]);
  const pickChoices = $derived(templatesForFormat(pickFormat, data.templates).filter((template) => imageDesignForTemplate(template.id)));
  $effect.pre(() => { if (!pickChoices.some((template) => template.id === pickTemplate)) pickTemplate = pickChoices[0]?.id || ""; });
  const pickStyle = (id: string) => { const config = resolveTemplateConfig(id, data.templates.find((template) => template.id === id)?.defaultConfig) as Record<string, any>; return { ...config, ...(config.editorialStyle || {}) }; };
  const pickRatio = (id: string) => `${pickStyle(id).width || 1080} / ${pickStyle(id).height || 1350}`;
  function startToContent(ids: string[]) { pickTitle = ""; pickRelated = []; pickIds = ids; pickOpen = true; }

  async function toContent(ids: string[], plan: { outputs: Array<{ format: string; templateId: string }>; bedah: boolean } | null = null) {
    busy = true;
    pickOpen = false;
    try {
      const related = pickRelated.length ? { related: pickRelated } : {};
      const response = await fetch("/api/source-drafts/content", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids, ...(plan || {}), ...related }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) { toast.error(body.error || "Konten gagal dibuat."); return; }
      const done = (body.results || []).filter((result: any) => result.contentId);
      const failed = (body.results || []).filter((result: any) => result.error);
      drafts = drafts.filter((draft) => !done.some((result: any) => result.id === draft.id));
      dropTopics(done.map((result: any) => result.id));
      total = Math.max(0, total - done.length);
      selected = selected.filter((id) => !done.some((result: any) => result.id === id));
      const doing = plan?.bedah ? "Artikel sedang dibedah, lalu caption ditulis." : "Caption sedang ditulis.";
      if (done.length === 1) toast.success(`Konten dibuat. ${doing}`, { action: { label: "Buka", onClick: () => (location.href = `/content/${done[0].contentId}`) } });
      else if (done.length) toast.success(`${done.length} konten dibuat. ${doing}`, { action: { label: "Lihat Konten", onClick: () => (location.href = "/content") } });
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
      if (next === "dismissed") topics = topics.filter((topic) => !inboxIds(topic).every((id) => ids.includes(id)));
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

<svelte:head><title>Draft sumber · Ngomten</title></svelte:head>

<div data-slot="page" class="grid gap-4">
  <PageHeader title="Draft sumber" description="Artikel terbaru dari sumber otomatis. Pilih yang menarik untuk dijadikan konten; yang lain abaikan saja. Berita yang sama dari beberapa media digabung; draft lebih dari 3 hari otomatis diabaikan.">
    {#snippet actions()}{#if data.canManageSources}<Button variant="outline" href="/sources"><Icon name="sources" />Kelola sumber</Button>{/if}{/snippet}
  </PageHeader>

  {#if !data.monitors.length}
    <Alert.Root><Icon name="info" /><Alert.Description>Belum ada sumber otomatis di workspace ini. {data.canManageSources ? "Tambahkan di halaman Sumber otomatis." : "Minta admin workspace menambahkannya."}</Alert.Description></Alert.Root>
  {:else if paused}
    <Alert.Root data-testid="drafts-paused">
      <Icon name="pause" />
      <Alert.Title>Sumber otomatis sedang mati</Alert.Title>
      <Alert.Description>
        <p>Tidak ada artikel baru yang masuk sampai dinyalakan. {data.canManageSources ? "Draft yang sudah ada tetap bisa dipakai." : "Minta admin workspace menyalakannya; draft yang sudah ada tetap bisa dipakai."}</p>
        {#if data.canManageSources}<Button variant="outline" size="sm" class="mt-2" onclick={turnOn} disabled={switching}>{switching ? "Menyalakan…" : "Nyalakan"}</Button>{/if}
      </Alert.Description>
    </Alert.Root>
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

  {#if status === "inbox" && !monitorId && !q.trim() && topics.length}
    <section class="grid gap-2" aria-labelledby="topik-ramai">
      <div class="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <h2 id="topik-ramai" class="text-sm font-semibold whitespace-nowrap">🔥 Topik ramai</h2>
        <p class="text-muted-foreground text-xs">Ditulis 3 media atau lebih dalam 48 jam terakhir.</p>
      </div>
      <ul class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {#each shownTopics as topic (topic.leadId)}
          {@const lead = topic.drafts.find((draft) => draft.id === topic.leadId)}
          <li class="bg-card grid content-start gap-1.5 rounded-xl border p-3">
            <div class="text-muted-foreground flex flex-wrap items-center gap-x-1.5 text-xs tabular-nums"><span class="text-foreground font-medium">{topic.sources} media</span><span>·</span><span>{topic.articles} artikel</span><span>·</span><span>{when(topic.latestAt)}</span></div>
            <strong class="leading-snug font-semibold">{topic.label}</strong>
            {#if lead}<p class="text-muted-foreground line-clamp-2 text-sm">{decode(lead.title)}</p>{/if}
            <details class="text-xs">
              <summary class="text-muted-foreground hover:text-foreground w-fit cursor-pointer">Lihat {topic.articles} artikel</summary>
              <ul class="mt-1.5 grid max-h-48 gap-1 overflow-y-auto ps-3">
                {#each topic.drafts as other (other.id)}
                  <li class="text-muted-foreground"><span class="text-foreground font-medium">{other.source}</span> · {#if other.url}<a href={other.url} target="_blank" rel="noopener noreferrer" class="hover:underline">{decode(other.title) || other.url}</a>{:else}{decode(other.title)}{/if}{#if other.status !== "inbox"}{" "}<span class="italic">({other.status === "dismissed" ? "diabaikan" : "sudah jadi konten"})</span>{/if}</li>
                {/each}
              </ul>
            </details>
            <div class="mt-auto flex flex-wrap gap-1.5 pt-1">
              <Button size="sm" disabled={busy} onclick={() => bedahTopic(topic)}>Bedah</Button>
              <Button size="sm" variant="ghost" disabled={busy} onclick={() => setStatus(inboxIds(topic), "dismissed")}>Abaikan topik</Button>
            </div>
          </li>
        {/each}
      </ul>
      {#if topics.length > 3}
        <Button variant="ghost" size="sm" class="justify-self-start" onclick={() => (allTopics = !allTopics)}>{allTopics ? "Tampilkan lebih sedikit" : `Tampilkan semua (${topics.length})`}</Button>
      {/if}
    </section>
  {/if}

  {#if status === "inbox" && drafts.length}
    <div class={cn("bg-background/95 sticky top-0 z-10 flex flex-wrap items-center gap-3 rounded-lg border px-3 py-2", selected.length && "border-foreground/40 shadow-sm")}>
      <label class="flex items-center gap-2 text-sm"><Checkbox checked={allSelected} onCheckedChange={(on) => toggleAll(on === true)} aria-label="Pilih 10 teratas" />{selected.length ? `${selected.length} dipilih` : "Pilih"}</label>
      {#if selected.length}
        <Button size="sm" disabled={busy} onclick={() => startToContent(selected)}><Icon name="plus" size={15} />Jadikan konten ({selected.length})</Button>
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
            <div class="text-muted-foreground flex flex-wrap items-center gap-x-2 text-xs">{#if status === "inbox" && topicOf.get(draft.id)}<span class="text-foreground font-medium" title={`Topik ramai: ${topicOf.get(draft.id)?.label}`}>🔥 Ramai · {topicOf.get(draft.id)?.sources} media</span><span>·</span>{/if}<span class="text-foreground font-medium">{draft.source}</span><span>·</span><span>{when(draft.publishedAt || draft.createdAt)}</span>{#if host(draft.url)}<span>·</span><span class="truncate">{host(draft.url)}</span>{/if}</div>
            {#if draft.url}
              <a href={draft.url} target="_blank" rel="noopener noreferrer" class="text-foreground font-medium leading-snug no-underline hover:underline">{decode(draft.title) || draft.url}<Icon name="external-link" size={12} class="text-muted-foreground ms-1 inline align-baseline" /></a>
            {:else}
              <span class="font-medium leading-snug">{decode(draft.title)}</span>
            {/if}
            {#if draft.summary}<p class="text-muted-foreground line-clamp-2 text-sm">{decode(draft.summary)}</p>{/if}
            {#if draft.others?.length}
              <details class="text-xs">
                <summary class="text-muted-foreground hover:text-foreground w-fit cursor-pointer">+{draft.others.length} sumber lain: {[...new Set(draft.others.map((other) => other.source))].slice(0, 3).join(", ")}{new Set(draft.others.map((other) => other.source)).size > 3 ? "…" : ""}</summary>
                <ul class="mt-1.5 grid gap-1 ps-3">
                  {#each draft.others as other (other.id)}
                    <li class="text-muted-foreground"><span class="text-foreground font-medium">{other.source}</span> · {#if other.url}<a href={other.url} target="_blank" rel="noopener noreferrer" class="hover:underline">{decode(other.title) || other.url}</a>{:else}{decode(other.title)}{/if}</li>
                  {/each}
                </ul>
              </details>
            {/if}
          </div>
          <div class="flex shrink-0 flex-col items-end gap-1.5 sm:flex-row sm:items-start">
            {#if status === "inbox"}
              <Button size="sm" disabled={busy} onclick={() => startToContent([draft.id])}>Jadikan konten</Button>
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
      {status === "inbox" ? paused ? "Tidak ada draft yang menunggu." : "Belum ada draft baru. Artikel baru dari sumber otomatis muncul di sini." : status === "created" ? "Belum ada draft yang dijadikan konten." : "Tidak ada draft yang diabaikan."}
    </p>
  {/if}
</div>

<Dialog.Root bind:open={pickOpen}>
  <Dialog.Content class="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
    <Dialog.Header>
      <Dialog.Title>{pickTitle || `Jadikan konten${pickIds.length > 1 ? ` (${pickIds.length})` : ""}`}</Dialog.Title>
      <Dialog.Description>Pilih template dulu. Bedah membaca artikelnya, mengecek fakta di web, lalu mengisi teks dan gambar halaman.{pickRelated.length ? ` Judul ${pickRelated.length} artikel lain di topik ini ikut jadi bahan.` : ""}</Dialog.Description>
    </Dialog.Header>
    <div class="grid gap-4">
      <div class="seg w-fit" role="group" aria-label="Format">
        <button type="button" aria-pressed={pickFormat === "carousel"} onclick={() => (pickFormat = "carousel")}>Carousel</button>
        <button type="button" aria-pressed={pickFormat === "single"} onclick={() => (pickFormat = "single")}>Gambar tunggal</button>
      </div>
      {#if pickChoices.length}
        <div class="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Template">
          {#each pickChoices as template (template.id)}
            {@const design = imageDesignForTemplate(template.id)}
            <button type="button" role="radio" aria-checked={pickTemplate === template.id} onclick={() => (pickTemplate = template.id)}
              class={cn("bg-card hover:border-foreground/30 grid min-w-0 content-start gap-2 rounded-lg border p-2 text-left", pickTemplate === template.id && "border-foreground ring-foreground ring-1")}>
              <span class="pointer-events-none block overflow-hidden rounded-md" aria-hidden="true">
                <ScaledPreview baseWidth={240} ratio={pickRatio(template.id)}><EditorialPreview input={{ design: design as any, ...templatePreviewSample(template.id, { headline: "Judul berita di sini", category: "KULTUR", source: "Sumber" }), style: pickStyle(template.id) }} /></ScaledPreview>
              </span>
              <strong class="block truncate text-xs font-semibold">{template.name}</strong>
            </button>
          {/each}
        </div>
      {:else}
        <p class="text-muted-foreground text-sm">Belum ada template {pickFormat === "carousel" ? "carousel" : "gambar tunggal"} yang aktif di workspace ini.</p>
      {/if}
      <label class="flex items-start gap-2 text-sm">
        <Checkbox checked={pickBedah} onCheckedChange={(on) => (pickBedah = on === true)} class="mt-0.5" />
        <span class="grid gap-0.5"><span class="font-medium">Bedah artikel dengan AI</span><span class="text-muted-foreground text-xs">Isi halaman dan gambar diambil dari artikel, fakta dicek di web. Bahan dari artikel disimpan terpisah dari caption di tab Sumber.</span></span>
      </label>
    </div>
    <Dialog.Footer class="gap-2">
      <Button variant="ghost" disabled={busy} onclick={() => toContent(pickIds)}>Lewati, pilih template nanti</Button>
      <Button disabled={busy || !pickTemplate} onclick={() => toContent(pickIds, { outputs: [{ format: pickFormat, templateId: pickTemplate }], bedah: pickBedah })}><Icon name="plus" size={15} />Buat konten</Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
