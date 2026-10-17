<script lang="ts">
  import { onDestroy, tick } from "svelte";
  import Icon from "$lib/components/Icon.svelte";
  import { modal } from "$lib/modal";
  import OutputFormatPicker from "$lib/components/OutputFormatPicker.svelte";
  import { OUTPUT_FORMATS, templatesForFormat, type OutputRequest } from "$lib/output-formats";

  export let data;

  type Kind = "youtube" | "rss" | "x" | "tiktok";
  type KindInfo = { kind: Kind; enabled: boolean; beta?: boolean; note?: string };
  type Monitor = {
    id: string; label: string; kind: Kind; target: string; isActive: boolean; intervalMinutes: number;
    options: Record<string, any>; nextCheckAt: string | Date | null; lastCheckedAt: string | Date | null;
    lastSeenAt: string | Date | null; lastError: string | null; initializedAt: string | Date | null;
    createdAt: string | Date; counts: { created: number; failed: number; lastCreatedAt: string | Date | null };
  };
  type Form = { kind: Kind; target: string; label: string; intervalMinutes: number; maxPerRun: number; context: string; outputs: OutputRequest[]; shortsOnly: boolean; includeReplies: boolean; backfill: boolean };

  const KIND_META: Record<Kind, { label: string; icon: string; targetLabel: string; placeholder: string; hint: string }> = {
    youtube: { label: "YouTube", icon: "youtube", targetLabel: "Channel YouTube", placeholder: "@namachannel atau https://www.youtube.com/@…", hint: "Handle, link channel, atau ID channel (UC…). Dibaca dari feed RSS resmi YouTube." },
    rss: { label: "RSS / Atom", icon: "rss", targetLabel: "URL feed", placeholder: "https://situs-berita.com/feed", hint: "Link post X/YouTube/TikTok/Facebook di feed diimpor seperti \"Dari link\"; artikel lain jadi konten teks." },
    x: { label: "X", icon: "x", targetLabel: "Akun X", placeholder: "@username", hint: "Post baru dari akun ini. Balasan dan repost dilewati kecuali dicentang." },
    tiktok: { label: "TikTok", icon: "tiktok", targetLabel: "Akun TikTok", placeholder: "@username", hint: "Video baru dari akun publik." },
  };
  const INTERVALS = [15, 30, 60, 120, 360, 720, 1440];

  let monitors = (data.monitors || []) as Monitor[];
  const kinds = (data.kinds || []) as KindInfo[];
  let notice: { tone: "success" | "error"; text: string } | null = null;
  let busyId = "";
  let refreshTimers: ReturnType<typeof setTimeout>[] = [];

  let formOpen = false;
  let editing: Monitor | null = null;
  let form: Form = emptyForm();
  let formError = "";
  let formPending = false;
  let targetInput: HTMLInputElement;

  let deleting: Monitor | null = null;
  let deletePending = false;
  let deleteError = "";

  $: activeCount = monitors.filter((monitor) => monitor.isActive).length;
  $: createdTotal = monitors.reduce((total, monitor) => total + (monitor.counts?.created || 0), 0);
  $: selectedKind = kinds.find((info) => info.kind === form.kind);
  $: meta = KIND_META[form.kind];

  function emptyForm(): Form {
    return { kind: "youtube", target: "", label: "", intervalMinutes: 60, maxPerRun: 3, context: "", outputs: [], shortsOnly: false, includeReplies: false, backfill: false };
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
    if (!monitor.isActive) return { tone: "secondary", label: "Dijeda" };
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

  async function openCreate() {
    editing = null;
    const firstEnabled = kinds.find((info) => info.enabled)?.kind || "youtube";
    form = { ...emptyForm(), kind: firstEnabled };
    formError = "";
    formOpen = true;
    await tick();
    targetInput?.focus();
  }

  function outputSummary(outputs: OutputRequest[]) {
    return outputs.map((output) => {
      const format = OUTPUT_FORMATS.find((item) => item.id === output.format)?.label || output.format;
      const template = (templatesForFormat(output.format, data.workspaceTemplates).find((item) => item.id === output.templateId) || templatesForFormat(output.format).find((item) => item.id === output.templateId))?.name;
      return template ? `${format} (${template})` : format;
    }).join(" · ");
  }

  async function openEdit(monitor: Monitor) {
    editing = monitor;
    const options = monitor.options || {};
    form = {
      kind: monitor.kind, target: displayTarget(monitor), label: monitor.label, intervalMinutes: monitor.intervalMinutes,
      maxPerRun: options.maxPerRun || 3, context: options.context || "", outputs: Array.isArray(options.outputs) ? options.outputs : [], shortsOnly: Boolean(options.shortsOnly),
      includeReplies: Boolean(options.includeReplies), backfill: false,
    };
    formError = "";
    formOpen = true;
    await tick();
    targetInput?.focus();
  }

  function closeForm() {
    if (!formPending) formOpen = false;
  }

  async function submitForm() {
    formPending = true;
    formError = "";
    const body = {
      ...(editing ? {} : { kind: form.kind }),
      target: form.target,
      label: form.label,
      intervalMinutes: Number(form.intervalMinutes),
      options: {
        maxPerRun: Number(form.maxPerRun), context: form.context, outputs: form.outputs, shortsOnly: form.shortsOnly,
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
      notice = {
        tone: "success",
        text: editing
          ? `Perubahan untuk ${payload.monitor.label} disimpan.`
          : preview?.itemCount
            ? `${payload.monitor.label} dipantau. ${preview.itemCount} post terbaca; ${form.backfill ? "3 terbaru sedang dibuat sebagai Draft." : "post baru setelah ini masuk otomatis sebagai Draft."}`
            : `${payload.monitor.label} dipantau. Post baru masuk otomatis sebagai Draft.`,
      };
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
      notice = response.ok
        ? { tone: "success", text: `Pengecekan ${monitor.label} dijadwalkan. Hasilnya muncul di sini dalam beberapa saat.` }
        : { tone: "error", text: payload.error || "Pengecekan tidak dapat dijadwalkan." };
      if (response.ok) scheduleRefresh();
    } finally {
      busyId = "";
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
        notice = { tone: "error", text: payload.error || "Status sumber tidak dapat diubah." };
        return;
      }
      notice = { tone: "success", text: monitor.isActive ? `${monitor.label} dijeda.` : `${monitor.label} dipantau lagi.` };
      await reload();
    } finally {
      busyId = "";
    }
  }

  function openDelete(monitor: Monitor) {
    deleting = monitor;
    deleteError = "";
  }

  async function confirmDelete() {
    if (!deleting) return;
    deletePending = true;
    deleteError = "";
    try {
      const response = await fetch(`/api/source-monitors/${deleting.id}`, { method: "DELETE" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        deleteError = payload.error || "Sumber tidak dapat dihapus.";
        return;
      }
      notice = { tone: "success", text: `${deleting.label} dihapus. Konten yang sudah dibuat tetap ada di Content.` };
      monitors = monitors.filter((monitor) => monitor.id !== deleting?.id);
      deleting = null;
    } finally {
      deletePending = false;
    }
  }
</script>

<svelte:head>
  <title>Sumber otomatis · Mokusocial</title>
</svelte:head>

<div class="page-header mb-4">
  <div class="row align-items-center g-3">
    <div class="col">
      <div class="page-pretitle">Otomasi</div>
      <h1 class="page-title">Sumber otomatis</h1>
      <p class="text-muted-foreground mb-0">Pantau channel, feed, dan akun. Post baru masuk ke Content sebagai Draft lengkap dengan media dan caption AI.</p>
    </div>
    <div class="col-12 col-sm-auto">
      <button class="btn btn-primary w-full" type="button" on:click={openCreate} disabled={Boolean(data.setupError)}><Icon name="plus" size={16} class="me-1" />Tambah sumber</button>
    </div>
  </div>
</div>

{#if data.setupError}
  <div class="alert alert-warning" role="alert">{data.setupError}</div>
{/if}

{#if notice}
  <div class="alert alert-dismissible {notice.tone === 'error' ? 'alert-danger' : 'alert-success'}" role={notice.tone === "error" ? "alert" : "status"}>
    {notice.text}
    <button type="button" class="btn-close" aria-label="Tutup pesan" on:click={() => (notice = null)}></button>
  </div>
{/if}

<section class="card" aria-labelledby="sources-heading">
  <div class="card-header">
    <div>
      <h2 id="sources-heading" class="card-title mb-0">Sumber yang dipantau</h2>
      <div class="text-muted-foreground small tabular-nums">{monitors.length} sumber · {activeCount} aktif · {createdTotal} konten dibuat</div>
    </div>
    {#if monitors.length}
      <div class="card-actions">
        <button class="btn btn-ghost-secondary btn-sm" type="button" on:click={reload} title="Muat ulang status"><Icon name="refresh" size={16} class="me-1" />Muat ulang</button>
      </div>
    {/if}
  </div>

  {#if monitors.length === 0}
    <div class="empty">
      <div class="empty-icon"><Icon name="rss" size={40} /></div>
      <p class="empty-title">Belum ada sumber</p>
      <p class="empty-subtitle text-muted-foreground">Tambahkan channel YouTube, feed berita, atau akun X. Post yang sudah ada tidak diimpor kecuali Anda memintanya.</p>
      {#if !data.setupError}<div class="empty-action"><button class="btn btn-outline-secondary" type="button" on:click={openCreate}><Icon name="plus" size={16} class="me-1" />Tambah sumber pertama</button></div>{/if}
    </div>
  {:else}
    <ul class="list-group list-group-flush">
      {#each monitors as monitor (monitor.id)}
        {@const badge = status(monitor)}
        <li class="list-group-item source-row">
          <span class="source-row__icon" aria-hidden="true"><Icon name={KIND_META[monitor.kind]?.icon || "rss"} size={20} /></span>
          <div class="source-row__main">
            <div class="d-flex align-items-center gap-2 flex-wrap">
              <strong class="text-truncate">{monitor.label}</strong>
              <span class="status status-{badge.tone}">{badge.label}</span>
            </div>
            <div class="text-muted-foreground small font-monospace text-truncate" title={displayTarget(monitor)}>{KIND_META[monitor.kind]?.label} · {displayTarget(monitor)}{monitor.options?.shortsOnly ? " · Shorts" : ""}</div>
            {#if monitor.options?.outputs?.length}
              <div class="text-muted-foreground small">Output: {outputSummary(monitor.options.outputs)}</div>
            {/if}
            <div class="text-muted-foreground small tabular-nums">
              {intervalLabel(monitor.intervalMinutes)} · Dicek {ago(monitor.lastCheckedAt)} · {monitor.counts?.created || 0} konten dibuat{#if monitor.counts?.lastCreatedAt}, terakhir {ago(monitor.counts.lastCreatedAt)}{/if}
            </div>
            {#if monitor.lastError}
              <div class="small text-danger source-row__error"><Icon name="alert-triangle" size={14} class="me-1" />{monitor.lastError}</div>
            {/if}
          </div>
          <div class="source-row__actions">
            <button class="btn btn-outline-secondary" type="button" on:click={() => checkNow(monitor)} disabled={!monitor.isActive || busyId === monitor.id}>
              <Icon name="refresh" size={16} class="me-1 {busyId === monitor.id ? 'is-spinning' : ''}" />Cek sekarang
            </button>
            <button class="btn btn-outline-secondary" type="button" on:click={() => toggleActive(monitor)} disabled={busyId === monitor.id} aria-label={monitor.isActive ? `Jeda ${monitor.label}` : `Lanjutkan ${monitor.label}`}>
              <Icon name={monitor.isActive ? "pause" : "play"} size={16} class="me-1" />{monitor.isActive ? "Jeda" : "Lanjutkan"}
            </button>
            <button class="btn btn-icon btn-ghost-secondary" type="button" on:click={() => openEdit(monitor)} aria-label={`Ubah ${monitor.label}`} title="Ubah"><Icon name="edit" size={16} /></button>
            <button class="btn btn-icon btn-ghost-secondary source-row__delete" type="button" on:click={() => openDelete(monitor)} aria-label={`Hapus ${monitor.label}`} title="Hapus"><Icon name="trash" size={16} /></button>
          </div>
        </li>
      {/each}
    </ul>
  {/if}
</section>

<section class="card mt-4" aria-labelledby="sources-help-heading">
  <div class="card-body">
    <h2 id="sources-help-heading" class="card-title">Cara kerja</h2>
    <ul class="text-muted-foreground small mb-0 ps-4 source-help">
      <li>Setiap sumber dicek sesuai jadwal (paling cepat tiap 15 menit). Satu cek membuat paling banyak sesuai "Maks per cek" (bawaan 3), mulai dari yang terbaru; sisanya dilewati agar library tidak banjir.</li>
      <li>Saat sumber baru ditambahkan, post yang sudah ada hanya ditandai terlihat, kecuali "Ambil 3 terbaru sekarang" dicentang.</li>
      <li>Konten yang sama tidak dibuat dua kali, termasuk jika link-nya sudah pernah diimpor manual.</li>
      {#each kinds.filter((info) => info.note) as info (info.kind)}
        <li><strong>{KIND_META[info.kind].label}:</strong> {info.note}</li>
      {/each}
    </ul>
  </div>
</section>

<dialog class="app-dialog app-dialog--lg" use:modal={formOpen} on:close={closeForm} aria-labelledby="source-dialog-title">
  <form class="modal-content" on:submit|preventDefault={submitForm}>
    <div class="modal-header">
      <div>
        <h2 id="source-dialog-title" class="modal-title">{editing ? "Ubah sumber" : "Tambah sumber"}</h2>
        <div class="text-muted-foreground small">{editing ? "Jenis sumber tidak bisa diganti." : "Post baru dari sumber ini dibuat sebagai Draft secara otomatis."}</div>
      </div>
      <button class="btn-close" type="button" aria-label="Tutup" on:click={closeForm}></button>
    </div>
    <div class="modal-body">
      {#if formError}<div class="alert alert-danger" role="alert">{formError}</div>{/if}
      <div class="mb-4">
        <div class="form-label" id="source-kind-label">Jenis sumber</div>
        <div class="seg source-kinds" role="group" aria-labelledby="source-kind-label">
          {#each kinds as info (info.kind)}
            <button type="button" aria-pressed={form.kind === info.kind} disabled={Boolean(editing) || !info.enabled} on:click={() => (form.kind = info.kind)} title={info.note || KIND_META[info.kind].label}>
              <Icon name={KIND_META[info.kind].icon} size={16} />{KIND_META[info.kind].label}{#if !info.enabled}<span class="badge bg-secondary-lt ms-1">Segera</span>{:else if info.beta}<span class="badge bg-secondary-lt ms-1">Beta</span>{/if}
            </button>
          {/each}
        </div>
        {#if selectedKind?.note}<div class="form-hint mt-1">{selectedKind.note}</div>{/if}
      </div>
      <div class="row g-3">
        <div class="col-12">
          <label class="form-label" for="source-target">{meta.targetLabel}</label>
          <input bind:this={targetInput} id="source-target" class="form-control" bind:value={form.target} placeholder={meta.placeholder} required maxlength="1024" autocomplete="off" spellcheck="false" />
          <div class="form-hint">{meta.hint}</div>
        </div>
        <div class="col-sm-6">
          <label class="form-label" for="source-label">Nama (opsional)</label>
          <input id="source-label" class="form-control" bind:value={form.label} maxlength="255" placeholder="Diisi otomatis dari sumber" />
        </div>
        <div class="col-sm-3 col-6">
          <label class="form-label" for="source-interval">Cek setiap</label>
          <select id="source-interval" class="form-select" bind:value={form.intervalMinutes}>
            {#each INTERVALS as minutes}<option value={minutes}>{shortInterval(minutes)}</option>{/each}
          </select>
        </div>
        <div class="col-sm-3 col-6">
          <label class="form-label" for="source-max">Maks per cek</label>
          <input id="source-max" class="form-control tabular-nums" type="number" min="1" max="10" bind:value={form.maxPerRun} required />
        </div>
        {#if form.kind === "youtube"}
          <div class="col-12">
            <label class="form-check mb-0"><input class="form-check-input" type="checkbox" bind:checked={form.shortsOnly} /><span class="form-check-label">Hanya Shorts</span></label>
          </div>
        {/if}
        {#if form.kind === "x"}
          <div class="col-12">
            <label class="form-check mb-0"><input class="form-check-input" type="checkbox" bind:checked={form.includeReplies} /><span class="form-check-label">Sertakan balasan dan repost</span></label>
          </div>
        {/if}
        <div class="col-12">
          <label class="form-label" for="source-context">Konteks editorial (opsional)</label>
          <textarea id="source-context" class="form-control" rows="2" maxlength="2000" bind:value={form.context} placeholder="Contoh: Berita anime musim gugur"></textarea>
          <div class="form-hint">Ditambahkan ke setiap konten. Membantu caption AI saat deskripsi sumber kosong.</div>
        </div>
        <div class="col-12">
          <OutputFormatPicker value={form.outputs} minSelected={0} legend="Output otomatis (opsional)" workspaceTemplates={data.workspaceTemplates || []}
            hint="Output yang langsung dibuat untuk setiap konten dari sumber ini. Kosongkan untuk memakai draft bawaan (Reels Classic White untuk video)."
            on:change={(event) => (form.outputs = event.detail)} />
        </div>
        {#if !editing}
          <div class="col-12">
            <label class="form-check mb-0">
              <input class="form-check-input" type="checkbox" bind:checked={form.backfill} />
              <span class="form-check-label">Ambil 3 terbaru sekarang</span>
              <span class="form-check-description text-muted-foreground small d-block">Tanpa ini, post yang sudah ada hanya ditandai terlihat dan hanya post baru yang masuk.</span>
            </label>
          </div>
        {/if}
      </div>
    </div>
    <div class="modal-footer">
      <button class="btn btn-link link-secondary" type="button" disabled={formPending} on:click={closeForm}>Batal</button>
      <button class="btn btn-primary ms-auto" type="submit" disabled={formPending || !selectedKind?.enabled && !editing}>
        {formPending ? "Memeriksa sumber…" : editing ? "Simpan perubahan" : "Tambah sumber"}
      </button>
    </div>
  </form>
</dialog>

<dialog class="app-dialog" use:modal={Boolean(deleting)} on:close={() => { if (!deletePending) deleting = null; }} aria-labelledby="source-delete-title">
  <div class="modal-content">
    <div class="modal-status bg-danger"></div>
    <div class="modal-body text-center py-6">
      <Icon name="alert-triangle" size={48} class="text-danger mb-2" />
      <h2 id="source-delete-title" class="modal-title">Hapus {deleting?.label}?</h2>
      <p class="text-muted-foreground mb-0">Sumber berhenti dipantau dan riwayatnya dihapus. Konten yang sudah dibuat tetap ada di Content.</p>
      {#if deleteError}<div class="alert alert-danger text-start mt-4" role="alert">{deleteError}</div>{/if}
    </div>
    <div class="modal-footer">
      <div class="row g-2 w-full">
        <div class="col"><button class="btn btn-outline-secondary w-full" type="button" disabled={deletePending} on:click={() => (deleting = null)}>Batal</button></div>
        <div class="col"><button class="btn btn-danger w-full" type="button" disabled={deletePending} on:click={confirmDelete}>{deletePending ? "Menghapus…" : "Hapus sumber"}</button></div>
      </div>
    </div>
  </div>
</dialog>

<style>
  .source-row { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: .75rem; padding-block: .75rem; }
  .source-row__icon { display: grid; width: 2.5rem; height: 2.5rem; place-items: center; border: 1px solid var(--tblr-border-color); border-radius: 50%; background: color-mix(in srgb, var(--tblr-body-color) 6%, transparent); color: var(--tblr-body-color); }
  .source-row__main { display: grid; min-width: 0; gap: .125rem; }
  .source-row__error { display: flex; align-items: flex-start; overflow-wrap: anywhere; }
  .source-row__actions { display: flex; align-items: center; gap: .375rem; }
  /* Quiet destruction: red only when pointed at. */
  .source-row__delete { color: var(--tblr-secondary-color); }
  .source-row__delete:hover, .source-row__delete:focus-visible { background: var(--tblr-danger-lt); color: var(--tblr-danger); }
  .source-kinds { grid-auto-columns: minmax(0, 1fr); }
  .source-help li + li { margin-top: .25rem; }
  @media (max-width: 767.98px) {
    .source-row { grid-template-columns: auto minmax(0, 1fr); }
    .source-row__actions { grid-column: 1 / -1; display: grid; grid-template-columns: 1fr 1fr auto auto; }
    /* Two text buttons share a phone row; drop their icons so the labels fit. */
    .source-row__actions .btn-outline-secondary :global(svg) { display: none; }
    .source-kinds { grid-auto-flow: row; grid-template-columns: 1fr 1fr; }
    .source-kinds button + button { border-left: 0; }
    .source-kinds button:nth-child(even) { border-left: 1px solid var(--tblr-border-color); }
    .source-kinds button:nth-child(n + 3) { border-top: 1px solid var(--tblr-border-color); }
  }
</style>
