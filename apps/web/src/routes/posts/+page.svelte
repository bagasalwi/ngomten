<script lang="ts">
  import { DEFAULT_TIME_ZONE, fromWallTime } from "@ngomten/shared/src/timezone";
  import { invalidateAll } from "$app/navigation";
  import { page } from "$app/stores";
  import { onMount } from "svelte";
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import StatusBadge, { type StatusTone } from "$lib/components/StatusBadge.svelte";
  import * as Empty from "$lib/components/ui/empty/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { confirmAction } from "$lib/confirm.svelte";
  import ScheduleShortcuts from "$lib/components/publish/ScheduleShortcuts.svelte";
  import { scheduleInput } from "$lib/schedule-time";
  import StoryEditDialog, { type StoryEditTarget } from "$lib/components/publish/StoryEditDialog.svelte";
  import { readStorySettings, storySummary, storyVideoFits } from "@ngomten/shared/src/story-settings";
  import { cn } from "$lib/utils.js";

  let { data } = $props();
  type Target = { id: string; platform: string; status: string; attempts: number; postUrl: string | null; error: string | null; publishedAt: string | Date | null; scheduledAt: string | Date | null; options: Record<string, any> | null; outputId: string | null; manual: boolean };
  type Post = { id: string; caption: string; kind: string; manual: boolean; sendTo: Array<"instagram" | "facebook">; scheduledAt: string | Date | null; createdAt: string | Date; files: Array<{ storageKey: string; mimeType: string; width?: number | null; height?: number | null; duration?: number | null; bytes?: number | null }>; targets: Target[] };
  const posts = $derived(data.posts as Post[]);
  const createdId = $derived($page.url.searchParams.get("created"));

  const STATUS: Record<string, { tone: StatusTone; label: string }> = {
    queued: { tone: "info", label: "Dalam antrean" },
    processing: { tone: "info", label: "Sedang diunggah" },
    published: { tone: "success", label: "Tayang" },
    failed: { tone: "danger", label: "Gagal" },
    needs_action: { tone: "warning", label: "Perlu dicek" },
    cancelled: { tone: "neutral", label: "Dibatalkan" },
  };
  const KIND: Record<string, string> = { photo: "Foto", carousel: "Carousel", video: "Video", reels: "Reels", story: "Story" };
  const NAME: Record<string, string> = { instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok" };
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
        description: `Upload sebelumnya terputus, jadi post ini mungkin sudah tayang. Coba lagi hanya kalau post ini belum ada di ${facebook ? "Halaman Facebook" : "profil Instagram"}, supaya tidak tayang dua kali.`,
        confirmLabel: "Belum tayang, coba lagi",
      });
      if (!ok) return;
      body = { confirmNotPosted: true };
    }
    if (action === "cancel" && !(await confirmAction({ title: "Batalkan post ini?", description: `Post ke ${NAME[target.platform]} tidak akan diunggah.`, confirmLabel: "Batalkan", destructive: true }))) return;
    const response = await fetch(`/api/social/posts/${post.id}/targets/${target.id}/${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) { toast.error(result.error || "Gagal."); return; }
    toast.success(action === "retry" ? "Dicoba lagi." : "Dibatalkan.");
    await invalidateAll();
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

<div data-slot="page" class="grid gap-6">
  <PageHeader title="Publikasi" description="Post ke Instagram, Facebook, dan TikTok, dan status tiap akun tujuan.">
    {#snippet actions()}
      {#if $page.data.workspaceRole === "admin"}<Button variant="outline" href="/publishing"><Icon name="publishing" />Akun publikasi</Button>{/if}
      <!-- An empty page has this button in the middle; one is enough. -->
      {#if posts.length}<Button href="/posts/new"><Icon name="plus" />Buat post</Button>{/if}
    {/snippet}
  </PageHeader>

  {#if !posts.length}
    <Empty.Root class="bg-card border">
      <Empty.Header>
        <Empty.Media variant="icon"><Icon name="send" /></Empty.Media>
        <Empty.Title>Belum ada post</Empty.Title>
        <Empty.Description>Publikasikan hasil render atau file dari perangkat Anda ke Instagram, Facebook, dan TikTok.</Empty.Description>
      </Empty.Header>
      <Empty.Content><Button href="/posts/new"><Icon name="plus" />Buat post pertama</Button></Empty.Content>
    </Empty.Root>
  {:else}
    <ul class="grid gap-3" aria-label="Post">
      {#each posts as post (post.id)}
        <li class={cn("bg-card grid gap-3 rounded-lg border p-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]", post.id === createdId && "ring-ring ring-2")}>
          <div class="grid min-w-0 content-start gap-1">
            <span class="text-muted-foreground text-xs">{KIND[post.kind] || "Post"} · {post.files.length} file · {post.manual ? `diposting manual, dicatat ${time(post.createdAt)}` : post.scheduledAt ? `dijadwalkan ${time(post.scheduledAt)}` : `dibuat ${time(post.createdAt)}`}</span>
            <p class="line-clamp-3 text-sm whitespace-pre-line">{post.caption || "Tanpa caption"}</p>
            {#if post.scheduledAt && post.targets.some((target) => target.status === "queued")}
              {#if editing === post.id}
                <form class="mt-1 flex flex-wrap items-center gap-2" onsubmit={(event) => { event.preventDefault(); void reschedule(post); }}>
                  <input type="datetime-local" bind:value={newTime} class="border-input h-8 rounded-md border bg-transparent px-2 text-sm" aria-label="Jadwal baru ({zoneLabel})" required />
                  <ScheduleShortcuts zone={timeZone} onpick={(value) => (newTime = value)} />
                  <Button size="sm" type="submit">Simpan</Button>
                  <Button size="sm" variant="ghost" type="button" onclick={() => (editing = "")}>Batal</Button>
                </form>
              {:else}
                <Button variant="ghost" size="sm" class="w-fit px-0" onclick={() => { editing = post.id; newTime = scheduleInput(post.scheduledAt, timeZone); }}><Icon name="clock" size={14} />Ubah jadwal</Button>
              {/if}
            {/if}
          </div>
          <ul class="grid content-start gap-2">
            {#each post.targets as target (target.id)}
              {@const status = STATUS[target.status] || STATUS.queued}
              <li class="grid gap-1 rounded-md border p-2.5">
                <div class="flex flex-wrap items-center gap-2">
                  <Icon name={target.platform} size={16} />
                  <span class="text-sm font-medium">{NAME[target.platform] || target.platform}{target.options?.storyOf ? " · Story post baru" : ""}</span>
                  <StatusBadge tone={status.tone} label={status.label} />
                  <span class="ms-auto flex gap-1">
                    {#if target.postUrl}<Button variant="ghost" size="sm" href={target.postUrl} target="_blank" rel="noreferrer"><Icon name="external-link" size={14} />Lihat</Button>{/if}
                    {#if target.status === "failed" || target.status === "needs_action"}<Button variant="outline" size="sm" onclick={() => act(post, target, "retry")}>Coba lagi</Button>{/if}
                    {#if target.status === "queued"}<Button variant="ghost" size="sm" onclick={() => act(post, target, "cancel")}>Batalkan</Button>{/if}
                    {#if target.manual && target.outputId}<Button variant="ghost" size="sm" onclick={() => unmark(post, target)}>Hapus tanda</Button>{/if}
                  </span>
                </div>
                {#if target.error && target.status !== "published"}<p class={cn("text-xs", target.status === "queued" ? "text-muted-foreground" : "text-amber-700 dark:text-amber-400")}>{target.error}</p>{/if}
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
            {#if sendable(post).length}
              <li class="flex flex-wrap gap-2">
                {#each sendable(post) as platform (platform)}
                  <Button variant="outline" size="sm" disabled={Boolean(sending)} onclick={() => sendTo(post, platform)} data-testid="send-{platform}"><Icon name={platform} size={14} />{sending === `${post.id}:${platform}` ? "Mengirim…" : `Kirim ke ${NAME[platform]}`}</Button>
                {/each}
              </li>
            {/if}
          </ul>
        </li>
      {/each}
    </ul>
  {/if}
</div>

<StoryEditDialog bind:open={storyOpen} edit={storyEdit} account={data.storyAccounts[storyPlatform]} onsaved={() => invalidateAll()} />
