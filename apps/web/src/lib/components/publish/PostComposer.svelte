<script lang="ts">
  import { DEFAULT_TIME_ZONE, fromWallTime, toWallTime } from "@ngomten/shared/src/timezone";
  import type { Snippet } from "svelte";
  import { page } from "$app/stores";
  import { untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import * as Card from "$lib/components/ui/card/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Checkbox } from "$lib/components/ui/checkbox/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { Textarea } from "$lib/components/ui/textarea/index.js";
  import { cn } from "$lib/utils.js";
  import { flattenForTiktok, INSTAGRAM_CAROUSEL_PAUSED, SOCIAL_LIMITS, socialMediaWarnings, validateSocialMedia, type MediaFacts, type SocialKind } from "@ngomten/shared/src/social-limits";
  import { META_COPY } from "@ngomten/publishing/src/meta";

  type Account = { id: string; platform: "instagram" | "tiktok"; username: string | null; status: string; metadata?: Record<string, any> | null };
  type FacebookPage = { id: string; name: string; type: "PAGE" | "USER" };
  type Track = { id: string; audioAssetId: string; audioClusterId: string; title: string; artist: string; durationMs: number; highlightMs: number; musicCanonicalId?: string | null; coverUrl?: string | null; previewUrl?: string | null; explicit?: boolean };
  type Facts = MediaFacts & { storageKey: string; name?: string };

  /**
   * The post composer shared by Buat post (/posts/new) and the editor's Publikasikan dialog:
   * targets and time, Instagram and TikTok options, the caption (with its TikTok tab), preview,
   * live checks and the one submit button. The caller owns the media card (`media`) and says
   * what the post sends (`payload`: an outputId or uploads).
   */
  let {
    accounts,
    files,
    media,
    payload,
    caption: offeredCaption = "",
    captionKey = "",
    busy = false,
    notify = true,
    onCreated,
    onShare = undefined,
  }: {
    accounts: Account[];
    files: Facts[];
    /** The media card's contents (source toggle and files, or the editor's output). */
    media: Snippet;
    payload: () => Record<string, unknown>;
    /** The caption to start from; a new captionKey (another output) offers it again. */
    caption?: string;
    captionKey?: string;
    /** Media still uploading: submit waits. */
    busy?: boolean;
    /** Show the "queued / scheduled" toast (the editor dialog shows its own, with a link). */
    notify?: boolean;
    onCreated: (post: { id: string }, scheduled: boolean) => void | Promise<void>;
    /** The editor's Simpan / Bagikan, offered where Instagram carousels are paused (post it by hand instead). */
    onShare?: () => void;
  } = $props();

  const igAccount = $derived(accounts.find((a) => a.platform === "instagram" && a.status !== "disconnected") || null);
  const ttAccount = $derived(accounts.find((a) => a.platform === "tiktok" && a.status !== "disconnected") || null);
  const isAdmin = $derived($page.data?.workspaceRole === "admin");
  // Connected with a Meta token: Meta's API (no music, no Facebook share; carousels work; Story only for Business).
  const viaMeta = $derived(igAccount?.metadata?.connection === "meta_token");
  const storyRefused = $derived(viaMeta && igAccount?.metadata?.storyUnsupported === true);

  // --- targets and options ---
  let toInstagram = $state(true);
  let toTiktok = $state(false);
  const igReady = $derived(Boolean(igAccount && igAccount.status !== "needs_login"));
  const ttReady = $derived(Boolean(ttAccount && ttAccount.status !== "needs_login"));
  $effect.pre(() => { if (!igReady) toInstagram = false; });
  $effect.pre(() => { if (!ttReady) toTiktok = false; });

  const KINDS: Array<{ id: SocialKind; label: string }> = [
    { id: "photo", label: "Foto" }, { id: "carousel", label: "Carousel" }, { id: "reels", label: "Reels" }, { id: "video", label: "Video feed" }, { id: "story", label: "Story" },
  ];
  let kindChoice = $state<SocialKind | "">("");
  const autoKind = $derived<SocialKind>(files.length > 1 ? "carousel" : files[0]?.mimeType.startsWith("video/") ? "reels" : "photo");
  const igKind = $derived<SocialKind>(kindChoice && !(storyRefused && kindChoice === "story") ? kindChoice : autoKind);
  const kinds = $derived(storyRefused ? KINDS.filter((kind) => kind.id !== "story") : KINDS);

  let collaboratorsText = $state("");
  let shareToFacebook = $state(false);
  /** After the feed post is out: a "Post baru" story with the post as a tappable sticker. */
  let shareToStory = $state(false);
  // Facebook destinations saved on the Instagram account; the composer starts from the last one used.
  let fbPages = $state<FacebookPage[]>(untrack(() => savedPages(accounts.find((a) => a.platform === "instagram")?.metadata)));
  let fbChoice = $state(untrack(() => { const last = String(accounts.find((a) => a.platform === "instagram")?.metadata?.facebookLast || ""); return fbPages.some((page) => page.id === last) ? last : ""; }));
  if (untrack(() => fbChoice)) shareToFacebook = true;
  let fbNewName = $state("");
  let fbNewId = $state("");
  let fbNewType = $state<"PAGE" | "USER">("PAGE");
  let fbSaving = $state(false);
  function savedPages(metadata: Record<string, any> | null | undefined): FacebookPage[] {
    return (Array.isArray(metadata?.facebookPages) ? metadata.facebookPages : []).filter((page: any) => page && /^\d{5,30}$/.test(String(page.id)));
  }
  async function storePages(next: FacebookPage[]) {
    if (!igAccount) return false;
    fbSaving = true;
    try {
      const response = await fetch(`/api/social/accounts/${igAccount.id}/facebook-pages`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pages: next }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) { toast.error(body.error || "Page gagal disimpan."); return false; }
      fbPages = body.pages || next;
      return true;
    } finally { fbSaving = false; }
  }
  async function addPage() {
    const page = { id: fbNewId.trim(), name: fbNewName.trim(), type: fbNewType };
    if (await storePages([...fbPages.filter((other) => other.id !== page.id), page])) {
      fbChoice = page.id; fbNewName = ""; fbNewId = ""; fbNewType = "PAGE";
      toast.success(`Page "${page.name}" disimpan.`);
    }
  }
  async function removePage(id: string) {
    if (await storePages(fbPages.filter((page) => page.id !== id)) && fbChoice === id) fbChoice = "";
  }
  const fbPage = $derived(fbPages.find((page) => page.id === fbChoice) || null);

  // "Musik": an Instagram track over a feed photo or carousel (Instagram plays 30 seconds of it).
  let music = $state<(Track & { startMs: number }) | null>(null);
  let musicQuery = $state("");
  let musicResults = $state<Track[]>([]);
  let musicBusy = $state(false);
  let musicMessage = $state("");
  let playing = $state("");
  let player: HTMLAudioElement | undefined = $state();
  const musicAllowed = $derived(igKind === "photo" || igKind === "carousel");
  async function searchMusic() {
    if (!musicQuery.trim() || musicBusy) return;
    musicBusy = true; musicMessage = "";
    try {
      const response = await fetch("/api/social/music/search", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ q: musicQuery }) });
      const body = await response.json().catch(() => ({}));
      musicResults = body.tracks || [];
      musicMessage = body.error || (musicResults.length ? "" : "Lagu tidak ditemukan. Coba kata lain.");
    } catch { musicMessage = "Pencarian musik gagal. Coba lagi."; } finally { musicBusy = false; }
  }
  function pickTrack(track: Track) {
    const longest = Math.max(0, track.durationMs - 30_000);
    music = { ...track, startMs: Math.min(track.highlightMs || 0, longest) };
    musicResults = []; stopPreview();
  }
  function preview(url: string | null | undefined, startMs = 0) {
    if (!player || !url) return;
    if (playing === url) { stopPreview(); return; }
    player.src = url; player.currentTime = startMs / 1000; void player.play().catch(() => (playing = "")); playing = url;
  }
  function stopPreview() { player?.pause(); playing = ""; }
  const clock = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor((ms % 60_000) / 1000)).padStart(2, "0")}`;
  const collaborators = $derived(collaboratorsText.split(/[\s,]+/).map((name) => name.trim().replace(/^@/, "")).filter(Boolean));
  const igExtrasProblem = $derived(!toInstagram ? "" : collaborators.length > SOCIAL_LIMITS.instagram.maxCollaborators ? `Maksimal ${SOCIAL_LIMITS.instagram.maxCollaborators} kolaborator.` : "");

  let ttPrivate = $state(false);
  let ttComment = $state(true);
  let ttDuet = $state(false);
  let ttStitch = $state(false);
  let ttAiLabel = $state(false);

  let caption = $state(untrack(() => offeredCaption));
  // Another output picked: its caption replaces the text unless the person already edited it.
  let autoCaption = untrack(() => offeredCaption);
  let shownKey = untrack(() => captionKey);
  $effect.pre(() => {
    const key = captionKey, next = offeredCaption;
    untrack(() => {
      if (key === shownKey) return;
      shownKey = key;
      if (!caption.trim() || caption === autoCaption) caption = next;
      autoCaption = next;
      kindChoice = "";
    });
  });
  // TikTok drops line breaks: its caption follows the main one (flattened) until the person edits it.
  let ttCaptionEdited = $state(false);
  let ttCaptionText = $state("");
  const ttCaption = $derived(ttCaptionEdited ? ttCaptionText : flattenForTiktok(caption));
  const ttLosesBreaks = $derived(!ttCaptionEdited && /\n/.test(caption.trim()));
  let captionTab = $state<"main" | "tiktok">("main");
  $effect.pre(() => { if (!toTiktok) captionTab = "main"; });
  let when = $state<"now" | "later">("now");
  let scheduleLocal = $state("");

  // --- checks (the server checks again) ---
  const igProblems = $derived(toInstagram ? validateSocialMedia("instagram", igKind, files, caption, { connection: viaMeta ? "meta_token" : null }) : []);
  const ttProblems = $derived(toTiktok ? validateSocialMedia("tiktok", "video", files, ttCaption) : []);
  const warnings = $derived(toTiktok ? socialMediaWarnings("tiktok", files) : []);
  // The input shows the app's time zone (APP_TIMEZONE, WIB by default), whatever the browser's is.
  const zone = $derived(($page.data as { timeZone?: string }).timeZone || DEFAULT_TIME_ZONE);
  const zoneLabel = $derived(($page.data as { timeZoneLabel?: string }).timeZoneLabel || "WIB");
  const scheduledInstant = (local: string) => fromWallTime(Date.parse(`${local.slice(0, 16)}:00Z`), zone);
  const scheduleProblem = $derived(when === "later" && (!scheduleLocal || scheduledInstant(scheduleLocal).getTime() < Date.now() + 60_000) ? "Pilih waktu jadwal minimal 1 menit dari sekarang." : "");
  const canSubmit = $derived((toInstagram || toTiktok) && files.length > 0 && !igProblems.length && !ttProblems.length && !scheduleProblem && !igExtrasProblem && !busy);

  let submitting = $state(false);
  let serverProblems = $state<string[]>([]);
  async function submit() {
    submitting = true; serverProblems = [];
    try {
      const targets = [
        ...(toInstagram ? [{ platform: "instagram", options: igKind === "story" ? {} : {
          collaborators, shareToFacebook: shareToFacebook && !viaMeta, shareToStory: shareToStory && !storyRefused,
          ...(shareToFacebook && fbPage && !viaMeta ? { fbDestinationId: fbPage.id, fbDestinationType: fbPage.type } : {}),
          ...(music && musicAllowed && !viaMeta ? { music: { audioAssetId: music.audioAssetId, audioClusterId: music.audioClusterId, title: music.title, artist: music.artist, musicCanonicalId: music.musicCanonicalId || undefined, durationMs: music.durationMs, startMs: music.startMs } } : {}),
        } }] : []),
        ...(toTiktok ? [{ platform: "tiktok", options: { visibility: ttPrivate ? "private" : "public", allowComment: ttComment, allowDuet: ttDuet, allowStitch: ttStitch, aiLabel: ttAiLabel, caption: ttCaption } }] : []),
      ];
      const response = await fetch("/api/social/posts", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ caption, instagramKind: igKind, targets, ...payload(), scheduledAt: when === "later" ? scheduledInstant(scheduleLocal).toISOString() : null }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) { serverProblems = body.problems?.length ? body.problems : [body.error || body.message || "Post gagal dibuat."]; return; }
      if (notify) toast.success(when === "later" ? "Post dijadwalkan." : "Post masuk antrean dan segera diunggah.");
      await onCreated(body.post, when === "later");
    } finally { submitting = false; }
  }

  const minSchedule = $derived(new Date(toWallTime(Date.now() + 5 * 60_000, zone)).toISOString().slice(0, 16));
  const mediaUrl = (file: Facts) => `/api/storage/${file.storageKey}`;
</script>

{#snippet targetCard(platform: "instagram" | "tiktok", account: Account | null, ready: boolean)}
  {@const name = platform === "instagram" ? "Instagram" : "TikTok"}
  <label class={cn("bg-card flex items-center gap-3 rounded-xl border p-3", ready ? "cursor-pointer has-[:checked]:border-foreground/80 has-[:checked]:shadow-sm" : "opacity-70")}>
    {#if platform === "instagram"}<Checkbox bind:checked={toInstagram} disabled={!ready} aria-label={`Kirim ke ${name}`} />{:else}<Checkbox bind:checked={toTiktok} disabled={!ready} aria-label={`Kirim ke ${name}`} />{/if}
    <Icon name={platform} size={20} />
    <span class="grid min-w-0 flex-1">
      <span class="truncate text-sm font-medium">{name}</span>
      <span class="text-muted-foreground truncate text-xs">
        {#if account && ready}@{account.username}{:else if account}Perlu login ulang{:else}Belum terhubung{/if}
      </span>
    </span>
    {#if !ready && isAdmin}<a href="/publishing" class="shrink-0 text-xs underline underline-offset-4">Hubungkan</a>{/if}
  </label>
{/snippet}

{#if !igAccount && !ttAccount}
  <Alert.Root><Icon name="info" /><Alert.Description>Belum ada akun Instagram atau TikTok yang terhubung. {isAdmin ? "Hubungkan di halaman Akun publikasi." : "Minta admin workspace menghubungkannya."}</Alert.Description></Alert.Root>
{/if}

<!-- lg: settings + caption on the left, preview on the right; xl: settings | caption | preview. -->
<div class="grid items-start gap-4 lg:grid-cols-12 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(15rem,18rem)]">
  <div class="grid min-w-0 gap-3 lg:col-span-7 xl:col-span-1">
    <Card.Root class="gap-3 py-4">
      <Card.Header class="px-4"><Card.Title>Media</Card.Title></Card.Header>
      <Card.Content class="grid gap-3 px-4">{@render media()}</Card.Content>
    </Card.Root>

      <Card.Root class="gap-3 py-4">
        <Card.Header class="px-4"><Card.Title>Tujuan dan waktu</Card.Title></Card.Header>
        <!-- Side by side only when the column is wide enough (the editor's dialog column is narrower than the page's). -->
        <Card.Content class="@container grid gap-3 px-4">
          <div class="grid gap-2 @md:grid-cols-2">
            {@render targetCard("instagram", igAccount, igReady)}
            {@render targetCard("tiktok", ttAccount, ttReady)}
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <div class="bg-muted grid h-9 w-56 grid-cols-2 rounded-lg p-[3px]" role="radiogroup" aria-label="Waktu publikasi">
              {#each [["now", "Sekarang"], ["later", "Jadwalkan"]] as const as [id, label] (id)}
                <button type="button" role="radio" aria-checked={when === id} onclick={() => (when = id)} class="text-muted-foreground aria-checked:bg-background aria-checked:text-foreground rounded-md text-sm font-medium aria-checked:shadow-sm">{label}</button>
              {/each}
            </div>
            {#if when === "later"}
              <Label for="post-when" class="sr-only">Tanggal dan jam ({zoneLabel})</Label>
              <Input id="post-when" type="datetime-local" bind:value={scheduleLocal} min={minSchedule} class="w-56" />
              <span class="text-muted-foreground text-xs">{zoneLabel}</span>
            {/if}
          </div>
        </Card.Content>
      </Card.Root>

      {#if toInstagram}
        <Card.Root class="gap-3 py-4">
          <Card.Header class="px-4"><Card.Title class="flex items-center gap-2"><Icon name="instagram" size={16} />Instagram</Card.Title></Card.Header>
          <Card.Content class="grid gap-3 px-4">
            <div class="grid gap-2">
              <Label>Jenis post</Label>
              <div class="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Jenis post Instagram">
                {#each kinds as kind (kind.id)}
                  <button type="button" role="radio" aria-checked={igKind === kind.id} onclick={() => (kindChoice = kind.id)}
                    class="aria-checked:bg-primary aria-checked:text-primary-foreground hover:bg-muted rounded-md border px-2.5 py-1 text-sm aria-checked:border-transparent">{kind.label}</button>
                {/each}
              </div>
              <p class="text-muted-foreground text-xs">{igKind === "story" ? "Story tidak memakai caption dan hilang setelah 24 jam." : igKind === "carousel" ? `Carousel ${SOCIAL_LIMITS.instagram.carousel.minItems}–${SOCIAL_LIMITS.instagram.carousel.maxItems} foto/video.` : "Dipilih otomatis dari media; ubah bila perlu."}</p>
            </div>
            {#if igKind !== "story"}
              <div class="grid gap-2">
                <Label for="ig-collab" class="flex items-center gap-2">Kolaborator <span class="text-muted-foreground font-normal">(opsional, maks. {SOCIAL_LIMITS.instagram.maxCollaborators})</span>{#if igKind === "reels" && collaborators.length && !viaMeta}<span class="rounded-full border border-amber-500/60 px-2 text-[11px] font-medium text-amber-700 dark:text-amber-400">Eksperimental</span>{/if}</Label>
                <Input id="ig-collab" bind:value={collaboratorsText} placeholder="@akun1 @akun2" autocomplete="off" />
                <p class="text-muted-foreground text-xs">Post tampil di profil mereka setelah undangan diterima.{igKind === "reels" && !viaMeta ? " Reels: lewat jalur tidak resmi." : ""}</p>
              </div>
              {#if storyRefused}
                <p class="text-xs text-amber-700 dark:text-amber-400">{META_COPY.storyBusiness}</p>
              {:else}
                <label class="flex w-fit cursor-pointer items-center gap-2 text-sm font-medium"><input type="checkbox" class="accent-primary size-4" bind:checked={shareToStory} />Bagikan juga ke Story setelah tayang</label>
                {#if shareToStory}<p class="text-muted-foreground -mt-1 text-xs">{viaMeta ? "Story berisi video/gambar yang sama dibuat otomatis setelah post tayang." : "Story \"Post baru\" dibuat otomatis dari gambar post ini, dengan stiker yang bisa diketuk ke post-nya."}</p>{/if}
              {/if}
              {#if viaMeta}
                <p class="text-muted-foreground text-xs">Lewat token Meta: musik Instagram dan bagikan ke Facebook tidak tersedia.</p>
              {:else}
              <label class="flex w-fit cursor-pointer items-center gap-2 text-sm font-medium"><input type="checkbox" class="accent-primary size-4" bind:checked={shareToFacebook} />Bagikan juga ke Facebook</label>
              {#if shareToFacebook}
                <div class="grid gap-2 ps-6">
                  <Label for="fb-target" class="text-xs">Tujuan Facebook</Label>
                  <select id="fb-target" bind:value={fbChoice} class="border-input h-9 rounded-md border bg-transparent px-2 text-sm">
                    <option value="">Otomatis: Facebook yang terhubung ke Instagram</option>
                    {#each fbPages as page (page.id)}<option value={page.id}>{page.name} · {page.type === "USER" ? "Akun pribadi" : "Page"}</option>{/each}
                  </select>
                  <details class="text-sm">
                    <summary class="text-muted-foreground hover:text-foreground w-fit cursor-pointer text-xs">{fbPages.length ? `Kelola Page tersimpan (${fbPages.length})` : "Simpan Page Facebook"}</summary>
                    <div class="mt-2 grid gap-2">
                      {#if fbPages.length}
                        <ul class="grid gap-1">
                          {#each fbPages as page (page.id)}
                            <li class="flex items-center gap-2 text-sm"><span class="min-w-0 flex-1 truncate">{page.name} <span class="text-muted-foreground font-mono text-xs">{page.id}</span></span><Button size="sm" variant="ghost" disabled={fbSaving} onclick={() => removePage(page.id)} aria-label={`Hapus ${page.name}`}>Hapus</Button></li>
                          {/each}
                        </ul>
                      {/if}
                      <div class="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_8rem]">
                        <Input bind:value={fbNewName} placeholder="Nama Page" maxlength={60} aria-label="Nama Page" />
                        <Input bind:value={fbNewId} placeholder="ID Page" inputmode="numeric" class="font-mono text-sm" aria-label="ID Page Facebook" />
                        <select bind:value={fbNewType} class="border-input h-9 rounded-md border bg-transparent px-2 text-sm" aria-label="Jenis tujuan"><option value="PAGE">Page</option><option value="USER">Akun pribadi</option></select>
                      </div>
                      <Button size="sm" variant="outline" class="justify-self-start" disabled={fbSaving || !fbNewName.trim() || !/^\d{5,30}$/.test(fbNewId.trim())} onclick={addPage}>{fbSaving ? "Menyimpan…" : "Simpan Page"}</Button>
                      <p class="text-muted-foreground text-xs">ID ada di Facebook: Page → Tentang → Transparansi Page. Tersimpan di akun Instagram ini untuk post berikutnya.</p>
                    </div>
                  </details>
                </div>
              {/if}
              {#if musicAllowed}
                <div class="grid gap-2">
                  <Label for="music-q" class="flex items-center gap-2">Musik <span class="text-muted-foreground font-normal">(opsional, dari Instagram)</span></Label>
                  {#if music}
                    <div class="bg-muted/40 grid gap-2 rounded-lg border p-2.5">
                      <div class="flex items-center gap-2.5">
                        {#if music.coverUrl}<img src={music.coverUrl} alt="" class="size-10 shrink-0 rounded object-cover" referrerpolicy="no-referrer" />{:else}<span class="bg-muted grid size-10 shrink-0 place-items-center rounded"><Icon name="music" size={16} /></span>{/if}
                        <span class="grid min-w-0 flex-1"><span class="truncate text-sm font-medium">{music.title}</span><span class="text-muted-foreground truncate text-xs">{music.artist}</span></span>
                        {#if music.previewUrl}<Button size="sm" variant="ghost" onclick={() => preview(music?.previewUrl, music?.startMs)}>{playing === music.previewUrl ? "Stop" : "Dengar"}</Button>{/if}
                        <Button size="sm" variant="ghost" onclick={() => { music = null; stopPreview(); }}>Hapus</Button>
                      </div>
                      {#if music.durationMs > 30_000}
                        <label class="grid gap-1 text-xs">
                          <span class="text-muted-foreground flex justify-between"><span>Mulai dari</span><span class="text-foreground tabular-nums">{clock(music.startMs)} – {clock(Math.min(music.durationMs, music.startMs + 30_000))}</span></span>
                          <input type="range" min="0" max={music.durationMs - 30_000} step="1000" bind:value={music.startMs} onchange={() => { if (playing) { stopPreview(); preview(music?.previewUrl, music?.startMs); } }} class="accent-primary" aria-label="Detik mulai musik" />
                        </label>
                      {/if}
                      <p class="text-muted-foreground text-xs">Instagram memutar 30 detik lagu ini di atas {igKind === "carousel" ? "carousel" : "foto"}.</p>
                    </div>
                  {:else}
                    <form class="flex gap-2" onsubmit={(event) => { event.preventDefault(); void searchMusic(); }}>
                      <Input id="music-q" bind:value={musicQuery} placeholder="Judul lagu atau artis" autocomplete="off" />
                      <Button type="submit" variant="outline" disabled={musicBusy || !musicQuery.trim()}>{musicBusy ? "Mencari…" : "Cari"}</Button>
                    </form>
                    {#if musicResults.length}
                      <ul class="grid max-h-72 gap-1 overflow-y-auto rounded-lg border p-1" aria-label="Hasil musik">
                        {#each musicResults as track (track.id)}
                          <li class="hover:bg-muted/60 flex items-center gap-2.5 rounded-md p-1.5">
                            {#if track.coverUrl}<img src={track.coverUrl} alt="" class="size-9 shrink-0 rounded object-cover" loading="lazy" referrerpolicy="no-referrer" />{:else}<span class="bg-muted size-9 shrink-0 rounded"></span>{/if}
                            <span class="grid min-w-0 flex-1"><span class="truncate text-sm font-medium">{track.title}{#if track.explicit} <span class="text-muted-foreground border px-1 text-[10px]">E</span>{/if}</span><span class="text-muted-foreground truncate text-xs">{track.artist} · {clock(track.durationMs)}</span></span>
                            {#if track.previewUrl}<Button size="sm" variant="ghost" onclick={() => preview(track.previewUrl, track.highlightMs)}>{playing === track.previewUrl ? "Stop" : "Dengar"}</Button>{/if}
                            <Button size="sm" variant="outline" onclick={() => pickTrack(track)}>Pilih</Button>
                          </li>
                        {/each}
                      </ul>
                    {/if}
                    {#if musicMessage}<p class="text-muted-foreground text-xs" role="status">{musicMessage}</p>{/if}
                  {/if}
                  <audio bind:this={player} onended={() => (playing = "")} preload="none" class="hidden"></audio>
                </div>
              {/if}
              {/if}
            {/if}
          </Card.Content>
        </Card.Root>
      {/if}

      {#if toTiktok}
        <Card.Root class="gap-3 py-4">
          <Card.Header class="px-4"><Card.Title class="flex items-center gap-2"><Icon name="tiktok" size={16} />TikTok</Card.Title></Card.Header>
          <Card.Content class="grid gap-2 px-4 text-sm">
            <div class="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <span class="text-muted-foreground w-16 text-xs">Privasi</span>
              <label class="flex cursor-pointer items-center gap-2"><input type="checkbox" class="accent-primary size-4" bind:checked={ttPrivate} />Hanya saya</label>
              <label class="flex cursor-pointer items-center gap-2"><input type="checkbox" class="accent-primary size-4" bind:checked={ttAiLabel} />Label konten AI</label>
            </div>
            <div class="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <span class="text-muted-foreground w-16 text-xs">Izinkan</span>
              <label class="flex cursor-pointer items-center gap-2"><input type="checkbox" class="accent-primary size-4" bind:checked={ttComment} />Komentar</label>
              <label class="flex cursor-pointer items-center gap-2"><input type="checkbox" class="accent-primary size-4" bind:checked={ttDuet} />Duet</label>
              <label class="flex cursor-pointer items-center gap-2"><input type="checkbox" class="accent-primary size-4" bind:checked={ttStitch} />Stitch</label>
            </div>
          </Card.Content>
        </Card.Root>
      {/if}
    </div>

    <Card.Root class="min-w-0 gap-3 py-4 lg:col-span-7 xl:col-span-1 xl:col-start-2 xl:row-start-1">
      <Card.Header class="flex flex-wrap items-center justify-between gap-2 px-4">
        <Card.Title>Caption</Card.Title>
        {#if toTiktok}
          <div class="bg-muted grid h-8 grid-cols-2 rounded-lg p-[3px]" role="tablist" aria-label="Caption per platform">
            {#each [["main", toInstagram ? "Instagram" : "Utama"], ["tiktok", "TikTok"]] as const as [id, label] (id)}
              <button type="button" role="tab" aria-selected={captionTab === id} onclick={() => (captionTab = id)} class="text-muted-foreground aria-selected:bg-background aria-selected:text-foreground rounded-md px-3 text-xs font-medium aria-selected:shadow-sm">{label}</button>
            {/each}
          </div>
        {/if}
      </Card.Header>
      <Card.Content class="grid gap-2 px-4">
        {#if captionTab === "tiktok" && toTiktok}
          <Label for="tt-caption" class="sr-only">Caption TikTok</Label>
          <Textarea id="tt-caption" value={ttCaption} oninput={(event) => { ttCaptionText = event.currentTarget.value; ttCaptionEdited = true; }} maxlength={2200} placeholder="Caption untuk TikTok…" class="h-72 resize-y [field-sizing:fixed] xl:h-[min(56vh,34rem)]" />
          <p class="text-muted-foreground flex flex-wrap items-center justify-between gap-2 text-xs">
            <span>{ttCaptionEdited ? "Caption TikTok sendiri." : ttLosesBreaks ? "Mengikuti caption utama, tanpa baris baru: TikTok membuangnya." : "Mengikuti caption utama."}</span>
            <span class="flex items-center gap-3">
              {#if ttCaptionEdited}<button type="button" class="text-foreground underline underline-offset-4" onclick={() => { ttCaptionEdited = false; ttCaptionText = ""; }}>Samakan lagi</button>{/if}
              <span class="tabular-nums">{ttCaption.length}/2200</span>
            </span>
          </p>
          {#if ttCaptionEdited && /\n/.test(ttCaption.trim())}
            <div class="bg-muted/50 grid gap-1 rounded-lg border p-3">
              <span class="text-muted-foreground text-xs font-medium">Tampil di TikTok (tanpa baris baru)</span>
              <p class="line-clamp-4 text-sm break-words">{flattenForTiktok(ttCaption)}</p>
            </div>
          {/if}
        {:else}
          <Label for="post-caption" class="sr-only">Caption</Label>
          <Textarea id="post-caption" bind:value={caption} maxlength={2200} placeholder="Tulis caption, hashtag, dan mention…" class="h-72 resize-y [field-sizing:fixed] xl:h-[min(56vh,34rem)]" />
          <p class="text-muted-foreground flex justify-between gap-2 text-xs"><span>{toInstagram ? "Instagram: maks. 30 hashtag dan 20 mention." : "Caption utama."}{toTiktok ? " TikTok punya tab sendiri." : ""}</span><span class="tabular-nums">{caption.length}/2200</span></p>
        {/if}
      </Card.Content>
    </Card.Root>

    <aside class="grid min-w-0 gap-3 lg:sticky lg:top-4 lg:col-span-5 lg:col-start-8 lg:row-span-2 lg:row-start-1 xl:col-span-1 xl:col-start-3 xl:row-span-1" aria-label="Pratinjau dan pemeriksaan">
      <Card.Root class="gap-3 py-4">
        <Card.Header class="px-4"><Card.Title>Pratinjau</Card.Title></Card.Header>
        <Card.Content class="px-4">
          {#if files[0]}
            {@const tall = files[0].height && files[0].width ? files[0].height / files[0].width > 1.4 : files[0].mimeType.startsWith("video/")}
            <!-- The media's own shape (9:16 reels/story, 4:5 feed), never cropped, at most ~58% of the screen high. -->
            <div class={cn("bg-muted relative mx-auto w-full overflow-hidden rounded-lg border", tall ? "aspect-[9/16] max-w-[calc(58vh*9/16)]" : "aspect-[4/5] max-w-[calc(58vh*4/5)]")}>
              {#if files[0].mimeType.startsWith("video/")}
                <video src={mediaUrl(files[0])} class="absolute inset-0 size-full object-contain" controls muted playsinline preload="metadata"></video>
              {:else}
                <img src={mediaUrl(files[0])} alt="Media pertama" class="absolute inset-0 size-full object-contain" />
              {/if}
            </div>
            {#if files.length > 1}<p class="text-muted-foreground mt-2 text-center text-xs">+{files.length - 1} media lain</p>{/if}
          {:else}
            <p class="text-muted-foreground text-sm">Belum ada media.</p>
          {/if}
        </Card.Content>
      </Card.Root>

      {#if igProblems.length || ttProblems.length || serverProblems.length || scheduleProblem || igExtrasProblem}
        <Alert.Root variant="destructive">
          <Icon name="alert-triangle" />
          <Alert.Title>Belum bisa dikirim</Alert.Title>
          <Alert.Description>
            <ul class="list-disc ps-4">{#each [...serverProblems, ...igProblems, ...ttProblems, ...(igExtrasProblem ? [igExtrasProblem] : []), ...(scheduleProblem ? [scheduleProblem] : [])] as problem}<li>{problem}</li>{/each}</ul>
            {#if onShare && igProblems.includes(INSTAGRAM_CAROUSEL_PAUSED)}
              <!-- Paused carousel: save the pages to the phone or share them to Instagram, then mark it as posted. -->
              <Button size="sm" variant="outline" class="text-foreground mt-2" onclick={() => onShare?.()}><Icon name="share" />Simpan / Bagikan</Button>
            {/if}
          </Alert.Description>
        </Alert.Root>
      {:else if warnings.length}
        <Alert.Root class="border-amber-500/50"><Icon name="info" /><Alert.Description>{warnings.join(" ")}</Alert.Description></Alert.Root>
      {/if}

      <Button size="lg" disabled={!canSubmit || submitting} onclick={submit}>
        <Icon name={when === "later" ? "clock" : "send"} />{submitting ? "Mengirim…" : when === "later" ? "Jadwalkan" : "Publikasikan"}
      </Button>
    </aside>
  </div>
