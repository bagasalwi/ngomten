<script lang="ts">
  import { DEFAULT_TIME_ZONE } from "@ngomten/shared/src/timezone";
  import { page } from "$app/stores";
  import { untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import StatusBadge, { type StatusTone } from "$lib/components/StatusBadge.svelte";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import * as Card from "$lib/components/ui/card/index.js";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { Textarea } from "$lib/components/ui/textarea/index.js";
  import { confirmAction } from "$lib/confirm.svelte";
  import { cn } from "$lib/utils.js";
  import { META_COPY } from "@ngomten/publishing/src/meta";
  import LoginWindow from "$lib/components/LoginWindow.svelte";

  type Account = { id: string; platform: "instagram" | "tiktok"; displayName: string; username: string | null; proxyHint: string | null; status: string; statusMessage: string | null; lastPublishedAt: string | null; lastUsedAt: string | null; credentialExpiresAt?: string | Date | null; metadata?: Record<string, any> | null };
  let { data }: { data: { accounts: Account[]; enabled: boolean; tiktokEnabled: boolean; tiktokWindow: boolean; instagramWindow: boolean; held: Record<string, number>; primaryActionAfterRender: "download" | "publish"; metaToken: boolean; metaQuota: { used: number; limit: number } | null } } = $props();

  // Setelah render: the editor's main button once a render is ready (Download by default).
  let primaryAction = $state<"download" | "publish">(untrack(() => data.primaryActionAfterRender));
  let savingPrimary = $state(false);
  async function savePrimaryAction(next: "download" | "publish") {
    if (next === primaryAction) return;
    const previous = primaryAction;
    primaryAction = next;
    savingPrimary = true;
    try {
      const response = await fetch("/api/workspace-prefs", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ primaryActionAfterRender: next }) });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).message || "Belum tersimpan. Coba lagi.");
      toast.success(next === "download" ? "Download jadi tombol utama setelah render." : "Publikasikan jadi tombol utama setelah render.");
    } catch (error) {
      primaryAction = previous;
      toast.error(error instanceof Error ? error.message : "Belum tersimpan. Coba lagi.");
    } finally {
      savingPrimary = false;
    }
  }

  let accounts = $state<Account[]>(untrack(() => data.accounts));
  const byPlatform = (platform: string) => accounts.find((account) => account.platform === platform && account.status !== "disconnected") || null;
  const workspaceName = $derived($page.data?.workspace?.name || "workspace ini");

  const STATUS: Record<string, { tone: StatusTone; label: string }> = {
    active: { tone: "success", label: "Terhubung" },
    needs_login: { tone: "warning", label: "Perlu login ulang" },
    restricted: { tone: "danger", label: "Dibatasi sementara" },
  };
  const PLATFORMS = [
    { id: "instagram", name: "Instagram", icon: "instagram", body: "Foto, carousel, video, reels, dan story." },
    { id: "tiktok", name: "TikTok", icon: "tiktok", body: "Video dengan caption, privasi, dan label AI." },
  ] as const;
  const timeZone = $derived(String($page.data?.timeZone || DEFAULT_TIME_ZONE));
  const when = (value: string | null) => (value ? new Date(value).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone }) : "Belum pernah");
  const viaToken = (account: Account | null) => account?.metadata?.connection === "meta_token";
  const dateOnly = (value: string | Date) => new Date(value).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone });
  /** Whole days until a token stops working (0 or less: already ended). */
  const daysLeft = (value: string | Date) => Math.ceil((new Date(value).getTime() - Date.now()) / 86_400_000);
  // The unofficial-path warning matters while any connected account (or the next one) uses a session.
  const connected = $derived(accounts.filter((account) => account.status !== "disconnected"));
  const showUnofficial = $derived(!connected.length || connected.some((account) => !viaToken(account)));

  // --- Instagram connect: a login window on the server (Steel), a pasted session, or the password ---
  let igOpen = $state(false);
  let igMode = $state<"token" | "window" | "session" | "password">("window");
  const IG_MODES = $derived(([["token", "Token Meta"], ["window", "Login di jendela"], ["session", "Tempel session"], ["password", "Password"]] as const).filter(([id]) => id !== "token" || data.metaToken));
  let igWindow = $state<"idle" | "starting" | "window" | "checking">("idle");
  let igViewUrl = $state("");
  let igSession = $state("");
  let step = $state<"credentials" | "code" | "waiting">("credentials");
  let username = $state("");
  let password = $state("");
  let proxy = $state("");
  let showProxy = $state(false);
  let code = $state("");
  let loginId = $state("");
  let codeKind = $state<"two_factor" | "challenge">("two_factor");
  let codeVia = $state<"sms" | "email" | "totp">("sms");
  let busy = $state(false);
  let formError = $state("");

  function openInstagram() {
    const current = byPlatform("instagram");
    username = current?.username || ""; password = ""; proxy = ""; code = ""; loginId = ""; igSession = "";
    igViewUrl = ""; igWindow = "idle"; igMode = data.metaToken ? "token" : data.instagramWindow ? "window" : "session";
    resetToken();
    showProxy = Boolean(current?.proxyHint); step = "credentials"; formError = ""; igOpen = true;
  }

  async function call(url: string, init?: RequestInit) {
    const response = await fetch(url, { headers: { "Content-Type": "application/json" }, ...init });
    const body = await response.json().catch(() => ({}));
    return { ok: response.ok, body };
  }

  // Posts held while an account's session had ended (nothing of them was sent).
  let held = $state<Record<string, number>>(untrack(() => data.held || {}));
  let retrying = $state("");
  async function retryHeld(accountId: string) {
    retrying = accountId;
    try {
      const { ok, body } = await call(`/api/social/accounts/${accountId}/retry-held`, { method: "POST" });
      if (!ok) { toast.error(body.error || "Gagal mencoba ulang."); return; }
      held = { ...held, [accountId]: 0 };
      toast.success(`${body.retried} post masuk antrean lagi.`, { action: { label: "Lihat", onClick: () => (location.href = "/posts") } });
    } finally { retrying = ""; }
  }
  function offerHeld(account: Account) {
    const count = held[account.id] || 0;
    if (count) toast.info(`${count} post tertahan saat sesi akun ini berakhir.`, { duration: 15000, action: { label: "Coba lagi semua", onClick: () => void retryHeld(account.id) } });
  }

  /** Follows a login answer: connected, a code to ask for, still working (poll), or failed. */
  async function follow(body: any) {
    if (body.state === "connected") {
      accounts = [...accounts.filter((a) => a.platform !== "instagram"), body.account];
      igOpen = false;
      password = "";
      toast.success(`Instagram @${body.account.username} terhubung ke ${workspaceName}.`);
      offerHeld(body.account);
      return;
    }
    if (body.state === "needs_code") {
      loginId = body.loginId; codeKind = body.kind; codeVia = body.via || "sms"; code = ""; step = "code";
      formError = "";
      return;
    }
    if (body.state === "waiting" && body.loginId) {
      loginId = body.loginId; step = "waiting";
      const next = await call(`/api/social/instagram/login/${body.loginId}`);
      return follow(next.body);
    }
    step = loginId && codeKind === "challenge" ? "code" : "credentials";
    formError = body.message || "Login gagal. Coba lagi.";
  }

  async function submitCredentials(event: SubmitEvent) {
    event.preventDefault();
    busy = true; formError = "";
    try {
      const { body } = await call("/api/social/instagram/login", { method: "POST", body: JSON.stringify({ username, password, proxy: showProxy ? proxy : "" }) });
      await follow(body);
    } finally { busy = false; }
  }

  async function startInstagramWindow(event: SubmitEvent) {
    event.preventDefault();
    busy = true; formError = ""; igWindow = "starting"; igViewUrl = "";
    try {
      let { body } = await call("/api/social/instagram/window", { method: "POST", body: JSON.stringify({ proxy: showProxy ? proxy : "" }) });
      // Poll (long poll on the server) until connected, failed, or the dialog is closed.
      while (igOpen) {
        if (body.state === "connected") { igWindow = "idle"; loginId = ""; await follow(body); return; }
        if (body.state === "failed" || body.state === "timeout" || !body.loginId) { formError = body.message || "Login Instagram gagal."; igWindow = "idle"; loginId = ""; return; }
        loginId = body.loginId;
        if (body.viewUrl) { igViewUrl = body.viewUrl; igWindow = "window"; }
        else if (igWindow === "window") igWindow = "checking";
        body = (await call(`/api/social/instagram/login/${loginId}`)).body;
      }
      // The dialog was closed while waiting: stop the login (the server browser closes).
      if (loginId) { await fetch(`/api/social/instagram/login/${loginId}`, { method: "DELETE" }).catch(() => {}); loginId = ""; igWindow = "idle"; }
    } finally { busy = false; }
  }

  // --- Token Meta: paste a token, pick the Instagram account it reaches, connect ---
  type TokenLookup = { accounts: Array<{ igUserId: string; username: string; pageName: string }>; missingScopes: string[]; expiresAt: string | null; shortLived: boolean; problem: string | null };
  let igToken = $state("");
  let tokenLookup = $state<TokenLookup | null>(null);
  let tokenChoice = $state("");
  function resetToken() { igToken = ""; tokenLookup = null; tokenChoice = ""; }
  async function checkToken(event: SubmitEvent) {
    event.preventDefault();
    busy = true; formError = ""; tokenLookup = null; tokenChoice = "";
    try {
      const { ok, body } = await call("/api/social/instagram/token", { method: "POST", body: JSON.stringify({ token: igToken }) });
      if (!ok) { formError = body.message || "Token belum bisa diperiksa."; return; }
      tokenLookup = body;
      if (body.accounts?.length === 1) tokenChoice = body.accounts[0].igUserId;
    } finally { busy = false; }
  }
  async function connectToken() {
    const choice = tokenLookup?.accounts.find((account) => account.igUserId === tokenChoice);
    if (!choice) return;
    const current = byPlatform("instagram");
    if (current?.username && current.username.toLowerCase() !== choice.username.toLowerCase()) {
      const ok = await confirmAction({
        title: `Ganti @${current.username} dengan @${choice.username} di ${workspaceName}?`,
        description: "Post yang menunggu ke akun ini akan dikirim ke akun baru. Post yang sudah tayang tidak terpengaruh.",
        confirmLabel: "Ganti akun",
      });
      if (!ok) return;
    }
    busy = true; formError = "";
    try {
      const { ok, body } = await call("/api/social/instagram/token", { method: "POST", body: JSON.stringify({ token: igToken, igUserId: choice.igUserId }) });
      if (!ok || body.state !== "connected") { formError = body.message || "Akun belum terhubung. Coba lagi."; return; }
      accounts = [...accounts.filter((a) => a.platform !== "instagram"), body.account];
      resetToken();
      igOpen = false;
      toast.success(`Instagram @${body.account.username} terhubung ke ${workspaceName} lewat token Meta.`);
      offerHeld(body.account);
    } finally { busy = false; }
  }

  function closeInstagram(open: boolean) {
    if (!open) resetToken();
    if (open || !loginId || igWindow === "idle") return;
    fetch(`/api/social/instagram/login/${loginId}`, { method: "DELETE" }).catch(() => {});
  }

  async function importInstagram(event: SubmitEvent) {
    event.preventDefault();
    busy = true; formError = "";
    try {
      const { body } = await call("/api/social/instagram/import", { method: "POST", body: JSON.stringify({ sessionId: igSession, proxy: showProxy ? proxy : "" }) });
      if (body.state === "connected") await follow(body); else formError = body.message || "Session Instagram tidak bisa dipakai.";
    } finally { busy = false; }
  }

  async function submitCode(event: SubmitEvent) {
    event.preventDefault();
    busy = true; formError = "";
    try {
      const { body } = await call(`/api/social/instagram/login/${loginId}/code`, { method: "POST", body: JSON.stringify({ code }) });
      await follow(body);
    } finally { busy = false; }
  }

  async function disconnect(account: Account) {
    const ok = await confirmAction({
      title: `Putuskan ${account.platform === "instagram" ? "Instagram" : "TikTok"} @${account.username}?`,
      description: "Session, password, dan proxy yang tersimpan dihapus. Post yang masih menunggu ke akun ini dibatalkan; post yang sudah tayang tidak terpengaruh.",
      confirmLabel: "Putuskan", destructive: true,
    });
    if (!ok) return;
    const { ok: done, body } = await call(`/api/social/accounts/${account.id}`, { method: "DELETE" });
    if (!done) { toast.error(body.message || body.error || "Akun gagal diputus."); return; }
    accounts = accounts.filter((a) => a.id !== account.id);
    toast.success("Akun diputus.");
  }

  // --- TikTok connect: a login window on the server (Steel), or a pasted session ---
  let ttOpen = $state(false);
  let ttMode = $state<"window" | "session">("window");
  let ttUsername = $state("");
  let ttProxy = $state("");
  let ttShowProxy = $state(false);
  let ttSession = $state("");
  let ttIdc = $state("");
  let ttLoginId = $state("");
  let ttViewUrl = $state("");
  let ttState = $state<"idle" | "starting" | "window" | "done">("idle");
  let ttError = $state("");
  let ttBusy = $state(false);

  function openTiktok() {
    const current = byPlatform("tiktok");
    ttUsername = current?.username || ""; ttProxy = ""; ttShowProxy = Boolean(current?.proxyHint); ttSession = ""; ttIdc = "";
    ttLoginId = ""; ttViewUrl = ""; ttState = "idle"; ttError = ""; ttMode = data.tiktokWindow ? "window" : "session"; ttOpen = true;
  }
  function ttConnected(account: Account) {
    accounts = [...accounts.filter((a) => a.platform !== "tiktok"), account];
    ttState = "done"; ttOpen = false;
    toast.success(`TikTok @${account.username} terhubung ke ${workspaceName}.`);
    offerHeld(account);
  }
  async function startTiktokLogin(event: SubmitEvent) {
    event.preventDefault();
    ttBusy = true; ttError = ""; ttState = "starting";
    try {
      let { body } = await call("/api/social/tiktok/login", { method: "POST", body: JSON.stringify({ username: ttUsername, proxy: ttShowProxy ? ttProxy : "" }) });
      // Poll (long poll on the server) until connected, failed, or the dialog is closed.
      while (ttOpen) {
        if (body.state === "connected") { ttConnected(body.account); return; }
        if (body.state === "failed" || body.state === "timeout" || !body.loginId) { ttError = body.message || "Login TikTok gagal."; ttState = "idle"; return; }
        ttLoginId = body.loginId;
        if (body.viewUrl) { ttViewUrl = body.viewUrl; ttState = "window"; }
        body = (await call(`/api/social/tiktok/login/${ttLoginId}`)).body;
      }
      // The dialog was closed while waiting: stop the login (the server browser closes).
      if (ttLoginId) { await fetch(`/api/social/tiktok/login/${ttLoginId}`, { method: "DELETE" }).catch(() => {}); ttLoginId = ""; ttState = "idle"; }
    } finally { ttBusy = false; }
  }
  async function closeTiktok(open: boolean) {
    if (open || !ttLoginId || ttState === "done") return;
    await fetch(`/api/social/tiktok/login/${ttLoginId}`, { method: "DELETE" }).catch(() => {});
    ttLoginId = "";
  }
  async function importTiktok(event: SubmitEvent) {
    event.preventDefault();
    ttBusy = true; ttError = "";
    try {
      const { body } = await call("/api/social/tiktok/import", { method: "POST", body: JSON.stringify({ username: ttUsername, sessionId: ttSession, targetIdc: ttIdc, proxy: ttShowProxy ? ttProxy : "" }) });
      if (body.state === "connected") ttConnected(body.account); else ttError = body.message || "Session TikTok tidak bisa dipakai.";
    } finally { ttBusy = false; }
  }

  const igDescription = $derived(igMode === "token"
    ? "Lewat API resmi Meta: tempel token Facebook yang punya akses ke Halaman yang terhubung dengan akun Instagram profesional."
    : igMode === "window"
    ? "Instagram dibuka di browser server; Anda login di jendela itu seperti biasa. Session disimpan terenkripsi."
    : igMode === "session" ? "Tempel session dari browser yang sudah login Instagram."
    : "Login dengan username dan password lewat jalur aplikasi ponsel.");
  const viaText = $derived(codeKind === "two_factor"
    ? codeVia === "totp" ? "Buka aplikasi autentikator (Google Authenticator, dll.) dan masukkan kode 6 digit." : "Masukkan kode yang dikirim Instagram lewat SMS."
    : codeVia === "email" ? "Instagram mengirim kode keamanan ke email akun ini." : "Instagram mengirim kode keamanan lewat SMS.");
</script>

<svelte:window onpagehide={() => {
  if (ttLoginId && ttState !== "done") fetch(`/api/social/tiktok/login/${ttLoginId}`, { method: "DELETE", keepalive: true }).catch(() => {});
  if (loginId && igWindow !== "idle") fetch(`/api/social/instagram/login/${loginId}`, { method: "DELETE", keepalive: true }).catch(() => {});
}} />

<svelte:head><title>Akun publikasi · Ngomten</title></svelte:head>

<div data-slot="page" class="grid gap-6">
  <PageHeader title="Akun publikasi" description={`Hubungkan satu akun Instagram dan satu akun TikTok ke ${workspaceName}. Anggota bisa mempublikasikan hasil render ke akun ini dari halaman Publikasi.`}>
    {#snippet actions()}<Button variant="outline" href="/posts"><Icon name="send" />Publikasi</Button>{/snippet}
  </PageHeader>

  {#if !data.enabled}
    <Alert.Root variant="destructive"><Icon name="x-circle" /><Alert.Title>Publikasi belum diaktifkan</Alert.Title><Alert.Description>Server belum punya kunci enkripsi (SOCIAL_SECRETS_KEY). Hubungi App Admin.</Alert.Description></Alert.Root>
  {/if}

  {#if showUnofficial}
    <Alert.Root class="border-amber-500/50">
      <Icon name="alert-triangle" />
      <Alert.Title>Memakai jalur tidak resmi</Alert.Title>
      <Alert.Description>Ngomten masuk ke Instagram dan TikTok seperti aplikasi ponsel atau browser, bukan lewat API resmi. Platform bisa meminta verifikasi, membatasi, atau memblokir akun. Mulailah dengan akun uji dan jangan mempublikasikan terlalu sering.{#if data.metaToken}{" "}Instagram juga bisa dihubungkan lewat token Meta (API resmi).{/if}</Alert.Description>
    </Alert.Root>
  {/if}

  <section class="grid gap-4 md:grid-cols-2" aria-label="Akun">
    {#each PLATFORMS as platform (platform.id)}
      {@const account = byPlatform(platform.id)}
      {@const status = account ? STATUS[account.status] || STATUS.active : null}
      {@const available = platform.id === "instagram" || data.tiktokEnabled}
      <Card.Root role="region" aria-labelledby={`acc-${platform.id}`}>
        <Card.Header class="flex flex-row items-start gap-3">
          <span class="bg-muted grid size-10 shrink-0 place-items-center rounded-lg"><Icon name={platform.icon} size={20} /></span>
          <span class="grid min-w-0 flex-1 gap-1">
            <Card.Title id={`acc-${platform.id}`} class="flex flex-wrap items-center gap-2">{platform.name}{#if status}<StatusBadge tone={status.tone} label={status.label} />{/if}</Card.Title>
            <Card.Description>{account ? `@${account.username}` : platform.body}</Card.Description>
          </span>
        </Card.Header>
        <Card.Content class="grid gap-2 text-sm">
          {#if account}
            {#if account.statusMessage && account.status !== "active"}<p class="text-amber-700 dark:text-amber-400">{account.statusMessage}</p>{/if}
            {@const token = viaToken(account)}
            {@const left = token && account.credentialExpiresAt ? daysLeft(account.credentialExpiresAt) : null}
            <dl class="text-muted-foreground grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              {#if token}
                <dt>Cara terhubung</dt><dd class="text-foreground">Terhubung lewat token Meta</dd>
                <dt>Token berlaku</dt><dd class="text-foreground">{account.credentialExpiresAt ? `Sampai ${dateOnly(account.credentialExpiresAt)}` : "Tidak kedaluwarsa"}</dd>
              {/if}
              <dt>Terakhir tayang</dt><dd class="text-foreground">{when(account.lastPublishedAt)}</dd>
              {#if token}
                {#if data.metaQuota}<dt>Kuota API 24 jam</dt><dd class="text-foreground tabular-nums">{data.metaQuota.used}/{data.metaQuota.limit} post</dd>{/if}
              {:else}
                <dt>Proxy</dt><dd class="text-foreground font-mono text-xs">{account.proxyHint || "Tidak dipakai"}</dd>
              {/if}
            </dl>
            {#if left !== null && left <= 7}<p class="text-amber-700 dark:text-amber-400">{left > 0 ? `Token berakhir dalam ${left} hari. Siapkan token baru.` : "Token sudah berakhir. Hubungkan ulang dengan token baru."}</p>{/if}
            {#if token && account.metadata?.storyUnsupported}<p class="text-amber-700 dark:text-amber-400">{META_COPY.storyBusiness}</p>{/if}
            {#if held[account.id]}
              <div class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/50 px-3 py-2">
                <span>{held[account.id]} post tertahan saat sesi akun berakhir{account.status === "active" ? "" : ". Hubungkan ulang dulu"}.</span>
                {#if account.status === "active"}<Button size="sm" variant="outline" disabled={retrying === account.id} onclick={() => retryHeld(account.id)}>{retrying === account.id ? "Memproses…" : "Coba lagi semua"}</Button>{/if}
              </div>
            {/if}
          {:else if !available}
            <p class="text-muted-foreground">Segera hadir.</p>
          {:else}
            <p class="text-muted-foreground">Belum terhubung.</p>
          {/if}
        </Card.Content>
        <Card.Footer class="flex flex-wrap gap-2 border-t">
          {#if platform.id === "instagram"}
            <Button size="sm" variant={account?.status === "active" ? "outline" : "default"} disabled={!data.enabled} onclick={openInstagram}>
              <Icon name={account ? "refresh" : "plus"} size={15} />{account ? (account.status === "active" ? "Hubungkan ulang" : "Login ulang") : "Hubungkan Instagram"}
            </Button>
          {:else}
            <Button size="sm" variant={account?.status === "active" ? "outline" : "default"} disabled={!data.enabled || !data.tiktokEnabled} onclick={openTiktok}>
              <Icon name={account ? "refresh" : "plus"} size={15} />{account ? (account.status === "active" ? "Hubungkan ulang" : "Login ulang") : "Hubungkan TikTok"}
            </Button>
          {/if}
          {#if account}<Button size="sm" variant="ghost" class="text-destructive hover:text-destructive ms-auto" onclick={() => disconnect(account)}>Putuskan</Button>{/if}
        </Card.Footer>
      </Card.Root>
    {/each}
  </section>

  <!-- What a finished render's main button is in the editor (workspace_prefs: primaryActionAfterRender). -->
  <Card.Root>
    <Card.Header>
      <Card.Title id="after-render-title">Setelah render</Card.Title>
      <Card.Description>Tombol utama di editor begitu hasil render siap. Pilih Download kalau tim mengunduh lalu memposting sendiri.</Card.Description>
    </Card.Header>
    <Card.Content class="grid gap-2">
      <div class="bg-muted grid h-9 max-w-sm grid-cols-2 rounded-lg p-[3px]" role="radiogroup" aria-labelledby="after-render-title">
        {#each [["download", "Download"], ["publish", "Publikasikan"]] as const as [id, label] (id)}
          <button type="button" role="radio" aria-checked={primaryAction === id} disabled={savingPrimary} data-testid={`primary-action-${id}`} onclick={() => void savePrimaryAction(id)} class="text-muted-foreground aria-checked:bg-background aria-checked:text-foreground rounded-md text-sm font-medium aria-checked:shadow-sm">{label}</button>
        {/each}
      </div>
      <p class="text-muted-foreground text-xs">{primaryAction === "download" ? "Publikasikan tetap ada di menu di samping Download." : "Download tetap ada di samping Publikasikan."}</p>
    </Card.Content>
  </Card.Root>
</div>

<Dialog.Root bind:open={igOpen} onOpenChange={closeInstagram}>
  <Dialog.Content class={igMode === "window" && igWindow === "window" && igViewUrl ? "max-h-[95vh] overflow-y-auto sm:max-w-6xl" : "sm:max-w-md"} interactOutsideBehavior={busy ? "ignore" : "close"}>
    <Dialog.Header>
      <Dialog.Title>{step === "code" ? "Masukkan kode verifikasi" : "Hubungkan Instagram"}</Dialog.Title>
      <Dialog.Description>{step === "code" ? viaText : igDescription}</Dialog.Description>
    </Dialog.Header>
    {#if step !== "code"}
      <!-- Four ways: two rows of two (the labels don't fit four across in the dialog). -->
      <div class={cn("bg-muted grid rounded-lg p-[3px]", IG_MODES.length === 4 ? "grid-cols-2 gap-[3px]" : "h-9 grid-cols-3")} role="radiogroup" aria-label="Cara menghubungkan">
        {#each IG_MODES as [id, label] (id)}
          <button type="button" role="radio" aria-checked={igMode === id} disabled={busy || (id === "window" && !data.instagramWindow)} title={id === "window" && !data.instagramWindow ? "Belum tersedia di server ini" : undefined} onclick={() => { igMode = id; formError = ""; }} class={cn("text-muted-foreground aria-checked:bg-background aria-checked:text-foreground rounded-md text-sm font-medium aria-checked:shadow-sm", IG_MODES.length === 4 && "h-[38px] sm:h-[30px]")}>{label}</button>
        {/each}
      </div>
    {/if}
    {#if formError}<Alert.Root variant="destructive"><Icon name="x-circle" /><Alert.Description>{formError}</Alert.Description></Alert.Root>{/if}
    {#if step === "code"}
      <form class="grid gap-4" onsubmit={submitCode}>
        <div class="grid gap-2">
          <Label for="ig-code">Kode</Label>
          <Input id="ig-code" bind:value={code} inputmode="numeric" autocomplete="one-time-code" maxlength={12} class="font-mono text-lg tracking-widest" placeholder="123456" required />
          <p class="text-muted-foreground text-xs">Kode berlaku beberapa menit. Jangan tutup jendela ini sampai terhubung.</p>
        </div>
        <Dialog.Footer>
          <Button type="button" variant="ghost" disabled={busy} onclick={() => (igOpen = false)}>Batal</Button>
          <Button type="submit" disabled={busy || code.trim().length < 4}>{busy ? "Memeriksa…" : "Kirim kode"}</Button>
        </Dialog.Footer>
      </form>
    {:else if igMode === "token"}
      <form class="grid gap-4" onsubmit={checkToken} autocomplete="off">
        <div class="grid gap-2">
          <Label for="ig-token">Token Meta</Label>
          <Textarea id="ig-token" bind:value={igToken} autocomplete="off" spellcheck={false} rows={3} maxlength={4000} placeholder="EAA…" class="font-mono text-xs break-all" oninput={() => { tokenLookup = null; tokenChoice = ""; }} />
          <p class="text-muted-foreground text-xs">Token hanya dipakai di server untuk mencari Halaman dan akun Instagram-nya; yang disimpan (terenkripsi) adalah token Halaman yang Anda pilih. Token tidak pernah ditampilkan lagi.</p>
        </div>
        <details class="text-muted-foreground text-xs"><summary class="cursor-pointer">Cara membuat token</summary><ol class="mt-2 list-decimal ps-5"><li>Akun Instagram harus profesional (Business atau Creator) dan terhubung ke sebuah Halaman Facebook.</li><li>Buka Graph API Explorer di developers.facebook.com, pilih aplikasi Anda, lalu "Get User Access Token".</li><li>Centang izin <code>instagram_basic</code>, <code>instagram_content_publish</code>, <code>pages_show_list</code>, <code>pages_read_engagement</code>.</li><li>Tukar menjadi token jangka panjang (Access Token Debugger → Extend) supaya token Halaman tidak kedaluwarsa.</li><li>Story lewat API hanya untuk akun Business.</li></ol></details>
        {#if tokenLookup}
          {#if tokenLookup.accounts.length}
            <fieldset class="grid gap-2">
              <legend class="mb-1 text-sm font-medium">Akun Instagram</legend>
              {#each tokenLookup.accounts as choice (choice.igUserId)}
                <label class="has-[:checked]:border-foreground/80 flex cursor-pointer items-center gap-3 rounded-lg border p-3">
                  <input type="radio" name="ig-token-account" class="accent-primary size-4" value={choice.igUserId} bind:group={tokenChoice} />
                  <span class="grid min-w-0"><span class="truncate text-sm font-medium">@{choice.username}</span><span class="text-muted-foreground truncate text-xs">{choice.pageName}</span></span>
                </label>
              {/each}
            </fieldset>
          {:else}
            <Alert.Root class="border-amber-500/50"><Icon name="alert-triangle" /><Alert.Description>{tokenLookup.problem}</Alert.Description></Alert.Root>
          {/if}
          {#if tokenLookup.missingScopes.length}
            <p class="text-amber-700 dark:text-amber-400 text-xs">Izin yang belum ada: {tokenLookup.missingScopes.join(", ")}.{tokenLookup.missingScopes.includes("instagram_content_publish") ? " Tanpa instagram_content_publish akun tidak bisa dihubungkan." : ""}</p>
          {/if}
          {#if tokenLookup.shortLived}
            <p class="text-amber-700 dark:text-amber-400 text-xs">Token ini berakhir kurang dari sehari lagi, dan token Halaman dari token ini ikut berakhir. Tukar dulu ke token jangka panjang (langkah 4 di atas).</p>
          {:else}
            <p class="text-muted-foreground text-xs">{tokenLookup.expiresAt ? `Token ini berlaku sampai ${dateOnly(tokenLookup.expiresAt)}.` : "Token ini tidak kedaluwarsa."}</p>
          {/if}
        {/if}
        <Dialog.Footer>
          <Button type="button" variant="ghost" disabled={busy} onclick={() => (igOpen = false)}>Batal</Button>
          {#if tokenLookup?.accounts.length}
            <Button type="button" disabled={busy || !tokenChoice || tokenLookup.missingScopes.includes("instagram_content_publish")} onclick={() => void connectToken()}>{busy ? "Menghubungkan…" : "Hubungkan"}</Button>
          {:else}
            <Button type="submit" disabled={busy || igToken.trim().length < 20}>{busy ? "Memeriksa…" : "Periksa token"}</Button>
          {/if}
        </Dialog.Footer>
      </form>
    {:else if igMode === "window" && igWindow !== "idle"}
      <div class="grid gap-3">
        {#if igWindow === "checking"}
          <p class="text-muted-foreground flex items-center gap-2 text-sm"><Icon name="loader" size={16} class="animate-spin" />Login berhasil. Memeriksa session…</p>
        {:else if igViewUrl}
          <p class="text-muted-foreground text-sm">Login di jendela ini seperti biasa, termasuk verifikasi yang diminta Instagram (persetujuan di aplikasi, WhatsApp, SMS, atau aplikasi autentikator). Akun terhubung otomatis begitu login selesai.</p>
          <LoginWindow url={igViewUrl} platform="Instagram" />
        {:else}
          <p class="text-muted-foreground flex items-center gap-2 text-sm"><Icon name="loader" size={16} class="animate-spin" />Menyiapkan browser login…</p>
        {/if}
        <p class="text-muted-foreground text-xs">Jendela berlaku 10 menit dan hanya bisa dibuka dari akun Anda. Password Anda tidak disimpan Ngomten.</p>
        <Dialog.Footer><Button type="button" variant="ghost" onclick={() => (igOpen = false)}>Batal</Button></Dialog.Footer>
      </div>
    {:else if igMode === "window"}
      <form class="grid gap-4" onsubmit={startInstagramWindow} autocomplete="off">
        {#if showProxy}
          <div class="grid gap-2">
            <Label for="ig-proxy">Proxy <span class="text-muted-foreground font-normal">(opsional)</span></Label>
            <Input id="ig-proxy" bind:value={proxy} autocomplete="off" placeholder="http://user:pass@host:port" class="font-mono text-sm" maxlength={500} />
            <p class="text-muted-foreground text-xs">Dipakai untuk login dan setiap unggahan akun ini, supaya Instagram selalu melihat IP yang sama.</p>
          </div>
        {:else}
          <button type="button" class="text-muted-foreground hover:text-foreground w-fit text-xs underline underline-offset-4" onclick={() => (showProxy = true)}>Pakai proxy</button>
        {/if}
        <Dialog.Footer>
          <Button type="button" variant="ghost" onclick={() => (igOpen = false)}>Batal</Button>
          <Button type="submit" disabled={busy}>Buka browser login</Button>
        </Dialog.Footer>
      </form>
    {:else if igMode === "session"}
      <form class="grid gap-4" onsubmit={importInstagram} autocomplete="off">
        <div class="grid gap-2">
          <Label for="ig-session">sessionid</Label>
          <Input id="ig-session" bind:value={igSession} class="font-mono text-sm" placeholder="1234567890%3A…" required maxlength={300} />
        </div>
        <details class="text-muted-foreground text-xs"><summary class="cursor-pointer">Cara mengambil nilainya</summary><ol class="mt-2 list-decimal ps-5"><li>Login instagram.com di Chrome/Firefox komputer.</li><li>Buka DevTools (F12) → Application/Storage → Cookies → https://www.instagram.com.</li><li>Salin nilai <code>sessionid</code>.</li><li>Jangan bagikan nilai ini ke siapa pun: siapa pun yang memegangnya bisa masuk ke akun.</li></ol></details>
        {#if showProxy}
          <div class="grid gap-2">
            <Label for="ig-proxy">Proxy <span class="text-muted-foreground font-normal">(opsional)</span></Label>
            <Input id="ig-proxy" bind:value={proxy} autocomplete="off" placeholder="http://user:pass@host:port" class="font-mono text-sm" maxlength={500} />
            <p class="text-muted-foreground text-xs">Dipakai untuk login dan setiap unggahan akun ini, supaya Instagram selalu melihat IP yang sama.</p>
          </div>
        {:else}
          <button type="button" class="text-muted-foreground hover:text-foreground w-fit text-xs underline underline-offset-4" onclick={() => (showProxy = true)}>Pakai proxy</button>
        {/if}
        <Dialog.Footer>
          <Button type="button" variant="ghost" disabled={busy} onclick={() => (igOpen = false)}>Batal</Button>
          <Button type="submit" disabled={busy || igSession.trim().length < 30}>{busy ? "Memeriksa…" : "Hubungkan"}</Button>
        </Dialog.Footer>
      </form>
    {:else}
      <form class="grid gap-4" onsubmit={submitCredentials} autocomplete="off">
        <div class="grid gap-2">
          <Label for="ig-username">Username Instagram</Label>
          <Input id="ig-username" bind:value={username} autocomplete="off" placeholder="namamedia" required maxlength={30} />
        </div>
        <div class="grid gap-2">
          <Label for="ig-password">Password</Label>
          <Input id="ig-password" type="password" bind:value={password} autocomplete="new-password" required maxlength={256} />
          <p class="text-muted-foreground text-xs">Cocok untuk akun tanpa verifikasi dua langkah. Password disimpan terenkripsi untuk login ulang otomatis.</p>
        </div>
        {#if showProxy}
          <div class="grid gap-2">
            <Label for="ig-proxy">Proxy <span class="text-muted-foreground font-normal">(opsional)</span></Label>
            <Input id="ig-proxy" bind:value={proxy} autocomplete="off" placeholder="http://user:pass@host:port" class="font-mono text-sm" maxlength={500} />
            <p class="text-muted-foreground text-xs">Dipakai untuk login dan setiap unggahan akun ini, supaya Instagram selalu melihat IP yang sama.</p>
          </div>
        {:else}
          <button type="button" class="text-muted-foreground hover:text-foreground w-fit text-xs underline underline-offset-4" onclick={() => (showProxy = true)}>Pakai proxy</button>
        {/if}
        <Dialog.Footer>
          <Button type="button" variant="ghost" disabled={busy} onclick={() => (igOpen = false)}>Batal</Button>
          <Button type="submit" disabled={busy || !username.trim() || !password}>{busy ? (step === "waiting" ? "Menunggu Instagram…" : "Masuk…") : "Masuk"}</Button>
        </Dialog.Footer>
      </form>
    {/if}
  </Dialog.Content>
</Dialog.Root>

<Dialog.Root bind:open={ttOpen} onOpenChange={closeTiktok}>
  <Dialog.Content class={ttState === "window" && ttViewUrl ? "max-h-[95vh] overflow-y-auto sm:max-w-6xl" : "sm:max-w-md"}>
    <Dialog.Header>
      <Dialog.Title>Hubungkan TikTok</Dialog.Title>
      <Dialog.Description>{ttMode === "window" ? "TikTok dibuka di browser server; Anda login lewat jendela itu (QR, email, atau username). Session disimpan terenkripsi." : "Tempel session dari browser yang sudah login TikTok."}</Dialog.Description>
    </Dialog.Header>
    <div class="bg-muted grid h-9 grid-cols-2 rounded-lg p-[3px]" role="radiogroup" aria-label="Cara menghubungkan">
      {#each [["window", "Login di jendela"], ["session", "Tempel session"]] as const as [id, label] (id)}
        <button type="button" role="radio" aria-checked={ttMode === id} disabled={ttState === "starting" || ttState === "window" || (id === "window" && !data.tiktokWindow)} title={id === "window" && !data.tiktokWindow ? "Belum tersedia di server ini" : undefined} onclick={() => { ttMode = id; ttError = ""; }} class="text-muted-foreground aria-checked:bg-background aria-checked:text-foreground rounded-md text-sm font-medium aria-checked:shadow-sm">{label}</button>
      {/each}
    </div>
    {#if ttError}<Alert.Root variant="destructive"><Icon name="x-circle" /><Alert.Description>{ttError}</Alert.Description></Alert.Root>{/if}
    {#if ttState === "window" || ttState === "starting"}
      <div class="grid gap-3">
        {#if ttViewUrl}
          <p class="text-muted-foreground text-sm">Login di jendela ini: pindai QR dengan aplikasi TikTok, atau pakai email/username. Akun terhubung otomatis begitu login selesai.</p>
          <LoginWindow url={ttViewUrl} platform="TikTok" />
        {:else}
          <p class="text-muted-foreground flex items-center gap-2 text-sm"><Icon name="loader" size={16} class="animate-spin" />Menyiapkan browser login…</p>
        {/if}
        <p class="text-muted-foreground text-xs">Jendela berlaku 10 menit dan hanya bisa dibuka dari akun Anda.</p>
      </div>
    {:else if ttMode === "window"}
      <form class="grid gap-4" onsubmit={startTiktokLogin} autocomplete="off">
        <div class="grid gap-2">
          <Label for="tt-username">Username TikTok</Label>
          <Input id="tt-username" bind:value={ttUsername} placeholder="namamedia" maxlength={24} required />
          <p class="text-muted-foreground text-xs">Untuk membuat link ke video yang sudah tayang.</p>
        </div>
        {#if ttShowProxy}
          <div class="grid gap-2"><Label for="tt-proxy">Proxy <span class="text-muted-foreground font-normal">(opsional)</span></Label><Input id="tt-proxy" bind:value={ttProxy} class="font-mono text-sm" placeholder="http://user:pass@host:port" maxlength={500} /><p class="text-muted-foreground text-xs">Dipakai untuk login dan setiap unggahan akun ini.</p></div>
        {:else}<button type="button" class="text-muted-foreground hover:text-foreground w-fit text-xs underline underline-offset-4" onclick={() => (ttShowProxy = true)}>Pakai proxy</button>{/if}
        <Dialog.Footer><Button type="button" variant="ghost" onclick={() => (ttOpen = false)}>Batal</Button><Button type="submit" disabled={ttBusy || !ttUsername.trim()}>Buka browser login</Button></Dialog.Footer>
      </form>
    {:else}
      <form class="grid gap-4" onsubmit={importTiktok} autocomplete="off">
        <div class="grid gap-2"><Label for="tt-username2">Username TikTok</Label><Input id="tt-username2" bind:value={ttUsername} placeholder="namamedia" maxlength={24} required /></div>
        <div class="grid gap-2"><Label for="tt-session">sessionid</Label><Input id="tt-session" bind:value={ttSession} class="font-mono text-sm" required maxlength={200} /></div>
        <div class="grid gap-2"><Label for="tt-idc">tt-target-idc <span class="text-muted-foreground font-normal">(disarankan)</span></Label><Input id="tt-idc" bind:value={ttIdc} class="font-mono text-sm" placeholder="mis. alisg" maxlength={64} /></div>
        <details class="text-muted-foreground text-xs"><summary class="cursor-pointer">Cara mengambil nilainya</summary><ol class="mt-2 list-decimal ps-5"><li>Login tiktok.com di Chrome/Firefox komputer.</li><li>Buka DevTools (F12) → Application/Storage → Cookies → https://www.tiktok.com.</li><li>Salin nilai <code>sessionid</code> dan <code>tt-target-idc</code>.</li><li>Jangan bagikan nilai ini ke siapa pun: siapa pun yang memegangnya bisa masuk ke akun.</li></ol></details>
        {#if ttShowProxy}
          <div class="grid gap-2"><Label for="tt-proxy2">Proxy <span class="text-muted-foreground font-normal">(opsional)</span></Label><Input id="tt-proxy2" bind:value={ttProxy} class="font-mono text-sm" maxlength={500} /></div>
        {:else}<button type="button" class="text-muted-foreground hover:text-foreground w-fit text-xs underline underline-offset-4" onclick={() => (ttShowProxy = true)}>Pakai proxy</button>{/if}
        <Dialog.Footer><Button type="button" variant="ghost" onclick={() => (ttOpen = false)}>Batal</Button><Button type="submit" disabled={ttBusy || !ttUsername.trim() || ttSession.trim().length < 10}>{ttBusy ? "Memeriksa…" : "Hubungkan"}</Button></Dialog.Footer>
      </form>
    {/if}
  </Dialog.Content>
</Dialog.Root>
