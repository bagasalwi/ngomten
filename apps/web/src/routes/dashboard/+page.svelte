<script lang="ts">
  import { page } from "$app/stores";
  import Icon from "$lib/components/Icon.svelte";
  import { workflowStageLabel } from "$lib/workflow";
  import QuickActions from "$lib/components/QuickActions.svelte";
  import ContentThumb from "$lib/components/ContentThumb.svelte";

  export let data;

  $: ({ contents, counts, renderedOutputs, activeJobs, recentJobs } = data);
  $: firstName = String($page.data?.user?.name || $page.data?.user?.username || "").split(" ")[0];

  const stageLabel: Record<string, string> = workflowStageLabel;
  const stageColor: Record<string, string> = { draft: "secondary", generated: "blue", rendered: "green", failed: "red" };
  const jobLabel: Record<string, string> = {
    "content.process": "Proses konten", "media.download": "Unduh media", "media.normalize": "Normalisasi media",
    "video.render": "Render video", "carousel.render": "Render carousel", "caption.generate": "Buat caption",
    "metadata.resolve": "Cari metadata",
  };
  const jobStatusLabel: Record<string, string> = { pending: "Menunggu", locked: "Diambil", running: "Berjalan", completed: "Selesai", failed: "Gagal" };
  const jobStatusColor: Record<string, string> = { pending: "secondary", locked: "secondary", running: "blue", completed: "green", failed: "red" };

  function relativeTime(value: string | Date) {
    const minutes = Math.round((Date.now() - new Date(value).getTime()) / 60000);
    if (minutes < 1) return "baru saja";
    if (minutes < 60) return `${minutes} mnt lalu`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `${hours} jam lalu`;
    return new Date(value).toLocaleDateString("id-ID", { day: "numeric", month: "short" });
  }

  $: stageCards = [
    { label: "Semua konten", value: counts.all, href: "/content", color: "" },
    { label: "Draft", value: counts.draft, href: "/content?stage=draft", color: "" },
    { label: "Siap render", value: counts.generated, href: "/content?stage=generated", color: "text-blue" },
    { label: "Dirender", value: counts.rendered, href: "/content?stage=rendered", color: "text-green" },
    { label: "Antrian aktif", value: activeJobs, href: "/jobs", color: "" },
    { label: "File siap unduh", value: renderedOutputs, href: "/assets", color: "" },
  ];
</script>

<svelte:head>
  <title>Dashboard · Mokusocial</title>
</svelte:head>

<div class="page-header mb-6">
  <div class="row align-items-center g-3">
    <div class="col">
      <h1 class="page-title">{firstName ? `Halo, ${firstName}` : "Dashboard"}</h1>
      <p class="text-muted-foreground mb-0">
        {#if counts.all === 0}
          Belum ada konten. Mulai dari salah satu pintasan di bawah.
        {:else}
          {counts.draft} draft dan {counts.generated} siap render dari {counts.all} konten.
        {/if}
      </p>
    </div>
  </div>
</div>

<section aria-labelledby="shortcuts-title" class="mb-6">
  <div class="d-flex align-items-baseline justify-content-between gap-4 mb-2">
    <h2 id="shortcuts-title" class="h3 mb-0">Mulai cepat</h2>
    <span class="text-muted-foreground small d-none d-sm-inline-flex align-items-center gap-1">Tekan <kbd>?</kbd> untuk semua pintasan</span>
  </div>
  <QuickActions label="Mulai cepat" exclude={["queue"]} easy={data.editorMode === "easy"} />
</section>

<nav class="row row-cards g-2 mb-6" aria-label="Ringkasan produksi">
  {#each stageCards as card (card.label)}
    <div class="col-6 col-md-4 col-xl-2">
      <a href={card.href} class="card card-sm card-link h-full">
        <div class="card-body py-4">
          <div class="h2 mb-0 tabular-nums {card.color}">{card.value}</div>
          <div class="text-muted-foreground small">{card.label}</div>
        </div>
      </a>
    </div>
  {/each}
</nav>

<div class="row row-cards g-3 align-items-start">
  <div class="col-12 col-lg-8">
    <section class="card" aria-labelledby="recent-title">
      <div class="card-header">
        <h2 id="recent-title" class="card-title">Konten terbaru</h2>
        <div class="card-actions"><a class="btn btn-ghost-secondary btn-sm" href="/content">Lihat semua</a></div>
      </div>
      {#if contents.length === 0}
        <div class="empty">
          <div class="empty-icon"><Icon name="content" size={28} /></div>
          <p class="empty-title">Belum ada konten</p>
          <p class="empty-subtitle text-muted-foreground">Tempel link, unggah media, atau tulis naskah. Caption dan template disiapkan setelahnya.</p>
          <div class="empty-action"><a href="/content/new" class="btn btn-primary"><Icon name="plus" size={16} class="me-1" />Buat konten pertama</a></div>
        </div>
      {:else}
        <div class="list-group list-group-flush">
          {#each contents as content (content.id)}
            <a href="/content/{content.id}" class="list-group-item list-group-item-action d-flex align-items-center justify-content-between gap-4">
              <ContentThumb assetId={content.thumbAssetId} sourceType={content.sourceType || ""} size="sm" />
              <span class="min-w-0 flex-fill">
                <strong class="d-block text-truncate">{content.title}</strong>
                <small class="text-muted-foreground">{content.sourceType} · {relativeTime(content.updatedAt || content.createdAt)}{content.outputCount ? ` · ${content.renderedCount}/${content.outputCount} output` : ""}</small>
              </span>
              <span class="status status-{stageColor[content.stage] || 'secondary'} flex-shrink-0">{stageLabel[content.stage] || content.stage}</span>
            </a>
          {/each}
        </div>
      {/if}
    </section>
  </div>

  <div class="col-12 col-lg-4">
    <section class="card" aria-labelledby="queue-title">
      <div class="card-header">
        <h2 id="queue-title" class="card-title">Antrian</h2>
        <div class="card-actions"><a class="btn btn-ghost-secondary btn-sm" href="/jobs">Lihat semua</a></div>
      </div>
      {#if recentJobs.length === 0}
        <div class="card-body text-muted-foreground">Belum ada pekerjaan latar. Render dan unduhan media muncul di sini.</div>
      {:else}
        <div class="list-group list-group-flush">
          {#each recentJobs as job (job.id)}
            <svelte:element this={job.contentId ? "a" : "div"} href={job.contentId ? `/content/${job.contentId}` : undefined} class="list-group-item d-flex align-items-center justify-content-between gap-4" class:list-group-item-action={job.contentId}>
              <span class="min-w-0">
                <strong class="d-block text-truncate" title={job.contentTitle || undefined}>{job.contentTitle || jobLabel[job.type] || job.type}</strong>
                <small class="text-muted-foreground">{job.contentTitle ? `${jobLabel[job.type] || job.type} · ` : ""}{relativeTime(job.createdAt)}</small>
              </span>
              <span class="status status-{jobStatusColor[job.status] || 'secondary'} flex-shrink-0">{jobStatusLabel[job.status] || job.status}</span>
            </svelte:element>
          {/each}
        </div>
      {/if}
    </section>
  </div>
</div>

<style>
  .min-w-0 { min-width: 0; }
</style>
