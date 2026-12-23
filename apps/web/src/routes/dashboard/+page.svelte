<script lang="ts">
  import { page } from "$app/stores";
  import { DEFAULT_TIME_ZONE } from "@ngomten/shared/src/timezone";
  import Icon from "$lib/components/Icon.svelte";
  import StatusBadge, { TONE_FROM_COLOR, type StatusTone } from "$lib/components/StatusBadge.svelte";
  import QuickActions from "$lib/components/QuickActions.svelte";
  import PendingInvites from "$lib/components/PendingInvites.svelte";
  import ContentThumb from "$lib/components/ContentThumb.svelte";
  import WeekBars from "$lib/components/WeekBars.svelte";
  import * as Card from "$lib/components/ui/card/index.js";
  import * as Empty from "$lib/components/ui/empty/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Kbd } from "$lib/components/ui/kbd/index.js";
  import { workflowStageLabel } from "$lib/workflow";

  let { data } = $props();

  const contents = $derived(data.contents);
  const counts = $derived(data.counts);
  const todo = $derived(data.todo);
  const workspaceName = $derived(String($page.data?.workspace?.name || ""));
  const timeZone = $derived(String($page.data?.timeZone || DEFAULT_TIME_ZONE));
  const today = $derived(new Date().toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", timeZone }));
  const firstName = $derived(String($page.data?.user?.name || $page.data?.user?.username || "").split(" ")[0]);

  const stageLabel: Record<string, string> = workflowStageLabel;
  const stageColor: Record<string, string> = { draft: "secondary", generated: "blue", rendered: "green", failed: "red" };
  const jobLabel: Record<string, string> = {
    "content.process": "Proses konten", "media.download": "Unduh media", "media.normalize": "Normalisasi media",
    "video.render": "Render video", "carousel.render": "Render carousel", "caption.generate": "Buat caption",
    "metadata.resolve": "Cari metadata", "weekly-releases.create": "Rilis minggu ini", "media.slim": "Perkecil video", "media.join": "Gabung video",
  };
  const jobStatusLabel: Record<string, string> = { pending: "Menunggu", locked: "Diambil", running: "Berjalan", completed: "Selesai", failed: "Gagal" };
  const jobStatusColor: Record<string, string> = { pending: "secondary", locked: "secondary", running: "blue", completed: "green", failed: "red" };
  const platformName: Record<string, string> = { instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok" };

  function relativeTime(value: string | Date) {
    const minutes = Math.round((Date.now() - new Date(value).getTime()) / 60000);
    if (minutes < 1) return "baru saja";
    if (minutes < 60) return `${minutes} mnt lalu`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `${hours} jam lalu`;
    return new Date(value).toLocaleDateString("id-ID", { day: "numeric", month: "short" });
  }
  /** "Hari ini 19.30", "Besok 08.00", "Kam, 5 Des 19.30" (the app's zone, WIB by default). */
  function scheduleTime(value: string | Date | null) {
    if (!value) return "Segera";
    const at = new Date(value);
    const dayKey = (date: Date) => date.toLocaleDateString("en-CA", { timeZone });
    const clock = at.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone });
    if (dayKey(at) === dayKey(new Date())) return `Hari ini ${clock}`;
    if (dayKey(at) === dayKey(new Date(Date.now() + 86_400_000))) return `Besok ${clock}`;
    return `${at.toLocaleDateString("id-ID", { weekday: "short", day: "numeric", month: "short", timeZone })} ${clock}`;
  }

  // Perlu dikerjakan: only what has something in it, the most urgent first.
  type Todo = { key: string; icon: string; tone: StatusTone; count: number; text: string; hint: string; href: string; action: string };
  const todos = $derived(([
    { key: "failed", icon: "x-circle", tone: "danger", count: todo.failedRenders, text: "render gagal", hint: "Buka kontennya dan render ulang.", href: "/content?kind=failed", action: "Lihat" },
    { key: "post", icon: "send", tone: "danger", count: todo.postTrouble, text: "publikasi perlu dicek", hint: "Gagal tayang atau butuh tindakan di akunnya.", href: "/posts?status=trouble", action: "Buka Publikasi" },
    { key: "incomplete", icon: "alert-triangle", tone: "warning", count: todo.incomplete?.count ?? 0, text: "konten perlu dilengkapi", hint: "Masih memakai teks contoh, belum ada judul, atau belum ada caption.", href: todo.incomplete?.href ?? "/content?kind=incomplete", action: "Lengkapi" },
    { key: "render", icon: "film", tone: "info", count: todo.readyToRender?.count ?? 0, text: "konten siap render", hint: "Caption dan desainnya sudah ada.", href: todo.readyToRender?.href ?? "/content?stage=generated", action: "Render" },
    { key: "download", icon: "download", tone: "success", count: todo.readyToDownload, text: "hasil render belum diunduh", hint: "Sudah dirender, belum diunduh atau diposting.", href: "/content?downloaded=ready", action: "Unduh" },
  ] as Todo[]).filter((item) => item.count > 0));
  // Older than two weeks: named once, so a backlog never hides what is new.
  const older = $derived([
    { text: "siap render", work: todo.readyToRender },
    { text: "perlu dilengkapi", work: todo.incomplete },
  ].filter((item) => item.work?.older));
  const toneText: Record<StatusTone, string> = { danger: "text-red-600 dark:text-red-400", warning: "text-amber-600 dark:text-amber-400", info: "text-blue-600 dark:text-blue-400", success: "text-emerald-600 dark:text-emerald-400", neutral: "text-muted-foreground" };

  const lastEdited = $derived(data.lastEdited);
  const pipeline = $derived([
    { label: "Draft", value: counts.draft, href: "/content?stage=draft" },
    { label: "Siap render", value: counts.generated, href: "/content?stage=generated" },
    { label: "Dirender", value: counts.rendered, href: "/content?stage=rendered" },
  ]);
  const trendTotal = $derived(data.trend.reduce((sum: number, week: { count: number }) => sum + week.count, 0));
  const thisWeek = $derived(data.trend.at(-1)?.count ?? 0);
  const lastWeek = $derived(data.trend.at(-2)?.count ?? 0);
  // Siapkan workspace (admins): three first steps; hidden for good with "Sembunyikan" (this browser).
  const brand = $derived(($page.data?.brand || {}) as Record<string, string>);
  const setupSteps = $derived(data.setup ? [
    ...(data.setup.aiReady === false ? [{ key: "ai", done: false, label: "Atur AI", hint: "Provider dan API key untuk caption, judul, dan saran AI. Tanpa ini caption tidak dibuat.", href: "/settings", action: "Atur" }] : []),
    { key: "brand", done: Boolean(brand.primaryLogoUrl && (brand.instagram || brand.tiktok || brand.website)), label: "Siapkan brand", hint: "Logo, warna, font, desain, dan gaya caption dalam enam langkah singkat.", href: "/brand/mulai", action: "Mulai" },
    ...(data.setup.publishingAvailable ? [{ key: "account", done: data.setup.accountConnected, label: "Hubungkan akun publikasi", hint: "Instagram atau TikTok, supaya hasil render bisa langsung diposting.", href: "/publishing/mulai", action: "Hubungkan" }] : []),
    { key: "content", done: data.setup.hasContent, label: "Buat konten pertama", hint: "Tempel link, unggah media, atau tulis naskah.", href: "/content/new", action: "Buat konten" },
  ] : []);
  const setupKey = $derived(`ngomten_setup_hidden_${data.workspaceId}`);
  let setupHidden = $state(true);
  $effect(() => { try { setupHidden = localStorage.getItem(setupKey) === "1"; } catch { setupHidden = false; } });
  function hideSetup() { setupHidden = true; try { localStorage.setItem(setupKey, "1"); } catch { /* stays hidden until the page closes */ } }
  const setupDone = $derived(setupSteps.filter((step) => step.done).length);

  const rowClass = "hover:bg-accent/50 flex items-center justify-between gap-4 px-6 py-3 text-foreground no-underline";
</script>

<svelte:head>
  <title>Dashboard · Ngomten</title>
</svelte:head>

<div data-slot="page" class="grid gap-8">
  <!-- The landing page's voice: a serif greeting with the name in the bold italic. -->
  <header class="grid gap-3">
    <span class="text-muted-foreground font-mono text-xs tracking-[.08em] uppercase">{[workspaceName, today].filter(Boolean).join(" · ")}</span>
    <h1 class="font-serif text-4xl leading-[1.05] font-normal tracking-tight text-balance md:text-5xl">
      {#if firstName}Halo, <em class="font-semibold">{firstName}.</em>{:else}Dashboard{/if}
    </h1>
    <p class="text-muted-foreground max-w-2xl text-base" data-testid="dashboard-lead">
      {#if counts.all === 0}Belum ada konten. Mulai dari salah satu pintasan di bawah.
      {:else if todos.length === 0}Tidak ada yang menunggu. {counts.all} konten, {counts.rendered} sudah dirender.
      {:else}{todos.length} hal menunggu dari {counts.all} konten. Yang paling mendesak ada di atas.{/if}
    </p>
    {#if data.system?.problems?.length}
      <a href="/status" class="bg-destructive/10 text-foreground hover:bg-destructive/15 flex w-fit items-center gap-2 rounded-full px-3 py-1.5 text-sm no-underline" data-testid="dashboard-system">
        <Icon name="warning" size={15} />Server: {data.system.problems.join(", ")}<Icon name="chevron-right" size={14} />
      </a>
    {/if}
  </header>

  <PendingInvites invites={data.invites} />

  {#if setupSteps.length && setupDone < setupSteps.length && !setupHidden}
    <Card.Root class="gap-0 py-0" role="region" aria-labelledby="setup-title" data-testid="dashboard-setup">
      <Card.Header class="flex items-center justify-between gap-3 border-b py-4">
        <div class="grid gap-0.5">
          <Card.Title id="setup-title" class="font-serif text-xl font-normal tracking-tight">Siapkan <em class="font-semibold">workspace</em></Card.Title>
          <Card.Description class="text-xs tabular-nums">{setupDone} dari {setupSteps.length} langkah selesai</Card.Description>
        </div>
        <Button variant="ghost" size="sm" onclick={hideSetup}>Sembunyikan</Button>
      </Card.Header>
      <ol class="divide-y">
        {#each setupSteps as step (step.key)}
          <li class="flex flex-wrap items-center gap-3 px-6 py-3">
            <span class={step.done ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"} aria-hidden="true"><Icon name={step.done ? "check-circle" : "clock"} size={18} /></span>
            <span class="grid min-w-0 flex-1 basis-48 gap-0.5">
              <span class={["text-sm font-medium", step.done && "text-muted-foreground line-through"]}>{step.label}<span class="sr-only">{step.done ? " (selesai)" : " (belum)"}</span></span>
              {#if !step.done}<span class="text-muted-foreground text-xs">{step.hint}</span>{/if}
            </span>
            {#if !step.done}<Button variant="outline" size="sm" href={step.href}>{step.action}</Button>{/if}
          </li>
        {/each}
      </ol>
    </Card.Root>
  {/if}

  {#if counts.all > 0}
    <div class="grid items-start gap-4 lg:grid-cols-3">
      <Card.Root class="gap-0 py-0 lg:col-span-2" role="region" aria-labelledby="todo-title" data-testid="dashboard-todo">
        <Card.Header class="border-b py-4">
          <Card.Title id="todo-title" class="font-serif text-xl font-normal tracking-tight">Perlu <em class="font-semibold">dikerjakan</em></Card.Title>
        </Card.Header>
        {#if todos.length === 0}
          <p class="text-muted-foreground flex items-center gap-2 px-6 py-6 text-sm"><Icon name="check-circle" size={16} class="text-emerald-600 dark:text-emerald-400" />Semua beres. Tidak ada render gagal, konten setengah jadi, atau hasil yang belum diunduh.</p>
        {:else}
          <ul class="divide-y">
            {#each todos as item (item.key)}
              <li>
                <a href={item.href} class={rowClass} data-testid={`todo-${item.key}`}>
                  <span class={["shrink-0", toneText[item.tone]]} aria-hidden="true"><Icon name={item.icon} size={18} /></span>
                  <span class="grid min-w-0 flex-1 gap-0.5">
                    <span class="text-sm font-medium"><strong class="font-semibold tabular-nums">{item.count}</strong> {item.text}</span>
                    <span class="text-muted-foreground truncate text-xs">{item.hint}</span>
                  </span>
                  <span class="text-muted-foreground inline-flex shrink-0 items-center gap-1 text-sm">{item.action}<Icon name="chevron-right" size={14} /></span>
                </a>
              </li>
            {/each}
          </ul>
        {/if}
        {#if older.length}
          <p class="text-muted-foreground border-t px-6 py-3 text-sm tabular-nums" data-testid="todo-older">Lebih dari dua minggu: {#each older as item, index (item.text)}{index ? ", " : ""}<a href={item.work!.olderHref} class="hover:text-foreground underline underline-offset-4">{item.work!.older} {item.text}</a>{/each}</p>
        {/if}
      </Card.Root>

      {#if lastEdited}
        <Card.Root class="gap-0 py-0" role="region" aria-labelledby="resume-title" data-testid="dashboard-resume">
          <Card.Header class="border-b py-4">
            <Card.Title id="resume-title" class="font-serif text-xl font-normal tracking-tight">Lanjutkan</Card.Title>
          </Card.Header>
          <div class="grid gap-4 p-6">
            <div class="flex items-start gap-3">
              <ContentThumb assetId={lastEdited.thumbAssetId} sourceType={lastEdited.sourceType || ""} size="md" />
              <div class="grid min-w-0 flex-1 gap-1">
                <strong class="line-clamp-2 text-sm font-medium">{lastEdited.displayTitle}</strong>
                <span class="text-muted-foreground text-xs">Terakhir diubah {relativeTime(lastEdited.updatedAt || lastEdited.createdAt)}</span>
                <span><StatusBadge tone={TONE_FROM_COLOR[stageColor[lastEdited.stage] || "secondary"]} label={stageLabel[lastEdited.stage] || lastEdited.stage} /></span>
              </div>
            </div>
            <Button href="/content/{lastEdited.id}" class="w-full"><Icon name="pen" />Buka editor</Button>
          </div>
        </Card.Root>
      {/if}
    </div>
  {/if}

  <section aria-labelledby="shortcuts-title" class="grid gap-3">
    <div class="flex items-baseline justify-between gap-4">
      <h2 id="shortcuts-title" class="font-serif text-2xl font-normal tracking-tight">Mulai <em class="font-semibold">cepat</em></h2>
      <span class="text-muted-foreground hidden items-center gap-1 text-xs sm:inline-flex">Tekan <Kbd>?</Kbd> untuk semua pintasan</span>
    </div>
    <QuickActions label="Mulai cepat" exclude={["queue"]} />
  </section>

  <div class="grid items-start gap-4 lg:grid-cols-3">
    <Card.Root class="gap-0 py-0 lg:col-span-2" role="region" aria-labelledby="recent-title">
      <Card.Header class="flex flex-wrap items-center justify-between gap-2 border-b py-4">
        <Card.Title id="recent-title" class="font-serif text-xl font-normal tracking-tight">Konten terbaru</Card.Title>
        <!-- The three stages as one quiet row of links, in place of six number tiles. -->
        <nav class="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-sm" aria-label="Tahap produksi" data-testid="dashboard-pipeline">
          {#each pipeline as stage (stage.label)}
            <a href={stage.href} class="hover:text-foreground no-underline"><strong class="text-foreground font-semibold tabular-nums">{stage.value}</strong> {stage.label.toLowerCase()}</a>
          {/each}
          <Button variant="ghost" size="sm" href="/content">Lihat semua</Button>
        </nav>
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
      <!-- Jadwal publikasi: what goes out next, and what did not go out. -->
      <Card.Root class="gap-0 py-0" role="region" aria-labelledby="publishing-title" data-testid="dashboard-publishing">
        <Card.Header class="flex items-center justify-between border-b py-4">
          <Card.Title id="publishing-title" class="font-serif text-xl font-normal tracking-tight">Jadwal publikasi</Card.Title>
          <Button variant="ghost" size="sm" href="/posts">Publikasi</Button>
        </Card.Header>
        {#if !data.publishing.waiting.length && !data.publishing.trouble.length}
          <div class="grid gap-3 px-6 py-6">
            <p class="text-muted-foreground text-sm">Belum ada post yang dijadwalkan.</p>
            <Button variant="outline" size="sm" href="/posts/new" class="w-fit"><Icon name="plus" />Buat post</Button>
          </div>
        {:else}
          <ul class="divide-y">
            {#each data.publishing.trouble as post (post.id)}
              <li><a href="/posts?status=trouble" class={rowClass}>
                <span class="grid min-w-0 flex-1 gap-0.5">
                  <span class="truncate text-sm font-medium">{post.caption || "Post tanpa caption"}</span>
                  <span class="text-muted-foreground truncate text-xs">{platformName[post.platform] || post.platform}{post.error ? ` · ${post.error}` : ""}</span>
                </span>
                <StatusBadge tone={post.status === "failed" ? "danger" : "warning"} label={post.status === "failed" ? "Gagal" : "Perlu dicek"} />
              </a></li>
            {/each}
            {#each data.publishing.waiting as post (post.id)}
              <li><a href="/posts?status=scheduled" class={rowClass}>
                <span class="grid min-w-0 flex-1 gap-0.5">
                  <span class="truncate text-sm font-medium">{post.caption || "Post tanpa caption"}</span>
                  <span class="text-muted-foreground text-xs">{platformName[post.platform] || post.platform}</span>
                </span>
                <span class="text-muted-foreground shrink-0 text-xs tabular-nums">{scheduleTime(post.scheduledAt)}</span>
              </a></li>
            {/each}
          </ul>
          {#if data.publishing.waitingTotal > data.publishing.waiting.length}<p class="text-muted-foreground border-t px-6 py-3 text-xs">{data.publishing.waitingTotal - data.publishing.waiting.length} post lain menunggu jadwalnya.</p>{/if}
        {/if}
      </Card.Root>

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

      <!-- Antrian: only work that is running, waiting, or failed today. Finished work is not news. -->
      {#if data.jobs.length}
        <Card.Root class="gap-0 py-0" role="region" aria-labelledby="queue-title" data-testid="dashboard-queue">
          <Card.Header class="flex items-center justify-between border-b py-4">
            <Card.Title id="queue-title" class="font-serif text-xl font-normal tracking-tight">Sedang diproses</Card.Title>
            {#if $page.data.isAppAdmin}<Button variant="ghost" size="sm" href="/jobs">Antrian</Button>{/if}
          </Card.Header>
          <ul class="divide-y">
            {#each data.jobs as job (job.id)}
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
        </Card.Root>
      {/if}

      <!-- Render per minggu: eight weeks of finished renders, this week in full ink. -->
      {#if data.trend.length && trendTotal > 0}
        <Card.Root class="gap-0 py-0" role="region" aria-labelledby="trend-title" data-testid="dashboard-trend">
          <Card.Header class="border-b py-4">
            <Card.Title id="trend-title" class="font-serif text-xl font-normal tracking-tight">Render per minggu</Card.Title>
          </Card.Header>
          <div class="grid gap-4 p-6">
            <div class="flex items-baseline gap-2">
              <span class="font-serif text-4xl font-medium tabular-nums">{thisWeek}</span>
              <span class="text-muted-foreground text-sm">minggu ini · {lastWeek} minggu lalu</span>
            </div>
            <WeekBars weeks={data.trend} />
          </div>
        </Card.Root>
      {/if}
    </div>
  </div>
</div>
