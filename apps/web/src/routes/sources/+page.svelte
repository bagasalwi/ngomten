<script lang="ts">
  import { invalidateAll } from "$app/navigation";
  import { onDestroy, untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import StatusBadge, { TONE_FROM_COLOR } from "$lib/components/StatusBadge.svelte";
  import OutputFormatPicker from "$lib/components/OutputFormatPicker.svelte";
  import WeeklyReleasesCard from "$lib/components/WeeklyReleasesCard.svelte";
  import * as Card from "$lib/components/ui/card/index.js";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import * as Empty from "$lib/components/ui/empty/index.js";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import * as NativeSelect from "$lib/components/ui/native-select/index.js";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Checkbox } from "$lib/components/ui/checkbox/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { Textarea } from "$lib/components/ui/textarea/index.js";
  import { Switch } from "$lib/components/ui/switch/index.js";
  import { confirmAction } from "$lib/confirm.svelte";
  import { cn } from "$lib/utils.js";
  import { OUTPUT_FORMATS, templatesForFormat, type OutputRequest } from "$lib/output-formats";

  let { data } = $props();

  type Kind = "youtube" | "rss" | "x" | "tiktok";
  type KindInfo = { kind: Kind; enabled: boolean; beta?: boolean; note?: string };
  type Monitor = {
    id: string; label: string; kind: Kind; target: string; isActive: boolean; intervalMinutes: number;
    options: Record<string, any>; nextCheckAt: string | Date | null; lastCheckedAt: string | Date | null;
    lastSeenAt: string | Date | null; lastError: string | null; initializedAt: string | Date | null;
    createdAt: string | Date; counts: { created: number; failed: number; inbox?: number; lastCreatedAt: string | Date | null };
  };
  type Form = { kind: Kind; target: string; label: string; intervalMinutes: number; maxPerRun: number; context: string; keywords: string; autoContent: boolean; outputs: OutputRequest[]; shortsOnly: boolean; includeReplies: boolean; backfill: boolean };

  const KIND_META: Record<Kind, { label: string; icon: string; targetLabel: string; placeholder: string; hint: string }> = {
    youtube: { label: "YouTube", icon: "youtube", targetLabel: "Channel YouTube", placeholder: "@namachannel atau https://www.youtube.com/@…", hint: "Handle, link channel, atau ID channel (UC…). Dibaca dari feed RSS resmi YouTube." },
    rss: { label: "RSS / Atom", icon: "rss", targetLabel: "URL feed", placeholder: "https://situs-berita.com/feed", hint: "Link post X/YouTube/TikTok/Facebook di feed diimpor seperti \"Dari link\"; artikel lain jadi konten teks." },
    x: { label: "X", icon: "x", targetLabel: "Akun X", placeholder: "@username", hint: "Post baru dari akun ini. Balasan dan repost dilewati kecuali dicentang." },
    tiktok: { label: "TikTok", icon: "tiktok", targetLabel: "Akun TikTok", placeholder: "@username", hint: "Video baru dari akun publik." },
  };
  const INTERVALS = [15, 30, 60, 120, 360, 720, 1440];

  let monitors = $state<Monitor[]>(untrack(() => (data.monitors || []) as Monitor[]));
  const kinds = $derived((data.kinds || []) as KindInfo[]);
  let busyId = $state("");
  let refreshTimers: ReturnType<typeof setTimeout>[] = [];

  let formOpen = $state(false);
  let editing = $state<Monitor | null>(null);
  let form = $state<Form>(emptyForm());
  let formError = $state("");
  let formPending = $state(false);

  const activeCount = $derived(monitors.filter((monitor) => monitor.isActive).length);
  const createdTotal = $derived(monitors.reduce((total, monitor) => total + (monitor.counts?.created || 0), 0));
  const selectedKind = $derived(kinds.find((info) => info.kind === form.kind));
  const meta = $derived(KIND_META[form.kind]);

  function emptyForm(): Form {
    return { kind: "youtube", target: "", label: "", intervalMinutes: 60, maxPerRun: 3, context: "", keywords: "", autoContent: false, outputs: [], shortsOnly: false, includeReplies: false, backfill: false };
  }

  function intervalLabel(minutes: number): string {
    if (minutes % 1440 === 0) return minutes === 1440 ? "Setiap hari" : `Setiap ${minutes / 1440} hari`;
    if (minutes % 60 === 0) return minutes === 60 ? "Setiap jam" : `Setiap ${minutes / 60} jam`;
    return `Setiap ${minutes} menit`;
  }

  function shortInterval(minutes: number): string {
    if (minutes % 1440 === 0) return `${minutes / 1440} hari`;
    if (minutes % 60 === 0) return `${minutes / 60} jam`;
    return `${minutes} menit`;
  }

  const relative = new Intl.RelativeTimeFormat("id", { numeric: "auto" });
  function ago(value: string | Date | null | undefined): string {
    if (!value) return "belum pernah";
    const seconds = (new Date(value).getTime() - Date.now()) / 1000;
    if (!Number.isFinite(seconds)) return "belum pernah";
    const abs = Math.abs(seconds);
    if (abs < 45) return seconds < 0 ? "baru saja" : "sebentar lagi";
    if (abs < 3600) return relative.format(Math.round(seconds / 60), "minute");
    if (abs < 86400) return relative.format(Math.round(seconds / 3600), "hour");
    return relative.format(Math.round(seconds / 86400), "day");
  }

  function status(monitor: Monitor): { tone: string; label: string } {
    // While the page's own switch is off nothing is checked, whatever a source says for itself.
    if (paused || !monitor.isActive) return { tone: "secondary", label: "Dijeda" };
    if (monitor.lastError) return { tone: "red", label: "Perlu dicek" };
    if (!monitor.initializedAt) return { tone: "blue", label: "Menyiapkan" };
    return { tone: "green", label: "Aktif" };
  }

  function displayTarget(monitor: Monitor): string {
    return monitor.kind === "x" || monitor.kind === "tiktok" ? `@${monitor.target}` : monitor.target;
  }

  async function reload() {
    try {
      const response = await fetch("/api/source-monitors", { cache: "no-store" });
      if (!response.ok) return;
      const payload = await response.json();
      monitors = payload.monitors || [];
    } catch { /* keep the current list */ }
  }

  /** The worker picks a check up within seconds; refresh a few times so the result appears. */
  function scheduleRefresh() {
    refreshTimers.forEach(clearTimeout);
    refreshTimers = [4000, 10000, 20000, 40000].map((delay) => setTimeout(reload, delay));
  }
  onDestroy(() => refreshTimers.forEach(clearTimeout));

  function openCreate() {
    editing = null;
    const firstEnabled = kinds.find((info) => info.enabled)?.kind || "youtube";
    form = { ...emptyForm(), kind: firstEnabled };
    formError = "";
    formOpen = true;
  }

  function outputSummary(outputs: OutputRequest[]) {
    return outputs.map((output) => {
      const format = OUTPUT_FORMATS.find((item) => item.id === output.format)?.label || output.format;
      const template = (templatesForFormat(output.format, data.workspaceTemplates).find((item) => item.id === output.templateId) || templatesForFormat(output.format).find((item) => item.id === output.templateId))?.name;
      return template ? `${format} (${template})` : format;
    }).join(" · ");
  }

  function openEdit(monitor: Monitor) {
    editing = monitor;
    const options = monitor.options || {};
    form = {
      kind: monitor.kind, target: displayTarget(monitor), label: monitor.label, intervalMinutes: monitor.intervalMinutes,
      maxPerRun: options.maxPerRun || 3, context: options.context || "", keywords: Array.isArray(options.keywords) ? options.keywords.join(", ") : "", autoContent: options.autoContent === true, outputs: Array.isArray(options.outputs) ? options.outputs : [], shortsOnly: Boolean(options.shortsOnly),
      includeReplies: Boolean(options.includeReplies), backfill: false,
    };
    formError = "";
    formOpen = true;
  }

  async function submitForm(event: SubmitEvent) {
    event.preventDefault();
    formPending = true;
    formError = "";
    const body = {
      ...(editing ? {} : { kind: form.kind }),
      target: form.target,
      label: form.label,
      intervalMinutes: Number(form.intervalMinutes),
      options: {
        maxPerRun: Number(form.maxPerRun), context: form.context, keywords: form.keywords, autoContent: form.autoContent, outputs: form.outputs, shortsOnly: form.shortsOnly,
        includeReplies: form.includeReplies, ...(editing ? {} : { backfill: form.backfill }),
      },
    };
    try {
      const response = await fetch(editing ? `/api/source-monitors/${editing.id}` : "/api/source-monitors", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        formError = payload.error || payload.message || "Sumber tidak dapat disimpan.";
        return;
      }
      const preview = payload.preview;
      toast.success(editing
        ? `Perubahan untuk ${payload.monitor.label} disimpan.`
        : preview?.itemCount
          ? `${payload.monitor.label} dipantau. ${preview.itemCount} post terbaca; ${form.backfill ? "3 terbaru sedang dibuat sebagai Draft." : "post baru setelah ini masuk otomatis sebagai Draft."}`
          : `${payload.monitor.label} dipantau. Post baru masuk otomatis sebagai Draft.`);
      formOpen = false;
      await reload();
      scheduleRefresh();
    } catch (error) {
      formError = error instanceof Error ? error.message : "Sumber tidak dapat disimpan.";
    } finally {
      formPending = false;
    }
  }

  async function checkNow(monitor: Monitor) {
    busyId = monitor.id;
    try {
      const response = await fetch(`/api/source-monitors/${monitor.id}/check`, { method: "POST" });
      const payload = await response.json().catch(() => ({}));
      if (response.ok) {
        toast.success(`Pengecekan ${monitor.label} dijadwalkan. Hasilnya muncul di sini dalam beberapa saat.`);
        scheduleRefresh();
      } else {
        toast.error(payload.error || "Pengecekan tidak dapat dijadwalkan.");
      }
    } finally {
      busyId = "";
    }
  }

  // The workspace switch: off stops every check (monitors keep their own Jeda/Lanjutkan state).
  let paused = $state(false);
  $effect(() => { paused = Boolean(data.paused); });
  let switching = $state(false);
  async function setPaused(next: boolean) {
    switching = true;
    const before = paused;
    paused = next;
    try {
      const response = await fetch("/api/source-monitors/pause", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ paused: next }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Sakelar gagal diubah.");
      paused = Boolean(payload.paused);
      // The menu shows Draft sumber only while this is on.
      void invalidateAll();
      toast.success(paused ? "Sumber otomatis dimatikan. Tidak ada sumber yang dicek sampai dinyalakan lagi." : "Sumber otomatis dinyalakan. Sumber dicek lagi sesuai jadwalnya.");
    } catch (error) {
      paused = before;
      toast.error(error instanceof Error ? error.message : "Sakelar gagal diubah.");
    } finally {
      switching = false;
    }
  }

  async function toggleActive(monitor: Monitor) {
    busyId = monitor.id;
    try {
      const response = await fetch(`/api/source-monitors/${monitor.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !monitor.isActive }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast.error(payload.error || "Status sumber tidak dapat diubah.");
        return;
      }
      toast.success(monitor.isActive ? `${monitor.label} dijeda.` : `${monitor.label} dipantau lagi.`);
      await reload();
    } finally {
      busyId = "";
    }
  }

  async function deleteMonitor(monitor: Monitor) {
    const confirmed = await confirmAction({
      title: `Hapus ${monitor.label}?`,
      description: "Sumber berhenti dipantau dan riwayatnya dihapus. Konten yang sudah dibuat tetap ada di Content.",
      confirmLabel: "Hapus sumber",
      destructive: true,
    });
    if (!confirmed) return;
    const response = await fetch(`/api/source-monitors/${monitor.id}`, { method: "DELETE" });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      toast.error(payload.error || "Sumber tidak dapat dihapus.");
      return;
    }
    toast.success(`${monitor.label} dihapus. Konten yang sudah dibuat tetap ada di Content.`);
    monitors = monitors.filter((item) => item.id !== monitor.id);
  }
</script>

<svelte:head>
  <title>Sumber otomatis · Ngomten</title>
</svelte:head>

<div data-slot="page" class="grid gap-6">
  <PageHeader title="Sumber otomatis" description="Pantau channel, feed, dan akun. Post baru masuk ke Content sebagai Draft lengkap dengan media dan caption AI.">
    {#snippet actions()}
      <label class="flex items-center gap-2 text-sm font-medium" data-testid="sources-switch">
        <Switch checked={!paused} onCheckedChange={(checked) => void setPaused(!checked)} disabled={switching || Boolean(data.setupError)} aria-label="Sumber otomatis" />
        <span>{paused ? "Mati" : "Aktif"}</span>
      </label>
      <!-- An empty list has this button in the middle; one is enough. -->
      {#if monitors.length || data.setupError}<Button onclick={openCreate} disabled={Boolean(data.setupError)}><Icon name="plus" />Tambah sumber</Button>{/if}
    {/snippet}
  </PageHeader>

  {#if paused && !data.setupError}
    <Alert.Root data-testid="sources-paused">
      <Icon name="pause" />
      <Alert.Title>Sumber otomatis dimatikan</Alert.Title>
      <Alert.Description>Tidak ada sumber yang dicek dan tidak ada draft sumber baru yang masuk. Daftar sumber dan Draft sumber yang sudah ada tetap bisa dipakai. Nyalakan sakelar di atas untuk melanjutkan sesuai jadwal masing-masing.</Alert.Description>
    </Alert.Root>
  {/if}

  {#if data.setupError}
    <Alert.Root class="border-amber-500/50"><Icon name="alert-triangle" /><Alert.Description>{data.setupError}</Alert.Description></Alert.Root>
  {/if}

  <Card.Root class="gap-0 py-0" role="region" aria-labelledby="sources-heading">
    <Card.Header class="flex items-center justify-between gap-3 border-b py-4">
      <div class="grid gap-1">
        <Card.Title id="sources-heading" class="text-base">Sumber yang dipantau</Card.Title>
        <Card.Description class="tabular-nums">{monitors.length} sumber · {paused ? "semuanya dijeda" : `${activeCount} aktif`} · {createdTotal} konten dibuat</Card.Description>
      </div>
      {#if monitors.length}
        <Button variant="ghost" size="sm" onclick={reload} title="Muat ulang status"><Icon name="refresh" />Muat ulang</Button>
      {/if}
    </Card.Header>

    {#if monitors.length === 0}
      <Empty.Root class="border-0">
        <Empty.Header>
          <Empty.Media variant="icon"><Icon name="rss" /></Empty.Media>
          <Empty.Title>Belum ada sumber</Empty.Title>
          <Empty.Description>Tambahkan channel YouTube, feed berita, atau akun X. Post yang sudah ada tidak diimpor kecuali Anda memintanya.</Empty.Description>
        </Empty.Header>
        {#if !data.setupError}<Empty.Content><Button onclick={openCreate}><Icon name="plus" />Tambah sumber pertama</Button></Empty.Content>{/if}
      </Empty.Root>
    {:else}
      <ul class="divide-y">
        {#each monitors as monitor (monitor.id)}
          {@const badge = status(monitor)}
          <li class="source-row grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 px-6 py-3 md:grid-cols-[auto_minmax(0,1fr)_auto]">
            <span class="bg-muted grid size-10 place-items-center rounded-full border" aria-hidden="true"><Icon name={KIND_META[monitor.kind]?.icon || "rss"} size={20} /></span>
            <div class="grid min-w-0 gap-0.5">
              <div class="flex flex-wrap items-center gap-2">
                <strong class="truncate text-sm font-medium">{monitor.label}</strong>
                <StatusBadge tone={TONE_FROM_COLOR[badge.tone] || "neutral"} label={badge.label} />
              </div>
              <div class="text-muted-foreground truncate font-mono text-xs" title={displayTarget(monitor)}>{KIND_META[monitor.kind]?.label} · {displayTarget(monitor)}{monitor.options?.shortsOnly ? " · Shorts" : ""}</div>
              {#if monitor.options?.keywords?.length}
                <div class="text-muted-foreground truncate text-xs" title={monitor.options.keywords.join(", ")}>Kata kunci: {monitor.options.keywords.slice(0, 6).join(", ")}{monitor.options.keywords.length > 6 ? ` +${monitor.options.keywords.length - 6}` : ""}</div>
              {/if}
              {#if monitor.options?.outputs?.length}
                <div class="text-muted-foreground text-xs">Output: {outputSummary(monitor.options.outputs)}</div>
              {/if}
              <div class="text-muted-foreground text-xs tabular-nums">
                {intervalLabel(monitor.intervalMinutes)} · Dicek {ago(monitor.lastCheckedAt)} · {#if monitor.options?.autoContent}{monitor.counts?.created || 0} konten dibuat{#if monitor.counts?.lastCreatedAt}, terakhir {ago(monitor.counts.lastCreatedAt)}{/if}{:else}<a href={`/source-drafts?monitor=${monitor.id}`}>{monitor.counts?.inbox || 0} di Draft sumber</a>{/if}
              </div>
              {#if monitor.lastError}
                <div class="text-destructive flex items-start gap-1 text-xs [overflow-wrap:anywhere]"><Icon name="alert-triangle" size={14} class="mt-px" />{monitor.lastError}</div>
              {/if}
            </div>
            <!-- Phones: the two text buttons share a row without icons, so the labels fit. -->
            <!-- While the page's switch is off there is nothing to check or to pause: the two come back with it. -->
            <div class={cn("source-row__actions col-span-2 items-center gap-1.5 md:col-span-1 md:flex", paused ? "flex justify-end" : "grid grid-cols-[1fr_1fr_auto_auto]")}>
              {#if !paused}
                <Button variant="outline" onclick={() => checkNow(monitor)} disabled={!monitor.isActive || busyId === monitor.id}>
                  <Icon name="refresh" class={cn("max-md:hidden", busyId === monitor.id && "animate-spin")} />Cek sekarang
                </Button>
                <Button variant="outline" onclick={() => toggleActive(monitor)} disabled={busyId === monitor.id} aria-label={monitor.isActive ? `Jeda ${monitor.label}` : `Lanjutkan ${monitor.label}`}>
                  <Icon name={monitor.isActive ? "pause" : "play"} class="max-md:hidden" />{monitor.isActive ? "Jeda" : "Lanjutkan"}
                </Button>
              {/if}
              <Button variant="ghost" size="icon" onclick={() => openEdit(monitor)} aria-label={`Ubah ${monitor.label}`} title="Ubah"><Icon name="edit" /></Button>
              <Button variant="ghost" size="icon" class="text-muted-foreground hover:bg-destructive/10 hover:text-destructive" onclick={() => deleteMonitor(monitor)} aria-label={`Hapus ${monitor.label}`} title="Hapus"><Icon name="trash" /></Button>
            </div>
          </li>
        {/each}
      </ul>
    {/if}
  </Card.Root>

  <WeeklyReleasesCard overview={data.weeklyReleases} setupError={data.weeklySetupError} />

  <Card.Root role="region" aria-labelledby="sources-help-heading">
    <Card.Header><Card.Title id="sources-help-heading" class="text-base">Cara kerja</Card.Title></Card.Header>
    <Card.Content>
      <ul class="text-muted-foreground grid list-disc gap-1 pl-5 text-sm">
        <li>Setiap sumber dicek sesuai jadwal (paling cepat tiap 15 menit). Satu cek membuat paling banyak sesuai "Maks per cek" (bawaan 3), mulai dari yang terbaru; sisanya dilewati agar library tidak banjir.</li>
        <li>Saat sumber baru ditambahkan, post yang sudah ada hanya ditandai terlihat, kecuali "Ambil 3 terbaru sekarang" dicentang.</li>
        <li>Konten yang sama tidak dibuat dua kali, termasuk jika link-nya sudah pernah diimpor manual.</li>
        {#each kinds.filter((info) => info.note) as info (info.kind)}
          <li><strong class="text-foreground font-medium">{KIND_META[info.kind].label}:</strong> {info.note}</li>
        {/each}
      </ul>
    </Card.Content>
  </Card.Root>
</div>

<Dialog.Root bind:open={formOpen}>
  <Dialog.Content class="max-h-[90vh] overflow-y-auto sm:max-w-2xl" escapeKeydownBehavior={formPending ? "ignore" : "close"} interactOutsideBehavior={formPending ? "ignore" : "close"}>
    <form class="grid gap-5" onsubmit={submitForm}>
      <Dialog.Header>
        <Dialog.Title>{editing ? "Ubah sumber" : "Tambah sumber"}</Dialog.Title>
        <Dialog.Description>{editing ? "Jenis sumber tidak bisa diganti." : "Post baru dari sumber ini dibuat sebagai Draft secara otomatis."}</Dialog.Description>
      </Dialog.Header>
      {#if formError}<Alert.Root variant="destructive"><Icon name="x-circle" /><Alert.Description>{formError}</Alert.Description></Alert.Root>{/if}

      <div class="grid gap-2">
        <span class="text-sm font-medium" id="source-kind-label">Jenis sumber</span>
        <div class="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-labelledby="source-kind-label">
          {#each kinds as info (info.kind)}
            {@const active = form.kind === info.kind}
            <Button variant={active ? "secondary" : "outline"} class={cn("justify-center", active && "ring-foreground ring-1")} aria-pressed={active} disabled={Boolean(editing) || !info.enabled} onclick={() => (form.kind = info.kind)} title={info.note || KIND_META[info.kind].label}>
              <Icon name={KIND_META[info.kind].icon} />{KIND_META[info.kind].label}{#if !info.enabled}<Badge variant="secondary" class="ml-0.5">Segera</Badge>{:else if info.beta}<Badge variant="secondary" class="ml-0.5">Beta</Badge>{/if}
            </Button>
          {/each}
        </div>
        {#if selectedKind?.note}<p class="text-muted-foreground text-xs">{selectedKind.note}</p>{/if}
      </div>

      <div class="grid gap-4 sm:grid-cols-4">
        <div class="grid gap-2 sm:col-span-4">
          <Label for="source-target">{meta.targetLabel}</Label>
          <!-- svelte-ignore a11y_autofocus -->
          <Input id="source-target" bind:value={form.target} placeholder={meta.placeholder} required maxlength={1024} autocomplete="off" spellcheck="false" autofocus />
          <p class="text-muted-foreground text-xs">{meta.hint}</p>
        </div>
        <div class="grid gap-2 sm:col-span-2">
          <Label for="source-label">Nama (opsional)</Label>
          <Input id="source-label" bind:value={form.label} maxlength={255} placeholder="Diisi otomatis dari sumber" />
        </div>
        <div class="grid gap-2">
          <Label for="source-interval">Cek setiap</Label>
          <NativeSelect.Root id="source-interval" class="w-full" bind:value={form.intervalMinutes}>
            {#each INTERVALS as minutes (minutes)}<NativeSelect.Option value={minutes}>{shortInterval(minutes)}</NativeSelect.Option>{/each}
          </NativeSelect.Root>
        </div>
        <div class="flex items-start gap-2 sm:col-span-4">
          <Checkbox id="source-auto" bind:checked={form.autoContent} class="mt-0.5" />
          <div class="grid gap-0.5"><Label for="source-auto" class="font-normal">Langsung jadikan konten</Label><p class="text-muted-foreground text-xs">Tanpa centang, artikel baru masuk <a href="/source-drafts">Draft sumber</a> dulu dan baru jadi konten (beserta caption AI) setelah dipilih.</p></div>
        </div>
        <div class="grid gap-2" class:opacity-60={!form.autoContent}>
          <Label for="source-max">Maks per cek</Label>
          <Input id="source-max" class="tabular-nums" type="number" min={1} max={10} bind:value={form.maxPerRun} required />
        </div>
        {#if form.kind === "youtube"}
          <div class="flex items-center gap-2 sm:col-span-4"><Checkbox id="source-shorts" bind:checked={form.shortsOnly} /><Label for="source-shorts" class="font-normal">Hanya Shorts</Label></div>
        {/if}
        {#if form.kind === "x"}
          <div class="flex items-center gap-2 sm:col-span-4"><Checkbox id="source-replies" bind:checked={form.includeReplies} /><Label for="source-replies" class="font-normal">Sertakan balasan dan repost</Label></div>
        {/if}
        {#if form.kind === "rss"}
          <div class="grid gap-2 sm:col-span-4">
            <Label for="source-keywords">Kata kunci (opsional)</Label>
            <Input id="source-keywords" bind:value={form.keywords} maxlength={1200} placeholder="game, anime, esports, mobile legends" />
            <p class="text-muted-foreground text-xs">Pisahkan dengan koma. Hanya artikel yang judul atau ringkasannya memuat salah satu kata ini yang jadi draft; sisanya dilewati tanpa caption AI. Kosongkan untuk mengambil semua.</p>
          </div>
        {/if}
        <div class="grid gap-2 sm:col-span-4">
          <Label for="source-context">Konteks editorial (opsional)</Label>
          <Textarea id="source-context" rows={2} maxlength={2000} bind:value={form.context} placeholder="Contoh: Berita anime musim gugur" />
          <p class="text-muted-foreground text-xs">Ditambahkan ke setiap konten. Membantu caption AI saat deskripsi sumber kosong.</p>
        </div>
        <div class="sm:col-span-4">
          <OutputFormatPicker value={form.outputs} minSelected={0} legend="Output otomatis (opsional)" workspaceTemplates={data.workspaceTemplates || []}
            hint="Output yang langsung dibuat untuk setiap konten dari sumber ini. Kosongkan untuk memakai draft bawaan (Reels Classic White untuk video)."
            on:change={(event) => (form.outputs = event.detail)} />
        </div>
        {#if !editing}
          <div class="flex items-start gap-2 sm:col-span-4">
            <Checkbox id="source-backfill" bind:checked={form.backfill} class="mt-0.5" />
            <Label for="source-backfill" class="grid gap-1 font-normal">
              <span>Ambil 3 terbaru sekarang</span>
              <span class="text-muted-foreground text-xs">Tanpa ini, post yang sudah ada hanya ditandai terlihat dan hanya post baru yang masuk.</span>
            </Label>
          </div>
        {/if}
      </div>

      <Dialog.Footer>
        <Button type="button" variant="ghost" disabled={formPending} onclick={() => (formOpen = false)}>Batal</Button>
        <Button type="submit" disabled={formPending || (!selectedKind?.enabled && !editing)}>
          {formPending ? "Memeriksa sumber…" : editing ? "Simpan perubahan" : "Tambah sumber"}
        </Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
