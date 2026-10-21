<script lang="ts">
  import { goto } from "$app/navigation";
  import { page } from "$app/stores";
  import { untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import * as Card from "$lib/components/ui/card/index.js";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Checkbox } from "$lib/components/ui/checkbox/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { Textarea } from "$lib/components/ui/textarea/index.js";
  import { cn } from "$lib/utils.js";
  import { CHUNKED_FROM_BYTES, uploadInPieces } from "$lib/chunked-upload";
  import { flattenForTiktok, SOCIAL_LIMITS, socialMediaWarnings, validateSocialMedia, type MediaFacts, type SocialKind } from "@mokusocial/shared/src/social-limits";

  type Account = { id: string; platform: "instagram" | "tiktok"; username: string | null; status: string };
  type Facts = MediaFacts & { storageKey: string };
  let { data } = $props();

  const accounts = $derived(data.accounts as Account[]);
  const igAccount = $derived(accounts.find((a) => a.platform === "instagram" && a.status !== "disconnected") || null);
  const ttAccount = $derived(accounts.find((a) => a.platform === "tiktok" && a.status !== "disconnected") || null);
  const isAdmin = $derived($page.data?.workspaceRole === "admin");

  // --- media ---
  let source = $state<"content" | "upload">(untrack(() => (data.selected ? "content" : data.outputs.length ? "content" : "upload")));
  let uploads = $state<Facts[]>([]);
  let uploading = $state(0);
  /** Percent of the large file being sent in pieces (null when none). */
  let uploadPercent = $state<number | null>(null);
  let pickerOpen = $state(false);
  const files = $derived<Facts[]>(source === "content" ? (data.selected?.files || []) : uploads);

  async function addFiles(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    for (const file of Array.from(input.files || []).slice(0, 20 - uploads.length)) {
      uploading++;
      try {
        // Big files go up in pieces first (Cloudflare refuses one request over 100 MB).
        let response: Response;
        if (file.size > CHUNKED_FROM_BYTES) {
          uploadPercent = 0;
          const uploadId = await uploadInPieces(file, (sent, total) => { uploadPercent = Math.floor((sent / total) * 100); });
          response = await fetch("/api/social/uploads", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ uploadId }) });
        } else {
          response = await fetch("/api/social/uploads", { method: "POST", body: file });
        }
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.error || "File gagal diunggah.");
        uploads = [...uploads, { ...body.upload, name: file.name }];
      } catch (error) {
        toast.error(`${file.name}: ${error instanceof Error ? error.message : "gagal diunggah"}`);
      } finally { uploading--; uploadPercent = null; }
    }
    input.value = "";
  }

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
  const igKind = $derived<SocialKind>(kindChoice || autoKind);

  let collaboratorsText = $state("");
  let shareToFacebook = $state(false);
  let fbDestinationId = $state("");
  let fbDestinationType = $state<"PAGE" | "USER">("PAGE");
  const collaborators = $derived(collaboratorsText.split(/[\s,]+/).map((name) => name.trim().replace(/^@/, "")).filter(Boolean));
  const igExtrasProblem = $derived(!toInstagram ? "" : collaborators.length > SOCIAL_LIMITS.instagram.maxCollaborators ? `Maksimal ${SOCIAL_LIMITS.instagram.maxCollaborators} kolaborator.` : "");

  let ttPrivate = $state(false);
  let ttComment = $state(true);
  let ttDuet = $state(false);
  let ttStitch = $state(false);
  let ttAiLabel = $state(false);

  let caption = $state(untrack(() => data.selected?.caption || ""));
  // Another output picked: its caption replaces the text unless the person already edited it.
  let autoCaption = untrack(() => data.selected?.caption || "");
  let shownOutput = untrack(() => data.selected?.outputId || "");
  $effect.pre(() => {
    const selected = data.selected;
    untrack(() => {
      if (!selected || selected.outputId === shownOutput) return;
      shownOutput = selected.outputId;
      if (!caption.trim() || caption === autoCaption) caption = selected.caption || "";
      autoCaption = selected.caption || "";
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
  const igProblems = $derived(toInstagram ? validateSocialMedia("instagram", igKind, files, caption) : []);
  const ttProblems = $derived(toTiktok ? validateSocialMedia("tiktok", "video", files, ttCaption) : []);
  const warnings = $derived(toTiktok ? socialMediaWarnings("tiktok", files) : []);
  const scheduleProblem = $derived(when === "later" && (!scheduleLocal || new Date(scheduleLocal).getTime() < Date.now() + 60_000) ? "Pilih waktu jadwal minimal 1 menit dari sekarang." : "");
  const canSubmit = $derived((toInstagram || toTiktok) && files.length > 0 && !igProblems.length && !ttProblems.length && !scheduleProblem && !igExtrasProblem && !uploading);

  let submitting = $state(false);
  let serverProblems = $state<string[]>([]);
  async function submit() {
    submitting = true; serverProblems = [];
    try {
      const targets = [
        ...(toInstagram ? [{ platform: "instagram", options: igKind === "story" ? {} : { collaborators, shareToFacebook, ...(shareToFacebook && fbDestinationId.trim() ? { fbDestinationId: fbDestinationId.trim(), fbDestinationType } : {}) } }] : []),
        ...(toTiktok ? [{ platform: "tiktok", options: { visibility: ttPrivate ? "private" : "public", allowComment: ttComment, allowDuet: ttDuet, allowStitch: ttStitch, aiLabel: ttAiLabel, caption: ttCaption } }] : []),
      ];
      const response = await fetch("/api/social/posts", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          caption, instagramKind: igKind, targets,
          ...(source === "content" ? { outputId: data.selected?.outputId } : { uploads: uploads.map((u) => ({ storageKey: u.storageKey, mimeType: u.mimeType })) }),
          scheduledAt: when === "later" ? new Date(scheduleLocal).toISOString() : null,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) { serverProblems = body.problems?.length ? body.problems : [body.error || body.message || "Post gagal dibuat."]; return; }
      toast.success(when === "later" ? "Post dijadwalkan." : "Post masuk antrean dan segera diunggah.");
      await goto(`/posts?created=${body.post.id}`);
    } finally { submitting = false; }
  }

  const minSchedule = $derived(new Date(Date.now() + 5 * 60_000 - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16));
  const mediaUrl = (file: Facts) => `/api/storage/${file.storageKey}`;
  const sizeText = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`);
  const factText = (file: Facts) => [file.width && file.height ? `${file.width}×${file.height}` : "", file.duration ? `${Math.round(file.duration)} dtk` : "", sizeText(file.bytes)].filter(Boolean).join(" · ");
</script>

<svelte:head><title>Buat post · Mokusocial</title></svelte:head>

{#snippet targetCard(platform: "instagram" | "tiktok", account: Account | null, ready: boolean)}
  {@const name = platform === "instagram" ? "Instagram" : "TikTok"}
  <label class={cn("bg-card flex items-center gap-3 rounded-xl border p-3", ready ? "cursor-pointer has-[:checked]:border-foreground/80 has-[:checked]:shadow-sm" : "opacity-70")}>
    {#if platform === "instagram"}<Checkbox bind:checked={toInstagram} disabled={!ready} aria-label={`Kirim ke ${name}`} />{:else}<Checkbox bind:checked={toTiktok} disabled={!ready} aria-label={`Kirim ke ${name}`} />{/if}
    <Icon name={platform} size={20} />
    <span class="grid min-w-0 flex-1">
      <span class="text-sm font-medium">{name}</span>
      <span class="text-muted-foreground truncate text-xs">
        {#if account && ready}@{account.username}{:else if account}Perlu login ulang{:else}Belum terhubung{/if}
      </span>
    </span>
    {#if !ready && isAdmin}<a href="/publishing" class="text-xs underline underline-offset-4">Hubungkan</a>{/if}
  </label>
{/snippet}

<div data-slot="page" class="grid gap-4">
  <div class="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
    <div class="grid gap-0.5">
      <a class="text-muted-foreground hover:text-foreground inline-flex w-fit items-center gap-1.5 text-sm font-medium no-underline" href="/posts"><Icon name="arrow-left" size={15} />Publikasi</a>
      <h1 class="text-2xl font-semibold tracking-tight">Buat post</h1>
    </div>
    <p class="text-muted-foreground max-w-xl text-sm">Post diunggah di latar belakang; statusnya tampil di halaman Publikasi.</p>
  </div>

  {#if !igAccount && !ttAccount}
    <Alert.Root><Icon name="info" /><Alert.Description>Belum ada akun Instagram atau TikTok yang terhubung. {isAdmin ? "Hubungkan di halaman Akun publikasi." : "Minta admin workspace menghubungkannya."}</Alert.Description></Alert.Root>
  {/if}

  <!-- lg: settings + caption on the left, preview on the right; xl: settings | caption | preview. -->
  <div class="grid items-start gap-4 lg:grid-cols-12 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(15rem,18rem)]">
    <div class="grid min-w-0 gap-3 lg:col-span-7 xl:col-span-1">
      <Card.Root class="gap-3 py-4">
        <Card.Header class="px-4"><Card.Title>Media</Card.Title></Card.Header>
        <Card.Content class="grid gap-3 px-4">
          <div class="bg-muted grid h-9 grid-cols-2 rounded-lg p-[3px] sm:w-80" role="radiogroup" aria-label="Sumber media">
            {#each [["content", "Dari konten"], ["upload", "Unggah"]] as const as [id, label] (id)}
              <button type="button" role="radio" aria-checked={source === id} onclick={() => (source = id)} class="text-muted-foreground aria-checked:bg-background aria-checked:text-foreground rounded-md text-sm font-medium aria-checked:shadow-sm">{label}</button>
            {/each}
          </div>
          {#if source === "content"}
            {#if data.selected}
              <div class="flex items-center gap-3 rounded-lg border p-3">
                <Icon name={data.selected.kind === "video" ? "video" : data.selected.kind === "carousel" ? "carousel" : "image"} size={18} />
                <span class="grid min-w-0 flex-1"><span class="truncate text-sm font-medium">{data.selected.name}</span><span class="text-muted-foreground truncate text-xs">{data.selected.files.length === 1 && files[0] ? factText(files[0]) : `${data.selected.files.length} file`}</span></span>
                <Button variant="outline" size="sm" onclick={() => (pickerOpen = true)}>Ganti</Button>
              </div>
            {:else if data.outputs.length}
              <Button variant="outline" class="w-fit" onclick={() => (pickerOpen = true)}><Icon name="content" />Pilih hasil render</Button>
            {:else}
              <p class="text-muted-foreground text-sm">Belum ada konten yang dirender. Unggah file, atau render konten dulu.</p>
            {/if}
          {:else}
            <label class="hover:bg-muted/50 flex cursor-pointer flex-col items-center gap-2 rounded-lg border border-dashed p-6 text-center">
              <Icon name="upload" size={20} />
              <span class="text-sm font-medium">{uploading ? (uploadPercent !== null ? `Mengunggah ${uploadPercent}%…` : `Mengunggah ${uploading} file…`) : "Pilih foto atau video"}</span>
              <span class="text-muted-foreground text-xs">JPG, PNG, WebP, MP4, MOV, WebM · beberapa foto = carousel</span>
              <input type="file" class="sr-only" multiple accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm" onchange={addFiles} />
            </label>
          {/if}
          {#if files.length && (source === "upload" || files.length > 1)}
            <ul class="grid gap-2">
              {#each files as file, index (file.storageKey)}
                <li class="flex items-center gap-3 text-sm">
                  <span class="text-muted-foreground w-5 text-xs tabular-nums">{index + 1}</span>
                  <span class="min-w-0 flex-1 truncate">{file.name || file.storageKey.split("/").pop()}</span>
                  <span class="text-muted-foreground text-xs tabular-nums">{factText(file)}</span>
                  {#if source === "upload"}<Button variant="ghost" size="icon-sm" aria-label="Hapus file" onclick={() => (uploads = uploads.filter((u) => u.storageKey !== file.storageKey))}><Icon name="close" size={14} /></Button>{/if}
                </li>
              {/each}
            </ul>
          {/if}
        </Card.Content>
      </Card.Root>

      <Card.Root class="gap-3 py-4">
        <Card.Header class="px-4"><Card.Title>Tujuan dan waktu</Card.Title></Card.Header>
        <Card.Content class="grid gap-3 px-4">
          <div class="grid gap-2 sm:grid-cols-2">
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
              <Label for="post-when" class="sr-only">Tanggal dan jam (WIB)</Label>
              <Input id="post-when" type="datetime-local" bind:value={scheduleLocal} min={minSchedule} class="w-56" />
              <span class="text-muted-foreground text-xs">WIB</span>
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
                {#each KINDS as kind (kind.id)}
                  <button type="button" role="radio" aria-checked={igKind === kind.id} onclick={() => (kindChoice = kind.id)}
                    class="aria-checked:bg-primary aria-checked:text-primary-foreground hover:bg-muted rounded-md border px-2.5 py-1 text-sm aria-checked:border-transparent">{kind.label}</button>
                {/each}
              </div>
              <p class="text-muted-foreground text-xs">{igKind === "story" ? "Story tidak memakai caption dan hilang setelah 24 jam." : igKind === "carousel" ? `Carousel ${SOCIAL_LIMITS.instagram.carousel.minItems}–${SOCIAL_LIMITS.instagram.carousel.maxItems} foto/video.` : "Dipilih otomatis dari media; ubah bila perlu."}</p>
            </div>
            {#if igKind !== "story"}
              <div class="grid gap-2">
                <Label for="ig-collab" class="flex items-center gap-2">Kolaborator <span class="text-muted-foreground font-normal">(opsional, maks. {SOCIAL_LIMITS.instagram.maxCollaborators})</span>{#if igKind === "reels" && collaborators.length}<span class="rounded-full border border-amber-500/60 px-2 text-[11px] font-medium text-amber-700 dark:text-amber-400">Eksperimental</span>{/if}</Label>
                <Input id="ig-collab" bind:value={collaboratorsText} placeholder="@akun1 @akun2" autocomplete="off" />
                <p class="text-muted-foreground text-xs">Post tampil di profil mereka setelah undangan diterima.{igKind === "reels" ? " Reels: lewat jalur tidak resmi." : ""}</p>
              </div>
              <label class="flex w-fit cursor-pointer items-center gap-2 text-sm font-medium"><input type="checkbox" class="accent-primary size-4" bind:checked={shareToFacebook} />Bagikan juga ke Facebook</label>
              {#if shareToFacebook}
                <details class="text-sm">
                  <summary class="text-muted-foreground cursor-pointer text-xs">Tujuan Facebook (kalau deteksi otomatis gagal)</summary>
                  <div class="mt-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_9rem]">
                    <Input bind:value={fbDestinationId} placeholder="ID Page/akun Facebook" inputmode="numeric" class="font-mono text-sm" aria-label="ID tujuan Facebook" />
                    <select bind:value={fbDestinationType} class="border-input h-9 rounded-md border bg-transparent px-2 text-sm" aria-label="Jenis tujuan"><option value="PAGE">Page</option><option value="USER">Akun pribadi</option></select>
                  </div>
                  <p class="text-muted-foreground mt-1 text-xs">Kosongkan untuk memakai akun Facebook yang terhubung ke Instagram ini.</p>
                </details>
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
          <Alert.Description><ul class="list-disc ps-4">{#each [...serverProblems, ...igProblems, ...ttProblems, ...(igExtrasProblem ? [igExtrasProblem] : []), ...(scheduleProblem ? [scheduleProblem] : [])] as problem}<li>{problem}</li>{/each}</ul></Alert.Description>
        </Alert.Root>
      {:else if warnings.length}
        <Alert.Root class="border-amber-500/50"><Icon name="info" /><Alert.Description>{warnings.join(" ")}</Alert.Description></Alert.Root>
      {/if}

      <Button size="lg" disabled={!canSubmit || submitting} onclick={submit}>
        <Icon name={when === "later" ? "clock" : "send"} />{submitting ? "Mengirim…" : when === "later" ? "Jadwalkan" : "Publikasikan"}
      </Button>
    </aside>
  </div>
</div>

<Dialog.Root bind:open={pickerOpen}>
  <Dialog.Content class="max-h-[85vh] overflow-y-auto sm:max-w-lg">
    <Dialog.Header><Dialog.Title>Pilih hasil render</Dialog.Title><Dialog.Description>Konten terbaru yang sudah dirender.</Dialog.Description></Dialog.Header>
    <ul class="grid gap-1">
      {#each data.outputs as output (output.outputId)}
        <li>
          <button type="button" class="hover:bg-muted flex w-full items-center gap-3 rounded-lg p-2 text-start" onclick={() => { pickerOpen = false; source = "content"; void goto(`/posts/new?output=${output.outputId}`, { replaceState: true, noScroll: true }); }}>
            {#if output.thumbAssetId}<img src="/api/assets/{output.thumbAssetId}/thumbnail" alt="" class="h-12 w-10 shrink-0 rounded-md border object-cover" loading="lazy" />{:else}<span class="bg-muted h-12 w-10 shrink-0 rounded-md border"></span>{/if}
            <span class="grid min-w-0 flex-1"><span class="truncate text-sm font-medium">{output.title}</span><span class="text-muted-foreground truncate text-xs">{output.name}{output.stale ? " · render lama" : ""}</span></span>
            <Icon name={output.kind === "video" ? "video" : output.kind === "carousel" ? "carousel" : "image"} size={16} />
          </button>
        </li>
      {/each}
    </ul>
  </Dialog.Content>
</Dialog.Root>
