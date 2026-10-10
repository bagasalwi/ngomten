<script lang="ts">
  import { page } from "$app/stores";
  import Icon from "$lib/components/Icon.svelte";
  import QuickActions from "$lib/components/QuickActions.svelte";

  export let data;

  $: ({ contents, counts, renderedOutputs, activeJobs, recentJobs } = data);
  $: firstName = String($page.data?.user?.name || $page.data?.user?.username || "").split(" ")[0];

  const stageLabel: Record<string, string> = { draft: "Draft", generated: "Generated", rendered: "Rendered" };
  const jobLabel: Record<string, string> = {
    "content.process": "Proses konten", "media.download": "Unduh media", "media.normalize": "Normalisasi media",
    "video.render": "Render video", "carousel.render": "Render carousel", "caption.generate": "Buat caption",
    "metadata.resolve": "Cari metadata",
  };
  const jobStatusLabel: Record<string, string> = { pending: "Menunggu", locked: "Diambil", running: "Berjalan", completed: "Selesai", failed: "Gagal" };

  function relativeTime(value: string | Date) {
    const minutes = Math.round((Date.now() - new Date(value).getTime()) / 60000);
    if (minutes < 1) return "baru saja";
    if (minutes < 60) return `${minutes} mnt lalu`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `${hours} jam lalu`;
    return new Date(value).toLocaleDateString("id-ID", { day: "numeric", month: "short" });
  }
</script>

<svelte:head>
  <title>Dashboard · Mokusocial</title>
</svelte:head>

<div class="dashboard">
  <header class="dashboard-head">
    <div>
      <h1>{firstName ? `Halo, ${firstName}` : "Dashboard"}</h1>
      <p>
        {#if counts.all === 0}
          Belum ada konten. Mulai dari salah satu pintasan di bawah.
        {:else}
          {counts.draft} draft dan {counts.generated} siap render dari {counts.all} konten.
        {/if}
      </p>
    </div>
    <a href="/content/new" class="ui-button ui-button--primary" aria-keyshortcuts="N">
      <Icon name="plus" size={16} />Buat konten<kbd class="ui-kbd head-kbd" aria-hidden="true">N</kbd>
    </a>
  </header>

  <section aria-labelledby="shortcuts-title" class="dashboard-section">
    <div class="section-head">
      <h2 id="shortcuts-title">Mulai cepat</h2>
      <span class="section-hint">Tekan <kbd class="ui-kbd">?</kbd> untuk semua pintasan</span>
    </div>
    <QuickActions label="Mulai cepat" />
  </section>

  <nav class="stage-strip" aria-label="Ringkasan produksi">
    <a href="/content" class="stage-link"><strong>{counts.all}</strong><span>Semua konten</span></a>
    <a href="/content?stage=draft" class="stage-link"><strong>{counts.draft}</strong><span>Draft</span></a>
    <a href="/content?stage=generated" class="stage-link" data-stage="generated"><strong>{counts.generated}</strong><span>Siap render</span></a>
    <a href="/content?stage=rendered" class="stage-link" data-stage="rendered"><strong>{counts.rendered}</strong><span>Rendered</span></a>
    <a href="/jobs" class="stage-link"><strong>{activeJobs}</strong><span>Antrian aktif</span></a>
    <span class="stage-link stage-link--static"><strong>{renderedOutputs}</strong><span>File siap unduh</span></span>
  </nav>

  <div class="dashboard-grid">
    <section class="ui-panel" aria-labelledby="recent-title">
      <div class="ui-panel__head">
        <h2 id="recent-title">Konten terbaru</h2>
        <a class="ui-link" href="/content">Lihat semua</a>
      </div>
      {#if contents.length === 0}
        <div class="ui-empty">
          <h3>Belum ada konten</h3>
          <p>Tempel link, unggah media, atau tulis naskah. Caption dan template disiapkan setelahnya.</p>
          <a href="/content/new" class="ui-button ui-button--primary"><Icon name="plus" size={16} />Buat konten pertama</a>
        </div>
      {:else}
        <ul class="recent-list">
          {#each contents as content (content.id)}
            <li>
              <a href="/content/{content.id}" class="recent-row">
                <span class="recent-row__main">
                  <strong>{content.title}</strong>
                  <small>{content.sourceType} · {relativeTime(content.updatedAt || content.createdAt)}{content.outputCount ? ` · ${content.renderedCount}/${content.outputCount} output` : ""}</small>
                </span>
                <span class="ui-status" data-stage={content.stage}>{stageLabel[content.stage] || content.stage}</span>
              </a>
            </li>
          {/each}
        </ul>
      {/if}
    </section>

    <section class="ui-panel" aria-labelledby="queue-title">
      <div class="ui-panel__head">
        <h2 id="queue-title">Antrian</h2>
        <a class="ui-link" href="/jobs">Buka</a>
      </div>
      {#if recentJobs.length === 0}
        <p class="queue-empty">Belum ada pekerjaan latar. Render dan unduhan media muncul di sini.</p>
      {:else}
        <ul class="job-list">
          {#each recentJobs as job (job.id)}
            <li class="job-row">
              <span><strong>{jobLabel[job.type] || job.type}</strong><small>{relativeTime(job.createdAt)}</small></span>
              <span class="ui-status" data-stage={job.status === "completed" ? "rendered" : job.status === "failed" ? "failed" : job.status === "running" ? "generated" : undefined}>{jobStatusLabel[job.status] || job.status}</span>
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  </div>
</div>

<style>
  .dashboard { display: grid; gap: 1.75rem; min-width: 0; color: var(--dashboard-ink); }
  /* Grid items default to min-width:auto; let scrolling rows shrink instead of widening the page. */
  .dashboard > * { min-width: 0; }
  .dashboard h1, .dashboard h2, .dashboard p { margin: 0; }

  .dashboard-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 1rem 2rem; flex-wrap: wrap; }
  .dashboard-head h1 { font-size: 2rem; font-weight: 800; letter-spacing: -.03em; line-height: 1.1; }
  .dashboard-head p { margin-top: .375rem; color: var(--dashboard-ink-soft); font-size: .9375rem; }
  .head-kbd { margin-left: .25rem; border-color: color-mix(in srgb, var(--dashboard-accent-ink) 40%, transparent); background: transparent; color: inherit; }

  .dashboard-section { display: grid; gap: .75rem; }
  .section-head { display: flex; align-items: baseline; justify-content: space-between; gap: 1rem; }
  .section-head h2 { font-size: 1rem; font-weight: 750; }
  .section-hint { display: inline-flex; align-items: center; gap: .375rem; color: var(--dashboard-muted); font-size: .8125rem; }

  .stage-strip { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); border-block: 1px solid var(--dashboard-line); }
  .stage-link { display: grid; gap: .125rem; padding: .875rem 1rem; color: var(--dashboard-ink); text-decoration: none; }
  .stage-link + .stage-link { border-left: 1px solid var(--dashboard-line); }
  .stage-link strong { font-size: 1.375rem; font-weight: 750; font-variant-numeric: tabular-nums; letter-spacing: -.02em; line-height: 1.1; }
  .stage-link span { color: var(--dashboard-muted); font-size: .8125rem; }
  .stage-link[data-stage="generated"] strong { color: var(--dashboard-status-generated); }
  .stage-link[data-stage="rendered"] strong { color: var(--dashboard-status-rendered); }
  a.stage-link:hover { background: var(--dashboard-surface); }
  a.stage-link:hover span { color: var(--dashboard-ink-soft); }
  a.stage-link:focus-visible { outline: 2px solid var(--dashboard-focus); outline-offset: -2px; }

  .dashboard-grid { display: grid; grid-template-columns: minmax(0, 1.7fr) minmax(16rem, 1fr); gap: 1rem; align-items: start; }
  .recent-list, .job-list { margin: 0; padding: 0; list-style: none; }
  .recent-list li + li, .job-row + .job-row { border-top: 1px solid var(--dashboard-line); }
  .recent-row { display: flex; align-items: center; justify-content: space-between; gap: 1rem; min-height: 4rem; padding: .75rem 1.25rem; color: var(--dashboard-ink); text-decoration: none; }
  .recent-row:hover { background: var(--dashboard-surface-alt); }
  .recent-row:focus-visible { outline: 2px solid var(--dashboard-focus); outline-offset: -2px; }
  .recent-row__main { display: grid; min-width: 0; gap: .25rem; }
  .recent-row strong { overflow: hidden; font-size: .9375rem; font-weight: 700; line-height: 1.3; text-overflow: ellipsis; white-space: nowrap; }
  .recent-row small, .job-row small { color: var(--dashboard-muted); font-size: .8125rem; }
  .job-row { display: flex; align-items: center; justify-content: space-between; gap: .75rem; min-height: 3.5rem; padding: .625rem 1.25rem; }
  .job-row > span:first-child { display: grid; min-width: 0; gap: .125rem; }
  .job-row strong { font-size: .875rem; font-weight: 650; }
  .queue-empty { padding: 1.25rem; color: var(--dashboard-muted); font-size: .875rem; line-height: 1.5; }

  @media (max-width: 1100px) { .stage-strip { grid-template-columns: repeat(3, minmax(0, 1fr)); } .stage-link:nth-child(4) { border-left: 0; } .stage-link:nth-child(n+4) { border-top: 1px solid var(--dashboard-line); } }
  @media (max-width: 900px) { .dashboard-grid { grid-template-columns: minmax(0, 1fr); } }
  @media (max-width: 640px) {
    .dashboard { gap: 1.25rem; }
    .dashboard-head h1 { font-size: 1.625rem; }
    .dashboard-head .ui-button { width: 100%; }
    .head-kbd, .section-hint { display: none; }
    .stage-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .stage-link:nth-child(n) { border-left: 0; border-top: 0; }
    .stage-link:nth-child(even) { border-left: 1px solid var(--dashboard-line); }
    .stage-link:nth-child(n+3) { border-top: 1px solid var(--dashboard-line); }
    .recent-row, .job-row { padding-inline: 1rem; }
  }
</style>
