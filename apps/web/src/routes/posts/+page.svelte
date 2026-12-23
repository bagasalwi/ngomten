<script lang="ts">
  import { DEFAULT_TIME_ZONE, fromWallTime } from "@ngomten/shared/src/timezone";
  import { goto, invalidateAll } from "$app/navigation";
  import { page } from "$app/stores";
  import { onMount, untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import EmptyState from "$lib/components/EmptyState.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import StatusBadge from "$lib/components/StatusBadge.svelte";
  import SearchField from "$lib/components/SearchField.svelte";
  import LinkTabs from "$lib/components/LinkTabs.svelte";
  import ContentThumb from "$lib/components/ContentThumb.svelte";
  import * as DropdownMenu from "$lib/components/ui/dropdown-menu/index.js";
  import { Button, buttonVariants } from "$lib/components/ui/button/index.js";
  import { confirmAction } from "$lib/confirm.svelte";
  import ScheduleShortcuts from "$lib/components/publish/ScheduleShortcuts.svelte";
  import { scheduleInput } from "$lib/schedule-time";
  import StoryEditDialog, { type StoryEditTarget } from "$lib/components/publish/StoryEditDialog.svelte";
  import { readStorySettings, storySummary, storyVideoFits } from "@ngomten/shared/src/story-settings";
  import { cn } from "$lib/utils.js";
  import { needsLook, platformStates, POST_VIEW_LABEL, POST_VIEWS, postTime, postTitle, TARGET_STATUS, type PostView } from "$lib/post-row";

  let { data } = $props();
  type Target = { id: string; platform: string; status: string; attempts: number; postUrl: string | null; error: string | null; publishedAt: string | Date | null; scheduledAt: string | Date | null; updatedAt?: string | Date | null; options: Record<string, any> | null; outputId: string | null; manual: boolean };
  type Post = { id: string; caption: string; title?: string | null; contentId?: string | null; thumbAssetId?: string | null; kind: string; manual: boolean; sendTo: Array<"instagram" | "facebook">; scheduledAt: string | Date | null; createdAt: string | Date; files: Array<{ storageKey: string; mimeType: string; width?: number | null; height?: number | null; duration?: number | null; bytes?: number | null }>; targets: Target[] };
  const posts = $derived(data.posts as Post[]);
  const createdId = $derived($page.url.searchParams.get("created"));

  const KIND: Record<string, string> = { photo: "Foto", carousel: "Carousel", video: "Video", reels: "Reels", story: "Story" };
  const NAME: Record<string, string> = { instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok" };
  const DOT: Record<string, string> = { neutral: "bg-muted-foreground/60", info: "bg-blue-500", success: "bg-emerald-500", warning: "bg-amber-500", danger: "bg-red-500" };
  const timeZone = $derived(String($page.data?.timeZone || DEFAULT_TIME_ZONE));
  const zoneLabel = $derived(String($page.data?.timeZoneLabel || "WIB"));
  const time = (value: string | Date | null) => (value ? new Date(value).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone }) : "");

  // Live status while anything is still on its way.
  const active = $derived(posts.some((post) => post.targets.some((target) => target.status === "queued" || target.status === "processing")));
  // The clock for "more than a minute ahead" (Ubah Story), moved on with the refresh.
  let now = $state(Date.now());
  onMount(() => {
    const timer = setInterval(() => { now = Date.now(); if (active && document.visibilityState === "visible") void invalidateAll(); }, 5000);
    return () => clearInterval(timer);
  });

  // --- The list: search and tabs live in the URL; "Muat lagi" asks for a longer one (?n=). ---
  let searchTerm = $state(untrack(() => String(data.q || "")));
  let searchTimer: ReturnType<typeof setTimeout>;
  function listUrl(change: { status?: PostView; q?: string; n?: number } = {}) {
    const next = { status: (data.view ?? "all") as PostView, q: String(data.q || ""), n: 0, ...change }, params = new URLSearchParams();
    if (next.status !== "all") params.set("status", next.status);
    if (next.q.trim()) params.set("q", next.q.trim());
    if (next.n) params.set("n", String(next.n));
    return `/posts${params.size ? `?${params}` : ""}`;
  }
  function onSearch() {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { if (searchTerm.trim() !== (data.q || "")) void goto(listUrl({ q: searchTerm }), { keepFocus: true, noScroll: true, replaceState: true }); }, 300);
  }
  const tabs = $derived(POST_VIEWS.map((view) => ({ href: listUrl({ status: view }), label: POST_VIEW_LABEL[view], count: data.counts?.[view] ?? 0, active: (data.view ?? "all") === view })));

  // --- Rincian: the caption and every target, under the row. The post just made and recent trouble are open by themselves, once. ---
  const shownOnce = new Set<string>();
  const byThemselves = (list: Post[]) => list.filter((post) => !shownOnce.has(post.id) && (post.id === createdId || needsLook(post))).map((post) => { shownOnce.add(post.id); return post.id; });
  let opened = $state(new Set<string>(untrack(() => byThemselves(posts))));
  $effect(() => { const fresh = byThemselves(posts); if (fresh.length) untrack(() => { opened = new Set([...opened, ...fresh]); }); });
  function toggle(id: string) { const next = new Set(opened); if (!next.delete(id)) next.add(id); opened = next; }

  const WHEN = { scheduled: "dijadwalkan ", published: "", created: "dibuat " } as const;
  function whenText(post: Post) { const { kind, at } = postTime(post, now); const when = time(at ?? null); return post.manual ? `diposting manual ${when}` : `${WHEN[kind]}${when}`; }
  async function copyCaption(post: Post) {
    try { await navigator.clipboard.writeText(post.caption); toast.success("Caption disalin."); } catch { toast.error("Caption belum bisa disalin. Buka rinciannya, lalu salin dari sana."); }
  }

  let editing = $state("");
  let newTime = $state("");
  async function reschedule(post: Post) {
    const scheduledAt = fromWallTime(Date.parse(`${newTime.slice(0, 16)}:00Z`), timeZone).toISOString();
    const response = await fetch(`/api/social/posts/${post.id}/schedule`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scheduledAt }) });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) { toast.error(body.error || "Jadwal gagal diubah."); return; }
    editing = "";
    toast.success("Jadwal diubah.");
    await invalidateAll();
  }

  async function act(post: Post, target: Target, action: "retry" | "cancel") {
    let body: Record<string, unknown> = {};
    if (action === "retry" && target.status === "needs_action" && target.platform !== "tiktok") {
      const facebook = target.platform === "facebook";
      const ok = await confirmAction({
        title: `Sudah dicek di ${NAME[target.platform]}?`,
        description: `Unggahan sebelumnya terputus, jadi post ini mungkin sudah tayang. Coba lagi hanya kalau post ini belum ada di ${facebook ? "Halaman Facebook" : "profil Instagram"}, supaya tidak tayang dua kali.`,
        confirmLabel: "Belum tayang, coba lagi",
      });
      if (!ok) return;
      body = { confirmNotPosted: true };
    }
    if (action === "cancel" && !(await confirmAction({ title: "Batalkan post ini?", description: `Post ke ${NAME[target.platform]} tidak akan diunggah.`, confirmLabel: "Batalkan post", cancelLabel: "Kembali", destructive: true }))) return;
    const response = await fetch(`/api/social/posts/${post.id}/targets/${target.id}/${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) { toast.error(result.error || "Gagal."); return; }
    toast.success(action === "retry" ? "Dicoba lagi." : "Dibatalkan.");
    await invalidateAll();
  }

  // --- Batalkan what did not go out: one target (undo over confirm), or everything under Perlu dicek ---
  const failed = (target: Target) => target.status === "failed" || target.status === "needs_action";
  const send = (path: string, body: object = {}) => fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
    .then(async (response) => ({ ok: response.ok, result: await response.json().catch(() => ({})) }), () => ({ ok: false, result: {} as Record<string, any> }));
  const undo = (targetIds: string[]) => ({ action: { label: "Urungkan", onClick: async () => {
    if (!(await send("/api/social/posts/restore", { targetIds })).ok) toast.error("Belum bisa dikembalikan. Coba lagi.");
    await invalidateAll();
  } } });
  let givingUp = $state(false);
  async function giveUp(post: Post, target: Target) {
    givingUp = true;
    const { ok, result } = await send(`/api/social/posts/${post.id}/targets/${target.id}/cancel`);
    if (ok) toast.success(`${target.options?.storyOf ? "Story" : "Post"} ke ${NAME[target.platform]} dibatalkan.`, undo(result.restorable ?? []));
    else toast.error(result.error || "Belum bisa dibatalkan. Coba lagi.");
    await invalidateAll();
    givingUp = false;
  }
  async function giveUpAll() {
    const count = data.counts.trouble;
    const sure = await confirmAction({
      title: `Batalkan ${count} post?`,
      description: "Yang gagal atau belum jelas tidak dikirim lagi dan keluar dari Perlu dicek. Yang sudah tayang tetap tayang.",
      confirmLabel: `Batalkan ${count} post`, cancelLabel: "Kembali",
    });
    if (!sure) return;
    givingUp = true;
    const { ok, result } = await send("/api/social/posts/cancel", { q: data.q || "" });
    if (ok) toast.success(`${result.posts} post dibatalkan.`, undo(result.restorable ?? []));
    else toast.error(result.error || "Belum bisa dibatalkan. Coba lagi.");
    await invalidateAll();
    givingUp = false;
  }

  // --- Kirim ke Instagram / Kirim ke Facebook: a post that is out elsewhere, sent there too ---
  let sending = $state("");
  /** The server knows where a post still fits (out elsewhere, not there yet, files kept): resendRefusal. */
  const sendable = (post: Post) => post.sendTo.filter((platform) => data.sendAccounts[platform]);
  async function sendTo(post: Post, platform: "instagram" | "facebook") {
    const name = NAME[platform];
    const ok = await confirmAction({
      title: `Kirim ke ${name} ${data.sendAccounts[platform]}?`,
      description: platform === "facebook"
        ? "Post ini langsung tayang di Halaman dengan media dan caption yang sama, tanpa Story."
        : "Post ini langsung tayang di profil dengan media dan caption yang sama, tanpa kolaborator, musik, dan Story.",
      confirmLabel: `Kirim ke ${name}`,
    });
    if (!ok || sending) return;
    sending = `${post.id}:${platform}`;
    try {
      const response = await fetch(`/api/social/posts/${post.id}/send`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ platform }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { toast.error(result.error || result.message || `Belum bisa dikirim ke ${name}.`, { duration: 10_000 }); return; }
      toast.success(`Masuk antrean ke ${name}.`);
      await invalidateAll();
    } catch {
      toast.error(`Belum bisa dikirim ke ${name}. Coba lagi.`);
    } finally { sending = ""; }
  }

  // --- Ubah Story: the Story after a scheduled Instagram or Facebook feed post, while it still waits ---
  let storyOpen = $state(false);
  let storyEdit = $state<StoryEditTarget | null>(null);
  let storyPlatform = $state<"instagram" | "facebook">("instagram");
  const storyAccount = (platform: string) => (platform === "facebook" ? data.storyAccounts.facebook : data.storyAccounts.instagram);
  /** Instagram and Facebook feed targets of a post still more than a minute away can change their Story. */
  const storyEditable = (post: Post, target: Target) => target.platform !== "tiktok" && target.status === "queued" && !target.options?.storyOf
    && (target.options?.kind || post.kind) !== "story" && Boolean(post.scheduledAt) && new Date(post.scheduledAt!).getTime() > now + 60_000;
  function storyLine(post: Post, target: Target): string {
    const kind = String(target.options?.kind || post.kind);
    const settings = readStorySettings(target.options?.story ?? {}, { connection: storyAccount(target.platform)?.connection || "session", videoFits: storyVideoFits(kind, post.files[0]) });
    return storySummary(settings);
  }
  function openStory(post: Post, target: Target) {
    storyPlatform = target.platform === "facebook" ? "facebook" : "instagram";
    storyEdit = { postId: post.id, targetId: target.id, kind: String(target.options?.kind || post.kind), options: target.options, file: post.files[0] || null };
    storyOpen = true;
  }

  /** A mark made with "Tandai sudah diposting" (posted by hand): remove it, with Urungkan. */
  async function unmark(post: Post, target: Target) {
    if (!target.outputId) return;
    const response = await fetch(`/api/outputs/${target.outputId}/manual-posts?publication=${encodeURIComponent(target.id)}`, { method: "DELETE" });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) { toast.error(result.error || result.message || "Tanda belum bisa dihapus. Coba lagi."); return; }
    const restore = { platforms: [target.platform], caption: post.caption, links: { [target.platform]: target.postUrl || "" }, publishedAt: target.publishedAt ? new Date(target.publishedAt).toISOString() : null };
    toast.success(`Tanda ${NAME[target.platform] || target.platform} dihapus.`, {
      action: { label: "Urungkan", onClick: async () => {
        const back = await fetch(`/api/outputs/${target.outputId}/manual-posts`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(restore) });
        if (!back.ok) toast.error("Tanda belum bisa dikembalikan. Coba lagi.");
        await invalidateAll();
      } },
    });
    await invalidateAll();
  }
</script>

<svelte:head><title>Publikasi · Ngomten</title></svelte:head>

<div data-slot="page">
  <PageHeader title="Publikasi" listFirst description="Post ke Instagram, Facebook, dan TikTok, dan status tiap akun tujuan.">
    {#snippet actions()}
      {#if $page.data.workspaceRole === "admin"}<Button variant="outline" href="/publishing"><Icon name="publishing" /><span class="max-sm:sr-only">Akun publikasi</span></Button>{/if}
      <!-- An empty page has this button in the middle; one is enough. -->
      {#if posts.length || data.counts?.all || data.q}<Button href="/posts/new"><Icon name="plus" />Buat post</Button>{/if}
    {/snippet}
  </PageHeader>

  {#if !data.counts?.all && !data.q && !posts.length}
    <EmptyState card icon="send" text="Belum ada post ke Instagram, Facebook, atau TikTok."><Button href="/posts/new"><Icon name="plus" />Buat post</Button></EmptyState>
  {:else}
    <section class="@container/alat" aria-label="Cari dan saring post">
      <div class="flex flex-wrap items-center gap-2">
        <SearchField id="post-search" label="Cari post" placeholder="Cari judul atau caption…" bind:value={searchTerm} onsearch={onSearch} class="flex-1 basis-40 @2xl/alat:max-w-80" />
        <LinkTabs label="Saring status" unit="post" fill items={tabs} class="basis-full @2xl/alat:basis-auto" />
      </div>
    </section>

    {#if !posts.length}
      <EmptyState card icon="send" text={data.q ? "Tidak ada post yang cocok." : data.view === "scheduled" ? "Tidak ada post yang menunggu jadwal." : data.view === "trouble" ? "Semua post beres." : "Belum ada post yang tayang."}>
        <Button variant="outline" href="/posts" onclick={() => (searchTerm = "")}>Tampilkan semua</Button>
      </EmptyState>
    {:else}
    <div class="grid gap-3">
      {#if data.view === "trouble" && data.counts.trouble > 1}
        <!-- A list of old failures: closed in one go. A single one has its own Batalkan. -->
        <div class="box-note flex flex-wrap items-center gap-x-3 gap-y-2" data-testid="trouble-notice">
          <Icon name="info" size={16} class="text-muted-foreground shrink-0 max-sm:hidden" />
          <p class="text-muted-foreground min-w-0 flex-1 basis-64 text-sm">Sudah tidak perlu dikirim? Semuanya bisa dibatalkan sekaligus.</p>
          <Button variant="outline" size="sm" disabled={givingUp} onclick={() => void giveUpAll()}><Icon name="x-circle" size={15} />Batalkan {data.counts.trouble} post</Button>
        </div>
      {/if}
      <ul class="box-flush divide-y" aria-label="Post">
        {#each posts as post (post.id)}
          {@const open = opened.has(post.id)}
          <li class={cn(post.id === createdId && "bg-accent/40")} data-testid="post-row">
            <div class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1.5 px-3 py-2 md:grid-cols-[minmax(0,1fr)_auto_auto]">
              <button type="button" class="group focus-visible:ring-ring/50 flex min-w-0 items-center gap-3 rounded-md text-start outline-none focus-visible:ring-[3px]" aria-expanded={open} aria-controls={`rincian-${post.id}`} onclick={() => toggle(post.id)}>
                <ContentThumb assetId={post.thumbAssetId} sourceType={post.files[0]?.mimeType.startsWith("image/") ? "image" : "video"} size="sm" />
                <span class="grid min-w-0 gap-0.5">
                  <strong class="line-clamp-2 text-sm font-medium group-hover:underline md:line-clamp-1">{postTitle(post)}</strong>
                  <span class="text-muted-foreground flex min-w-0 items-center gap-1 text-xs"><span class="truncate">{KIND[post.kind] || "Post"} · {whenText(post)}</span><Icon name="chevron-down" size={13} class={cn("shrink-0 transition-transform", open && "rotate-180")} /></span>
                </span>
              </button>
              <!-- One state per platform; the link goes to the post itself. -->
              <span class="flex flex-wrap items-center gap-1.5 max-md:col-span-2 max-md:row-start-2 max-md:ps-12">
                {#each platformStates(post, now) as state (state.platform)}
                  {@const name = NAME[state.platform] || state.platform}
                  {#if state.url}
                    <a href={state.url} target="_blank" rel="noreferrer" class={cn(buttonVariants({ variant: "outline", size: "sm" }), "gap-1.5 font-normal no-underline")} aria-label={`${name}: ${state.label}. Buka postingnya`} title={`Buka di ${name}`} data-testid="platform-{state.platform}">
                      <Icon name={state.platform} size={15} /><span class={cn("size-1.5 rounded-full", DOT[state.tone])} aria-hidden="true"></span>{state.label}<Icon name="external-link" size={13} class="text-muted-foreground" />
                    </a>
                  {:else}
                    <span class="text-foreground inline-flex h-8 items-center gap-1.5 rounded-md border border-transparent px-2 text-sm" title={name} data-testid="platform-{state.platform}">
                      <Icon name={state.platform} size={15} /><span class="sr-only">{name}:</span><span class={cn("size-1.5 rounded-full", DOT[state.tone])} aria-hidden="true"></span>{state.label}
                    </span>
                  {/if}
                {/each}
              </span>
              <DropdownMenu.Root>
                <DropdownMenu.Trigger class={buttonVariants({ variant: "ghost", size: "icon", class: "text-muted-foreground max-md:col-start-2 max-md:row-start-1" })} aria-label={`Opsi ${postTitle(post)}`}><Icon name="more" size={16} /></DropdownMenu.Trigger>
                <DropdownMenu.Content align="end" class="w-56">
                  <DropdownMenu.Item onSelect={() => toggle(post.id)}><Icon name="info" />{open ? "Tutup rincian" : "Lihat rincian"}</DropdownMenu.Item>
                  {#if post.contentId}<DropdownMenu.Item>{#snippet child({ props })}<a {...props} href="/content/{post.contentId}{post.targets[0]?.outputId ? `?output=${post.targets[0].outputId}` : ""}"><Icon name="pen" />Buka konten</a>{/snippet}</DropdownMenu.Item>{/if}
                  {#if post.caption}<DropdownMenu.Item onSelect={() => void copyCaption(post)}><Icon name="copy" />Salin caption</DropdownMenu.Item>{/if}
                  {#if sendable(post).length}
                    <DropdownMenu.Separator />
                    {#each sendable(post) as platform (platform)}
                      <DropdownMenu.Item disabled={Boolean(sending)} onSelect={() => void sendTo(post, platform)} data-testid="send-{platform}"><Icon name={platform} />Kirim ke {NAME[platform]}</DropdownMenu.Item>
                    {/each}
                  {/if}
                </DropdownMenu.Content>
              </DropdownMenu.Root>
            </div>

            {#if open}
              <div id={`rincian-${post.id}`} class="bg-muted/30 grid gap-x-6 gap-y-3 border-t px-3 py-3 md:grid-cols-2 md:ps-15" data-testid="post-detail">
                <div class="grid min-w-0 content-start gap-2">
                  <p class="line-clamp-[12] text-sm whitespace-pre-line">{post.caption || "Tanpa caption"}</p>
                  <p class="text-muted-foreground text-xs">{post.files.length} file · {post.manual ? `dicatat ${time(post.createdAt)}` : `dibuat ${time(post.createdAt)}`}{post.scheduledAt ? ` · dijadwalkan ${time(post.scheduledAt)}` : ""}</p>
                  {#if post.scheduledAt && post.targets.some((target) => target.status === "queued")}
                    {#if editing === post.id}
                      <form class="flex flex-wrap items-center gap-2" onsubmit={(event) => { event.preventDefault(); void reschedule(post); }}>
                        <input type="datetime-local" bind:value={newTime} class="border-input bg-background h-8 rounded-md border px-2 text-sm" aria-label="Jadwal baru ({zoneLabel})" required />
                        <ScheduleShortcuts zone={timeZone} onpick={(value) => (newTime = value)} />
                        <Button size="sm" type="submit">Simpan</Button>
                        <Button size="sm" variant="ghost" type="button" onclick={() => (editing = "")}>Batal</Button>
                      </form>
                    {:else}
                      <Button variant="outline" size="sm" class="w-fit" onclick={() => { editing = post.id; newTime = scheduleInput(post.scheduledAt, timeZone); }}><Icon name="clock" size={14} />Ubah jadwal</Button>
                    {/if}
                  {/if}
                </div>
                <ul class="divide-y">
                  {#each post.targets as target (target.id)}
                    {@const status = TARGET_STATUS[target.status] || TARGET_STATUS.queued}
                    <li class="grid gap-1 py-2 first:pt-0 last:pb-0">
                      <div class="flex flex-wrap items-center gap-2">
                        <Icon name={target.platform} size={16} />
                        <span class="text-sm font-medium">{NAME[target.platform] || target.platform}{target.options?.storyOf ? " · Story post baru" : ""}</span>
                        <StatusBadge tone={status.tone} label={status.label} class="bg-background" />
                        <span class="ms-auto flex gap-1">
                          {#if target.postUrl && target.options?.storyOf}<Button variant="ghost" size="sm" href={target.postUrl} target="_blank" rel="noreferrer"><Icon name="external-link" size={14} />Lihat</Button>{/if}
                          {#if failed(target)}
                            <Button variant="outline" size="sm" onclick={() => act(post, target, "retry")}>Coba lagi</Button>
                            <Button variant="ghost" size="sm" disabled={givingUp} onclick={() => giveUp(post, target)}>Batalkan</Button>
                          {/if}
                          {#if target.status === "queued"}<Button variant="ghost" size="sm" onclick={() => act(post, target, "cancel")}>Batalkan</Button>{/if}
                          {#if target.manual && target.outputId}<Button variant="ghost" size="sm" onclick={() => unmark(post, target)}>Hapus tanda</Button>{/if}
                        </span>
                      </div>
                      {#if target.error && target.status !== "published"}<p class={cn("text-xs", failed(target) ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground")}>{target.error}</p>{/if}
                      {#if target.options?.collaborators?.length}<p class="text-muted-foreground text-xs">Kolaborator: @{target.options.collaborators.join(", @")}{target.options.shareToFacebook ? " · juga ke Facebook" : ""}</p>{:else if target.options?.shareToFacebook}<p class="text-muted-foreground text-xs">Juga ke Facebook</p>{/if}
                      {#if storyEditable(post, target)}
                        <p class="text-muted-foreground flex flex-wrap items-center gap-x-2 text-xs" data-testid="story-line">
                          <span>{target.options?.shareToStory ? `Story setelah tayang · ${storyLine(post, target)}` : "Tanpa Story"}</span>
                          <button type="button" class="text-foreground font-medium underline underline-offset-4" onclick={() => openStory(post, target)}>{target.options?.shareToStory ? "Ubah Story" : "Atur Story"}</button>
                        </p>
                      {:else if target.options?.shareToStory}<p class="text-muted-foreground text-xs">Dibagikan juga ke Story setelah tayang</p>{/if}
                      {#if target.publishedAt}<p class="text-muted-foreground text-xs">Tayang {time(target.publishedAt)}{target.manual ? " · ditandai manual (diunggah sendiri)" : target.attempts > 1 ? ` · ${target.attempts} percobaan` : ""}</p>{/if}
                    </li>
                  {/each}
                </ul>
              </div>
            {/if}
          </li>
        {/each}
      </ul>
      {#if data.more}
        <Button variant="outline" size="sm" class="justify-self-center" href={listUrl({ n: data.more })} data-sveltekit-noscroll>Muat lagi</Button>
      {/if}
    </div>
    {/if}
  {/if}
</div>

<StoryEditDialog bind:open={storyOpen} edit={storyEdit} account={data.storyAccounts[storyPlatform]} onsaved={() => invalidateAll()} />
