<script lang="ts">
  import { MediaQuery } from "svelte/reactivity";
  import { DEFAULT_TIME_ZONE, fromWallTime } from "@ngomten/shared/src/timezone";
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
  import { SOCIAL_PLATFORM_NAME } from "@ngomten/publishing/src/rules";
  import StepBar from "$lib/components/StepBar.svelte";
  import ScheduleShortcuts from "./ScheduleShortcuts.svelte";
  import { scheduleIn } from "$lib/schedule-time";
  import StoryEditor from "./StoryEditor.svelte";
  import StoryPreview from "./StoryPreview.svelte";
  import { storyVideoReason } from "$lib/story-frame";
  import { BUILTIN_STORY_DEFAULTS, defaultStoryContent, readStorySettings, storySummary, storyVideoFits, type StoryDefaults, type StorySettings } from "@ngomten/shared/src/story-settings";

  type Platform = "instagram" | "facebook" | "tiktok";
  type Account = { id: string; platform: Platform; username: string | null; displayName?: string | null; status: string; metadata?: Record<string, any> | null };
  type FacebookPage = { id: string; name: string; type: "PAGE" | "USER" };
  type Track = { id: string; audioAssetId: string; audioClusterId: string; title: string; artist: string; durationMs: number; highlightMs: number; musicCanonicalId?: string | null; coverUrl?: string | null; previewUrl?: string | null; explicit?: boolean };
  type Facts = MediaFacts & { storageKey: string; name?: string };

  /**
   * Buat post as six steps (Konten · Tujuan · Caption · Story · Waktu · Cek & kirim), shared by
   * /posts/new and the editor's Publikasikan dialog: the same state, checks and request as the
   * composer it replaced, plus the Story after the post. The caller owns the media (`media`, the
   * Konten step's body) and says what the post sends (`payload`: an outputId or uploads).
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
    start = 0,
    contentLocked = false,
    storyDefaults = null,
    contentThumb = null,
    dirty = $bindable(false),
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
    /** The step to open at (the editor's dialog opens at Tujuan: its content is chosen). */
    start?: number;
    /** The content can't be changed here (the editor's dialog). */
    contentLocked?: boolean;
    /** The workspace's saved Story defaults (Jadikan bawaan), or null. */
    storyDefaults?: StoryDefaults | null;
    /** The content's thumbnail, for the Story preview when the media can't be read. */
    contentThumb?: string | null;
    /** Choices were made and not sent yet (the page warns before leaving). */
    dirty?: boolean;
  } = $props();

  const igAccount = $derived(accounts.find((a) => a.platform === "instagram" && a.status !== "disconnected") || null);
  const ttAccount = $derived(accounts.find((a) => a.platform === "tiktok" && a.status !== "disconnected") || null);
  // The Facebook Page linked to the Instagram account (Meta token only): its own target, ticked when connected.
  const fbAccount = $derived(accounts.find((a) => a.platform === "facebook" && a.status !== "disconnected") || null);
  const pageName = $derived(fbAccount?.displayName || fbAccount?.username || null);
  const isAdmin = $derived($page.data?.workspaceRole === "admin");
  // Connected with a Meta token: Meta's API (no music; Facebook is its own target; carousels work; Story only for Business).
  const viaMeta = $derived(igAccount?.metadata?.connection === "meta_token");
  const storyRefused = $derived(viaMeta && igAccount?.metadata?.storyUnsupported === true);

  // --- targets and options ---
  let toInstagram = $state(true);
  let toFacebook = $state(true);
  let toTiktok = $state(false);
  const igReady = $derived(Boolean(igAccount && igAccount.status !== "needs_login"));
  const fbReady = $derived(Boolean(fbAccount && fbAccount.status !== "needs_login"));
  const ttReady = $derived(Boolean(ttAccount && ttAccount.status !== "needs_login"));
  $effect.pre(() => { if (!igReady) toInstagram = false; });
  $effect.pre(() => { if (!fbReady) toFacebook = false; });
  $effect.pre(() => { if (!ttReady) toTiktok = false; });
  /** Instagram and Facebook share the post kind, the caption and the Story step. */
  const toFeed = $derived(toInstagram || toFacebook);
  /** The Facebook card: once a Page is connected, or can be (Instagram through a Meta token). */
  const showFacebook = $derived(Boolean(fbAccount) || viaMeta);
  const feedName = $derived(toInstagram && toFacebook ? "Instagram dan Facebook" : toFacebook ? "Facebook" : "Instagram");
  // Instagram refused Stories for this account (not a Business account): only Facebook can still have one.
  const storyBlocked = $derived(storyRefused && !toFacebook);

  const KINDS: Array<{ id: SocialKind; label: string }> = [
    { id: "photo", label: "Foto" }, { id: "carousel", label: "Carousel" }, { id: "reels", label: "Reels" }, { id: "video", label: "Video feed" }, { id: "story", label: "Story" },
  ];
  let kindChoice = $state<SocialKind | "">("");
  const autoKind = $derived<SocialKind>(files.length > 1 ? "carousel" : files[0]?.mimeType.startsWith("video/") ? "reels" : "photo");
  const igKind = $derived<SocialKind>(kindChoice && !(storyRefused && toInstagram && kindChoice === "story") ? kindChoice : autoKind);
  const kinds = $derived(storyRefused && toInstagram ? KINDS.filter((kind) => kind.id !== "story") : KINDS);

  let collaboratorsText = $state("");
  let shareToFacebook = $state(false);
  // Facebook destinations saved on the Instagram account; the composer starts from the last one used.
  let fbPages = $state<FacebookPage[]>(untrack(() => savedPages(accounts.find((a) => a.platform === "instagram")?.metadata)));
  let fbChoice = $state(untrack(() => { const last = String(accounts.find((a) => a.platform === "instagram")?.metadata?.facebookLast || ""); return fbPages.some((page) => page.id === last) ? last : ""; }));
  if (untrack(() => fbChoice && !fbAccount)) shareToFacebook = true;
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
  /** Instagram's own share (session accounts), only while no Page is connected as a target. */
  const sharesFromInstagram = $derived(shareToFacebook && !viaMeta && !fbAccount);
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

  // --- Story after the post (StoryEditor): starts as the workspace's default says, off without one ---
  const connection = $derived(viaMeta || !toInstagram ? ("meta_token" as const) : ("session" as const));
  const videoFits = $derived(storyVideoFits(igKind, files[0]));
  const defaults = untrack(() => storyDefaults) ?? BUILTIN_STORY_DEFAULTS;
  let storyEnabled = $state(untrack(() => defaults.enabled && !(storyRefused && !fbReady)));
  let storySettings = $state<StorySettings>(untrack(() => readStorySettings({}, { connection, videoFits, defaults })));
  // Until the person picks what goes to Story, it follows the account and the media (same video when it fits).
  let storyContentPicked = false;
  let lastContent = untrack(() => storySettings.content);
  $effect.pre(() => {
    const content = storySettings.content;
    untrack(() => { if (content !== lastContent) { storyContentPicked = true; lastContent = content; } });
  });
  $effect.pre(() => {
    const wanted = defaultStoryContent(connection, videoFits);
    untrack(() => {
      const allowed = connection === "session" ? ["sticker", "card"] : videoFits ? ["video", "card"] : ["card"];
      if (!storyContentPicked || !allowed.includes(storySettings.content)) { storySettings.content = wanted; lastContent = wanted; }
    });
  });
  /** Admins: save these Story choices as the workspace's default once the post is sent. */
  let makeDefault = $state<boolean | undefined>(untrack(() => ($page.data?.workspaceRole === "admin" ? false : undefined)));
  const storyOn = $derived(toFeed && igKind !== "story" && storyEnabled && !storyBlocked);
  const storyOnInstagram = $derived(storyOn && toInstagram && !storyRefused);
  // Whose Story the editor and the preview draw: Instagram's, or the Page's when it is the only one.
  const storyUsername = $derived(toInstagram && !storyRefused ? igAccount?.username || null : null);
  const storyPage = $derived(toFacebook && !storyUsername ? pageName : null);
  // A Page's Story has no post sticker: with an Instagram session it shows something else there.
  const fbStorySummary = $derived(storySummary(readStorySettings(storySettings, { connection: "meta_token", videoFits })));
  const storyWhere = $derived.by(() => {
    const own = storySummary(storySettings);
    if (!toFacebook) return `${own}, setelah post tayang`;
    if (!storyOnInstagram) return `${fbStorySummary}, setelah post tayang di Facebook`;
    if (own === fbStorySummary) return `${own}, setelah post tayang di Instagram dan Facebook`;
    return `Instagram: ${own} · Facebook: ${fbStorySummary}, setelah post tayang`;
  });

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
  const fbProblems = $derived(toFacebook ? validateSocialMedia("facebook", igKind, files, caption) : []);
  const ttProblems = $derived(toTiktok ? validateSocialMedia("tiktok", "video", files, ttCaption) : []);
  const warnings = $derived(toTiktok ? socialMediaWarnings("tiktok", files) : []);
  // The input shows the app's time zone (APP_TIMEZONE, WIB by default), whatever the browser's is.
  const zone = $derived(($page.data as { timeZone?: string }).timeZone || DEFAULT_TIME_ZONE);
  const zoneLabel = $derived(($page.data as { timeZoneLabel?: string }).timeZoneLabel || "WIB");
  const scheduledInstant = (local: string) => fromWallTime(Date.parse(`${local.slice(0, 16)}:00Z`), zone);
  const scheduleProblem = $derived(when === "later" && (!scheduleLocal || scheduledInstant(scheduleLocal).getTime() < Date.now() + 60_000) ? "Pilih waktu jadwal minimal 1 menit dari sekarang." : "");
  const canSubmit = $derived((toFeed || toTiktok) && files.length > 0 && !igProblems.length && !fbProblems.length && !ttProblems.length && !scheduleProblem && !igExtrasProblem && !busy);

  let submitting = $state(false);
  let created = $state(false);
  async function saveStoryDefaults() {
    const { content: _content, ...look } = $state.snapshot(storySettings);
    const response = await fetch("/api/workspace-prefs", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ storyDefaults: { enabled: storyEnabled, ...look } }) }).catch(() => null);
    if (!response?.ok) toast.error("Post terkirim, tetapi bawaan Story belum tersimpan.");
  }
  let serverProblems = $state<string[]>([]);
  async function submit() {
    submitting = true; serverProblems = [];
    try {
      const targets = [
        ...(toInstagram ? [{ platform: "instagram", options: igKind === "story" ? {} : {
          collaborators, shareToFacebook: sharesFromInstagram, shareToStory: storyOnInstagram,
          ...(storyOnInstagram ? { story: $state.snapshot(storySettings) } : {}),
          ...(sharesFromInstagram && fbPage ? { fbDestinationId: fbPage.id, fbDestinationType: fbPage.type } : {}),
          ...(music && musicAllowed && !viaMeta ? { music: { audioAssetId: music.audioAssetId, audioClusterId: music.audioClusterId, title: music.title, artist: music.artist, musicCanonicalId: music.musicCanonicalId || undefined, durationMs: music.durationMs, startMs: music.startMs } } : {}),
        } }] : []),
        ...(toFacebook ? [{ platform: "facebook", options: igKind === "story" ? {} : { shareToStory: storyOn, ...(storyOn ? { story: $state.snapshot(storySettings) } : {}) } }] : []),
        ...(toTiktok ? [{ platform: "tiktok", options: { visibility: ttPrivate ? "private" : "public", allowComment: ttComment, allowDuet: ttDuet, allowStitch: ttStitch, aiLabel: ttAiLabel, caption: ttCaption } }] : []),
      ];
      const response = await fetch("/api/social/posts", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ caption, instagramKind: igKind, targets, ...payload(), scheduledAt: when === "later" ? scheduledInstant(scheduleLocal).toISOString() : null }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) { serverProblems = body.problems?.length ? body.problems : [body.error || body.message || "Post gagal dibuat."]; return; }
      created = true;
      if (makeDefault) await saveStoryDefaults();
      if (notify) toast.success(when === "later" ? "Post dijadwalkan." : "Post masuk antrean dan segera diunggah.");
      await onCreated(body.post, when === "later");
    } finally { submitting = false; }
  }

  const minSchedule = $derived(scheduleIn(5, zone));
  const mediaUrl = (file: Facts) => `/api/storage/${file.storageKey}`;

  // --- steps ---
  const STEPS = [
    { id: "konten", label: "Konten", title: "Apa yang mau diposting?", text: "Pilih hasil render dari konten, atau unggah foto dan video." },
    { id: "tujuan", label: "Tujuan", title: "Ke mana?", text: "Centang akun tujuan, lalu atur jenis post." },
    { id: "caption", label: "Caption", title: "Caption", text: "Ditulis sekali; TikTok bisa punya caption sendiri." },
    { id: "story", label: "Story", title: "Story setelah post tayang", text: "Story dibuat otomatis begitu post feed tayang." },
    { id: "waktu", label: "Waktu", title: "Kapan?", text: "Kirim sekarang, atau jadwalkan sampai 90 hari ke depan." },
    { id: "kirim", label: "Cek & kirim", title: "Cek sekali lagi", text: "Periksa ringkasannya. Ubah langsung dari barisnya." },
  ] as const;
  type StepId = (typeof STEPS)[number]["id"];
  const at = (id: StepId) => STEPS.findIndex((item) => item.id === id);
  let step = $state(untrack(() => start));
  const current = $derived(STEPS[step]);
  const storySkipped = $derived(!toFeed || igKind === "story");
  /** The preview has its own column from 1024 px. */
  const beside = new MediaQuery("min-width: 1024px", true);
  const stepItems = $derived(STEPS.map((item) => ({ id: item.id, label: item.label, skipped: item.id === "story" && storySkipped })));
  const isSkipped = (index: number) => STEPS[index].id === "story" && storySkipped;
  function go(target: number) {
    step = Math.max(0, Math.min(STEPS.length - 1, target));
    queueMicrotask(() => document.getElementById("post-step-title")?.focus());
  }
  const next = () => { let index = step + 1; while (index < STEPS.length - 1 && isSkipped(index)) index++; go(index); };
  const back = () => { let index = step - 1; while (index > 0 && isSkipped(index)) index--; go(index); };

  // Problems, each with the step that fixes it (Cek & kirim lists them; the steps say theirs).
  const captionLike = (problem: string) => /caption|hashtag|mention/i.test(problem);
  const problems = $derived<Array<{ step: StepId; text: string }>>([
    ...(!files.length ? [{ step: "konten" as const, text: "Pilih konten atau unggah file." }] : []),
    ...(busy ? [{ step: "konten" as const, text: "Tunggu unggahan selesai." }] : []),
    ...(!toFeed && !toTiktok ? [{ step: "tujuan" as const, text: "Pilih minimal satu akun tujuan." }] : []),
    ...[...igProblems, ...fbProblems, ...ttProblems].filter((problem) => files.length || problem !== "Pilih media untuk diunggah.").map((text) => ({ step: captionLike(text) ? ("caption" as const) : ("tujuan" as const), text })),
    ...(igExtrasProblem ? [{ step: "tujuan" as const, text: igExtrasProblem }] : []),
    ...(scheduleProblem ? [{ step: "waktu" as const, text: scheduleProblem }] : []),
  ]);
  const problemsAt = (id: StepId) => problems.filter((problem) => problem.step === id);
  const hashtagCount = $derived((caption.match(/#[\p{L}\p{N}_]+/gu) || []).length);
  const firstLine = $derived(caption.trim().split("\n")[0] || "");
  const whenText = $derived(when === "later" && scheduleLocal ? `${new Date(scheduledInstant(scheduleLocal)).toLocaleString("id-ID", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: zone })} ${zoneLabel}` : "Sekarang");
  const aspect = $derived(files[0]?.width && files[0]?.height ? files[0].width / files[0].height : 0.8);
  $effect(() => { dirty = !created && (step > untrack(() => start) || caption.trim() !== untrack(() => offeredCaption).trim()); });
</script>

{#snippet targetCard(platform: Platform, account: Account | null, ready: boolean)}
  {@const name = SOCIAL_PLATFORM_NAME[platform]}
  <label class={cn("bg-card flex items-center gap-3 rounded-xl border p-3", ready ? "cursor-pointer has-[:checked]:border-foreground/80 has-[:checked]:shadow-sm" : "opacity-70")}>
    {#if platform === "instagram"}<Checkbox bind:checked={toInstagram} disabled={!ready} aria-label={`Kirim ke ${name}`} />{:else if platform === "facebook"}<Checkbox bind:checked={toFacebook} disabled={!ready} aria-label={`Kirim ke ${name}`} />{:else}<Checkbox bind:checked={toTiktok} disabled={!ready} aria-label={`Kirim ke ${name}`} />{/if}
    <Icon name={platform} size={20} />
    <span class="grid min-w-0 flex-1">
      <span class="truncate text-sm font-medium">{name}</span>
      <span class="text-muted-foreground truncate text-xs">
        {#if account && ready}{platform === "facebook" ? `Halaman ${pageName}` : `@${account.username}`}{:else if account}Perlu dihubungkan ulang{:else}Belum terhubung{/if}
      </span>
    </span>
    {#if !ready && isAdmin}<a href={platform === "facebook" ? "/publishing" : "/publishing/mulai"} class="shrink-0 text-xs underline underline-offset-4">{account ? "Hubungkan ulang" : "Hubungkan"}</a>{/if}
  </label>
{/snippet}

{#snippet stepProblems(id: StepId)}
  {@const list = problemsAt(id)}
  {#if list.length && id !== "konten"}
    <ul class="border-destructive/40 bg-destructive/5 text-destructive grid gap-1 rounded-lg border p-3 text-sm" data-testid={`problems-${id}`}>
      {#each list as problem (problem.text)}<li class="flex items-start gap-2"><Icon name="alert-triangle" size={14} class="mt-0.5 shrink-0" />{problem.text}</li>{/each}
    </ul>
  {/if}
{/snippet}

{#snippet mediaPreview()}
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
  {/if}
{/snippet}

{#snippet storyPreview()}
  {#if storyEnabled && !storyBlocked}
    <StoryPreview settings={storySettings} file={files[0] || null} thumbUrl={contentThumb} username={storyUsername} page={storyPage} {aspect} />
  {:else}
    <p class="text-muted-foreground rounded-lg border border-dashed p-4 text-center text-sm">Story mati untuk post ini.</p>
  {/if}
{/snippet}

{#if !igAccount && !ttAccount && !fbAccount}
  <Alert.Root><Icon name="info" /><Alert.Description>
    <span>Belum ada akun Instagram atau TikTok yang terhubung. {isAdmin ? "" : "Minta admin workspace menghubungkannya."}</span>
    {#if isAdmin}<Button size="sm" variant="outline" class="text-foreground mt-2 w-fit" href="/publishing/mulai"><Icon name="sparkles" />Siapkan publikasi</Button>{/if}
  </Alert.Description></Alert.Root>
{/if}

<div class="grid min-w-0 gap-4" data-testid="post-wizard">
  <StepBar id="post-steps" label="Langkah Buat post" steps={stepItems} current={step} onselect={go} />

  <!-- The preview has a column of its own once there is something to show. -->
  <div class={cn("grid items-start gap-4", files.length > 0 && "lg:grid-cols-[minmax(0,1fr)_minmax(15rem,18rem)]")}>
    <!-- Phones: the card does not clip, so Kembali and Lanjut can stay in view while a long step scrolls under them. -->
    <Card.Root class="min-w-0 max-md:overflow-visible" role="region" aria-labelledby="post-step-title" data-testid={`post-step-${current.id}`}>
      <Card.Header>
        <Card.Title id="post-step-title" tabindex={-1} class="text-lg outline-none">{current.title}</Card.Title>
        <Card.Description>{current.text}</Card.Description>
      </Card.Header>
      <Card.Content class="@container grid grid-cols-[minmax(0,1fr)] gap-4">
        {#if current.id === "konten"}
          {@render media()}
          {#if contentLocked}<p class="text-muted-foreground text-xs">Konten ini dari editor. Untuk memposting yang lain, pakai <a href="/posts/new" class="underline underline-offset-4">Buat post</a>.</p>{/if}
          {#if busy}<p class="text-muted-foreground text-sm" role="status">Tunggu unggahan selesai, lalu lanjut.</p>{/if}

        {:else if current.id === "tujuan"}
          <div class={cn("grid gap-2 @md:grid-cols-2", showFacebook && "@3xl:grid-cols-3")}>
            {@render targetCard("instagram", igAccount, igReady)}
            {#if showFacebook}{@render targetCard("facebook", fbAccount, fbReady)}{/if}
            {@render targetCard("tiktok", ttAccount, ttReady)}
          </div>
          {#if toFeed}
            <section class="grid gap-3 rounded-lg border p-3" aria-label={`Pilihan ${feedName}`}>
              <h3 class="flex items-center gap-2 text-sm font-semibold">{#if toInstagram}<Icon name="instagram" size={16} />{/if}{#if toFacebook}<Icon name="facebook" size={16} />{/if}{feedName}</h3>
            <div class="grid gap-2">
              <Label>Jenis post</Label>
              <div class="flex flex-wrap gap-1.5" role="radiogroup" aria-label={`Jenis post ${feedName}`}>
                {#each kinds as kind (kind.id)}
                  <button type="button" role="radio" aria-checked={igKind === kind.id} onclick={() => (kindChoice = kind.id)}
                    class="aria-checked:bg-primary aria-checked:text-primary-foreground hover:bg-muted rounded-md border px-2.5 py-1 text-sm aria-checked:border-transparent">{kind.label}</button>
                {/each}
              </div>
              <p class="text-muted-foreground text-xs">{igKind === "story" ? "Story tidak memakai caption dan hilang setelah 24 jam." : igKind === "carousel" ? `Carousel ${SOCIAL_LIMITS.instagram.carousel.minItems}–${SOCIAL_LIMITS.instagram.carousel.maxItems} foto/video.${toFacebook ? " Di Facebook jadi satu post berisi semua foto." : ""}` : "Dipilih otomatis dari media; ubah bila perlu."}</p>
            </div>
            {#if igKind !== "story" && toInstagram}
              <div class="grid gap-2">
                <Label for="ig-collab" class="flex flex-wrap items-center gap-x-2 gap-y-1">Kolaborator{toFacebook ? " Instagram" : ""} <span class="text-muted-foreground font-normal">(opsional, maks. {SOCIAL_LIMITS.instagram.maxCollaborators})</span>{#if igKind === "reels" && collaborators.length && !viaMeta}<span class="rounded-full border border-amber-500/60 px-2 text-[11px] font-medium text-amber-700 dark:text-amber-400">Eksperimental</span>{/if}</Label>
                <Input id="ig-collab" bind:value={collaboratorsText} placeholder="@akun1 @akun2" autocomplete="off" />
                <p class="text-muted-foreground text-xs">Post tampil di profil mereka setelah undangan diterima.{igKind === "reels" && !viaMeta ? " Reels: lewat jalur tidak resmi." : ""}</p>
              </div>
              {#if viaMeta}
                <p class="text-muted-foreground text-xs">Lewat token Meta: musik Instagram tidak tersedia.</p>
              {:else if musicAllowed || !fbAccount}
              <details class="group text-sm">
                <summary class="text-muted-foreground hover:text-foreground w-fit cursor-pointer text-sm font-medium">Pilihan lain <span class="font-normal">({fbAccount ? "musik" : "musik, Facebook"})</span></summary>
                <div class="mt-3 grid gap-3">
              {#if !fbAccount}
              <label class="flex w-fit cursor-pointer items-center gap-2 text-sm font-medium"><input type="checkbox" class="accent-primary size-4" bind:checked={shareToFacebook} />Bagikan juga ke Facebook</label>
              {/if}
              {#if shareToFacebook && !fbAccount}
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
                            <span class="grid min-w-0 flex-1"><span class="truncate text-sm font-medium">{track.title}{#if track.explicit}{" "}<span class="text-muted-foreground border px-1 text-[10px]">E</span>{/if}</span><span class="text-muted-foreground truncate text-xs">{track.artist} · {clock(track.durationMs)}</span></span>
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
                </div>
              </details>
              {/if}
            {/if}
            </section>
          {/if}
          {#if toTiktok}
            <section class="grid gap-2 rounded-lg border p-3 text-sm" aria-label="Pilihan TikTok">
              <h3 class="flex items-center gap-2 text-sm font-semibold"><Icon name="tiktok" size={16} />TikTok</h3>
              <details>
                <summary class="text-muted-foreground hover:text-foreground w-fit cursor-pointer text-sm font-medium">Pilihan lain <span class="font-normal">(privasi, komentar, duet)</span></summary>
                <div class="mt-3 grid gap-2">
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
                </div>
              </details>
            </section>
          {/if}
          {@render stepProblems("tujuan")}

        {:else if current.id === "caption"}
          {#if toTiktok}
            <div class="flex justify-end">
        {#if toTiktok}
          <div class="bg-muted grid h-8 grid-cols-[auto_auto] rounded-lg p-[3px]" role="tablist" aria-label="Caption per platform">
            {#each [["main", toInstagram && toFacebook ? "Instagram & Facebook" : toFeed ? feedName : "Utama"], ["tiktok", "TikTok"]] as const as [id, label] (id)}
              <button type="button" role="tab" aria-selected={captionTab === id} onclick={() => (captionTab = id)} class="text-muted-foreground aria-selected:bg-background aria-selected:text-foreground rounded-md px-3 text-xs font-medium aria-selected:shadow-sm">{label}</button>
            {/each}
          </div>
        {/if}
            </div>
          {/if}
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
          {@render stepProblems("caption")}

        {:else if current.id === "story"}
          <!-- Without the column beside it, the Story stands small under the question, above its settings. -->
          {#if !beside.current && !storySkipped && storyEnabled && !storyBlocked}<div class="mx-auto w-full max-w-[min(11rem,calc(36vh*9/16))]">{@render storyPreview()}</div>{/if}
          {#if storySkipped}
            <p class="text-muted-foreground text-sm">{!toFeed ? "Story hanya untuk Instagram dan Facebook, dan keduanya tidak dicentang di langkah Tujuan." : "Post ini sendiri sebuah Story, jadi tidak ada Story tambahan."}</p>
          {:else}
            <StoryEditor bind:enabled={storyEnabled} bind:settings={storySettings} {connection} {videoFits} videoReason={storyVideoReason(igKind, files[0])}
              refused={storyBlocked ? META_COPY.storyBusiness : ""} username={storyUsername} page={storyPage} bind:makeDefault idPrefix="post-story" />
            {#if storyOn && toInstagram && toFacebook}
              <p class="text-muted-foreground text-xs" data-testid="story-places">{storyRefused ? `Hanya di Story Facebook ${pageName}. ${META_COPY.storyBusiness}` : storySettings.content === "sticker" ? `Di Story Instagram kartunya bisa diketuk; di Facebook: ${fbStorySummary}.` : `Tayang di Story Instagram dan Facebook.${storySettings.content !== "video" && !storySettings.hint ? ` Di Facebook kalimat otomatisnya menyebut Halaman ${pageName}.` : ""}`}</p>
            {/if}
          {/if}

        {:else if current.id === "waktu"}
          <div class="grid gap-2 @md:grid-cols-2" role="radiogroup" aria-label="Waktu publikasi">
            {#each [["now", "Sekarang", "Diunggah begitu Anda klik Kirim."], ["later", "Jadwalkan", `Pilih tanggal dan jam (${zoneLabel}).`]] as const as [id, label, text] (id)}
              <button type="button" role="radio" aria-checked={when === id} onclick={() => (when = id)}
                class="bg-card hover:bg-muted/40 aria-checked:border-foreground/80 grid gap-0.5 rounded-xl border p-3 text-start aria-checked:shadow-sm">
                <span class="flex items-center gap-2 text-sm font-medium"><Icon name={id === "now" ? "send" : "clock"} size={16} />{label}</span>
                <span class="text-muted-foreground text-xs">{text}</span>
              </button>
            {/each}
          </div>
          {#if when === "later"}
            <div class="flex flex-wrap items-center gap-2">
              <Label for="post-when" class="sr-only">Tanggal dan jam ({zoneLabel})</Label>
              <Input id="post-when" type="datetime-local" bind:value={scheduleLocal} min={minSchedule} class="w-56" />
              <span class="text-muted-foreground text-xs">{zoneLabel}</span>
              <ScheduleShortcuts {zone} onpick={(value) => (scheduleLocal = value)} />
            </div>
          {/if}
          {@render stepProblems("waktu")}

        {:else if current.id === "kirim"}
          {#snippet row(label: string, target: StepId, value: Snippet)}
            <div class="grid gap-1 p-3 sm:grid-cols-[7rem_minmax(0,1fr)_auto] sm:items-start">
              <dt class="text-muted-foreground text-sm">{label}</dt>
              <dd class="min-w-0 text-sm">{@render value()}</dd>
              <dd><Button variant="ghost" size="sm" class="h-7" onclick={() => go(at(target))} aria-label={`Ubah ${label}`}>Ubah</Button></dd>
            </div>
          {/snippet}
          {#snippet kontenValue()}
            <span class="flex items-center gap-2">
              {#if contentThumb}<img src={contentThumb} alt="" class="h-10 w-8 shrink-0 rounded border object-cover" />{/if}
              <span class="min-w-0">{files.length ? `${files.length} file · ${KINDS.find((kind) => kind.id === igKind)?.label || igKind}` : "Belum dipilih"}</span>
            </span>
          {/snippet}
          {#snippet tujuanValue()}{[toInstagram && igAccount ? `Instagram @${igAccount.username}` : "", toFacebook && fbAccount ? `Facebook ${pageName}` : "", toTiktok && ttAccount ? `TikTok @${ttAccount.username}` : ""].filter(Boolean).join(" · ") || "Belum dipilih"}{#if toInstagram && collaborators.length}<span class="text-muted-foreground block text-xs">Kolaborasi dengan {collaborators.map((name) => `@${name}`).join(", ")}</span>{/if}{/snippet}
          {#snippet captionValue()}<span class="line-clamp-2 break-words">{firstLine || "Tanpa caption"}</span><span class="text-muted-foreground block text-xs">{caption.length} karakter · {hashtagCount} hashtag</span>{/snippet}
          {#snippet storyValue()}{storySkipped ? "Tidak berlaku" : storyOn ? storyWhere : "Tanpa Story"}{/snippet}
          {#snippet waktuValue()}{whenText}{/snippet}
          <dl class="divide-y rounded-lg border" data-testid="post-summary">
            {@render row("Konten", "konten", kontenValue)}
            {@render row("Tujuan", "tujuan", tujuanValue)}
            {@render row("Caption", "caption", captionValue)}
            {#if toFeed}{@render row("Story", "story", storyValue)}{/if}
            {@render row("Waktu", "waktu", waktuValue)}
          </dl>
          {#if problems.length || serverProblems.length}
            <Alert.Root variant="destructive">
              <Icon name="alert-triangle" />
              <Alert.Title>Belum bisa dikirim</Alert.Title>
              <Alert.Description>
                <ul class="grid gap-1.5">
                  {#each serverProblems as problem (problem)}<li>{problem}</li>{/each}
                  {#each problems as problem (problem.text)}
                    <li class="flex flex-wrap items-center gap-x-2">{problem.text}<button type="button" class="text-foreground text-xs underline underline-offset-4" onclick={() => go(at(problem.step))}>Ke langkah {STEPS[at(problem.step)].label}</button></li>
                  {/each}
                </ul>
                {#if onShare && igProblems.includes(INSTAGRAM_CAROUSEL_PAUSED)}
                  <!-- Paused carousel: save the pages to the phone or share them to Instagram, then mark it as posted. -->
                  <Button size="sm" variant="outline" class="text-foreground mt-2" onclick={() => onShare?.()}><Icon name="share" />Simpan / Bagikan</Button>
                {/if}
              </Alert.Description>
            </Alert.Root>
          {:else if warnings.length}
            <Alert.Root class="border-amber-500/50"><Icon name="info" /><Alert.Description>{warnings.join(" ")}</Alert.Description></Alert.Root>
          {/if}
        {/if}
      </Card.Content>
      <Card.Footer class="max-md:bg-card flex flex-wrap items-center gap-2 border-t max-md:sticky max-md:bottom-(--bottom-nav) max-md:z-10 max-md:-mb-(--card-spacing) max-md:py-3!" data-testid="wizard-actions">
        {#if step > 0}<Button variant="ghost" onclick={back}><Icon name="chevron-left" size={16} />Kembali</Button>{/if}
        <div class="ms-auto">
          {#if current.id === "kirim"}
            <Button disabled={!canSubmit || submitting} onclick={submit} data-testid="post-submit">
              <Icon name={when === "later" ? "clock" : "send"} />{submitting ? "Mengirim…" : when === "later" ? "Jadwalkan" : "Kirim"}
            </Button>
          {:else}
            <Button onclick={next} disabled={current.id === "konten" && (!files.length || busy)}>Lanjut<Icon name="chevron-right" size={16} /></Button>
          {/if}
        </div>
      </Card.Footer>
    </Card.Root>

    {#if files.length}
      <aside class="grid min-w-0 gap-3 max-lg:hidden lg:sticky lg:top-4" aria-label="Pratinjau">
        {#if current.id === "story" && !storySkipped}
          {#if beside.current}{@render storyPreview()}{/if}
        {:else}
          <p class="text-muted-foreground text-xs font-medium">Pratinjau</p>
          {@render mediaPreview()}
        {/if}
      </aside>
    {/if}
  </div>
</div>
