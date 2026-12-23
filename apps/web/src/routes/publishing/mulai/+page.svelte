<script lang="ts">
  import { untrack } from "svelte";
  import { page } from "$app/stores";
  import { toast } from "svelte-sonner";
  import BackLink from "$lib/components/BackLink.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import StepBar from "$lib/components/StepBar.svelte";
  import MetaGuideArt, { type GuideStep } from "$lib/components/publish/MetaGuideArt.svelte";
  import TiktokConnect from "$lib/components/publish/TiktokConnect.svelte";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import * as Card from "$lib/components/ui/card/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Checkbox } from "$lib/components/ui/checkbox/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { Textarea } from "$lib/components/ui/textarea/index.js";
  import { confirmAction } from "$lib/confirm.svelte";
  import { copyText } from "$lib/copy-text";
  import { tokenChecklist, tokenNext, type TokenCheck, type TokenLookup } from "$lib/meta-checklist";
  import { initialPlatforms } from "$lib/connect-wizard";
  import { cn } from "$lib/utils.js";
  import { DEFAULT_TIME_ZONE } from "@ngomten/shared/src/timezone";

  type Account = { id: string; platform: "instagram" | "facebook" | "tiktok"; username: string | null; proxyHint?: string | null; status: string; credentialExpiresAt?: string | Date | null; metadata?: Record<string, any> | null };
  let { data }: { data: { isAdmin: boolean; accounts: Account[]; enabled: boolean; metaToken: boolean; tiktokEnabled: boolean; tiktokWindow: boolean; instagramWindow: boolean } } = $props();

  /**
   * Siapkan publikasi (/publishing/mulai): connecting Instagram with a Meta token and TikTok,
   * one step at a time, for people who have never seen Graph API Explorer. Every step can be
   * skipped; nothing is connected except by Hubungkan. The pasted token stays in this page only.
   */
  const STEPS = [
    { id: "akun", label: "Akun", title: "Akun mana yang mau dihubungkan?", description: "Pilih satu atau keduanya. Langkah untuk akun yang tidak dipilih dilewati." },
    { id: "persiapan", label: "Persiapan", title: "Siapkan akun Instagram", description: "Tiga hal ini dicek sendiri di aplikasi Instagram dan Facebook. Centang yang sudah beres." },
    { id: "token", label: "Token", title: "Buat token di Meta", description: "Sekitar 3 menit. Buka Meta di tab baru, ikuti langkahnya, lalu kembali ke sini." },
    { id: "cek", label: "Cek", title: "Tempel tokennya di sini", description: "Token hanya dipakai di server dan tidak pernah ditampilkan lagi." },
    { id: "perpanjang", label: "Perpanjang", title: "Jadikan token jangka panjang", description: "Token dari Graph API Explorer berlaku satu jam. Satu menit lagi supaya tidak perlu diulang." },
    { id: "tiktok", label: "TikTok", title: "Hubungkan TikTok", description: "Login di jendela browser server, seperti login biasa. Session disimpan terenkripsi." },
    { id: "selesai", label: "Selesai", title: "Publikasi siap", description: "Ringkasan akun yang terhubung ke workspace ini." },
  ] as const;
  type StepId = (typeof STEPS)[number]["id"];
  const index = (id: StepId) => STEPS.findIndex((item) => item.id === id);

  const PERMISSIONS = ["instagram_basic", "instagram_content_publish", "pages_show_list", "pages_read_engagement", "pages_manage_posts", "business_management"];
  const GUIDE: Array<{ art: GuideStep; title: string; text: string }> = [
    { art: "explorer", title: "Buka Graph API Explorer", text: "Masuk dengan akun Facebook yang mengelola Halaman Anda." },
    { art: "app", title: "Pilih aplikasi Meta Anda", text: "Di kanan atas, kolom \"Meta App\"." },
    { art: "permissions", title: "Tambahkan izin ini", text: "Klik \"Add a Permission\", cari satu per satu, lalu centang." },
    { art: "generate", title: "Klik \"Generate Access Token\"", text: "Pilih Halaman Facebook yang terhubung ke Instagram Anda, lalu izinkan." },
    { art: "copy", title: "Salin tokennya", text: "Kolom panjang yang diawali EAA. Lalu klik Lanjut." },
  ];

  let accounts = $state<Account[]>(untrack(() => data.accounts));
  const byPlatform = (platform: string) => accounts.find((account) => account.platform === platform && account.status !== "disconnected") || null;
  const workspaceName = $derived($page.data?.workspace?.name || "workspace ini");
  const timeZone = $derived(String($page.data?.timeZone || DEFAULT_TIME_ZONE));

  // --- Akun ---
  const initial = untrack(() => initialPlatforms(byPlatform("instagram"), byPlatform("tiktok"), data.tiktokEnabled));
  let wantInstagram = $state(initial.instagram);
  let wantTiktok = $state(initial.tiktok);

  // --- Persiapan ---
  let prep = $state({ professional: false, page: false, app: false });

  // --- Token guide ---
  let guideAt = $state(0);
  async function copyPermissions() {
    if (await copyText(PERMISSIONS.join(","))) toast.success("Nama izin disalin.");
  }

  // --- Cek and Perpanjang: one paste box each, the same checks ---
  type Check = { token: string; busy: boolean; answer: { lookup: TokenLookup } | { error: string } | null; choice: string };
  let first = $state<Check>({ token: "", busy: false, answer: null, choice: "" });
  let long = $state<Check>({ token: "", busy: false, answer: null, choice: "" });
  let connecting = $state(false);
  const checksOf = (check: Check): TokenCheck[] => (check.answer ? tokenChecklist(check.answer) : []);
  const firstChecks = $derived(checksOf(first));
  const longChecks = $derived(checksOf(long));
  const firstNext = $derived(first.answer ? tokenNext(firstChecks) : null);
  const longNext = $derived(long.answer ? tokenNext(longChecks) : null);
  /** Perpanjang is part of the run only for a short-lived token. */
  const needsExtend = $derived(firstNext === "extend");
  let instagramDone = $state(false);

  async function check(target: Check) {
    const token = target.token.trim();
    if (token.length < 20 || target.busy) return;
    target.busy = true;
    try {
      const response = await fetch("/api/social/instagram/token", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
      const body = await response.json().catch(() => ({}));
      if (response.status === 429) { toast.error(body.message || "Terlalu banyak percobaan. Tunggu 10 menit."); return; }
      if (response.status >= 500) { toast.error(body.message || "Meta tidak bisa dihubungi. Coba lagi."); return; }
      if (!response.ok) { target.answer = { error: body.message || "Token tidak bisa dibaca." }; return; }
      target.answer = { lookup: body as TokenLookup };
      const choices = (body as TokenLookup).accounts || [];
      if (!choices.some((choice) => choice.igUserId === target.choice)) target.choice = choices.length === 1 ? choices[0].igUserId : "";
    } catch {
      toast.error("Meta tidak bisa dihubungi. Coba lagi.");
    } finally { target.busy = false; }
  }
  /** A paste checks by itself once it looks like a whole token. */
  function onPaste(target: Check) {
    setTimeout(() => { if (target.token.trim().length >= 40) void check(target); }, 0);
  }

  async function connect(target: Check) {
    const lookup = target.answer && "lookup" in target.answer ? target.answer.lookup : null;
    const choice = lookup?.accounts.find((account) => account.igUserId === target.choice);
    if (!choice || connecting) return;
    const current = byPlatform("instagram");
    if (current?.username && current.username.toLowerCase() !== choice.username.toLowerCase()) {
      const ok = await confirmAction({
        title: `Ganti @${current.username}?`,
        description: `Akun Instagram workspace ini akan diganti menjadi @${choice.username}. Post yang menunggu ke akun lama, juga ke Halaman Facebook-nya, akan dikirim ke akun baru.`,
        confirmLabel: "Ganti akun",
      });
      if (!ok) return;
    }
    connecting = true;
    try {
      const response = await fetch("/api/social/instagram/token", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: target.token.trim(), igUserId: choice.igUserId }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || body.state !== "connected") { toast.error(body.message || "Akun belum bisa dihubungkan."); return; }
      const pageAccount: Account | null = body.facebook?.account ?? null;
      accounts = [...accounts.filter((account) => account.platform !== "instagram" && account.platform !== "facebook"), body.account, ...(pageAccount ? [pageAccount] : [])];
      instagramDone = true;
      // The token is not needed any more: it leaves the page.
      first = { token: "", busy: false, answer: null, choice: "" };
      long = { token: "", busy: false, answer: null, choice: "" };
      toast.success(`Instagram @${choice.username}${body.facebook?.state === "connected" ? " dan Halaman Facebook-nya" : ""} terhubung ke ${workspaceName}.`);
      go(nextAfter(index("perpanjang")));
    } finally { connecting = false; }
  }

  // --- TikTok ---
  function tiktokConnected(account: Account) {
    accounts = [...accounts.filter((a) => a.platform !== "tiktok"), account];
    toast.success(`TikTok @${account.username} terhubung ke ${workspaceName}.`);
    go(index("selesai"));
  }

  // --- Steps ---
  let step = $state(0);
  const current = $derived(STEPS[step]);
  const igSteps: StepId[] = ["persiapan", "token", "cek", "perpanjang"];
  function skipped(id: StepId): boolean {
    if (igSteps.includes(id)) {
      if (!wantInstagram) return true;
      if (!data.metaToken) return id !== "token";
      if (id === "perpanjang") return !needsExtend;
    }
    if (id === "tiktok") return !wantTiktok || !data.tiktokEnabled;
    return false;
  }
  const stepItems = $derived(STEPS.map((item) => ({ id: item.id, label: item.label, skipped: skipped(item.id) })));
  function nextAfter(at: number): number {
    for (let next = at + 1; next < STEPS.length; next++) if (!skipped(STEPS[next].id)) return next;
    return STEPS.length - 1;
  }
  function previousBefore(at: number): number {
    for (let back = at - 1; back >= 0; back--) if (!skipped(STEPS[back].id)) return back;
    return 0;
  }
  function go(target: number) {
    step = Math.max(0, Math.min(STEPS.length - 1, target));
    queueMicrotask(() => {
      document.getElementById("publish-step-title")?.focus();
      if (window.matchMedia("(max-width: 1023px)").matches) document.getElementById("publish-steps")?.scrollIntoView({ block: "start" });
    });
  }

  const connectedText = (account: Account | null) => {
    if (!account) return "Belum terhubung";
    if (account.platform === "facebook") return `${account.username} · ${account.status === "needs_login" ? "perlu dihubungkan ulang" : "lewat token Meta (API resmi)"}`;
    if (account.status === "needs_login") return `@${account.username} · perlu dihubungkan ulang`;
    return `@${account.username} · ${account.metadata?.connection === "meta_token" ? "lewat token Meta (API resmi)" : "lewat sesi login"}`;
  };
  const expiryText = (account: Account) => {
    if (!account.credentialExpiresAt) return "Tidak kedaluwarsa";
    return `Sampai ${new Date(account.credentialExpiresAt).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone })}`;
  };
</script>

<svelte:head><title>Siapkan publikasi · Ngomten</title></svelte:head>

{#snippet checklist(target: Check, checks: TokenCheck[], next: "connect" | "extend" | "fix" | null)}
  {#if checks.length}
    <ul class="grid gap-2" aria-label="Hasil pemeriksaan" data-testid="token-checks">
      {#each checks as item (item.id)}
        <li class={cn("flex items-start gap-2 text-sm", item.state === "waiting" && "text-muted-foreground")}>
          <span class={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full",
            item.state === "ok" && "bg-emerald-600/15 text-emerald-700 dark:text-emerald-400",
            item.state === "fail" && "bg-destructive/15 text-destructive",
            item.state === "warn" && "bg-amber-500/15 text-amber-700 dark:text-amber-400",
            item.state === "waiting" && "bg-muted")} aria-hidden="true">
            <Icon name={item.state === "ok" ? "check" : item.state === "fail" ? "x-circle" : item.state === "warn" ? "alert-triangle" : "clock"} size={12} />
          </span>
          <span class="grid gap-1">
            <span class={cn(item.state === "warn" && "text-amber-700 dark:text-amber-400")}>{item.text}</span>
            {#if item.state === "fail" && item.fix === "persiapan"}
              <span class="text-muted-foreground text-xs">Buka Instagram → Pengaturan → Pusat Akun → tambahkan Halaman itu. Lalu ulangi langkah Token.</span>
            {/if}
            {#if item.state === "fail" && item.fix}
              <Button variant="outline" size="sm" class="w-fit" onclick={() => go(index(item.fix === "persiapan" ? "persiapan" : "token"))}>{item.fix === "persiapan" ? "Buka Persiapan" : "Ulangi langkah Token"}</Button>
            {/if}
          </span>
        </li>
      {/each}
    </ul>
    {@const lookup = target.answer && "lookup" in target.answer ? target.answer.lookup : null}
    {#if lookup && lookup.accounts.length > 1 && next !== "fix"}
      <div class="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Akun Instagram">
        {#each lookup.accounts as choice (choice.igUserId)}
          <label class="bg-card has-[:checked]:border-foreground/80 flex cursor-pointer items-center gap-3 rounded-lg border p-3 has-[:checked]:shadow-sm">
            <input type="radio" class="accent-foreground" name={`ig-choice-${target === first ? "first" : "long"}`} value={choice.igUserId} checked={target.choice === choice.igUserId} onchange={() => (target.choice = choice.igUserId)} />
            <span class="grid min-w-0"><span class="truncate text-sm font-medium">@{choice.username}</span><span class="text-muted-foreground truncate text-xs">Halaman {choice.pageName}</span></span>
          </label>
        {/each}
      </div>
    {/if}
  {/if}
{/snippet}

<div data-slot="page" class="grid gap-6">
  <header class="grid gap-3">
    <BackLink href="/publishing" label="Akun publikasi" />
    <h1 class="font-serif text-4xl leading-[1.05] font-normal tracking-tight text-balance md:text-5xl">
      {#if current.id === "selesai"}Publikasi <em class="font-semibold">siap.</em>{:else}Siapkan <em class="font-semibold">publikasi.</em>{/if}
    </h1>
    <p class="text-muted-foreground max-w-2xl text-base">Hubungkan Instagram{data.metaToken ? ", Facebook," : ""} dan TikTok sekali, lalu post langsung dari Ngomten.</p>
  </header>

  {#if !data.isAdmin}
    <Alert.Root><Icon name="info" /><Alert.Description>Minta admin workspace menghubungkan akun.</Alert.Description></Alert.Root>
  {:else if !data.enabled}
    <Alert.Root variant="destructive"><Icon name="x-circle" /><Alert.Title>Publikasi belum diaktifkan</Alert.Title><Alert.Description>Server belum punya kunci enkripsi (SOCIAL_SECRETS_KEY). Hubungi App Admin.</Alert.Description></Alert.Root>
  {:else}
    <StepBar id="publish-steps" label="Langkah panduan" steps={stepItems} current={step} onselect={go} />

    <Card.Root class="min-w-0" role="region" aria-labelledby="publish-step-title" data-testid={`publish-step-${current.id}`}>
      <Card.Header>
        <Card.Title id="publish-step-title" tabindex={-1} class="text-lg outline-none">{current.title}</Card.Title>
        <Card.Description>{current.description}</Card.Description>
      </Card.Header>

      <Card.Content class="grid grid-cols-[minmax(0,1fr)] gap-5">
        {#if current.id === "akun"}
          <div class="grid gap-3 sm:grid-cols-2">
            <label class="bg-card has-[:checked]:border-foreground/80 flex cursor-pointer items-start gap-3 rounded-xl border p-4 has-[:checked]:shadow-sm">
              <Checkbox bind:checked={wantInstagram} aria-label="Siapkan Instagram" class="mt-0.5" />
              <Icon name="instagram" size={22} />
              <span class="grid min-w-0 gap-0.5"><span class="text-sm font-medium">Instagram</span><span class="text-muted-foreground text-xs">{connectedText(byPlatform("instagram"))}</span></span>
            </label>
            <label class={cn("bg-card flex items-start gap-3 rounded-xl border p-4", data.tiktokEnabled ? "has-[:checked]:border-foreground/80 cursor-pointer has-[:checked]:shadow-sm" : "opacity-70")}>
              <Checkbox bind:checked={wantTiktok} disabled={!data.tiktokEnabled} aria-label="Siapkan TikTok" class="mt-0.5" />
              <Icon name="tiktok" size={22} />
              <span class="grid min-w-0 gap-0.5"><span class="text-sm font-medium">TikTok</span><span class="text-muted-foreground text-xs">{data.tiktokEnabled ? connectedText(byPlatform("tiktok")) : "Belum tersedia di server ini"}</span></span>
            </label>
          </div>
          {#if wantInstagram && data.metaToken}
            <p class="text-muted-foreground text-sm">Instagram dihubungkan lewat API resmi Meta dengan token: tidak ada login di server, dan akun aman dari blokir login. Halaman Facebook-nya ikut terhubung.</p>
          {/if}

        {:else if current.id === "persiapan"}
          {#snippet prepItem(key: "professional" | "page" | "app", title: string, how: string[])}
            <li class="grid gap-2 rounded-lg border p-3">
              <label class="flex cursor-pointer items-start gap-3">
                <Checkbox bind:checked={prep[key]} class="mt-0.5" aria-label={title} />
                <span class="text-sm font-medium">{title}</span>
              </label>
              <details class="text-muted-foreground ps-7 text-sm">
                <summary class="w-fit cursor-pointer text-xs underline underline-offset-4">Caranya</summary>
                <ol class="mt-2 grid list-decimal gap-1 ps-5">{#each how as line, n (n)}<li>{line}</li>{/each}</ol>
              </details>
            </li>
          {/snippet}
          <ul class="grid gap-3">
            {@render prepItem("professional", "Akun Instagram profesional (Bisnis kalau mau Story)", [
              "Buka aplikasi Instagram → profil → menu ☰ → Pengaturan dan privasi.",
              "Pilih Jenis akun dan alat → Beralih ke akun profesional.",
              "Pilih Bisnis. Akun Kreator bisa posting, tetapi Story lewat API hanya untuk akun Bisnis.",
            ])}
            {@render prepItem("page", "Terhubung ke Halaman Facebook", [
              "Di Instagram: Pengaturan dan privasi → Pusat Akun.",
              "Tambahkan akun Facebook Anda, lalu sambungkan Halaman Facebook yang Anda kelola ke akun Instagram ini.",
              "Belum punya Halaman? Buat dulu di facebook.com/pages/create (cukup nama dan kategori).",
            ])}
            {@render prepItem("app", "Punya aplikasi Meta", [
              "Buka developers.facebook.com dan masuk dengan akun Facebook yang sama.",
              "Klik Aplikasi Saya → Buat Aplikasi. Pilih jenis Bisnis (atau \"Lainnya\" → Bisnis).",
              "Beri nama apa saja (mis. \"Ngomten\"), lalu Buat. Aplikasi tidak perlu ditinjau Meta untuk akun Anda sendiri.",
            ])}
          </ul>
          {#if !(prep.professional && prep.page && prep.app)}
            <p class="text-muted-foreground text-xs">Belum yakin? Lanjut saja: langkah Cek memeriksa semuanya dan menyebut yang kurang.</p>
          {/if}

        {:else if current.id === "token"}
          {#if !data.metaToken}
            <p class="text-sm">Server ini belum memakai jalur token Meta. Hubungkan Instagram lewat jendela login atau session di Akun publikasi.</p>
            <Button class="w-fit" href="/publishing?connect=instagram"><Icon name="instagram" />Hubungkan di Akun publikasi</Button>
          {:else}
            <div class="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
              <ol class="grid gap-3">
                {#each GUIDE as item, n (item.art)}
                  <li>
                    <button type="button" class={cn("hover:bg-muted/50 grid w-full grid-cols-[1.75rem_minmax(0,1fr)] gap-3 rounded-lg border p-3 text-start", guideAt === n && "border-foreground/60 bg-muted/40")} aria-current={guideAt === n ? "step" : undefined} onclick={() => (guideAt = n)}>
                      <span class={cn("grid size-7 place-items-center rounded-full text-xs font-semibold tabular-nums", guideAt === n ? "bg-primary text-primary-foreground" : "bg-muted")}>{n + 1}</span>
                      <span class="grid gap-1">
                        <span class="text-sm font-medium">{item.title}</span>
                        <span class="text-muted-foreground text-sm">{item.text}{#if item.art === "copy"}{" "}<code class="bg-muted rounded px-1">EAA</code>{/if}</span>
                      </span>
                    </button>
                    {#if item.art === "explorer"}
                      <Button class="mt-2 ms-10 w-fit" size="sm" href="https://developers.facebook.com/tools/explorer/" target="_blank" rel="noreferrer">Buka Graph API Explorer<Icon name="external-link" size={14} /></Button>
                    {:else if item.art === "permissions"}
                      <div class="mt-2 ms-10 flex flex-wrap items-center gap-1.5">
                        {#each PERMISSIONS as permission (permission)}<code class="bg-muted rounded-md border px-2 py-0.5 text-xs">{permission}</code>{/each}
                        <Button variant="outline" size="sm" onclick={copyPermissions}><Icon name="copy" size={14} />Salin semua nama izin</Button>
                      </div>
                    {/if}
                    <div class="mt-2 ms-10 lg:hidden">{#if guideAt === n}<MetaGuideArt step={item.art} />{/if}</div>
                  </li>
                {/each}
              </ol>
              <div class="sticky top-4 max-lg:hidden"><MetaGuideArt step={GUIDE[guideAt].art} /></div>
            </div>
          {/if}

        {:else if current.id === "cek"}
          <div class="grid gap-2">
            <Label for="meta-token">Token Meta</Label>
            <Textarea id="meta-token" bind:value={first.token} rows={3} class="font-mono text-xs break-all" autocomplete="off" spellcheck={false} placeholder="EAAJ…" onpaste={() => onPaste(first)} data-testid="token-input" />
            <div class="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" disabled={first.busy || first.token.trim().length < 20} onclick={() => check(first)}>{first.busy ? "Memeriksa…" : "Periksa"}</Button>
              <span class="text-muted-foreground text-xs">Diperiksa otomatis begitu ditempel.</span>
            </div>
          </div>
          {@render checklist(first, firstChecks, firstNext)}

        {:else if current.id === "perpanjang"}
          <ol class="grid list-decimal gap-1.5 ps-5 text-sm">
            <li>Buka <a class="underline underline-offset-4" href="https://developers.facebook.com/tools/debug/accesstoken/" target="_blank" rel="noreferrer">Access Token Debugger</a> di tab baru.</li>
            <li>Tempel token yang tadi, klik <strong>Debug</strong>.</li>
            <li>Di bawah hasilnya, klik <strong>Extend Access Token</strong>, lalu salin token baru yang muncul.</li>
            <li>Tempel token baru itu di sini.</li>
          </ol>
          <div class="max-w-md"><MetaGuideArt step="debugger" /></div>
          <div class="grid gap-2">
            <Label for="meta-token-long">Token jangka panjang</Label>
            <Textarea id="meta-token-long" bind:value={long.token} rows={3} class="font-mono text-xs break-all" autocomplete="off" spellcheck={false} placeholder="EAAJ…" onpaste={() => onPaste(long)} />
            <div><Button variant="outline" size="sm" disabled={long.busy || long.token.trim().length < 20} onclick={() => check(long)}>{long.busy ? "Memeriksa…" : "Periksa"}</Button></div>
          </div>
          {@render checklist(long, longChecks, longNext)}
          {#if longNext === "extend"}<p class="text-sm text-amber-700 dark:text-amber-400">Token ini masih berumur pendek. Pastikan yang ditempel adalah token baru dari tombol Extend Access Token.</p>{/if}

        {:else if current.id === "tiktok"}
          <ol class="text-muted-foreground grid list-decimal gap-1 ps-5 text-sm">
            <li>Tulis username TikTok Anda, lalu klik <strong>Buka browser login</strong>.</li>
            <li>Di jendela yang muncul, pindai QR dengan aplikasi TikTok atau masuk dengan email.</li>
            <li>Akun terhubung sendiri begitu login selesai. Tidak bisa login? Pakai <strong>Tempel session</strong>.</li>
          </ol>
          <TiktokConnect current={byPlatform("tiktok")} tiktokWindow={data.tiktokWindow} active={current.id === "tiktok"} onconnected={(account) => tiktokConnected(account as unknown as Account)} />

        {:else if current.id === "selesai"}
          {@const ig = byPlatform("instagram")}
          {@const fb = byPlatform("facebook")}
          {@const tt = byPlatform("tiktok")}
          <dl class="divide-y rounded-lg border" data-testid="publish-summary">
            <div class="grid gap-1 p-3 sm:grid-cols-[8rem_minmax(0,1fr)_auto] sm:items-center">
              <dt class="flex items-center gap-2 text-sm font-medium"><Icon name="instagram" size={16} />Instagram</dt>
              <dd class="text-sm">{connectedText(ig)}</dd>
              <dd><Button variant="ghost" size="sm" onclick={() => go(index(data.metaToken ? "cek" : "token"))}>Ubah</Button></dd>
            </div>
            {#if ig && ig.metadata?.connection === "meta_token"}
              <div class="grid gap-1 p-3 sm:grid-cols-[8rem_minmax(0,1fr)]">
                <dt class="text-muted-foreground text-sm">Token berlaku</dt><dd class="text-sm">{expiryText(ig)}</dd>
              </div>
            {/if}
            {#if data.metaToken && (fb || ig?.metadata?.connection === "meta_token")}
              <div class="grid gap-1 p-3 sm:grid-cols-[8rem_minmax(0,1fr)_auto] sm:items-center">
                <dt class="flex items-center gap-2 text-sm font-medium"><Icon name="facebook" size={16} />Facebook</dt>
                <dd class="text-sm">{connectedText(fb)}</dd>
                <dd><Button variant="ghost" size="sm" href="/publishing">Atur</Button></dd>
              </div>
            {/if}
            {#if data.tiktokEnabled}
              <div class="grid gap-1 p-3 sm:grid-cols-[8rem_minmax(0,1fr)_auto] sm:items-center">
                <dt class="flex items-center gap-2 text-sm font-medium"><Icon name="tiktok" size={16} />TikTok</dt>
                <dd class="text-sm">{connectedText(tt)}</dd>
                <dd><Button variant="ghost" size="sm" onclick={() => { wantTiktok = true; go(index("tiktok")); }}>Ubah</Button></dd>
              </div>
            {/if}
          </dl>
          {#if !ig && !tt}<p class="text-muted-foreground text-sm">Belum ada akun yang terhubung. Kembali ke langkah Akun untuk memulai.</p>{/if}
        {/if}
      </Card.Content>

      <Card.Footer class="flex flex-wrap items-center gap-2 border-t">
        {#if step > 0}<Button variant="ghost" onclick={() => go(previousBefore(step))}><Icon name="chevron-left" size={16} />Kembali</Button>{/if}
        <div class="ms-auto flex flex-wrap justify-end gap-2">
          {#if current.id === "cek" && firstNext === "connect"}
            <Button variant="ghost" onclick={() => go(nextAfter(step))}>Lewati</Button>
            <Button onclick={() => connect(first)} disabled={connecting || !first.choice} data-testid="token-connect">{connecting ? "Menghubungkan…" : "Hubungkan"}</Button>
          {:else if current.id === "cek" && firstNext === "extend"}
            <Button onclick={() => go(index("perpanjang"))}>Lanjut ke Perpanjang<Icon name="chevron-right" size={16} /></Button>
          {:else if current.id === "perpanjang" && longNext === "connect"}
            <Button onclick={() => connect(long)} disabled={connecting || !long.choice}>{connecting ? "Menghubungkan…" : "Hubungkan"}</Button>
          {:else if current.id === "selesai"}
            <Button variant="outline" href="/publishing">Ke Akun publikasi</Button>
            <Button href="/posts/new">Buat post pertama<Icon name="chevron-right" size={16} /></Button>
          {:else}
            {#if current.id === "cek" || current.id === "perpanjang" || current.id === "tiktok"}<Button variant="ghost" onclick={() => go(nextAfter(step))}>Lewati</Button>{:else}
              <Button onclick={() => go(nextAfter(step))} disabled={current.id === "akun" && !wantInstagram && !wantTiktok}>Lanjut<Icon name="chevron-right" size={16} /></Button>
            {/if}
          {/if}
        </div>
      </Card.Footer>
    </Card.Root>
    {#if instagramDone && current.id !== "selesai"}<p class="sr-only" role="status">Instagram terhubung.</p>{/if}
  {/if}
</div>
