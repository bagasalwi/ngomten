<script lang="ts">
  import { page } from "$app/stores";
  import Icon from "$lib/components/Icon.svelte";
  import StatusBadge, { TONE_FROM_COLOR } from "$lib/components/StatusBadge.svelte";
  import QuickActions from "$lib/components/QuickActions.svelte";
  import PendingInvites from "$lib/components/PendingInvites.svelte";
  import ContentThumb from "$lib/components/ContentThumb.svelte";
  import * as Card from "$lib/components/ui/card/index.js";
  import * as Empty from "$lib/components/ui/empty/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Kbd } from "$lib/components/ui/kbd/index.js";
  import { workflowStageLabel } from "$lib/workflow";

  let { data } = $props();

  const contents = $derived(data.contents);
  const counts = $derived(data.counts);
  const recentJobs = $derived(data.recentJobs);
  const waitlistNew = $derived(Number($page.data?.waitlistNew || 0));
  const workspaceName = $derived(String($page.data?.workspace?.name || ""));
  const today = new Date().toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Jakarta" });
  const firstName = $derived(String($page.data?.user?.name || $page.data?.user?.username || "").split(" ")[0]);

  const stageLabel: Record<string, string> = workflowStageLabel;
  const stageColor: Record<string, string> = { draft: "secondary", generated: "blue", rendered: "green", failed: "red" };
  const jobLabel: Record<string, string> = {
    "content.process": "Proses konten", "media.download": "Unduh media", "media.normalize": "Normalisasi media",
    "video.render": "Render video", "carousel.render": "Render carousel", "caption.generate": "Buat caption",
    "metadata.resolve": "Cari metadata", "weekly-releases.create": "Rilis minggu ini",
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

  const stageCards = $derived([
    { label: "Semua konten", value: counts.all, href: "/content", color: "" },
    { label: "Draft", value: counts.draft, href: "/content?stage=draft", color: "" },
    { label: "Siap render", value: counts.generated, href: "/content?stage=generated", color: "text-blue-600 dark:text-blue-400" },
    { label: "Dirender", value: counts.rendered, href: "/content?stage=rendered", color: "text-emerald-600 dark:text-emerald-400" },
    // Antrian proses is the App Admin's page; others see the count without a link.
    { label: "Antrian aktif", value: data.activeJobs, href: $page.data.isAppAdmin ? "/jobs" : "", color: "" },
    { label: "File siap unduh", value: data.renderedOutputs, href: "/assets", color: "" },
  ]);
  const rowClass = "hover:bg-accent/50 flex items-center justify-between gap-4 px-6 py-3 text-foreground no-underline";
</script>

<svelte:head>
  <title>Dashboard · Mokusocial</title>
</svelte:head>

<div data-slot="page" class="grid gap-8">
  <!-- The landing page's voice: a serif greeting with the name in the bold italic. -->
  <header class="grid gap-3">
    <span class="text-muted-foreground font-mono text-xs tracking-[.08em] uppercase">{[workspaceName, today].filter(Boolean).join(" · ")}</span>
    <h1 class="font-serif text-4xl leading-[1.05] font-normal tracking-tight text-balance md:text-5xl">
      {#if firstName}Halo, <em class="font-semibold">{firstName}.</em>{:else}Dashboard{/if}
    </h1>
    <p class="text-muted-foreground max-w-2xl text-base">{counts.all === 0 ? "Belum ada konten. Mulai dari salah satu pintasan di bawah." : `${counts.draft} draft dan ${counts.generated} siap render dari ${counts.all} konten.`}</p>
    {#if waitlistNew}
      <a href="/waitlist" class="bg-muted hover:bg-accent text-foreground flex w-fit items-center gap-2 rounded-full px-3 py-1.5 text-sm no-underline">
        <Icon name="inbox" size={15} /><strong class="font-semibold tabular-nums">{waitlistNew}</strong> pendaftar waitlist baru<Icon name="chevron-right" size={14} />
      </a>
    {/if}
  </header>

  <PendingInvites invites={data.invites} />

  <section aria-labelledby="shortcuts-title" class="grid gap-3">
    <div class="flex items-baseline justify-between gap-4">
      <h2 id="shortcuts-title" class="font-serif text-2xl font-normal tracking-tight">Mulai <em class="font-semibold">cepat</em></h2>
      <span class="text-muted-foreground hidden items-center gap-1 text-xs sm:inline-flex">Tekan <Kbd>?</Kbd> untuk semua pintasan</span>
    </div>
    <QuickActions label="Mulai cepat" exclude={["queue"]} />
  </section>

  <nav class="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6" aria-label="Ringkasan produksi">
    {#each stageCards as card (card.label)}
      <svelte:element this={card.href ? "a" : "div"} href={card.href || undefined} class={["bg-card grid gap-0.5 rounded-xl border px-4 py-3 text-card-foreground no-underline", card.href && "hover:bg-accent focus-visible:ring-ring/50 transition-colors outline-none focus-visible:ring-[3px]"]}>
        <span class="font-serif text-3xl font-medium tabular-nums {card.color}">{card.value}</span>
        <span class="text-muted-foreground text-xs">{card.label}</span>
      </svelte:element>
    {/each}
  </nav>
  {#if (data.incomplete ?? 0) > 0}
    <!-- Drafts with sample text, no headline or no caption yet: counted apart, with their list. -->
    <a href="/content?kind=incomplete" class="text-amber-700 dark:text-amber-400 inline-flex justify-self-start items-center gap-1.5 text-sm font-medium" data-testid="dashboard-incomplete"><Icon name="alert-triangle" size={15} />{data.incomplete} konten perlu dilengkapi sebelum dipublikasikan</a>
  {/if}

  <div class="grid items-start gap-4 lg:grid-cols-3">
    <Card.Root class="gap-0 py-0 lg:col-span-2" role="region" aria-labelledby="recent-title">
      <Card.Header class="flex items-center justify-between border-b py-4">
        <Card.Title id="recent-title" class="font-serif text-xl font-normal tracking-tight">Konten terbaru</Card.Title>
        <Button variant="ghost" size="sm" href="/content">Lihat semua</Button>
      </Card.Header>
      {#if contents.length === 0}
        <Empty.Root class="border-0">
          <Empty.Header>
            <Empty.Media variant="icon"><Icon name="content" /></Empty.Media>
            <Empty.Title>Belum ada konten</Empty.Title>
            <Empty.Description>Tempel link, unggah media, atau tulis naskah. Caption dan template disiapkan setelahnya.</Empty.Description>
          </Empty.Header>
          <Empty.Content><Button href="/content/new"><Icon name="plus" />Buat konten pertama</Button></Empty.Content>
        </Empty.Root>
      {:else}
        <ul class="divide-y">
          {#each contents as content (content.id)}
            <li>
              <a href="/content/{content.id}" class={rowClass}>
                <ContentThumb assetId={content.thumbAssetId} sourceType={content.sourceType || ""} size="sm" />
                <span class="min-w-0 flex-1">
                  <span class="block truncate text-sm font-medium">{content.displayTitle}</span>
                  <span class="text-muted-foreground text-xs">{content.sourceType} · {relativeTime(content.updatedAt || content.createdAt)}{content.outputCount ? ` · ${content.renderedCount}/${content.outputCount} output` : ""}</span>
                </span>
                <StatusBadge tone={TONE_FROM_COLOR[stageColor[content.stage] || "secondary"]} label={stageLabel[content.stage] || content.stage} />
              </a>
            </li>
          {/each}
        </ul>
      {/if}
    </Card.Root>

    <div class="grid gap-4">
    <!-- Topik hari ini: Draft sumber in five lines; Bedah opens Draft sumber's dialog for the topic. -->
    {#if data.topics?.length || data.inboxDrafts}
      <Card.Root class="gap-0 py-0" role="region" aria-labelledby="topics-title">
        <Card.Header class="flex items-start justify-between gap-3 border-b py-4">
          <div class="grid gap-0.5">
            <Card.Title id="topics-title" class="font-serif text-xl font-normal tracking-tight">{data.topics.length ? `${data.topics.length} topik hari ini` : "Topik hari ini"}</Card.Title>
            <Card.Description class="text-xs">Ditulis dua media atau lebih dalam 24 jam terakhir.</Card.Description>
          </div>
          <Button variant="ghost" size="sm" href="/source-drafts">Draft sumber{data.inboxDrafts ? ` · ${data.inboxDrafts}` : ""}</Button>
        </Card.Header>
        {#if !data.topics.length}
          <p class="text-muted-foreground px-6 py-6 text-sm">Belum ada berita yang ditulis dua media atau lebih hari ini.</p>
        {:else}
          <ol class="divide-y">
            {#each data.topics as topic, index (topic.leadId)}
              <li class="flex items-start gap-3 px-6 py-3">
                <span class="text-muted-foreground w-4 shrink-0 pt-px font-serif text-sm tabular-nums" aria-hidden="true">{index + 1}</span>
                <div class="grid min-w-0 flex-1 gap-0.5">
                  <strong class="truncate text-sm font-semibold">{topic.label}</strong>
                  {#if topic.headline}<span class="text-muted-foreground line-clamp-2 text-xs">{topic.headline}</span>{/if}
                  <span class="text-muted-foreground text-xs tabular-nums">{topic.sources} media · {topic.articles} artikel · {relativeTime(topic.latestAt)}</span>
                </div>
                <Button variant="outline" size="sm" href={`/source-drafts?topic=${topic.leadId}`} aria-label={`Bedah topik ${topic.label}`}>Bedah</Button>
              </li>
            {/each}
          </ol>
        {/if}
      </Card.Root>
    {/if}

    <Card.Root class="gap-0 py-0" role="region" aria-labelledby="queue-title">
      <Card.Header class="flex items-center justify-between border-b py-4">
        <Card.Title id="queue-title" class="font-serif text-xl font-normal tracking-tight">Antrian</Card.Title>
        {#if $page.data.isAppAdmin}<Button variant="ghost" size="sm" href="/jobs">Lihat semua</Button>{/if}
      </Card.Header>
      {#if recentJobs.length === 0}
        <p class="text-muted-foreground px-6 py-6 text-sm">Belum ada pekerjaan latar. Render dan unduhan media muncul di sini.</p>
      {:else}
        <ul class="divide-y">
          {#each recentJobs as job (job.id)}
            <li>
              <svelte:element this={job.contentId ? "a" : "div"} href={job.contentId ? `/content/${job.contentId}` : undefined} class={job.contentId ? rowClass : "flex items-center justify-between gap-4 px-6 py-3"}>
                <span class="min-w-0">
                  <span class="block truncate text-sm font-medium" title={job.contentTitle || undefined}>{job.contentTitle || jobLabel[job.type] || job.type}</span>
                  <span class="text-muted-foreground text-xs">{job.contentTitle ? `${jobLabel[job.type] || job.type} · ` : ""}{relativeTime(job.createdAt)}</span>
                </span>
                <StatusBadge tone={TONE_FROM_COLOR[jobStatusColor[job.status] || "secondary"]} label={jobStatusLabel[job.status] || job.status} />
              </svelte:element>
            </li>
          {/each}
        </ul>
      {/if}
    </Card.Root>
    </div>
  </div>
</div>
